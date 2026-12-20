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
import {departureOf,skipTaxi} from '../src/missions/ground.js';
import {aircraftContacts} from '../src/aircraft/contact-anchors.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../src/missions/aircraft-selection.js';
import {operationsPlan} from '../src/airports/airport-operations.js';
import {playerRoutes} from '../src/traffic/dispatch.js';
import {playerTug} from '../src/traffic/service.js';
import {pushPose,taxiPose,offset} from '../src/traffic/routes.js';
import {pavement} from '../../ops/lib/arrival-clearance.mjs';

function advanceUntil(s,condition){
 for(let i=0;i<3000&&!condition();i++)advanceFlight(s,{},.02);
 assert(condition(),s.ground.stage);
}
function checkHandoff(s,turnTime=7){
  const d=departureOf(s);
  assert(!skipPushback(s));
  advanceUntil(s,()=>s.ground.stage==='leaving');
  const cases=[];
  for(const elapsed of [0,turnTime,10.8]){
   advanceUntil(s,()=>s.time-s.ground.since>=elapsed);
   assert(!skipTaxi(s));
   assert(playerTug(s,true).lights&&!playerTug(s,false).lights);
   const copy=structuredClone(s);
   assert(skipPushback(copy));
   const save=copy.checkpoint;
   assert(!skipPushback(copy)&&copy.checkpoint===save);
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
   assert.equal(playerTug(c,true),null);
   assert(c.radio.fired.preparation&&c.radio.fired.taxi&&!c.radio.fired.lineup);
   assert.deepEqual(c.radio.history.map(l=>[l.event,l.role]),s.checkpoint.radio.history.map(l=>[l.event,l.role]));
   assert.equal(c.radio.pending.filter(l=>l.event==='taxi').length,s.checkpoint.radio.pending.filter(l=>l.event==='taxi').length);
   assert(skipTaxi(c));
   advanceUntil(c,()=>c.ground.stage==='holding');
   assert(c.ground.heldShort&&!c.ground.entryCleared);
   assert.equal(c.x,d.hold.x);assert.equal(c.z,d.hold.z);
  }
}

// The tight turn at 86B brings the A380 wing closest to the next stand.
test('lax 6R A380 handoff at the tight turn',()=>{
 const s=createFlight(null,{levelId:'lax-takeoff',runwayId:'6R',aircraft:{model:'a380'},operationsSeed:11,timeOfDay:'night'});
 assert.equal(s.airportId,'lax@6R');
 assert.equal(s.aircraft.model,'a380');
 checkHandoff(s,7.72);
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
    for(let i=0;i<=900;i++){
     const p=pushPose(d,i/100,nose[0].z< -18);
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
    for(const length of [37.6,39.5])check(p,[{x:0,z:-13*length/38},{x:-3,z:2.3*length/38},{x:3,z:2.3*length/38}],paved,'AI '+i);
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
   assert.equal(footprintEntry(tug,end,b.rings,0,1,1.2),null,label+' building '+b.id);
  }
  const y=terrainHeight(tug.x,tug.z,airport.id)+1;
  const hit=cityRay({...tug,y},{...end,y},airport.id,{horizontal:1.2,vertical:1});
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
   for(let i=0;i<=1100;i++){
    const p=pushPose(d,i/100,nose< -18);
    const tug=playerTug({...s,...p,time:i/100,ground:{stage:'leaving',since:0}},true);
    const label=airportId+' '+model+' '+i;
    checkTow(tug,label);
    const hitch=offset(p,0,nose);
    const gap=Math.hypot(tug.x-hitch.x,tug.z-hitch.z);
    if(i<=960)assert(gap<1e-7,label);
    if(i===1100)assert(gap>5,label);
    assert(Math.abs(tug.steer)<Math.PI*.4,label);
    if(previous){
     const a=offset(previous,0,3.24),b=offset(tug,0,3.24);
     const mid=(previous.yaw+tug.yaw)/2;
     assert(Math.abs((b.x-a.x)*Math.cos(mid)+(b.z-a.z)*Math.sin(mid))<1e-6,label);
    }
    previous=tug;
    assert(clear(offset(tug,0,2),3,nearby),airportId+' tug '+model+' '+i);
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
