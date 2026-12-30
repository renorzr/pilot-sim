import {airportOf,runwayOf} from '../airports/registry.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';
import {pavement} from '../airports/pavement.js';
import {departureOf} from '../missions/ground.js';
import {runwayStrips} from '../terrain/runway-surface.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {cityRay,sweptCityContact} from '../terrain/city-obstacles.js';
import {protectedArea} from './follow-me.js';
import {towClearance} from './tow-clearance.js';
import {tugContact} from './guide-contact.js';
import {offset} from './routes.js';

const surfaces=new WeakMap(),localChecks=new WeakMap();
export function apronChecks(s,spec){
 const airport=airportOf(s),{stop}=s.ground;
 // Only source geometry is shared. Streamed city and traffic queries stay live.
 if(!localChecks.has(airport))localChecks.set(airport,new Map());
 const checks=localChecks.get(airport),key=stop.x+'/'+stop.z;
 if(!checks.has(key))checks.set(key,towClearance(s,stop));
 const clear=checks.get(key);
 if(!surfaces.has(airport)){
  const d=departureOf(airport.id);
  surfaces.set(airport,pavement(airport,d?.handoff,d?.stand));
 }
 const surface=surfaces.get(airport),strips=runwayStrips(airport);
 const gear=aircraftContacts(s),wheels=[...gear.main,...gear.nose];
 const {silhouette,cityEnvelope:envelope}=aircraftDefinition(s).geometry;
 function tug(p){
  if(protectedArea(strips,p)||!clear(p,spec))return false;
  for(const x of [-spec.track/2,spec.track/2])for(const z of [spec.front,spec.rear]){
   const q=offset(p,x,z);
   if(!surface(q.x,q.z)||protectedArea(strips,q))return false;
  }
  const y=terrainHeight(p.x,p.z,s.airportId)+spec.height/2;
  const bar=offset({...p,yaw:p.yaw+(p.hinge??0)},0,-spec.bar);
  return !cityRay({...bar,y},{...offset(p,0,spec.length),y},s.airportId,{horizontal:spec.width/2,vertical:spec.height/2});
 }
 let last;
 function airframe(p){
  for(const [x,,z] of silhouette)if(!clear.point(offset(p,x,z),1))return false;
  for(const z of envelope.longitudinalStations)if(!clear.point(offset(p,0,-z),envelope.longitudinalMargin))return false;
  const pose={...p,airportId:s.airportId,aircraft:s.aircraft,y:s.y??runwayOf(s).ground,pitch:s.pitch??0,roll:s.roll??0};
  if(sweptCityContact(last??pose,pose))return false;
  last=pose;
  return true;
 }
 const stopped={...s,y:s.y??runwayOf(s).ground,pitch:s.pitch??0,roll:s.roll??0};
 function aircraft(p){
  for(const w of wheels){
   const q=offset(p,w.x,w.z);
   if(!surface(q.x,q.z)||protectedArea(strips,q))return false;
  }
  return airframe(p);
 }
 // An uncoupled aircraft can already straddle the pavement edge. During
 // straight taxi back onto it, no additional tyre may leave, and each
 // returning tyre must stay on. Towing always requires every tyre paved.
 function adjustment(bay,distance){
  const paved=new Set();
  let previous=stopped;
  if(!tug(bay))return false;
  const count=Math.ceil(distance/.1);
  for(let i=0;i<=count;i++){
   const p=offset(s,0,-distance*i/count);
   for(const w of wheels){
    const q=offset(p,w.x,w.z);
    if(protectedArea(strips,q))return false;
    if(surface(q.x,q.z))paved.add(w);
    else if(paved.has(w)||gear.nose.includes(w))return false;
   }
   if(!airframe(p)||tugContact(previous,last,bay,bay,spec))return false;
   previous=last;
  }
  return paved.size===wheels.length;
 }
 function approach(path){
  for(let i=path.line.length-1;i>0;i--){
   const p=path.line[i],q=path.line[i-1];
   if(!tug(p))return false;
   // Inside the last three metres the open jaw surrounds the nose tyre.
   if(q.d>=3&&tugContact(stopped,stopped,p,q,spec))return false;
  }
  return true;
 }
 function backing(bay,d){
  const p=offset(bay,0,d),prev=offset(bay,0,d-.5);
  return tug(p)&&!tugContact(stopped,stopped,prev,p,spec);
 }
 return {tug,aircraft,approach,backing,adjustment};
}

// Construct the approach outwards from the exact coupling pose. Keep the
// jaws straight until clear of the tyre. A cubic on the rear axle enforces
// both end headings. The driver backs up along the bay first if necessary.
export function approachLine(dock,bay,backup,spec){
 const line=[],lead=3,rear=spec.rear;
 const a=offset(dock,0,rear+lead),b=offset(bay,0,rear+backup);
 const span=Math.hypot(b.x-a.x,b.z-a.z);
 const c=offset(a,0,span/3),d=offset(b,0,-span/3);
 for(let i=0;i<12;i++)line.push({...offset(dock,0,lead*i/12),d:lead*i/12,steer:0});
 let length=lead,prev=a,front=offset(a,0,-rear-spec.bar);
 const n=Math.ceil(span/.2);
 for(let i=0;i<=n;i++){
  const t=i/n,u=1-t;
  const mix=k=>u**3*a[k]+3*u*u*t*c[k]+3*u*t*t*d[k]+t**3*b[k];
  const delta=k=>3*(u*u*(c[k]-a[k])+2*u*t*(d[k]-c[k])+t*t*(b[k]-d[k]));
  const accel=k=>6*(u*(d[k]-2*c[k]+a[k])+t*(b[k]-2*d[k]+c[k]));
  const dx=delta('x'),dz=delta('z'),speed=Math.hypot(dx,dz);
  const steer=Math.atan(-spec.wheelbase*(dx*accel('z')-dz*accel('x'))/speed**3);
  if(!Number.isFinite(steer)||Math.abs(steer)>Math.min(.85,spec.limit)||speed<span*.45)return null;
  const axle={x:mix('x'),z:mix('z'),yaw:Math.atan2(-dx,dz)};
  // Limit bumper speed as well as axle speed on tight recovery turns.
  const tip=offset(axle,0,-rear-spec.bar);
  length+=Math.max(Math.hypot(axle.x-prev.x,axle.z-prev.z),Math.hypot(tip.x-front.x,tip.z-front.z));
  front=tip;
  line.push({...offset(axle,0,-rear),d:length,steer});
  prev=axle;
 }
 return {line,length};
}
