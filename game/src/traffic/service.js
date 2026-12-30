import {serviceTrack,servicePose} from './service-tracks.js';
import {bodyPoint} from '../sim/body-transform.js';
import {chooseTractor,tractors,noseRadius} from './tractors.js';
import {towClearance} from './tow-clearance.js';
import {arrivalTug} from './arrival-tow.js';
import {vehicleLengths} from '../airports/airport-operations.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';
import {ease,offset,pushPose,pushProfile,recordedPush,towVehicle} from './routes.js';
import networks from '../airports/data/operations-network.json' with {type:'json'};
import {airportBaseId} from '../airports/registry.js';
import {departureOf} from '../missions/ground.js';

const tracks=new WeakMap();
function routeOf(lane){
 if(!lane.route)return null;
 if(!tracks.has(lane))tracks.set(lane,serviceTrack(lane,lane.route));
 return tracks.get(lane);
}
function vehicle(s,lane,kind,state,d,clock,night,track){
 const {side,dock,z}=lane;
 const p=track?servicePose(track,d):{x:side*(dock+d),z,yaw:-side*Math.PI/2};
 const id=s.id+'/'+kind+'/'+z;
 return {...offset(s,p.x,p.z,p.yaw),id,kind,length:vehicleLengths[kind],
  state,work:state==='work',lights:night,beacon:(clock+Math.abs(z)*.13)%1.1<.48};
}

// The aircraft lock and renderer share this quiet window.
export const serviceEnd=.85;
export function servicePhase(s,clock){
 const cycles=(clock+s.phase)/s.period;
 return cycles-Math.floor(cycles);
}
export function serviceFleet(s,clock,night){
 const t=servicePhase(s,clock),wave=Math.floor((clock+s.phase)/s.period);
 // The seeded phase already incorporates airport, stand and flight seed.
 // Only change roads at rest. Keep a vehicle and its payload across waves.
 const team=s.primaryRemote?0:Math.floor(s.phase)%3;
 const jobs=[];
 for(const lane of s.bays){
  let kind=lane.kind;
  if(kind==='bus'&&team===1&&s.bays.length>=4)continue;
  if(kind==='tug'&&team!==2)continue;
  if(kind==='fuel'&&team===2&&s.bays.some(l=>l.kind==='tug'))continue;
  if(kind==='catering'&&team===2)kind='van';
  if(kind==='catering'&&team===1)kind='belt';
  const index=jobs.length;
  const start=index*.014,end=serviceEnd-index*.017;
  const entering=t<.425;
  const alternate=(wave+index+Math.floor(s.phase))%2===0;
  const track=entering===alternate?routeOf(lane):null;
  const distance=track?.length??lane.home-lane.dock;
  const travel=Math.min(.28,.15+distance/360+(entering?0:.025));
  const u=(entering?t-start:end-t)/travel;
  const state=u<=0?'standby':u>=1?'work':entering?'enter':'reverse';
  jobs.push(vehicle(s,lane,kind,state,distance*ease(1-u),clock,night,track));
 }
 return jobs;
}

export function responseFleet(plan,time,night){
 return plan.response.map(({base,lane},i)=>{
  const cycle=lane.kind==='fire'?176:52;
  const t=(time+i*13)%cycle;
  const u=Math.min(1,t/16,Math.max(0,(38-t)/16));
  return vehicle(base,lane,lane.kind,u===0||u===1?'standby':t<16?'enter':'reverse',(lane.home-lane.dock)*ease(1-u),time,night);
 });
}

