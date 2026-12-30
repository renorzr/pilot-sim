import {tractors,apronGear} from '../src/traffic/tractors.js';
import {footprintEntry} from '../src/airports/dense-city-data.js';
import {cityRay} from '../src/terrain/city-obstacles.js';
import {terrainHeight} from '../src/terrain/heightfield.js';
import inventory from '../src/airports/data/airport-operations.json' with {type:'json'};
import {sceneryFrame} from '../src/regions/scenery-frame.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {runwayFootprints} from '../src/airports/ground-footprints.js';
import {AIRPORTS,airportOf,airportRunwayId,runwayOptions} from '../src/airports/registry.js';
import {createFlight,advanceFlight,restoreCheckpoint,skipPushback} from '../src/flight.js';
import {activeView} from '../src/views/airport-presentation.js';
import {createViewState} from '../src/views/view-state.js';
import {departureOf,departureProgress,skipTaxi} from '../src/missions/ground.js';
import {aircraftContacts} from '../src/aircraft/contact-anchors.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../src/missions/aircraft-selection.js';
import {operationsPlan} from '../src/airports/airport-operations.js';
import {guideEligible,guidePose,guideTrack,protectedArea} from '../src/traffic/follow-me.js';
import {runwayStrips} from '../src/terrain/runway-surface.js';
import {advanceTraffic,playerRoutes} from '../src/traffic/dispatch.js';
import {advanceAtRate} from '../src/sim/time-acceleration.js';
import {playerPush,playerService,playerTug} from '../src/traffic/service.js';
import {pushProfile,pushPose,taxiPose,towVehicle,offset} from '../src/traffic/routes.js';
import {pavement} from '../../ops/lib/arrival-clearance.mjs';

function advanceUntil(s,condition){
 for(let i=0;i<3000&&!condition();i++)advanceFlight(s,{},.02);
 assert(condition(),s.ground.stage);
}
function checkHandoff(s){
  const d=departureOf(s);
  assert(!skipPushback(s));
  advanceUntil(s,()=>s.ground.stage==='leaving');
  const cases=[];
  // The first taxi dispatch tick can move the live van after saving
  // the handoff. Compare the checkpoint with the original staging pose.
  const staged=structuredClone(s.traffic.guide);
  assert(staged&&staged.state==='hold');
  const {stop,detach,end}=playerPush(s);
  const fast=structuredClone(s);
  advanceAtRate(fast,{},.5,2);
  const normal=structuredClone(s);
  advanceAtRate(normal,{},1,1);
  assert.equal(normal.time,fast.time);
  assert.equal(normal.x,fast.x);
  assert.equal(normal.z,fast.z);
  assert.equal(normal.yaw,fast.yaw);
  for(const elapsed of [0,stop*.8,stop-.5,detach+2]){
   advanceUntil(s,()=>s.time-s.ground.since>=elapsed);
   assert(!skipTaxi(s));
   assert(playerTug(s,true).lights&&!playerTug(s,false).lights);
   const copy=structuredClone(s);
   assert(skipPushback(copy));
   assert.equal(copy.ground.stage,'leaving');
   assert(!copy.ground.standReleased);
   const from=Math.max(stop-1,s.time-s.ground.since);
   assert(Math.abs(copy.time-copy.ground.since-from)<1e-6);
   const save=copy.checkpoint;
   assert(!skipPushback(copy)&&copy.checkpoint===save);
   advanceUntil(copy,()=>copy.ground.stage==='taxi');
   assert(Math.abs(copy.ground.since-s.time-(end-from))<.021);
   cases.push(copy);
  }
  advanceUntil(s,()=>s.ground.stage==='taxi');
  for(const state of [...cases,s]){
   const c=restoreCheckpoint(state);
   assert.equal(c.x,d.handoff.x);assert.equal(c.z,d.handoff.z);assert.equal(c.yaw,d.handoff.yaw);
   assert.equal(c.airData.groundSpeed,0);assert.equal(c.throttle,0);
   assert(c.ground.standReleased&&!c.ground.skipped&&!c.ground.entryCleared&&!c.result);
   assert.equal(c.ground.distance,0);assert.equal(c.ground.routeIndex,1);
   const [reserved]=playerRoutes(c);
   assert.equal(reserved[0],d.taxiPoints[0]);
   assert.equal(reserved[1],d.taxiPoints[1]);
   assert.equal(c.phase,'taxi');assert.equal(c.checkpointLabel,s.checkpointLabel);
   assert.equal(c.traffic.guide.d,staged.d);
   const parked=playerTug(c,true);
   assert.equal(parked.state,'standby');
   assert.equal(parked.id,'player/tow');
   assert.equal(parked.x,playerTug(s,true).x);
   assert.equal(parked.z,playerTug(s,true).z);
   assert(c.radio.fired.preparation&&c.radio.fired.taxi&&!c.radio.fired.lineup);
   assert.deepEqual(c.radio.history.map(l=>[l.event,l.role]),s.checkpoint.radio.history.map(l=>[l.event,l.role]));
   assert.equal(c.radio.pending.filter(l=>l.event==='taxi').length,s.checkpoint.radio.pending.filter(l=>l.event==='taxi').length);
   assert(skipTaxi(c));
   advanceUntil(c,()=>c.ground.stage==='holding');
   assert(c.ground.heldShort&&!c.ground.entryCleared);
   assert.equal(c.x,d.hold.x);assert.equal(c.z,d.hold.z);
  }
}

