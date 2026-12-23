import {bodyPoint} from '../sim/body-transform.js';
import {chooseTractor,tractors,noseRadius} from './tractors.js';
import {towClearance} from './tow-clearance.js';
import {arrivalTug} from './arrival-tow.js';
import {vehicleLengths} from '../airports/airport-operations.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';
import {ease,offset,pushPose,pushProfile,towVehicle} from './routes.js';
import networks from '../airports/data/operations-network.json' with {type:'json'};
import {airportBaseId} from '../airports/registry.js';
import {departureOf} from '../missions/ground.js';

function vehicle(s,lane,kind,state,u,clock,night){
 const {side,dock,home,z}=lane;
 const x=side*(home+(dock-home)*u*u*(3-2*u));
 const id=s.id+'/'+kind+'/'+z;
 return {...offset(s,x,z,-side*Math.PI/2),id,kind,length:vehicleLengths[kind],
  state,work:state==='work',lights:night,beacon:(clock+Math.abs(z)*.13)%1.1<.48};
}

// One complete resource per bay, including its outbound path and depot.
// No train turns or shares a berth. Adjacent waves meet only at the depot.
export function servicePhase(s,clock){
 const cycles=(clock+s.phase)/s.period;
 return cycles-Math.floor(cycles);
}
export function serviceFleet(s,clock,night){
 const t=servicePhase(s,clock);
 // Assign equipment once per seeded stand. Changing the payload every
 // cycle would replace a visible vehicle in an open parking bay.
 const team=s.primaryRemote?0:Math.floor(s.phase)%3;
 const jobs=[];
 for(const lane of s.bays){
  let kind=lane.kind;
  if(kind==='bus'&&team===1&&s.bays.length>=4)continue;
  if(kind==='tug'&&team!==2)continue;
  if(kind==='fuel'&&team===2&&s.bays.some(l=>l.kind==='tug'))continue;
  if(kind==='catering'&&team===2)kind='van';
  if(kind==='catering'&&team===1)kind='belt';
  // Stagger arrival, complete every reverse before the push window.
  const start=Math.max(0,jobs.length-1)*.018,end=.85-start;
  const travel=.26;
  const u=Math.max(0,Math.min(1,(t-start)/travel,(end-t)/travel));
  const state=u===0?'standby':u===1?'work':t<.425?'enter':'reverse';
  jobs.push(vehicle(s,lane,kind,state,u,clock,night));
 }
 return jobs;
}

export function responseFleet(plan,time,night){
 return plan.response.map(({base,lane},i)=>{
  const cycle=lane.kind==='fire'?176:52;
  const t=(time+i*13)%cycle;
  const u=Math.min(1,t/16,Math.max(0,(38-t)/16));
  return vehicle(base,lane,lane.kind,u===0||u===1?'standby':t<16?'enter':'reverse',u,time,night);
 });
}

// Before-ground physics can start push at eight seconds even with the intro
// skipped. Dispatch against that lower bound, never against radio duration.
export function playerService(s,night){
 const g=s.ground;
 if(!g||g.arrival||s.historical)return [];
 const lanes=networks[airportBaseId(s)]?.players[g.stand];
 if(!lanes)return [];
 const stand=departureOf(s.airportId).stand;
 const base={...stand,id:'player/'+g.stand};
 const elapsed=g.stage==='gate'?s.time-g.since:7.5;
 const spec=pushTractor(s);
 const actual=departureOf(s).stand;
 const setback=(actual.z-stand.z)*Math.cos(stand.yaw)-(actual.x-stand.x)*Math.sin(stand.yaw);
 const nose=setback+aircraftContacts(s).nose[0].z;
 const reach=nose-9-spec.pin-spec.length;
 return lanes.map((lane,i)=>{
  const start=1.6+i*.55;
  const u=Math.max(0,Math.min(1,(7.5-elapsed)/(7.5-start)));
  // Protect the waiting tractor before the first van starts reversing.
  // Only trim the working end, keeping the surveyed parking end fixed.
  const shared=lane.z>=reach-1.4&&lane.z<=nose+1.4;
  const dock=shared?Math.max(lane.dock,spec.width/2+.18):lane.dock;
  return vehicle(base,{...lane,dock},lane.kind,u===1?'work':u?'reverse':'standby',u,s.time,night);
 });
}

export function crewClear(s){
 return playerService(s,false).every(job=>job.state==='standby');
}
export function playerPush(s){
 return pushProfile(departureOf(s),aircraftContacts(s).nose[0].z< -18);
}
const choices=new WeakMap();
export function pushTractor(s){
 if(s.ground?.tractor)return tractors[s.ground.tractor];
 const route=departureOf(s),model=s.aircraft?.model??'a320';
 let byModel=choices.get(route);
 if(!byModel)choices.set(route,byModel=new Map());
 if(byModel.has(model))return byModel.get(model);
 const nose=aircraftContacts(s).nose[0].z,profile=playerPush(s),clear=towClearance(s,route.stand);
 const spec=chooseTractor(model,'push',v=>{
  for(let t=-2;t<profile.end+.2;t+=.2){
   const p=pushPose(route,t,nose< -18);
   const body=towVehicle(p,nose,profile.gap(t),t,false,'',route,t,v,noseRadius(model));
   if(!clear(t<0?offset(body,0,-4.5*t):body,v))return false;
  }
  return true;
 },s.airportId+'/'+route.stand.ref);
 byModel.set(model,spec);
 return spec;
}
function schedule(s,night){
 const g=s.ground;
 if(!g||s.historical||!Number.isFinite(g.since)&&!g.standReleased)return null;
 if(g.arrival)return arrivalTug(s,night);
 const parked=g.standReleased;
 if(!parked&&!['gate','leaving'].includes(g.stage))return null;
 const route=departureOf(s),profile=playerPush(s);
 const elapsed=parked?profile.end:g.stage==='gate'?0:s.time-g.since;
 const gate=g.stage==='gate',clock=s.time-g.since;
 const engagement=gate?ease((clock-7)/1):ease((profile.detach-elapsed)/.9);
 const tug=towVehicle(parked?route.handoff:s,aircraftContacts(s).nose[0].z,
  profile.gap(elapsed),s.time,night,'player/tow',route,elapsed,pushTractor(s),noseRadius(s.aircraft?.model),engagement);
 // The stand lead is clear ahead of the hitch. Finish docking before
 // even the earliest release, including when the preview is skipped.
 if(g.stage==='gate'){
  const u=ease((clock-3.5)/3.5);
  Object.assign(tug,offset(tug,0,9*(1-u)));
  tug.travel=9*(1-u);
  tug.state=u===0?'standby':u<1?'enter':'work';
 }
 if(parked){tug.state='standby';tug.steer=0;}
 return tug;
}

// Match the loaded tyre in the player's attitude frame, including strut
// compression and ground slope. Once clear, follow the apron independently.
export function playerTug(s,night){
 const v=schedule(s,night);
 if(!v||s.ground.standReleased||!Number.isFinite(s.pitch))return v;
 const {y,z}=aircraftContacts(s).nose[0];
 const centre=bodyPoint(s,{x:0,y:y+v.r+(s.runwayContact?.compression?.NoseGear??0)+v.lift,z});
 const anchor=offset(s,0,z);
 const separation=Math.hypot(v.x-anchor.x,v.z-anchor.z);
 if(separation<5){
  const blend=ease(5-separation);
  v.x+=(centre.x-anchor.x)*blend;
  v.z+=(centre.z-anchor.z)*blend;
  v.deck=centre.y-v.r-v.lift;
 }
 return v;
}