// The nose team goes first. The loader and last equipment leave room
// for coupling. Short strips need less time but still start independently.
const releases=[
 {start:.45,stop:6.1,speed:4.7},
 {start:1.85,stop:6.85,speed:4.2},
 {start:3.25,stop:7.45,speed:3.5},
];
function withdrawal(lane,dock,index,elapsed){
 const {start,stop,speed}=releases[index];
 let track=routeOf(lane);
 // Trim only the initial straight when a wider tractor is waiting.
 const trim=dock-lane.dock;
 const duration=stop-start;
 // After backing clear of the nose, the equipment tug checks for the
 // approaching push tractor. A van changing gear stops for a little longer.
 const check=lane.kind==='tug'&&lane.home-dock>=10;
 const rampTime=check?.6:.7;
 const pause=check?.32:.42;
 const moving=duration-(track?.shift||check?2*rampTime+pause:rampTime);
 // Budget both ramps before committing to the longer road.
 if(track&&track.length-trim>speed*moving)track=null;
 const distance=(track?.length??lane.home-lane.dock)-trim;
 const t=elapsed-start,total=Math.min(duration,1.2+distance*.65);
 function leg(t,seconds,length){
  const ramp=Math.min(rampTime,seconds/2);
  if(t<=0)return 0;
  if(t>=seconds)return length;
  const travel=t<ramp?t*t/(2*ramp):t>seconds-ramp?
   seconds-ramp-(seconds-t)**2/(2*ramp):t-ramp/2;
  return length*travel/(seconds-ramp);
 }
 let d,state=t<=0?'work':t>=total?'standby':'reverse';
 if(track?.shift||check){
  const shift=check?3:track.shift-trim;
  const change=rampTime+(total-pause-2*rampTime)*shift/distance;
  const resume=change+pause;
  d=leg(t,change,shift)+leg(t-resume,total-resume,distance-shift);
  if(t>=change&&t<total)state=t<resume?'hold':check?'reverse':'exit';
 }else d=leg(t,total,distance);
 return {track,state,d:d+trim};
}

// Freeze the surveyed lane references and the exit chosen for this hitch.
// A cold replay must not test clearance or select another tractor.
export function departureTeam(s){
 const route=departureOf(s),g=s.ground;
 if(!route||!g.tractor||s.historical)return null;
 return structuredClone({route:recordedPush(route,aircraftContacts(s).nose[0].z,tractors[g.tractor]),
  base:departureOf(s.airportId)?.stand,lanes:networks[airportBaseId(s)]?.players[g.stand]});
}
export function playerService(s,night,team){
 const g=s.ground;
 if(!g||g.arrival||s.historical)return [];
 const lanes=team?team.lanes:networks[airportBaseId(s)]?.players[g.stand];
 if(!lanes)return [];
 const stand=team?team.base:departureOf(s.airportId).stand;
 const base={...stand,id:'player/'+g.stand};
 const elapsed=g.stage==='gate'?s.time-g.since:7.5;
 const spec=pushTractor(s);
 const actual=(team?.route??departureOf(s)).stand;
 const setback=(actual.z-stand.z)*Math.cos(stand.yaw)-(actual.x-stand.x)*Math.sin(stand.yaw);
 const nose=setback+aircraftContacts(s).nose[0].z;
 const reach=nose-9-spec.pin-spec.length;
 return lanes.map((lane,i)=>{
  // Protect the waiting tractor before the first van starts reversing.
  // Only trim the working end, keeping the surveyed parking end fixed.
  const shared=lane.z>=reach-1.4&&lane.z<=nose+1.4;
  const dock=shared?Math.max(lane.dock,spec.width/2+.18):lane.dock;
  const {track,state,d}=withdrawal(lane,dock,i,elapsed);
  return vehicle(base,lane,lane.kind,state,d,s.time,night,track);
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
function schedule(s,night,recorded){
 const g=s.ground;
 if(!g||s.historical||!Number.isFinite(g.since)&&!g.standReleased)return null;
 if(g.arrival)return arrivalTug(s,night,recorded?.job);
 const parked=g.standReleased;
 if(!parked&&!['gate','leaving'].includes(g.stage))return null;
 const route=recorded?.team?.route??departureOf(s),profile=pushProfile(route,aircraftContacts(s).nose[0].z< -18);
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
export function playerTug(s,night,recorded){
 const v=schedule(s,night,recorded);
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
