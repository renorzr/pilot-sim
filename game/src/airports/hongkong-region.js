import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import region from './data/hongkong-region.json' with {type:'json'};
import {seaAt} from './registry.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {foundation,prepareRegionContacts} from './hongkong-buildings.js';
import {box,architectureObstacle,hongkongMaterialColor} from './hongkong-architecture.js';
import {slab} from './hongkong-link.js';

const project=airport=>([x,y])=>airport.project(113.9+x/1e6,22.3+y/1e6);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
const ground=(airport,p)=>terrainHeight(p.x,p.z,airport.id);
const bytes=g=>g.index.array.byteLength+Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0);

export function regionSolids(airport,{buildings,bridges}){
 const point=project(airport),blocks=[],parts=[];
 for(const [id,style,height,geometry] of buildings){
  const rings=geometry.map(r=>r.map(point)),[points,...holes]=rings;
  const grade=foundation(airport,rings);
  if(!grade)continue;
  const xs=points.map(p=>p.x),zs=points.map(p=>p.z);
  const minX=Math.min(...xs),minZ=Math.min(...zs),maxX=Math.max(...xs),maxZ=Math.max(...zs);
  const baseY=grade.low-.25,topY=grade.high+height;
  blocks.push({id:'region/'+id,kind:'building',style,points,holes,baseY,topY,height:topY-baseY,
   rings:rings.map(r=>r.flatMap(p=>[p.x,p.z])),minX,minZ,maxX,maxZ,cx:(minX+maxX)/2,cz:(minZ+maxZ)/2,
   width:maxX-minX,depth:maxZ-minZ,angle:0});
 }
 // Shared abutments use one elevation even when a carriageway changes OSM way.
 const joints=new Map();
 for(const [,,,line,layer] of bridges)for(const p of [line[0],line.at(-1)]){
  const joint=joints.get(String(p))||{count:0,layer:0};
  joint.count++;joint.layer=Math.max(joint.layer,layer);joints.set(String(p),joint);
 }
 for(const [key,kind,width,line,layer] of bridges){
  const id='region/'+key,points=line.map(point);
  let total=0,station=0,pier=28;
  for(let i=1;i<points.length;i++)total+=distance(points[i-1],points[i]);
  const ramp=i=>joints.get(String(line.at(i))).count===1;
  const deck=(p,s,joint)=>{
   const water=seaAt(airport,p.x,p.z);
   const lift=6.5*(joint?.layer||layer);
   const rise=water?lift:Math.min(lift,ramp(0)?s*.12:Infinity,ramp(-1)?(total-s)*.12:Infinity);
   return {...p,y:(water?-airport.elevationM:ground(airport,p))+.22+rise};
  };
  let a=deck(points[0],0,joints.get(String(line[0])));
  for(let i=1;i<points.length;i++){
   const end=points[i],d=distance(a,end);
   if(d<.01)continue;
   const steps=Math.ceil(d/28),start=a;
   for(let j=1;j<=steps;j++){
    const s=station+d*j/steps;
    const b=deck(lerp(start,end,j/steps),s,j===steps&&i===points.length-1?joints.get(String(line[i])):null);
    parts.push(slab(id+'/deck/'+i+'/'+j,a,b,width,1.25,0,0,kind==='rail'?'lining':'asphalt'));
    if(pier<s){
     const t=1-(s-pier)*steps/d,p=lerp(a,b,t),base=ground(airport,p)-.5,top=a.y+(b.y-a.y)*t-1.2;
     if(top>base+2)parts.push(box(id+'/pier/'+pier,p.x,p.z,1.8,width*.45,base,top,Math.atan2(b.z-a.z,b.x-a.x),'concrete'));
     pier+=56;
    }
    a=b;
   }
   station+=d;
  }
 }
 const obstacles=parts.map(p=>architectureObstacle(p,{id:p.name,kind:'bridge'}));
 return {blocks,parts,contacts:prepareRegionContacts(airport,[...blocks,...obstacles])};
}