// Isolate the common release tick. The full and skipped trajectories are
// exercised below, including the intermediate tug poses and checkpoints.
for(const base of AIRPORTS)test(base.id+' escort pickup across runway and airframe combinations',t=>{
 const beyond=[];
 let count=0;
 for(const {id} of runwayOptions(base)){
  const airportId=airportRunwayId(base,id);
  if(!departureOf(airportId))continue;
  for(const {model} of AIRLINE_AIRCRAFT){
   if(!airportSupportsAircraft(airportId,model))continue;
   const s=createFlight('takeoff',{airportId,aircraft:{model},operationsSeed:12,timeOfDay:'night'});
   if(!guideEligible(s))continue;
   const label=airportId+' '+model;
   s.time=.1;
   advanceTraffic(s,.1);
   const profile=playerPush(s);
   Object.assign(s.ground,{stage:'leaving',since:s.time});
   while(!s.traffic.guide&&s.time-s.ground.since<profile.stop)advanceFlight(s,{},.05);
   const car=s.traffic.guide,assigned=s.time-s.ground.since;
   assert(car&&car.state==='hold',label);
   const track=guideTrack(s),leg=track.legs[0],p=guidePose(track,leg,car.d);
   const d=departureOf(s),strips=runwayStrips(airportOf(s));
   const surface=pavement(airportOf(s),d.handoff,d.stand);
   const start=departureProgress({...s,...d.handoff}).d,gap=Math.round(car.d-start);
   assert(gap>=40&&gap<=80&&car.d<leg.turn,label);
   for(const x of [-1.5,0,1.5])for(const z of [-2.8,0,2.8]){
    const q=offset(p,x,z);
    assert(!protectedArea(strips,q)&&surface(q.x,q.z),label);
   }
   const nose=aircraftContacts(s).nose[0].z,spec=tractors[s.ground.tractor];
   const envelope=Math.max(...aircraftDefinition(s).geometry.silhouette.map(([x,,z])=>Math.hypot(x,z)))+5;
   const blocked=new Set();
   for(let time=Math.floor(assigned*4)/4;time<profile.end+.25;time+=.25){
    const plane=pushPose(d,time,nose< -18);
    const tug=towVehicle(plane,nose,profile.gap(time),time,false,'',d,time,spec);
    const q=offset(tug,0,(spec.length-spec.bar)/2);
    assert(Math.hypot(p.x-plane.x,p.z-plane.z)>envelope,label+' airframe');
    assert(Math.hypot(p.x-q.x,p.z-q.z)>5+Math.hypot(spec.length+spec.bar,spec.width)/2,label+' tractor');
    if(gap>60)for(let u=40;u<gap;u++){
     const slot=guidePose(track,leg,start+u);
     if(Math.hypot(slot.x-plane.x,slot.z-plane.z)<=envelope)blocked.add(u);
    }
   }
   if(gap>60){
    assert.equal(blocked.size,gap-40,label+' must use the nearest safe metre');
    beyond.push(label+' '+gap+' m');
   }
   Object.assign(s.ground,{stage:'leaving',since:s.time-profile.end});
   advanceFlight(s,{},.02);
   assert(s.ground.standReleased&&s.traffic.guide===car&&car.speed===0,label);
   assert(Math.abs(car.d-departureProgress(s).d-gap)<1e-6,label);
   assert.equal(s.checkpoint.traffic.guide.d,car.d,label);
   count++;
  }
 }
 t.diagnostic(count+' pickups. Airframe sweep beyond 60 m: '+(beyond.join(', ')||'none'));
});

