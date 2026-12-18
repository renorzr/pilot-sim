import {hongkongMaterialColor} from './hongkong-architecture.js';
import {cityCellStream} from './city-cell-stream.js';
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const palette={
 tower:[[.71,.73,.7],[.78,.74,.65]],office:[[.68,.73,.75],[.44,.61,.67]],
 rail:[[.22,.52,.54],[.56,.67,.68]],mall:[[.7,.65,.56],[.78,.67,.51]],
 cargo:[[.62,.72,.78],[.45,.55,.64]],works:[[.47,.32,.19],[.4,.29,.17]],
 service:[[.68,.69,.68],[.58,.62,.63]],
};
const colors=o=>palette[o.style]||palette.service;

// Share all wall vertices in the distant mesh. Triangulate the original
// perimeter including courtyards, without a second simplified collision hull.
export function silhouette(objects){
 const positions=[],indices=[],rgb=[];
 for(const o of objects){
  const rings=[o.points,...o.holes].map(r=>r.slice(0,-1).map(p=>new THREE.Vector2(p.x,p.z)));
  const [roof,wall]=colors(o),start=positions.length/3;
  for(const ring of rings)for(const p of ring){positions.push(p.x,o.topY,p.y);rgb.push(...roof);}
  for(const [a,b,c] of THREE.ShapeUtils.triangulateShape(rings[0],rings.slice(1)))indices.push(start+a,start+c,start+b);
  for(const [i,ring] of rings.entries()){
   const base=positions.length/3;
   if(THREE.ShapeUtils.isClockWise(ring)!==(i===0))ring.reverse();
   ring.forEach((p,j)=>{
    positions.push(p.x,o.baseY,p.y,p.x,o.topY,p.y);rgb.push(...wall,...wall);
    const a=base+j*2,b=base+((j+1)%ring.length)*2;
    indices.push(a,b,b+1,a,b+1,a+1);
   });
  }
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
 g.setIndex(indices);g.computeVertexNormals();return g;
}
const bytes=g=>Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,g.index?.array.byteLength||0);
const span=1500,limit=6;
export function neighborhoodBlocks(objects,root,onChange,isCurrent,profile){
 const night={value:false};
 const cells=new Map(),material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85});
 // Cached terminal models retain the source palette. Mark only the
 // glazing when assembling the shared mesh, without mutating cached arrays.
 const glazing=['curtain','skylight','glass'].map(key=>hongkongMaterialColor(key).map(Math.fround));
 function terminalLighting(mat){
  if(!profile)return mat;
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'-terminal-glazing';
  mat.onBeforeCompile=shader=>{
   compile.call(mat,shader);
   shader.uniforms.terminalNight=night;
   shader.vertexShader='attribute float glazing; varying float glazed;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>','#include <begin_vertex>\n glazed=glazing;');
   shader.fragmentShader='uniform bool terminalNight; varying float glazed;\n'+shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',`
     #include <emissivemap_fragment>
     if(terminalNight)totalEmissiveRadiance+=glazed*vec3(.22,.19,.125);`);
  };
  return mat;
 }
 terminalLighting(material);
 let ready=true,nearMaterial,disposed=false,resident=0,wanted=new Set();
 function add(geometry,mat,name){
  const mesh=new THREE.Mesh(geometry,mat);mesh.name=name;mesh.castShadow=true;
  root.add(mesh);resident+=bytes(geometry);return mesh;
 }
 for(const o of objects){
  const x=Math.floor(o.cx/span),z=Math.floor(o.cz/span),id=x+':'+z;
  if(!cells.has(id))cells.set(id,{id,x:(x+.5)*span,z:(z+.5)*span,objects:[]});
  cells.get(id).objects.push(o);
 }
 for(const cell of cells.values())cell.far=silhouette(cell.objects);
 // Terminal and block faces share a draw (and shadow) submission. Bake
 // the old terminal material tint into a private copy of its cached colours.
 // A constant UV picks a white texel for untextured surfaces.
 const prepared=new WeakMap();
 function compatible(g,tint){
  if(prepared.has(g))return prepared.get(g);
  const part=new THREE.BufferGeometry(),count=g.attributes.position.count;
  part.setAttribute('position',g.attributes.position);
  part.setAttribute('normal',g.attributes.normal);
  let color=g.attributes.color;
  if(profile){
   const mask=new Uint8Array(count);
   if(tint)for(let i=0;i<count;i++){
    if(glazing.some(([r,g,b])=>color.getX(i)===r&&color.getY(i)===g&&color.getZ(i)===b))mask[i]=1;
   }
   part.setAttribute('glazing',new THREE.BufferAttribute(mask,1));
  }
  if(tint){
   color=color.clone();
   for(let i=0;i<count;i++)color.setXYZ(i,color.getX(i)*tint.r,color.getY(i)*tint.g,color.getZ(i)*tint.b);
  }
  part.setAttribute('color',color);
  let uv=g.attributes.uv;
  if(!uv){
   uv=new THREE.BufferAttribute(new Float32Array(count*2),2);
   for(let i=0;i<count;i++)uv.setXY(i,.03,.15);
  }
  part.setAttribute('uv',uv);
  part.setIndex(g.index||new THREE.BufferAttribute(Uint32Array.from({length:count},(_,i)=>i),1));
  prepared.set(g,part);return part;
 }
 let mesh=null,airportMeshes=[];
 function publish(){
  const parts=airportMeshes.map(m=>compatible(m.geometry,m.material.color));
  for(const c of cells.values())parts.push(compatible(c.near||c.far));
  const geometry=parts.length?mergeGeometries(parts):null;
  if(mesh)release(mesh);
  mesh=geometry?add(geometry,nearMaterial||material,'hongkong-buildings/visible'):null;
 }
 function setAirportMeshes(next){
  if(next.length===airportMeshes.length&&next.every((m,i)=>m===airportMeshes[i]))return;
  airportMeshes=next;publish();
 }
 publish();
 function release(mesh){
  resident-=bytes(mesh.geometry);mesh.removeFromParent();mesh.geometry.dispose();
 }
 const stream=cityCellStream(isCurrent);
 function update({x,z},enabled=false){
  night.value=enabled;
  if(disposed)return;
  const sorted=[...cells.values()];
  for(const c of sorted)c.distance=Math.hypot(x-c.x,z-c.z);
  sorted.sort((a,b)=>a.distance-b.distance);
  const next=new Set(sorted.filter(c=>c.distance<(wanted.has(c)?3200:2600)).slice(0,limit));
  if(next.size===wanted.size&&[...next].every(c=>wanted.has(c)))return;
  wanted=next;ready=false;
  stream.schedule(async current=>{
   const module=next.size?await import('./hongkong-near.js'):null;
   if(!current())return;
   for(const c of sorted)if(c.near&&!next.has(c)){
    c.near.dispose();c.near=null;
   }
   for(const c of next){
    if(c.near)continue;
    nearMaterial??=terminalLighting(module.facadeMaterial(night,profile));
    c.near=module.closeGeometry(c.objects,colors);
    await new Promise(resolve=>setTimeout(resolve,0));
    if(!current())return;
   }
   publish();ready=true;onChange();
  });
 }
 return {update,setAirportMeshes,settled:stream.settled,stats:()=>({ready,cells:cells.size,nearCells:[...cells.values()].filter(c=>c.near).length,
  bytes:resident+(nearMaterial?5462:0)}),dispose(){
  disposed=true;stream.dispose();
  if(mesh)release(mesh);
  for(const c of cells.values()){c.far.dispose();c.near?.dispose();}
  material.dispose();nearMaterial?.map.dispose();nearMaterial?.dispose();
 }};
}