// Surfaces are decals only. The dated water mask and terrain remain authoritative.
function surfaces(airport,rows,parts=[]){
 const point=project(airport),xyz=[],rgb=[],indices=[];
 const vertex=(p,color,lift)=>{
  xyz.push(p.x,ground(airport,p)+lift,p.z);rgb.push(...color);
 };
 for(const part of parts){
  const offset=xyz.length/3;
  for(const v of part.vertices){xyz.push(...v);rgb.push(...hongkongMaterialColor(part.faceMaterials?.[1]||part.material));}
  for(const i of part.triangles)indices.push(offset+i);
 }
 for(const [,kind,width,line] of rows){
  if(kind==='yard'){
   const rings=line.map(r=>r.slice(0,-1).map(point)),points=rings.flat();
   const paths=rings.map(r=>r.map(p=>new THREE.Vector2(p.x,p.z)));
   for(const tri of THREE.ShapeUtils.triangulateShape(paths[0],paths.slice(1))){
    if(tri.some(i=>seaAt(airport,points[i].x,points[i].z)))continue;
    for(const i of tri){indices.push(xyz.length/3);vertex(points[i],[.42,.405,.37],.09);}
   }
   continue;
  }
  const rail=kind==='rail',tint=rail?[.105,.095,.09]:width>6?[.235,.245,.255]:[.32,.32,.31];
  const points=line.map(point);
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],d=distance(a,b);
   if(d<.01)continue;
   const n=Math.ceil(d/18),dx=(b.z-a.z)*width/(2*d),dz=(a.x-b.x)*width/(2*d);
   let prev=null;
   for(let j=0;j<=n;j++){
    const p=lerp(a,b,j/n);
    if(seaAt(airport,p.x,p.z)){prev=null;continue;}
    const k=xyz.length/3;
    for(const side of [-1,1])vertex({x:p.x+side*dx,z:p.z+side*dz},tint,rail ? .32 : .21);
    if(prev!==null)indices.push(prev,k,k+1,prev,k+1,prev+1);
    prev=k;
   }
  }
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
 g.setIndex(indices);return g;
}

export async function loadRegion(airport,read,isCurrent,onChange){
 if(airport.data.semanticHash!==region.layout)throw Error('Regional frame mismatch');
 const decode=async(record,signal)=>{
  const blob=await read(record,region.sha256,signal);
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json();
 };
 const core=await decode(region.core);
 if(!isCurrent())throw new DOMException('Obsolete region','AbortError');
 const {blocks,parts,contacts}=regionSolids(airport,core);
 const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const base=surfaces(airport,core.roads,parts),mesh=new THREE.Mesh(base,material);
 mesh.name='hongkong-region';
 let settledMs=0;
 const cells=region.cells.map(c=>({...c,...airport.project(...c.center)}));
 let wanted=[],pending=Promise.resolve(),disposed=false,loadedBytes=0,errors=0;
 function update(position){
  if(disposed)return;
  for(const c of cells)c.d=distance(position,c);
  const next=cells.filter(c=>c.d<(wanted.includes(c)?3400:2800)).sort((a,b)=>a.d-b.d).slice(0,10);
  if(next.length===wanted.length&&next.every(c=>wanted.includes(c)))return;
  for(const c of wanted)if(!next.includes(c))c.controller?.abort();
  const started=performance.now();
  wanted=next;
  pending=pending.then(async()=>{
   if(disposed||next!==wanted)return;
   for(const c of cells)if(c.geometry&&!next.includes(c)){c.geometry.dispose();c.geometry=null;}
   const queue=next.filter(c=>!c.geometry);
   async function worker(){
    while(queue.length&&!disposed&&wanted===next&&isCurrent()){
     const c=queue.shift(),controller=c.controller=new AbortController();
     try{
      const rows=await decode(c,controller.signal);
      if(!controller.signal.aborted&&isCurrent()){c.geometry=surfaces(airport,rows);loadedBytes+=c.bytes;}
     }catch(e){if(!controller.signal.aborted){errors++;console.warn('Hong Kong detail unavailable',c.path,e);}}
     finally{c.controller=null;}
    }
   }
   await Promise.all([worker(),worker(),worker()]);
   if(disposed||next!==wanted||!isCurrent())return;
   const geometry=mergeGeometries([base,...next.map(c=>c.geometry).filter(Boolean)]);
   if(mesh.geometry!==base)mesh.geometry.dispose();
   mesh.geometry=geometry;settledMs=performance.now()-started;onChange();
  });
 }
 return {mesh,blocks,update,contacts,settled:()=>pending,
  stats:()=>({id:region.sha256,settledMs,buildings:blocks.length,parts:parts.length,coreBytes:region.core.bytes,loadedBytes,
   resident:wanted.filter(c=>c.geometry).length,wanted:wanted.length,errors,gpuBytes:bytes(mesh.geometry)}),
  dispose(){
   disposed=true;contacts.deactivate();mesh.removeFromParent();material.dispose();
   for(const c of cells){c.controller?.abort();c.geometry?.dispose();}
   if(mesh.geometry!==base)mesh.geometry.dispose();
   base.dispose();
  }};
}
