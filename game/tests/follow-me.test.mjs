import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,restoreCheckpoint,saveCheckpoint,skipPushback,setLever} from '../src/flight.js';
import {groundPilot} from './ground-pilot.mjs';
import {skipTaxi,departureOf} from '../src/missions/ground.js';
import {skipTaxiIn,initializeTaxiIn,ARRIVAL_TAXI} from '../src/missions/taxi-in.js';
import {initializeRunwayContact} from '../src/sim/runway-contact.js';
import {refreshAirData} from '../src/sim/aerodynamics.js';
import {AIRPORTS,airportOf,runwayOptions,airportRunwayId} from '../src/airports/registry.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../src/missions/aircraft-selection.js';
import {aircraftArrival} from '../src/missions/aircraft-ground.js';
import {guideTrack,guidePose,stepGuide} from '../src/traffic/follow-me.js';
import {runwayStrips} from '../src/terrain/runway-surface.js';
import {offset} from '../src/traffic/routes.js';
import {pavement} from '../src/airports/pavement.js';
import {writeFileSync} from 'node:fs';

function runUntil(s,done,pilot=groundPilot){
 for(let i=0;i<50000&&!s.result&&!done(s);i++)advanceFlight(s,pilot(s)??{},.04);
 assert(done(s),[s.airportId,s.ground.stage,s.ground.routeIndex,s.result?.title]);
}

test('handoff, waiting, priority, resume, restore and skip',()=>{
 const s=createFlight('takeoff',{airportId:'daxing',operationsSeed:12});
 runUntil(s,s=>s.ground.stage==='leaving');
 assert(!s.traffic.guide);
 const skipped=structuredClone(s);
 assert(skipPushback(skipped));
 for(const f of [s,skipped]){
  runUntil(f,f=>!!f.traffic.guide,()=>({}));
  assert.equal(f.ground.stage,'taxi');
  assert(f.radio.fired.taxi&&!f.ground.entryCleared);
  const start=f.traffic.guide.d;
  runUntil(f,f=>f.ground.distance>70);
  setLever(f,0);
  runUntil(f,f=>f.airData.groundSpeed<.1&&f.traffic.guide?.state==='hold',()=>({brake:true}));
  const at=f.traffic.guide.d;
  assert(at>start);
  for(let i=0;i<60;i++)advanceFlight(f,{brake:true},.04);
  assert.equal(f.traffic.guide.d,at);
  saveCheckpoint(f,'taxi');
  const restored=restoreCheckpoint(f);
  stepGuide(f,.1,()=>true);
  assert(!f.traffic.guide);
  runUntil(restored,f=>f.traffic.guide.d>at+5);
  assert(skipTaxi(restored));
  assert(!restored.traffic.guide);
  runUntil(restored,f=>f.ground.stage==='holding');
  assert(!restored.traffic.guide&&!restored.ground.entryCleared);
 }
});

// Start from isolated rollout inputs as in arrival-taxi.test.mjs. Only
// controls drive the aircraft after initialisation. No landing is scored.
function rollout(options){
 const s=createFlight('landing',options);
 Object.assign(s,{x:0,z:-940,yaw:0,roll:0,pitch:0,gear:true,gearPosition:1,airborne:false,landed:true,
  velocity:{x:0,y:0,z:0},speed:7,verticalSpeed:0,throttle:0,
  airline:{arrivalReached:true,destination:s.airportId,navigation:{kind:'arrival',inFinal:true}}});
 initializeRunwayContact(s);
 s.velocity.z=-7;
 refreshAirData(s);
 assert(initializeTaxiIn(s,83));
 return s;
}