// The tight turn at 86B brings the A380 wing closest to the next stand.
test('lax 6R A380 handoff at the tight turn',()=>{
 const s=createFlight(null,{levelId:'lax-takeoff',runwayId:'6R',aircraft:{model:'a380'},operationsSeed:11,timeOfDay:'night'});
 assert.equal(s.airportId,'lax@6R');
 assert.equal(s.aircraft.model,'a380');
 checkHandoff(s);
});

for(const a of AIRPORTS){
 test(a.id+' pushback handoff and independent skips',()=>{
  checkHandoff(createFlight('takeoff',{airportId:a.id,operationsSeed:11,timeOfDay:'night'}));
 });
 test(a.id+' push and apron taxi wheel sweeps',()=>{
  function check(p,gear,paved,label){
   for(const {x,z} of gear){
    const w=offset(p,x,z);
    assert(paved(w.x,w.z),label);
   }
  }
  for(const runway of runwayOptions(a)){
   const airportId=airportRunwayId(a,runway.id),base=departureOf(airportId);
   if(!base)continue;
   const variant=airportOf(airportId),surface=pavement(variant,base.handoff,base.stand);
   for(const {model} of AIRLINE_AIRCRAFT){
    if(!airportSupportsAircraft(airportId,model))continue;
    const s={airportId,aircraft:{model}},d=departureOf(s),{nose,main}=aircraftContacts(s);
    const {stop}=pushProfile(d,nose[0].z< -18);
    for(let i=0;i<=Math.ceil(stop*50);i++){
     const p=pushPose(d,i/50,nose[0].z< -18);
     check(p,[...nose,...main],surface,airportId+' '+model+' '+i);
    }
   }
  }
  const paved=pavement(a),runways=runwayFootprints(a);
  const st=operationsPlan(a,11).stands.find(v=>v.inbound);
  for(const track of [st.inbound,st.outbound]){
   assert(track.length>100);
   for(let i=0;i<=Math.ceil(track.length);i++){
    const p=taxiPose(track,Math.min(i,track.length),track===st.inbound);
    for(const [length,type] of [[37.6,'a320'],[39.5,'b738']])check(p,[{x:0,z:apronGear[type].z},{x:-3,z:2.3*length/38},{x:3,z:2.3*length/38}],paved,'AI '+i);
    for(const ring of runways)assert(outsideStrip(p,ring,107),a.id+' runway buffer '+i);
   }
  }
 });
}

// Project into the actual strip rectangle, including threshold extensions.
function outsideStrip(p,[origin,end,,edge],margin){
 function gap(b){
  const x=b.x-origin.x,z=b.z-origin.z,length=Math.hypot(x,z);
  const d=((p.x-origin.x)*x+(p.z-origin.z)*z)/length;
  return Math.max(-d,d-length,0);
 }
 return Math.hypot(gap(end),gap(edge))>=margin;
}

