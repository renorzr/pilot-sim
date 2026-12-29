import {buildSiteTowers} from './tower-sites.js';
import {towerLighting} from './tower-lighting.js';
// Original geometry follows OSM terminal footprints. Roof profiles, facade
// divisions and small rooftop equipment are visual estimates, not survey data.
import {isTerminal} from './shanghai-landmarks.js';
import {shanghaiTerminals} from './shanghai-buildings.js';

// Local coordinates survive rotation and static batching. Pillars are half a
// bay in from each end. Offset the pattern per edge, keeping the same centres.
function facadeUV(THREE){
 return {
  generateTopUV:()=>[0,1,2].map(()=>new THREE.Vector2(0,-1)),
  generateSideWallUV(_,vertices,a,b){
   const x=vertices[3*a],y=vertices[3*a+1];
   const length=Math.hypot(vertices[3*b]-x,vertices[3*b+1]-y);
   const bays=Math.floor(length/12);
   const start=bays?Math.floor((x+3*y)%251)+.5:0,end=start+bays;
   return [new THREE.Vector2(start,0),new THREE.Vector2(end,0),
           new THREE.Vector2(end,1),new THREE.Vector2(start,1)];
  },
 };
}

function lightFacade(glass){
 const windowLight={value:glass.emissive.clone()};
 glass.defines.USE_UV='';
 glass.onBeforeCompile=shader=>{
  shader.uniforms.windowLight=windowLight;
  shader.fragmentShader='uniform vec3 windowLight;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   // Two levels, each with three panes per structural bay. Keep caps,
   // short edges and the spandrels dark. Fade before panes become subpixel.
   float level=step(.55,vUv.y);
   float h=(vUv.y-mix(.34,.76,level))/.14;
   float u=vUv.x*3.0;
   float seed=fract((floor(u)+level*37.0)*.1031);
   float occupancy=fract(seed*(seed+33.33)*(seed+seed));
   vec2 edge=abs(vec2(fract(u)-.5,h));
   vec2 blur=clamp(fwidth(vec2(u,h))*.5,.001,.08);
   vec2 mask=1.0-smoothstep(vec2(.42,1.0)-blur,vec2(.42,1.0)+blur,edge);
   float pane=mask.x*mask.y;
   float fade=1.0-smoothstep(300.0,1250.0,length(vViewPosition));
   totalEmissiveRadiance+=windowLight*pane*fade*smoothstep(.66,1.0,occupancy)*(.85+.15*h);
  `);
 };
 return windowLight.value;
}

export function buildShanghaiScenery({THREE,group,project,terrainHeight,features=[],airport}){
 const lighting=towerLighting(THREE);
 const root=new THREE.Group();root.name='Shanghai-terminal-complex';group.add(root);
 const roof=new THREE.MeshStandardMaterial({color:'#c4c9cb',metalness:.32,roughness:.5}),glass=new THREE.MeshStandardMaterial({color:'#395762',metalness:.4,roughness:.32}),trim=new THREE.MeshStandardMaterial({color:'#d2d4cd',roughness:.65});
 const skylight=glass.clone(),bridgeWindows=glass.clone();
 const windows=lightFacade(glass);
 const uv=facadeUV(THREE);
 const terminals=features.filter(isTerminal),ids=[],unit=new THREE.BoxGeometry(1,1,1);let rooflights=0,ribs=0;
 const structures=new Map(shanghaiTerminals(airport.id).map(record=>[record.id,record]));
 function box(x,y,z,w,h,d,material){const mesh=new THREE.Mesh(unit,material);mesh.position.set(x,y,z);mesh.scale.set(w,h,d);root.add(mesh);mesh.castShadow=true;mesh.receiveShadow=true;return mesh;}
 for(const f of terminals){
  const ps=f.geometry.map(p=>project(...p)),shape=new THREE.Shape(ps.map(p=>new THREE.Vector2(p.x,-p.z)));for(const ring of f.holes||[])shape.holes.push(new THREE.Path(ring.map(p=>{const q=project(...p);return new THREE.Vector2(q.x,-q.z);})));const record=structures.get(f.id),height=record.height,ground=record.baseY;
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,steps:1,UVGenerator:uv});geometry.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geometry,glass);mesh.position.y=ground;mesh.name='terminal-'+f.id;mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  const top=new THREE.ShapeGeometry(shape);top.rotateX(-Math.PI/2);const cap=new THREE.Mesh(top,roof);cap.position.y=ground+height+.25;root.add(cap);
  // Continuous strips follow every source facade rather than a generic block.
  for(let i=1;i<ps.length;i++){const a=ps[i-1],b=ps[i],length=Math.hypot(b.x-a.x,b.z-a.z);if(length<3)continue;const angle=Math.atan2(b.z-a.z,b.x-a.x);for(const y of[ground+2,ground+height*.55,ground+height]){const rail=box((a.x+b.x)/2,y,(a.z+b.z)/2,length,.45,.6,trim);rail.rotation.y=-angle;}
   for(let k=0;k<Math.floor(length/12);k++){const t=(k+.5)/Math.floor(length/12);box(a.x+(b.x-a.x)*t,ground+height/2,a.z+(b.z-a.z)*t,.5,height,.5,trim);ribs++;}
  }
  // Roof lights sit inside the footprint, with spacing bounded by roof size.
  for(const {x,z}of record.roofLights){box(x,ground+height+.5,z,8,.7,15,skylight);rooflights++;}
  for(const part of record.bridges){
   const {cx,cz,width,depth,baseY,topY,angle,key}=part;
   function band(bottom,top,material){
    const mesh=box(cx,(bottom+top)/2,cz,width,top-bottom,depth,material);
    mesh.name=part.id;
    mesh.rotation.y=-angle;
   }
   if(key==='post')band(baseY,topY,trim);
   else{
    band(baseY,topY-2.3,trim);
    band(topY-2.3,topY-.45,bridgeWindows);
    band(topY-.45,topY,roof);
   }
  }
  ids.push(f.id);
 }
 ids.push(...buildSiteTowers(THREE,root,airport,lighting,trim.clone(),glass,roof));
 const first=terminals[0]?.geometry[0],center=first?project(...first):{x:0,z:0};return{group:root,setNight(enabled){
  lighting.setNight(enabled);
  glass.emissive.set(enabled?'#283340':0);
  windows.set(enabled?'#ba9d79':0);
  bridgeWindows.emissive.set(enabled?'#b29973':0);
  skylight.emissive.set(enabled?'#344456':0);
  trim.emissive.set(enabled?'#637d99':0);
 },terminalCenter:{...center,y:terrainHeight(center.x,center.z)},terminalCount:terminals.length,terminalSourceIds:terminals.map(f=>f.id),excludeFeatureIds:ids,rooflights,ribs,footprintBased:true,staticAircraft:0};
}