for(const {id} of AIRPORTS)for(const timeOfDay of ['day','night'])for(const inbound of [false,true]){
 const label=[id,timeOfDay,inbound?'in':'out'].join('-');
 test(label,()=>{
  const options={airportId:id,operationsSeed:12,timeOfDay,randomEvents:false,
   runwayId:id==='jfk'?'31R':undefined,aircraft:{model:id==='lax'?'a380':'a320'}};
  const s=inbound?rollout(options):createFlight('takeoff',options);
  assert.equal(s.timeOfDay,timeOfDay);
  if(inbound&&id==='jfk'){
   const first=s.ground.exit;
   runUntil(s,f=>f.ground.exit!==first,f=>{
    assert(!f.traffic?.guide);
    return {...groundPilot(f),stick:{pitch:0,roll:0}};
   });
  }
  const frames={};
  function keep(name){
   if(frames[name])return;
   const {x,y,z,yaw,pitch,roll,time,aircraft,airportId,operationsSeed,ground,traffic,weather}=s;
   frames[name]=structuredClone({x,y,z,yaw,pitch,roll,time,aircraft,airportId,operationsSeed,ground,traffic,weather,timeOfDay});
  }
  runUntil(s,f=>f.ground.stage===(inbound?'parking':'holding'),f=>{
   const car=f.traffic?.guide;
   if(car){
    assert(inbound?f.ground.runwayVacated:f.ground.standReleased);
    assert.equal(car.kind,'follow');
    const p=offset(car,0,2.5),angle=Math.atan2(p.x-f.x,f.z-p.z)-f.yaw;
    assert(Math.hypot(f.x-p.x,f.z-p.z)>(id==='lax'?37:21));
    if(car.state==='withdraw'&&car.coverage===1)keep('withdraw');
    else if(car.state==='lead'&&Math.abs(Math.sin(angle))<.1&&Math.cos(car.yaw-f.yaw)>.95&&car.beacon)keep('cockpit');
    if(car.state==='lead'&&Math.abs(Math.sin(car.yaw-f.yaw))>.38)keep('bend');
   }
   return groundPilot(f);
  });
  assert(!s.traffic.guide&&!s.ground.skipped);
  if(process.env.FOLLOW_CAPTURE)writeFileSync(process.env.FOLLOW_CAPTURE+'/'+label+'.json',JSON.stringify(frames));
  assert(frames.cockpit&&frames.withdraw&&frames.bend,Object.keys(frames).join());
  if(inbound){
   assert.equal(s.airline.landingEvidence.score,83);
   const f=frames.cockpit;
   assert.equal(f.ground.exit,s.ground.exit);
   assert(f.traffic.guide.key.includes('/'+s.ground.exit+'/'));
   const restored=restoreCheckpoint(s);
   runUntil(restored,f=>!!f.traffic.guide);
   assert(skipTaxiIn(restored));
   assert(!restored.traffic.guide);
   assert.equal(restored.airline.landingEvidence.score,83);
  }else assert(s.ground.heldShort&&!s.ground.entryCleared&&s.radio.fired.taxi);
 });
}

import {buildings} from './ground-buildings.mjs';
const van={margin:4,centerMargin:3.1,wingStations:[],longitudinalStations:[]};
for(const base of AIRPORTS)test('guide clearance '+base.id,()=>{
 for(const {id} of runwayOptions(base)){
  const airportId=airportRunwayId(base,id),airport=airportOf(airportId);
  const contact=buildings(airport),departure=departureOf(airportId);
  const paved=pavement(airport,departure?.handoff,departure?.stand);
  const checked=new Set();
  for(const {model} of AIRLINE_AIRCRAFT){
   if(!airportSupportsAircraft(airportId,model))continue;
   const s={airportId,aircraft:{model}};
   const arrival=aircraftArrival(ARRIVAL_TAXI[airportId],s);
   for(const points of [...departure?[null]:[],...arrival.exits.map(e=>e.points)]){
    s.ground={arrival:!!points,points};
    const t=guideTrack(s);
    if(checked.has(t))continue;
    checked.add(t);
    const label=airportId+' '+model+' '+(points?.[0].z??'departure');
    assert(t.legs.some(l=>l.turn-l.start>70),label);
    assert(t.length-t.legs.at(-1).end>=(points?44:9),label);
    for(const leg of t.legs){
     let previous;
     for(let d=leg.start;d<leg.end+1;d++){
      const p=guidePose(t,leg,Math.min(d,leg.end));
      for(const r of runwayStrips(airport)){
       const x=p.x-r.a.x,z=p.z-r.a.z,u=x*r.dx+z*r.dz;
       if(u>=-43&&u<=r.length+43&&Math.abs(x*r.dz-z*r.dx)<r.width/2+12)
        assert.fail(label+' runway '+d);
      }
      if(previous&&Math.cos(previous.yaw-p.yaw)<.86)assert.fail(label+' heading '+d);
      previous=p;
      if(contact(p,van))assert.fail(label+' building '+d);
      for(const x of [-1.2,1.2])for(const z of [-2.5,2.5]){
       const q=offset(p,x,z);
       if(!paved(q.x,q.z))assert.fail(label+' pavement '+d);
      }
     }
    }
   }
  }
 }
});

test('loss of separation, diversion and airport change release the guide without changing clearance',()=>{
 const s=createFlight('takeoff',{airportId:'daxing',operationsSeed:4});
 runUntil(s,f=>!!f.traffic?.guide,()=>({}));
 const {ground,radio}=s;
 const car=s.traffic.guide;
 const close={...s,...offset(car,0,12),traffic:{...s.traffic,guide:{...car}}};
 stepGuide(close,.1,()=>false);
 assert(!close.traffic.guide);
 const diverted={...s,...offset(s,30,0),traffic:{...s.traffic}};
 stepGuide(diverted,.1,()=>false);
 assert(!diverted.traffic.guide);
 assert.equal(ground.stage,'taxi');
 assert(!ground.entryCleared&&radio.fired.taxi);
 const next=createFlight('takeoff',{airportId:'jfk',operationsSeed:4});
 next.traffic=s.traffic;
 advanceFlight(next,{},.04);
 assert.equal(next.traffic.airport,'jfk');
 assert(!next.traffic.guide);
});
