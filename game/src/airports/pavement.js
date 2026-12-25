import {apronTransfer} from './ground-profiles.js';
import {arrivalApron,tugApron} from './arrival-apron.js';
import {createPolygonMask} from './polygon-mask.js';
import {runwayStrips} from '../terrain/runway-surface.js';

export function pavement(airport,handoff,stand={ref:airport.groundProfile?.defaultStand}){
 const grid=new Map(),aprons=[];
 const key=(i,j)=>i*65536+j,cell=x=>Math.floor(x/50);
 function strip(a,b,r){
  const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
  if(!l)return;
  const segment={a,dx,dz,l,r2:r*r};
  for(let i=cell(Math.min(a.x,b.x)-r);i<=cell(Math.max(a.x,b.x)+r);i++)
   for(let j=cell(Math.min(a.z,b.z)-r);j<=cell(Math.max(a.z,b.z)+r);j++){
    const k=key(i,j);
    if(!grid.has(k))grid.set(k,[]);
    grid.get(k).push(segment);
   }
 }
 for(const {a,b,width} of runwayStrips(airport))strip(a,b,width/2);
 for(const f of airport.data.osm.features){
  const type=f.tags?.aeroway;
  if(!['apron','taxiway','taxilane','parking_position'].includes(type))continue;
  const local=ring=>ring.map(p=>airport.project(...p)),ps=local(f.geometry);
  if(type==='apron'){aprons.push({outer:ps,holes:f.holes?.map(local)});continue;}
  for(let i=1;i<ps.length;i++)strip(ps[i-1],ps[i],(Number(f.tags.width)||23)/2);
 }
 const transfer=apronTransfer(airport,stand,handoff);
 if(transfer)strip(...transfer.points,transfer.width/2);
 const tug=tugApron(airport);
 if(tug)strip(...tug.points,tug.width/2);
 const inbound=arrivalApron(airport);
 if(inbound)for(let i=1;i<inbound.points.length;i++)strip(inbound.points[i-1],inbound.points[i],inbound.width/2);
 const apron=createPolygonMask(aprons);
 return (x,z)=>{
  const near=grid.get(key(cell(x),cell(z)));
  if(near)for(const {a,dx,dz,l,r2} of near){
   const u=x-a.x,v=z-a.z,t=Math.max(0,Math.min(1,(u*dx+v*dz)/l));
   if((u-t*dx)**2+(v-t*dz)**2<=r2)return true;
  }
  return apron(x,z);
 };
}
