import {roadLamps} from './city-night-lighting.js';
import {roadPath,resampleRoadPath} from './road-data.js';
import {cityCellStream} from './city-cell-stream.js';
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {seaAt} from './registry.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {foundation,prepareRegionContacts} from './city-structures.js';
import {box,architectureObstacle,structureColor} from './airport-architecture.js';
import {slab} from './city-viaducts.js';

const project=airport=>([x,y])=>airport.project(airport.data.region.origin[0]+x/1e6,airport.data.region.origin[1]+y/1e6);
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
 const joints=new Map(),spans=[];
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
  const deckPoints=[a.x,a.y,a.z];
  for(let i=1;i<points.length;i++){
   const end=points[i],d=distance(a,end);
   if(d<.01)continue;
   const steps=Math.ceil(d/28),start=a;
   for(let j=1;j<=steps;j++){
    const s=station+d*j/steps;
    const b=deck(lerp(start,end,j/steps),s,j===steps&&i===points.length-1?joints.get(String(line[i])):null);
    deckPoints.push(b.x,b.y,b.z);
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
  if(kind==='road')spans.push({road:{id,width,kind:'primary',raised:true,path:roadPath(deckPoints)}});
 }
 const obstacles=parts.map(p=>architectureObstacle(p,{id:p.name,kind:'bridge'}));
 return {blocks,parts,spans,contacts:prepareRegionContacts(airport,[...blocks,...obstacles])};
}

// Surfaces are decals only. The dated water mask and terrain remain authoritative.
function surfaces(airport,rows,parts=[]){
 const point=project(airport),xyz=[],rgb=[],indices=[];
 const vertex=(p,color,lift)=>{
  xyz.push(p.x,ground(airport,p)+lift,p.z);rgb.push(...color);
 };
 for(const part of parts){
  const offset=xyz.length/3;
  for(const v of part.vertices){xyz.push(...v);rgb.push(...structureColor(part.faceMaterials?.[1]||part.material));}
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
 const region=airport.data.region;
 if(!region?.origin||region.layout&&region.layout!==airport.data.semanticHash)throw Error('Regional frame mismatch');
 const decode=async(record,signal)=>{
  const blob=await read(record,region.sha256,signal);
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json();
 };
 const core=await decode(region.core);
 if(!isCurrent())throw new DOMException('Obsolete region','AbortError');
 const {blocks,parts,spans,contacts}=regionSolids(airport,core);
 const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const base=surfaces(airport,core.roads,parts),mesh=new THREE.Mesh(base,material);
 mesh.name='city-region';
 let settledMs=0;
 const cells=region.cells.map(c=>({...c,...airport.project(...c.center)}));
 let wanted=[],disposed=false,loadedBytes=0,errors=0;
 const stream=cityCellStream(isCurrent);
 const profile=airport.scenery.nightLights,point=project(airport);
 const heightAt=(x,z)=>terrainHeight(x,z,airport.id);
 function* sections(rows,local){
  for(const [id,type,width,line] of rows){
   if(type!=='road')continue;
   const kind=local?'residential':width>6?'primary':'tertiary';
   const path=resampleRoadPath(line.map(point).map(p=>[p.x,.21,p.z]),heightAt);
   yield {road:{id,kind,width,path}};
  }
 }
 let main,bridges,lit=false;
 function clearCell(c){
  c.geometry?.dispose();c.geometry=c.rows=null;
  if(c.lamps){
   c.lamps.removeFromParent();c.lamps.geometry.dispose();c.lamps.material.dispose();c.lamps=null;
  }
 }
 function lighting(){
  const options={profile,water:(x,z)=>seaAt(airport,x,z),heightAt};
  if(lit&&!main){
   main=roadLamps(mesh,sections(core.roads,false),options);
   // Deck vertices already include the ramp and the local sea datum.
   bridges=roadLamps(mesh,spans,{profile});
  }
  if(main)main.visible=bridges.visible=lit;
  for(const c of cells){
   if(lit&&c.rows&&!c.lamps)c.lamps=roadLamps(mesh,sections(c.rows,true),{...options,regional:true});
   if(c.lamps){
    c.lamps.visible=lit;
    if(lit)c.lamps.userData.advance(true,true);
   }
  }
 }
 function update(position,night=false){
  if(disposed)return;
  if(lit!==night){lit=night;material.color.setScalar(lit ? .075 : 1);}
  lighting();
  for(const c of cells)c.d=distance(position,c);
  const next=cells.filter(c=>c.d<(wanted.includes(c)?3400:2800)).sort((a,b)=>a.d-b.d).slice(0,10);
  if(next.length===wanted.length&&next.every(c=>wanted.includes(c)))return;
  const started=performance.now();
  wanted=next;
  stream.schedule(async(current,signal)=>{
   for(const c of cells)if(c.geometry&&!next.includes(c))clearCell(c);
   const queue=next.filter(c=>!c.geometry);
   async function worker(){
    while(queue.length&&current()){
     const c=queue.shift();
     try{
      const rows=await decode(c,signal);
      if(current()){c.geometry=surfaces(airport,rows);c.rows=rows;loadedBytes+=c.bytes;}
     }catch(e){if(current()){errors++;console.warn('City detail unavailable',c.path,e);}}
    }
   }
   await Promise.all([worker(),worker(),worker()]);
   if(!current())return;
   const geometry=mergeGeometries([base,...next.map(c=>c.geometry).filter(Boolean)]);
   if(mesh.geometry!==base)mesh.geometry.dispose();
   mesh.geometry=geometry;lighting();settledMs=performance.now()-started;onChange();
  });
 }
 return {mesh,blocks,update,contacts,settled:stream.settled,
  stats:()=>({id:region.sha256,settledMs,buildings:blocks.length,parts:parts.length,coreBytes:region.core.bytes,loadedBytes,
   resident:wanted.filter(c=>c.geometry).length,wanted:wanted.length,errors,gpuBytes:bytes(mesh.geometry)}),
  dispose(){
   disposed=true;stream.dispose();contacts.deactivate();mesh.removeFromParent();material.dispose();
   for(const c of cells)clearCell(c);
   for(const batch of [main,bridges])if(batch){batch.geometry.dispose();batch.material.dispose();}
   if(mesh.geometry!==base)mesh.geometry.dispose();
   base.dispose();
  }};
}
