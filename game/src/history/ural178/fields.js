import {containsStrip} from './region.js';
import {edges,intersections} from './floodplain.js';

// Chart metres. Earlier plots own shared margins. Index the exclusions
// too: a near tile can query the same handful of edges thousands of times.
export function fieldIndex(data,solids,waterAt,plain){
 const {fields,field,embankment,runways:[runway]}=data;
 const cells=new Map(),margins=new Map(),empty=[],bin=x=>Math.floor(x/100),key=(i,j)=>i*10000+j;
 function add(item,x,s,u,v){
  item.lines.forEach(margin);
  for(let i=bin(x);i<=bin(u);i++)for(let j=bin(s);j<=bin(v);j++){
   const k=key(i,j);
   if(!cells.has(k))cells.set(k,[]);
   cells.get(k).push(item);
  }
 }
 function strip(id,path){
  const [a,b,c,d,w]=path,L=Math.hypot(c-a,d-b),dx=(d-b)*w/(2*L),ds=(a-c)*w/(2*L);
  const lines=edges([[a-dx,b-ds],[a+dx,b+ds],[c+dx,d+ds],[c-dx,d-ds]]);
  add({id,lines,paths:[path]},Math.min(a,c)-w,Math.min(b,d)-w,Math.max(a,c)+w,Math.max(b,d)+w);
 }
 strip('concrete',[0,0,0,runway.lengthM,runway.widthM]);
 for(const path of data.pavements)strip('concrete',path);
 for(const path of data.roads)strip('road',path);
 const {station,span,width}=embankment;
 strip('road',[span[0],station,span[1],station,width]);
 const [west,east]=field.ditchEnds;
 strip('ditch',[west,field.ditchStation,east,field.ditchStation,field.ditchWidth]);
 for(const {cx,cz,width,depth} of solids)
  strip('land',[cx,-cz-depth/2,cx,-cz+depth/2,width]);
 const plots=fields.plots.map(({id,crop,angle,ring},index)=>{
  const xs=ring.map(p=>p[0]),ss=ring.map(p=>p[1]);
  const bounds=[Math.min(...xs),Math.min(...ss),Math.max(...xs),Math.max(...ss)];
  const [spacing,step,low,high]=fields.crops[crop],rad=angle*Math.PI/180;
  const plot={id,index,crop,spacing,step,low,high,angle,cos:Math.cos(rad),sin:Math.sin(rad),bounds};
  add({plot,lines:edges(ring)},...bounds);
  return plot;
 });
 // Index every segment with a halo for the largest row bundle. A
 // conservative inscribed radius prevents even diagonal road crossings.
 function margin([[a,b],[c,d]]){
  const dx=c-a,ds=d-b,l=dx*dx+ds*ds;
  if(!l)return;
  const edge={a,b,dx,ds,l};
  for(let i=bin(Math.min(a,c)-16);i<=bin(Math.max(a,c)+16);i++)
   for(let j=bin(Math.min(b,d)-16);j<=bin(Math.max(b,d)+16);j++){
    const k=key(i,j);
    if(!margins.has(k))margins.set(k,[]);
    margins.get(k).push(edge);
   }
 }
 edges([...plain.banks.map(p=>p[0]),...plain.banks.slice().reverse().map(p=>p[1])]).forEach(margin);
 function clearance(x,z,radius){
  let best=radius*radius;
  for(const {a,b,dx,ds,l} of margins.get(key(bin(x),bin(-z)))??empty){
   const u=x-a,v=-z-b,t=Math.max(0,Math.min(1,(u*dx+v*ds)/l));
   best=Math.min(best,(u-t*dx)**2+(v-t*ds)**2);
  }
  return Math.sqrt(best);
 }
 function at(x,z){
  if(waterAt(x,z))return 'water';
  const s=-z,list=cells.get(key(bin(x),bin(s)))??empty;
  for(const item of list){
   if(item.paths){
    if(containsStrip(item.paths,x,s))return item.id;
    continue;
   }
   let inside=false;
   for(const [[a,b],[c,d]] of item.lines){
    if((b>s)!==(d>s)&&x<a+(c-a)*(s-b)/(d-b))inside=!inside;
    if(x>=Math.min(a,c)&&x<=Math.max(a,c)&&s>=Math.min(b,d)&&s<=Math.max(b,d)&&
     (x-a)*(d-b)===(s-b)*(c-a))return item.plot;
   }
   if(inside)return item.plot;
  }
  return 'land';
 }
 function cuts(a,b){
  const seen=new Set(),result=[];
  for(let i=bin(Math.min(a.x,b.x));i<=bin(Math.max(a.x,b.x));i++)
   for(let j=bin(-Math.max(a.z,b.z));j<=bin(-Math.min(a.z,b.z));j++)
    for(const item of cells.get(key(i,j))??empty){
     if(seen.has(item))continue;
     seen.add(item);
     result.push(...intersections(item.lines,a,b));
    }
  return result;
 }
 return {plots,at,cuts,clearance};
}
