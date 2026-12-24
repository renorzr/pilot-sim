import {SHANGHAI_LANDMARKS,shanghaiLandmarkModel,shanghaiLandmarkPose} from './shanghai-landmarks.js';

// Original authored meshes. No remote textures or imported architectural models.
export function buildShanghaiLandmarks({THREE,group,airport}){
 const root=new THREE.Group();root.name='Shanghai-Lujiazui-landmarks';group.add(root);
 const pixels=new Uint8Array(16*16*4);
 for(let y=0;y<16;y++)for(let x=0;x<16;x++){const i=(y*16+x)*4,line=x===0||y===0||y===15;pixels.set(line?[125,145,153,255]:[231,244,247,255],i);}
 const facade=new THREE.DataTexture(pixels,16,16);facade.colorSpace=THREE.SRGBColorSpace;facade.wrapS=facade.wrapT=THREE.RepeatWrapping;facade.generateMipmaps=true;facade.minFilter=THREE.LinearMipmapLinearFilter;facade.needsUpdate=true;
 const mat=(name,color,extra={})=>{const m=new THREE.MeshStandardMaterial({color,roughness:.46,metalness:.28,...extra});m.name='Shanghai-landmark-'+name;return m;};
 const palette={glass:mat('tower-glass','#91bbc4',{map:facade,roughness:.33}),blue:mat('swfc-glass','#688fa7',{map:facade,roughness:.35}),silverGlass:mat('jinmao-facade','#aab7bb',{map:facade,roughness:.43}),silver:mat('silver','#c3ccd0',{metalness:.52,roughness:.38}),concrete:mat('pearl-supports','#c4c4ba',{roughness:.78,metalness:.05}),pink:mat('pearl-panels','#b4758e',{metalness:.35}),dark:mat('pearl-observation-glass','#354e60',{roughness:.28,metalness:.4})};
 let triangles=0,vertices=0,meshCount=0;const records=[],exclusions=[];
 for(const record of SHANGHAI_LANDMARKS){
  const model=shanghaiLandmarkModel(record),pose=shanghaiLandmarkPose(record,airport),building=new THREE.Group();building.name=record.english;building.userData.sourceId=record.id;building.matrixAutoUpdate=false;building.matrix.fromArray(pose.elements);root.add(building);
  const batches=new Map();
  for(const part of model.parts){
   const normalGeometry=part.smooth?new THREE.BufferGeometry():null;
   if(normalGeometry){normalGeometry.setAttribute('position',new THREE.Float32BufferAttribute(part.vertices.flat(),3));normalGeometry.setIndex(part.triangles);normalGeometry.computeVertexNormals();}
   for(let i=0;i<part.triangles.length;i+=3){
    const material=part.triangleMaterials[i/3]??part.material;if(material==='internal')continue;if(!batches.has(material))batches.set(material,{p:[],n:[],uv:[]});const batch=batches.get(material),points=part.triangles.slice(i,i+3).map(k=>part.vertices[k]),a=new THREE.Vector3(...points[0]),b=new THREE.Vector3(...points[1]),c=new THREE.Vector3(...points[2]),normal=b.sub(a).cross(c.sub(a)).normalize();
    for(let j=0;j<3;j++){const p=points[j],n=normalGeometry?new THREE.Vector3().fromBufferAttribute(normalGeometry.attributes.normal,part.triangles[i+j]):normal;batch.p.push(...p);batch.n.push(n.x,n.y,n.z);batch.uv.push((Math.abs(n.x)>.65?p[2]:p[0])/3.2,p[1]/3.9);}
   }normalGeometry?.dispose();
  }
  for(const[name,batch]of batches){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(batch.p,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(batch.n,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(batch.uv,2));geometry.computeBoundingBox();geometry.computeBoundingSphere();const mesh=new THREE.Mesh(geometry,palette[name]);mesh.name=record.key+'-'+name;mesh.castShadow=mesh.receiveShadow=true;building.add(mesh);triangles+=batch.p.length/9;vertices+=batch.p.length/3;meshCount++;}
  const [x,y,z]=pose.origin;records.push({id:record.id,name:record.name,english:record.english,x,y,z,height:record.height});
  exclusions.push({id:'landmark-ground/'+record.id,tags:{building:'yes'},geometry:record.geometry});
 }
 const stats={landmarks:records.length,triangles,vertices,meshCount,materials:Object.keys(palette).length};root.userData.landmarkStats=stats;
 const lights={glass:'#4292bc',blue:'#2551ce',silverGlass:'#eeab53',silver:'#ffedba',concrete:'#7458a7',pink:'#ff317e',dark:'#362e72'};
 // Use the authored facade UVs (3.2 m bays, 3.9 m floors). A bright
 // mechanical floor every twelve storeys outlines the changing silhouettes.
 for(const material of [palette.glass,palette.blue,palette.silverGlass]){
  material.onBeforeCompile=shader=>{
   // Only the Shanghai Tower and Jin Mao side batches receive uplights.
   // The third glass batch (SWFC) shares this program but has zero gain.
   shader.uniforms.baseGain={value:material===palette.glass?1.4:material===palette.silverGlass?.86:0};
   shader.vertexShader='varying vec4 towerLocal;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>','#include <begin_vertex>\ntowerLocal=vec4(position,abs(normal.y));');
   shader.fragmentShader='varying vec4 towerLocal; uniform float baseGain;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    vec2 bay=floor(vMapUv);
    vec2 footprint=fwidth(vMapUv);
    vec2 aa=clamp(.5*footprint,.04,.22);
    vec2 pane=smoothstep(vec2(.20)-aa,vec2(.20)+aa,.5-abs(fract(vMapUv)-.5));
    float occupancy=fract(sin(dot(bay,vec2(13.9,71.7)))*17823.35);
    float detail=pane.x*pane.y*step(.58,occupancy)*(1.-smoothstep(.28,.78,max(footprint.x,footprint.y)));
    float floorEdge=abs(mod(vMapUv.y+.5,12.)-.5);
    float bandAA=clamp(.5*footprint.y,.05,1.8);
    float band=(1.-smoothstep(.5-bandAA,.5+bandAA,floorEdge))
               *(1.-smoothstep(.55,2.2,footprint.y));
    float glassRim=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),4.);
    float side=1.-smoothstep(.25,.65,towerLocal.w);
    // Eight narrow beams in local metres spread upward and die out at 105 m.
    vec2 p=abs(towerLocal.xz);
    float axisDistance=min(min(p.x,p.y),abs(p.x-p.y)*.7071);
    float height=towerLocal.y;
    float beam=(1.-smoothstep(0.,6.+.12*height,axisDistance))
              *exp(-height/39.)*(1.-smoothstep(72.,105.,height));
    totalEmissiveRadiance*=side*(.56*glassRim+1.25*band+1.65*detail+baseGain*beam);
   `);
  };
 }
 return{group:root,records,exclusions,stats,setNight(enabled){
  for(const [key,m] of Object.entries(palette)){
   m.emissive.set(enabled?lights[key]:0);
   m.emissiveIntensity=key==='pink'||key==='silver'?2:.55;
  }
 }};
}