// Sweep the full bumper-to-bumper segment with half-width padding.
function towClearance(airport,stand){
 const buildings=[];
 for(const f of airport.data.osm.features){
  if(!f.tags.building||f.tags.building==='no'||f.geometry.length<3)continue;
  const points=f.geometry.map(q=>airport.project(...q));
  const xs=points.map(p=>p.x),zs=points.map(p=>p.z);
  const left=Math.min(...xs)-6,right=Math.max(...xs)+6,top=Math.min(...zs)-6,bottom=Math.max(...zs)+6;
  if(left>stand.x+320||right<stand.x-320||top>stand.z+320||bottom<stand.z-320)continue;
  buildings.push({left,right,top,bottom,id:f.id,rings:[points.flatMap(p=>[p.x,p.z])]});
 }
 return (tug,label)=>{
  const end=offset(tug,0,tug.length);
  for(const b of buildings){
   if(tug.x<b.left||tug.x>b.right||tug.z<b.top||tug.z>b.bottom)continue;
   assert.equal(footprintEntry(tug,end,b.rings,0,1,tug.width/2),null,label+' building '+b.id);
  }
  const y=terrainHeight(tug.x,tug.z,airport.id)+1;
  const hit=cityRay({...tug,y},{...end,y},airport.id,{horizontal:tug.width/2,vertical:1});
  assert(!hit,label+' structure '+hit?.obstacle.id);
 };
}

for(const a of AIRPORTS)test(a.id+' tug, wings and queue clear neighbouring stands',()=>{
 const stands=inventory[a.id].stands;
 const clear=(p,r,nearby)=>nearby.every(q=>Math.hypot(q.x-p.x,q.z-p.z)>q.radius+r);
 for(const runway of runwayOptions(a)){
  const airportId=airportRunwayId(a,runway.id),base=departureOf(airportId);
  if(!base)continue;
  const frame=sceneryFrame(a,airportOf(airportId));
  const checkTow=towClearance(airportOf(airportId),base.stand);
  const nearby=stands.map(frame.point).filter(p=>Math.hypot(p.x-base.stand.x,p.z-base.stand.z)<320);
  for(const {model} of AIRLINE_AIRCRAFT){
   if(!airportSupportsAircraft(airportId,model))continue;
   const s={airportId,aircraft:{model}},d=departureOf(s);
   const nose=aircraftContacts(s).nose[0].z;
   const silhouette=aircraftDefinition(s).geometry.silhouette;
   let previous;
   const {detach,end}=playerPush(s);
   const ground={stage:'leaving',since:0,stand:d.stand.ref};
   const crew=playerService({...s,ground,time:0},true);
   assert(crew.length);
   let gap=Infinity;
   for(let i=0;i<=80;i++){
    const time=i/10;
    const tug=playerTug({...s,...d.stand,ground:{...ground,stage:'gate'},time},true);
    const hitch=offset(d.stand,0,nose);
    const pin=offset({...tug,yaw:tug.yaw+tug.hinge},0,-tractors[tug.tractor].pin);
    const next=Math.hypot(pin.x-hitch.x,pin.z-hitch.z);
    assert(next<=gap+1e-7&&(!i||gap-next<.4));
    if(!i)assert(next>8&&tug.state==='standby');
    gap=next;
    checkTow(tug,airportId+' approach '+model);
    assert(clear(offset(tug,0,tug.length/2),Math.hypot(tug.length,tug.width)/2,nearby));
   }
   assert(gap<1e-7);
   const count=Math.ceil(end*50);
   for(let i=0;i<=count;i++){
    const time=Math.min(end,i/50);
    const p=pushPose(d,time,nose< -18);
    const tug=playerTug({...s,...p,time,ground},true);
    const label=airportId+' '+model+' '+i;
    checkTow(tug,label);
    const hitch=offset(p,0,nose);
    const spec=tractors[tug.tractor],pin=offset({...tug,yaw:tug.yaw+tug.hinge},0,-spec.pin);
    const gap=Math.hypot(pin.x-hitch.x,pin.z-hitch.z);
    if(time<=detach)assert(gap<1e-7,label);
    if(i===count){
     for(const z of [0,tug.length/2,tug.length]){
      const q=offset(tug,0,z);
      for(let j=1;j<d.taxiPoints.length;j++){
       const a=d.taxiPoints[j-1],b=d.taxiPoints[j];
       const angle=Math.atan2(b.z-a.z,b.x-a.x);
       const x=q.x-a.x,z=q.z-a.z;
       const t=Math.max(0,Math.min(Math.hypot(b.x-a.x,b.z-a.z),x*Math.cos(angle)+z*Math.sin(angle)));
       const clearance=Math.hypot(x-t*Math.cos(angle),z-t*Math.sin(angle));
       assert(clearance>(nose< -18?42:20),label+' parked '+clearance);
      }
     }
    }
    for(const v of crew){
     const x=tug.x-v.x,z=tug.z-v.z;
     const along=z*Math.cos(v.yaw)-x*Math.sin(v.yaw);
     const q=offset(v,0,Math.min(v.length,Math.max(0,along)));
     assert(Math.hypot(q.x-tug.x,q.z-tug.z)>6,label+' '+v.id);
    }
    assert(Math.abs(tug.steer)<spec.limit,label+" steering "+tug.steer);
    if(previous){
     const a=offset(previous,0,spec.rear),b=offset(tug,0,spec.rear);
     const mid=(previous.yaw+tug.yaw)/2;
     assert(Math.abs((b.x-a.x)*Math.cos(mid)+(b.z-a.z)*Math.sin(mid))<.0005,label);
    }
    previous=tug;
    assert(clear(offset(tug,0,tug.length/2),Math.hypot(tug.length,tug.width)/2,nearby),airportId+' tug '+model+' '+i);
    for(const [x,,z] of silhouette)assert(clear(offset(p,x,z),1,nearby),airportId+' wing '+model+' '+i);
   }
  }
 }
 const active=operationsPlan(a,11).stands.find(v=>v.outbound);
 const queued=taxiPose(active.outbound,active.outbound.length);
 for(const track of [active.inbound,active.outbound]){
  for(let d=0;d<=track.length;d++){
   const p=taxiPose(track,d);
   assert(clear(p,23,stands),a.id+' AI clearance '+d);
   if(track===active.inbound)assert(Math.hypot(queued.x-p.x,queued.z-p.z)>48);
  }
 }
});

