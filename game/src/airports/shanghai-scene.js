// Original geometry follows OSM terminal footprints. Roof profiles, facade
// divisions and small rooftop equipment are visual estimates, not survey data.
import {shanghaiTerminals} from './shanghai-buildings.js';
export function buildShanghaiScenery({THREE,group,project,terrainHeight,features=[],airport}){
 const root=new THREE.Group();root.name='Shanghai-terminal-complex';group.add(root);
 const roof=new THREE.MeshStandardMaterial({color:'#c4c9cb',metalness:.32,roughness:.5}),glass=new THREE.MeshStandardMaterial({color:'#395762',metalness:.4,roughness:.32}),trim=new THREE.MeshStandardMaterial({color:'#d2d4cd',roughness:.65});
 const terminals=features.filter(f=>(f.tags.aeroway==='terminal'||f.tags.building==='terminal')&&f.geometry.length>3),ids=[],unit=new THREE.BoxGeometry(1,1,1);let rooflights=0,ribs=0;
 const structures=new Map(shanghaiTerminals(airport.id).map(record=>[record.id,record]));
 function box(x,y,z,w,h,d,material){const mesh=new THREE.Mesh(unit,material);mesh.position.set(x,y,z);mesh.scale.set(w,h,d);root.add(mesh);mesh.castShadow=true;mesh.receiveShadow=true;return mesh;}
 for(const f of terminals){
  const ps=f.geometry.map(p=>project(...p)),shape=new THREE.Shape(ps.map(p=>new THREE.Vector2(p.x,-p.z)));for(const ring of f.holes||[])shape.holes.push(new THREE.Path(ring.map(p=>{const q=project(...p);return new THREE.Vector2(q.x,-q.z);})));const record=structures.get(f.id),height=record.height,ground=record.baseY;
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,steps:1});geometry.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geometry,glass);mesh.position.y=ground;mesh.name='terminal-'+f.id;mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  const top=new THREE.ShapeGeometry(shape);top.rotateX(-Math.PI/2);const cap=new THREE.Mesh(top,roof);cap.position.y=ground+height+.25;root.add(cap);
  // Continuous strips follow every source facade rather than a generic block.
  for(let i=1;i<ps.length;i++){const a=ps[i-1],b=ps[i],length=Math.hypot(b.x-a.x,b.z-a.z);if(length<3)continue;const angle=Math.atan2(b.z-a.z,b.x-a.x);for(const y of[ground+2,ground+height*.55,ground+height]){const rail=box((a.x+b.x)/2,y,(a.z+b.z)/2,length,.45,.6,trim);rail.rotation.y=-angle;}
   for(let k=0;k<Math.floor(length/12);k++){const t=(k+.5)/Math.floor(length/12);box(a.x+(b.x-a.x)*t,ground+height/2,a.z+(b.z-a.z)*t,.5,height,.5,trim);ribs++;}
  }
  // Roof lights sit inside the footprint, with spacing bounded by roof size.
  for(const {x,z}of record.roofLights){box(x,ground+height+.5,z,8,.7,15,glass);rooflights++;}
  ids.push(f.id);
 }
 const first=terminals[0]?.geometry[0],center=first?project(...first):{x:0,z:0};return{group:root,setNight(enabled){
  glass.emissive.set(enabled?'#917044':0);
  trim.emissive.set(enabled?'#637d99':0);
 },terminalCenter:{...center,y:terrainHeight(center.x,center.z)},terminalCount:terminals.length,terminalSourceIds:ids,excludeFeatureIds:ids,rooflights,ribs,footprintBased:true,staticAircraft:0};
}
