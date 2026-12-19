import {arrivalGeometry} from '../../game/src/missions/arrival-geometry.js';
import {arrivalApron} from '../../game/src/airports/arrival-apron.js';
import {createPolygonMask} from '../../game/src/airports/polygon-mask.js';
import {runwayStrips} from '../../game/src/terrain/runway-surface.js';
import {aircraftContacts} from '../../game/src/aircraft/contact-anchors.js';
import {aircraftArrival} from '../../game/src/missions/aircraft-ground.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../../game/src/missions/aircraft-selection.js';

export function pavement(airport,handoff){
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
 // LAX's stand 86B lead ends 27 m short of the C6 pushback
 // handoff. The curated apron transfer covers this gap in both directions.
 if(airport.id.split('@')[0]==='lax'){
  const lead=airport.data.osm.features.find(f=>f.id==='way/1096142912');
  strip(handoff,airport.project(...lead.geometry[0]),11.5);
 }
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

export function wheelCheck(surface,model){
 const gear=aircraftContacts(model),wheels=[...gear.main,...gear.nose];
 return (x,z,yaw)=>{
  const c=Math.cos(yaw),s=Math.sin(yaw);
  for(const p of wheels)if(!surface(x+p.x*c-p.z*s,z+p.x*s+p.z*c))return p;
 };
}

// Nominal 5 m/s turn. The lateral grip term in dynamics.js removes
// sideways velocity at 2/s, so body yaw leads the CG track by about
// half a second. Interpolate between chord headings through each bend.
export function* poses(points){
 const segments=[];
 let length=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],p=points[i],dx=p.x-a.x,dz=p.z-a.z,d=Math.hypot(dx,dz);
  const yaw=Math.atan2(dx,-dz);
  segments.push({a,dx,dz,d,yaw,start:length,mid:length+d/2});
  length+=d;
 }
 let k=0;
 for(const [i,s] of segments.entries()){
  const steps=Math.ceil(s.d/3);
  for(let j=0;j<=steps;j++){
   const t=j/steps,at=s.start+t*s.d+2.5;
   while(k+1<segments.length&&segments[k+1].mid<at)k++;
   const a=segments[k],b=segments[k+1]||a;
   const u=Math.max(a.mid,b.start-3),v=Math.min(b.mid,b.start+3);
   const delta=b.yaw-a.yaw;
   const yaw=a===b?a.yaw:a.yaw+Math.atan2(Math.sin(delta),Math.cos(delta))*Math.max(0,Math.min(1,(at-u)/(v-u)));
   yield {i:i+1,x:s.a.x+t*s.dx,z:s.a.z+t*s.dz,yaw};
  }
 }
}

// Validate the exact derived geometry, including the model's gate setback
// and any lateral offsets, before admitting an exit to the runtime pack.
export function clearanceFor(airport,stand,handoff){
 const surface=pavement(airport,handoff);
 const checks=AIRLINE_AIRCRAFT.filter(({model})=>airportSupportsAircraft(airport.id,model,stand.maxSpanM?stand.ref:undefined))
  .map(({model})=>({model,off:wheelCheck(surface,model)}));
 return exit=>{
  const base={airportId:airport.id,stand,exits:[exit]};
  for(const {model,off} of checks){
   const pack=aircraftArrival(base,{model});
   const points=pack.exits[0].points;
   if(!arrivalGeometry(points,airport.runway,pack.stand))return 'invalid geometry';
   for(const {x,z,yaw,i} of poses(points)){
    if(off(x,z,yaw))return model+' wheel '+points[i].name;
   }
  }
 };
}