import {FlightRecording} from '../src/replay/flight-recording.js';
import {saveCheckpoint} from '../src/flight.js';
for(const model of [...AIRLINE_AIRCRAFT.map(a=>a.model),'a330-203'])test('push coupling '+model,()=>{
 const s=createFlight('takeoff',{airportId:'daxing',aircraft:{model},operationsSeed:11});
 advanceUntil(s,()=>s.ground.stage==='leaving');
 const {stop}=playerPush(s);
 advanceUntil(s,()=>s.time-s.ground.since>=stop-3);
 const v=playerTug(s,true),spec=tractors[v.tractor];
 assert.equal(v.tractor,['a380','b747-400'].includes(model)?'tpx500-v1':model.startsWith('a330')?'tpx200-v1':'tmx150-v1');
 assert.equal(v.lift,spec.lift);
 assert.equal(s.ground.coupling.lift,v.lift);
 saveCheckpoint(s,'push');
 const r=restoreCheckpoint(s),recording=new FlightRecording();
 recording.observe(s);
 for(const copy of [r,recording.sample(0,s.time)]){
  const q=playerTug(copy,true);
  assert.equal(q.tractor,v.tractor);
  assert.equal(q.lift,v.lift);
  assert(Math.hypot(q.x-v.x,q.z-v.z)<.0001);
  assert(Math.abs(q.hinge-v.hinge)<.0001);
 }
 assert(skipPushback(r));
 for(const copy of [s,r]){
  const view=createViewState();
  assert.equal(activeView(copy,view).mode,'exterior');
  advanceUntil(copy,()=>copy.ground.stage==='taxi');
  assert.equal(activeView(copy,view).mode,'cockpit');
  assert(!copy.ground.coupling&&copy.ground.standReleased);
  assert.equal(playerTug(copy,false).lift,0);
 }
 assert.equal(s.x,r.x);assert.equal(s.z,r.z);assert.equal(s.yaw,r.yaw);
});
