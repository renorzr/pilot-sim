import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,restoreCheckpoint,saveCheckpoint,skipPushback,setLever} from '../src/flight.js';
import {groundPilot} from './ground-pilot.mjs';
import {afterGroundPhysics,groundInstruction,groundTarget,skipTaxi,departureOf,recordedDepartures,departureTaxiDistance,taxiPoints,remainingTaxiDistance} from '../src/missions/ground.js';
import {beforeTaxiInPhysics,skipTaxiIn,initializeTaxiIn,ARRIVAL_TAXI} from '../src/missions/taxi-in.js';
import {initializeRunwayContact} from '../src/sim/runway-contact.js';
import {refreshAirData} from '../src/sim/aerodynamics.js';
import {AIRPORTS,airportOf,runwayOptions,airportRunwayId} from '../src/airports/registry.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../src/missions/aircraft-selection.js';
import {aircraftArrival} from '../src/missions/aircraft-ground.js';
import {operationsPlan} from '../src/airports/airport-operations.js';
import {standTraffic,advanceTraffic} from '../src/traffic/dispatch.js';
import {playerService,playerTug,responseFleet} from '../src/traffic/service.js';
import {guideEligible,guideOnDuty,guiding,guideTrack,guidePose,stepGuide} from '../src/traffic/follow-me.js';
import {runwayStrips} from '../src/terrain/runway-surface.js';
import {offset} from '../src/traffic/routes.js';
import {pavement} from '../src/airports/pavement.js';
import {writeFileSync} from 'node:fs';
import {buildings} from './ground-buildings.mjs';
import {aircraftContacts} from '../src/aircraft/contact-anchors.js';
import {guideSUV} from '../src/traffic/guide-suv.js';
import {guideContact} from '../src/traffic/guide-contact.js';

function runUntil(s,done,pilot=groundPilot){
 for(let i=0;i<50000&&!s.result&&!done(s);i++)advanceFlight(s,pilot(s)??{},.04);
 assert(done(s),[s.airportId,s.ground.stage,s.ground.routeIndex,s.result?.title]);
}

test('departure escort uses the unrounded handoff-to-hold path, excluding push and entry',t=>{
 const airportId='test-escort',s={airportId,ground:{stage:'gate'}};
 t.after(()=>delete recordedDepartures[airportId]);
 for(const length of [199.99,200,200.01]){
  const handoff={x:0,z:0},bend={x:100,z:0},hold={x:100,z:length-100};
  for(const points of [[bend],[handoff,bend,hold]]){
   recordedDepartures[airportId]={stand:{x:-300,z:0},handoff,hold,taxiPoints:points,entryPoints:[hold,{x:500,z:0}]};
   assert.equal(departureTaxiDistance(s),length);
   for(const stage of ['gate','leaving','taxi']){
    s.ground={stage,standReleased:stage==='taxi'};
    assert.equal(guiding(s),length>200);
   }
  }
 }
});

test('escort eligibility follows the selected runway and adjusted aircraft path',()=>{
 const s={ground:{stage:'gate'}};
 for(const base of AIRPORTS)for(const {id} of runwayOptions(base)){
  s.airportId=airportRunwayId(base,id);
  if(!departureOf(s.airportId))continue;
  for(const {model} of AIRLINE_AIRCRAFT){
   if(!airportSupportsAircraft(s.airportId,model))continue;
   s.aircraft={model};
   const d=departureOf(s),points=[d.handoff,...taxiPoints(s),d.hold];
   const length=points.slice(1).reduce((m,p,i)=>m+Math.hypot(p.x-points[i].x,p.z-points[i].z),0);
   assert.equal(departureTaxiDistance(s),length,s.airportId+' '+model);
   assert.equal(guiding(s),length>200);
  }
 }
});

test('changing aircraft or runway can cross the threshold at the same stand',t=>{
 const d=departureOf('changi'),handoff=offset(d.handoff,0,-15);
 recordedDepartures.changi={...d,handoff,taxiPoints:[handoff,...d.taxiPoints.slice(1)]};
 t.after(()=>delete recordedDepartures.changi);
 const s={airportId:'changi',aircraft:{model:'a320'},ground:{stage:'gate'}};
 assert(guiding(s));
 s.aircraft={model:'a380'};
 assert(!guiding(s));
 s.airportId='changi@02C';
 assert(guiding(s));
 s.airportId='changi';
 assert(!guiding(s));
});

test('short taxi keeps the tractor and tower, ignores stale contact and cleans retry and skips',t=>{
 // Use the preceding V9 vertex as the hold. No shipping departure is this short.
 const d=departureOf('changi'),hold={...d.hold,...d.taxiPoints.at(-2)};
 recordedDepartures.changi={...d,hold,taxiPoints:d.taxiPoints.slice(0,-1),entryPoints:[hold,...d.entryPoints]};
 t.after(()=>delete recordedDepartures.changi);
 const s=createFlight('takeoff',{airportId:'changi',operationsSeed:12});
 assert(departureTaxiDistance(s)<200);
 const clear=f=>{
  assert(!f.traffic?.guide&&!f.traffic?.parkedGuides&&!f.traffic?.withdrawn);
  assert(!guiding(f));
 };
 assert(playerService(s,false).length>0);
 runUntil(s,f=>f.ground.stage==='leaving',f=>{clear(f);return {};});
 assert(playerTug(s,false));
 const skipped=structuredClone(s);
 assert(skipPushback(skipped));
 for(const f of [s,skipped]){
  runUntil(f,a=>a.ground.standReleased,a=>{clear(a);return {};});
  clear(f);
  assert.equal(f.ground.stage,'taxi');
  assert(f.radio.fired.taxi&&!f.ground.entryCleared);
 }
 const car={...offset(s,0,-5),kind:'follow',length:5,speed:0};
 assert(guideContact(s,s,car,car));
 Object.assign(s.traffic,{guide:car,parkedGuides:[car],withdrawn:'old'});
 saveCheckpoint(s,'taxi');
 const retry=restoreCheckpoint(s);
 clear(retry);
 advanceFlight(s,{},.02);
 clear(s);
 assert(!s.result);
 assert(skipTaxi(retry));
 runUntil(retry,f=>f.ground.stage==='holding');
 clear(retry);
 assert(!retry.ground.entryCleared);
 runUntil(s,f=>f.ground.stage==='holding',f=>{clear(f);return groundPilot(f);});
 assert(s.ground.heldShort&&!s.ground.skipped&&!s.ground.entryCleared);
 runUntil(s,f=>f.ground.entryCleared);
 clear(s);
 assert(!s.ground.takeoffCleared);
});

test('Kansai 33 to 24R stages the same van before either pushback handoff, then leads',()=>{
 const f=createFlight(null,{levelId:'kansai-takeoff',runwayId:'24R',aircraft:{model:'737-300'},operationsSeed:12,timeOfDay:'night'});
 assert.equal(f.ground.stand,'33');
 assert.equal(f.airportId,'kansai@24R');
 runUntil(f,s=>s.ground.stage==='leaving');
 for(const skip of [false,true]){
  const s=structuredClone(f),car=s.traffic.guide;
  assert.equal(car.d,50);
  if(skip)assert(skipPushback(s));
  runUntil(s,a=>a.ground.standReleased,()=>({}));
  assert.equal(s.traffic.guide,car);
  assert.equal(car.d,50);
  assert.equal(car.state,'hold');
  assert.equal(car.coverage,1);
  const p=offset(car,0,car.length/2);
  assert(Math.abs(Math.hypot(s.x-p.x,s.z-p.z)-50)<.01);
  runUntil(s,a=>a.ground.distance>12);
  assert(s.traffic.guide===car&&car.state==='lead'&&car.d>55);
  assert(Math.abs(car.d-s.ground.distance-50)<5);
 }
});

test('committed Kansai traffic clears before dispatch, then the same slot is available on retry',()=>{
 const s=createFlight('takeoff',{airportId:'kansai',runwayId:'24R',operationsSeed:12,timeOfDay:'night'});
 const stand=operationsPlan(airportOf(s),12,true).stands.find(v=>v.outbound);
 const tick=()=>{s.time+=.1;advanceTraffic(s,.1);};
 tick();
 const t=s.traffic,car=t.guide,b=t.blocks[stand.id];
 const p=offset(car,0,car.length/2);
 const closest=stand.outbound.line.reduce((best,q)=>Math.hypot(q.x-p.x,q.z-p.z)<Math.hypot(best.x-p.x,best.z-p.z)?q:best);
 assert(Math.hypot(closest.x-p.x,closest.z-p.z)<5);
 // A previous clearance has put an aircraft inside the requested area.
 delete t.guide;
 Object.assign(b,{owner:'aircraft',action:'outbound',route:closest.d});
 tick();
 assert(!t.guide&&t.guideWaiting);
 assert.match(groundInstruction(s),/等待地面交通/);
 for(let i=0;!t.guide&&i<250;i++){
  const before=b.route;
  tick();
  assert(b.route>before&&b.route-before<=.81);
 }
 assert(t.guide&&!t.guideWaiting);
 assert(t.guide.d>=40&&t.guide.d<=60);
 const plane=standTraffic(stand,s,true).plane;
 assert(Math.hypot(plane.x-t.guide.x,plane.z-t.guide.z)>27);
 const retry=createFlight('takeoff',{airportId:s.airportId,operationsSeed:12,timeOfDay:'night'});
 retry.time+=.1;
 advanceTraffic(retry,.1);
 assert.equal(retry.traffic.guide.d,50);
});

test('late widebody pickup clears the sweep on normal and skipped pushback',()=>{
 const f=createFlight('takeoff',{airportId:'daxing@01L',aircraft:{model:'a380'},operationsSeed:12});
 runUntil(f,s=>s.ground.stage==='leaving');
 assert(!f.traffic.guide&&!f.traffic.guideWaiting);
 for(const skip of [false,true]){
  const s=structuredClone(f);
  if(skip)assert(skipPushback(s));
  runUntil(s,a=>!!a.traffic.guide,()=>({}));
  const car=s.traffic.guide;
  assert(s.ground.stage==='leaving'&&car.d>=40&&car.d<=60);
  runUntil(s,a=>a.ground.standReleased,()=>({}));
  assert(s.traffic.guide===car&&car.coverage===1&&car.speed===0);
  runUntil(s,a=>a.ground.distance>8);
  assert(s.traffic.guide===car&&car.speed>0);
 }
});

test('sharp first turns tell the pilot which side to look toward',()=>{
 for(const [airportId,side] of [['lax@6R','右'],['lax','左']]){
  const s=createFlight('takeoff',{airportId,aircraft:{model:'a380'},operationsSeed:12});
  runUntil(s,f=>f.ground.stage==='leaving');
  assert(skipPushback(s));
  runUntil(s,f=>f.ground.standReleased,()=>({}));
  assert(s.traffic.guide.d>=40&&s.traffic.guide.d<=60.01);
  assert(groundInstruction(s).includes(side+'前方'),airportId);
 }
});

test('Changi A16 detour keeps its escort across 200 m remaining and parks at the normal bay',()=>{
 const s=createFlight('takeoff',{airportId:'changi',operationsSeed:12});
 const {handoff,hold}=departureOf(s);
 assert(Math.hypot(hold.x-handoff.x,hold.z-handoff.z)<200);
 assert(departureTaxiDistance(s)>200);
 runUntil(s,f=>f.ground.stage==='leaving');
 assert.equal(s.traffic.guide.state,'hold');
 const car=s.traffic.guide;
 runUntil(s,f=>f.ground.standReleased);
 assert(remainingTaxiDistance(s)>200);
 // The safe staging position is ahead of the bend. The van can still be
 // waiting for the aircraft when the remaining distance drops below 200 m.
 runUntil(s,f=>remainingTaxiDistance(f)<150,f=>{
  assert(f.traffic.guide===car&&guiding(f));
  return groundPilot(f);
 });
 assert(s.traffic.guide===car&&car.state==='lead'&&car.speed>0);
 runUntil(s,f=>f.ground.stage==='holding');
 assert(guideEligible(s)&&!guiding(s));
 assert.equal(s.traffic.parkedGuides.at(-1).d,guideTrack(s).legs.at(-1).end);
});

test('handoff, waiting, priority, resume, restore and skip',()=>{
 const s=createFlight('takeoff',{airportId:'daxing',operationsSeed:12});
 runUntil(s,s=>s.ground.stage==='leaving');
 assert.equal(s.traffic.guide.state,'hold');
 const skipped=structuredClone(s);
 assert(skipPushback(skipped));
 for(const f of [s,skipped]){
  runUntil(f,f=>f.ground.standReleased&&!!f.traffic.guide,()=>({}));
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
  assert.equal(f.traffic.guide.d,at);
  runUntil(restored,f=>f.traffic.guide.d>at+5);
  assert(skipTaxi(restored));
  assert(!restored.traffic.guide);
  runUntil(restored,f=>f.ground.stage==='holding');
  assert(!restored.traffic.guide&&!restored.ground.entryCleared);
 }
});

// Start from isolated rollout inputs as in arrival-taxi.test.mjs. Only
// controls drive the aircraft after initialisation. No landing is scored.
function rollout(options,z=-940){
 const s=createFlight('landing',options);
 Object.assign(s,{x:0,z,yaw:0,roll:0,pitch:0,gear:true,gearPosition:1,airborne:false,landed:true,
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
  const first=s.ground.exit,night=timeOfDay==='night';
  const airport=airportOf(s),strips=runwayStrips(airport);
  const traffic=inbound&&operationsPlan(airport,s.operationsSeed,night);
  let previous,escort,staged=false,joined=false,parked=false;
  function checkArrival(f){
   const t=f.traffic,car=t?.guide??t?.parkedGuides?.[0];
   if(!car&&!escort){assert.equal(f.ground.stage,'runway-exit');return;}
   assert.equal(Number(!!t.guide)+(t.parkedGuides?.length??0),1);
   assert.equal(car.id,'player/follow');
   assert(car.speed<=50/3.6);
   if(previous){
    assert(Math.hypot(car.x-previous.x,car.z-previous.z)<=50/3.6*.04+1e-8);
    assert(Math.cos(car.yaw-previous.yaw)>.98);
    assert(car.coverage>=previous.coverage&&car.coverage-previous.coverage<=.021);
   }
   if(t.guide){
    escort??=car;
    assert(car===escort&&guideOnDuty(f));
    assert(!parked);
   }else{
    parked=true;
    assert(!car.reservation);
   }
   if(!f.ground.runwayVacated){
    assert(!guiding(f));
    if(f.ground.exit===first){
     assert.equal(car.speed,0);
     assert.equal(car.state,'hold');
     staged=true;
    }
   }else assert.equal(car.coverage,1);
   if(car.state==='join')joined=true;
   if(car.state==='lead')assert(guiding(f));
   for(const x of [-1.3,1.3])for(const z of [0,5.05]){
    const p=offset(car,x,z);
    for(const r of strips){
     const dx=p.x-r.a.x,dz=p.z-r.a.z,u=dx*r.dx+dz*r.dz;
     if(u>=-44&&u<=r.length+44&&Math.abs(dx*r.dz-dz*r.dx)<=r.width/2+13)
      assert(car.reservation&&car.speed>0&&f.ground.runwayVacated);
    }
   }
   // The van fits inside a 3 m disc. Charge for both bodies moving
   // between samples, including the background fleet's 100 ms tick.
   const p=offset(car,0,2.5);
   const clear=v=>{
    if(!v)return;
    const q=offset(v,0,v.length/2);
    assert(Math.hypot(q.x-p.x,q.z-p.z)>4+Math.hypot(v.length,v.width??2.6)/2,v.id);
   };
   responseFleet(traffic,t.ticks*.1,night).forEach(clear);
   clear(playerTug(f,night));
   for(const stand of traffic.stands){
    if(!stand.outbound&&Math.hypot(stand.x-p.x,stand.z-p.z)>160)continue;
    const {road,jobs,tug}=standTraffic(stand,f,night);
    clear(road);clear(tug);jobs.forEach(clear);
   }
   previous={...car};
  }
  const frames={};
  function keep(name){
   if(frames[name])return;
   const {x,y,z,yaw,pitch,roll,time,aircraft,airportId,operationsSeed,ground,traffic,weather}=s;
   frames[name]=structuredClone({x,y,z,yaw,pitch,roll,time,aircraft,airportId,operationsSeed,ground,traffic,weather,timeOfDay});
  }
  runUntil(s,f=>f.ground.stage===(inbound?'parking':'holding'),f=>{
   if(inbound){
    checkArrival(f);
    if(id==='jfk'&&f.ground.exit===first)return {...groundPilot(f),stick:{pitch:0,roll:0}};
   }
   const car=f.traffic?.guide;
   if(car&&f.ground.stage===(inbound?'taxi-in':'taxi')){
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
   assert(staged&&parked);
   if(id==='jfk')assert(joined&&first!==s.ground.exit);
   const saved=s.checkpoint.traffic.guide;
   assert(saved&&restored.ground.runwayVacated);
   assert.equal(restored.traffic.guide.x,saved.x);
   assert.equal(restored.traffic.guide.z,saved.z);
   advanceFlight(restored,groundPilot(restored),.04);
   assert(Math.hypot(saved.x-restored.traffic.guide.x,saved.z-restored.traffic.guide.z)<.56);
   assert(skipTaxiIn(restored));
   assert(!restored.traffic.guide);
   assert.equal(restored.airline.landingEvidence.score,83);
  }else assert(s.ground.heldShort&&!s.ground.entryCleared&&s.radio.fired.taxi);
 });
}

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
    assert(t.length-t.legs.at(-1).turn>=(points?44:9),label);
    for(const leg of t.legs){
     let previous;
     for(let d=leg.start;d<leg.end+1;d++){
      const p=guidePose(t,leg,Math.min(d,leg.end));
      for(const r of runwayStrips(airport)){
       const x=p.x-r.a.x,z=p.z-r.a.z,u=x*r.dx+z*r.dz;
       if(u>=-43&&u<=r.length+43&&Math.abs(x*r.dz-z*r.dx)<r.width/2+12)
        assert(t.crossings.some(c=>c.strip===r.id&&d>=c.from&&d<=c.to&&d<leg.turn),label+' runway '+d);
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

test('diversion keeps the same guide and airport change releases it',()=>{
 const s=createFlight('takeoff',{airportId:'daxing',operationsSeed:4});
 runUntil(s,f=>f.ground.standReleased&&!!f.traffic?.guide,()=>({}));
 const {ground,radio}=s;
 const car=s.traffic.guide;
 const close={...s,...offset(car,0,12),traffic:{...s.traffic,guide:{...car}}};
 stepGuide(close,.1,()=>false);
 assert.equal(close.traffic.guide.id,car.id);
 const diverted={...s,...offset(s,30,0),traffic:{...s.traffic}};
 stepGuide(diverted,.1,()=>false);
 assert.equal(diverted.traffic.guide,car);
 assert.equal(ground.stage,'taxi');
 assert(!ground.entryCleared&&radio.fired.taxi);
 const next=createFlight('takeoff',{airportId:'jfk',operationsSeed:4});
 next.traffic=s.traffic;
 advanceFlight(next,{},.04);
 assert.equal(next.traffic.airport,'jfk');
 assert(!next.traffic.guide);
});

// Synthetic route probes exercise traffic only. They never advance flight
// physics, award a clearance or report a mission result.
for(const base of AIRPORTS)test('continuous escort and vacated bay '+base.id,()=>{
 for(const {id} of runwayOptions(base))for(const model of ['a320','b747-400']){
  const airportId=airportRunwayId(base,id);
  if(!departureOf(airportId)||model==='b747-400'&&!airportSupportsAircraft(airportId,model))continue;
  const s={airportId,aircraft:{model},time:0,velocity:{x:6,z:0},
   ground:{stage:'taxi',standReleased:true,routeIndex:1},traffic:{}};
  const track=guideTrack(s);
  for(const leg of track.legs){
   const t=s.traffic;
   let d=leg.start+1,previous;
   const place=()=>{
    Object.assign(s,guidePose(track,leg,d));
    while(track.line[s.ground.routeIndex].d<d)s.ground.routeIndex++;
   };
   place();
   stepGuide(s,.1,()=>false);
   const car=t.guide;
   if(!car){
    assert(leg.turn-leg.start<80,airportId);
    continue;
   }
   stepGuide(s,.1,()=>true);
   assert.equal(car.state,'hold');
   assert.equal(t.guide,car);
   let blocked=0;
   for(let n=0;t.guide&&n<track.length*3;n++){
    place();
    const c=track.crossings.find(c=>c.from>=car.d&&c.from<leg.turn);
    const obstacle=c&&guidePose(track,leg,c.to+12);
    previous={...car};
    stepGuide(s,.1,p=>obstacle&&blocked<10&&Math.hypot(p.x-obstacle.x,p.z-obstacle.z)<3);
    if(c&&car.state==='hold'&&car.d>=c.from-7){
     blocked++;
     assert(car.d<c.from&&!car.reservation);
    }else d=Math.min(d+.6,car.d-35);
    assert(car.speed<=50/3.6);
    assert(Math.hypot(car.x-previous.x,car.z-previous.z)<=50/3.6*.1+1e-8,airportId+' jump '+car.d);
    if(t.guide)assert.equal(car,t.guide);
    if(track.crossings.some(c=>car.d>=c.from&&car.d<=c.to&&car.d<leg.turn))
     assert(car.reservation&&car.speed>0,airportId);
    s.time+=.1;
   }
   if(track.crossings.some(c=>c.from>=leg.start&&c.to<leg.turn))assert(blocked>=10,airportId);
   assert(!t.guide,airportId);
   const parked=t.parkedGuides.at(-1);
   assert.equal(parked.id,car.id);
   assert(!parked.reservation&&!parked.lights&&!parked.beacon);
   assert.equal(parked.d,leg.end);
  }
 }
});

test('17R crosses the secondary strip, but an entry or a run along its axis grants nothing',()=>{
 const airportId='daxing@17R';
 const s={airportId,aircraft:{model:'a320'},ground:{stage:'taxi',standReleased:true}};
 const t=guideTrack(s);
 assert.equal(t.legs.length,1);
 assert.equal(t.crossings.length,1);
 const c=t.crossings[0];
 assert.equal(c.strip,'17L/35R');
 assert(c.from>t.legs[0].start&&c.to+24<t.legs[0].turn);
 const strip=runwayStrips(airportOf(s)).find(r=>r.id===c.strip);
 const axis={...strip.a,yaw:Math.atan2(strip.dx,-strip.dz)};
 const left=offset(axis,-150,-600),middle=offset(axis,0,-600);
 const far=offset(axis,0,-950),right=offset(axis,150,-950);
 for(const points of [[left,middle],[left,middle,far,right],[left,middle,left]]){
  s.ground={arrival:true,points};
  assert(!guideTrack(s).crossings.some(q=>q.strip===strip.id));
 }
});

// Isolated dispatch probe: the van is still part-way through its side
// turn when the aircraft stops. No flight result is produced here.
test('arrival tug waits until a late FOLLOW ME reaches its bay',()=>{
 const s=rollout({airportId:'daxing',operationsSeed:12,randomEvents:false});
 const g=s.ground;
 Object.assign(g,{runwayVacated:true,stage:'tow-stop',routeIndex:g.points.length-1});
 Object.assign(s,offset(g.stop,0,25));
 s.velocity={x:0,y:0,z:0};
 refreshAirData(s);
 const track=guideTrack(s),leg=track.legs.at(-1);
 s.traffic={guide:{start:leg.start,d:leg.turn+1,speed:3,length:5}};
 let steps=0;
 while(s.traffic.guide&&steps++<200){
  assert(guiding(s));
  assert(beforeTaxiInPhysics(s,.1));
  assert.equal(playerTug(s,false).state,'standby');
  stepGuide(s,.1,()=>false);
  s.time+=.1;
 }
 assert(steps>1&&!guiding(s));
 assert.equal(s.traffic.parkedGuides.length,1);
 beforeTaxiInPhysics(s,.1);
 assert.equal(g.stage,'tow-dock');
 assert.equal(playerTug(s,false).state,'enter');
});

test('swept guide contact respects bumper, side, height and both motions',()=>{
 const plane={airportId:'daxing',x:0,y:2.8,z:0,yaw:0,roll:0,pitch:0,aircraft:{model:'a320'}};
 const hit=(x,z)=>guideContact(plane,plane,{x,z,yaw:0},{x,z,yaw:0});
 assert(!hit(0,-21.7));
 // The former high board hit the nose here. Only the nose tyre can
 // reach the new hatch panel, 12 cm behind the painted body.
 assert(!hit(0,-21.3));
 const tyre=-12.7;
 assert(!hit(0,tyre-guideSUV.length-.05));
 assert(hit(0,tyre-guideSUV.length+.08));
 assert(hit(0,tyre-guideSUV.hatch+.1));
 assert(!hit(0,-50));
 assert(hit(5.35,-7));
 assert(!hit(10,-7));
 assert(!hit(8,-1)); // Clear under the wing.
 assert(!hit(15,-4));
 assert(guideContact(plane,{...plane,z:-40},{x:-4,z:-42,yaw:0},{x:4,z:-42,yaw:0}));
 assert(!guideContact(plane,{...plane,z:-40},{x:0,z:-25,yaw:0},{x:0,z:-65,yaw:0}));
});
for(const levelId of [undefined,'taxi'])test(`${levelId??'departure'}: slow contact with a parked guide fails once and retry clears the failed step`,()=>{
 const s=createFlight('takeoff',{airportId:'daxing',levelId,operationsSeed:12});
 runUntil(s,f=>f.ground.standReleased&&!!f.traffic?.guide,()=>({}));
 saveCheckpoint(s,'taxi');
 s.traffic.parkedGuides=[{...s.traffic.guide,...offset(s,0,-17.8),state:'standby',speed:0}];
 advanceFlight(s,{brake:true},.01);
 assert(!s.result);
 const parked={...s.traffic.guide,...offset(s,0,-17.61),state:'standby',speed:0};
 s.traffic.parkedGuides=[parked];
 advanceFlight(s,{},.01);
 assert.equal(s.result?.success,false);
 assert.match(s.result.title,/FOLLOW ME/);
 const result=s.result;
 advanceFlight(s,{},.01);
 assert.equal(s.result,result);
 const retry=restoreCheckpoint(s);
 advanceFlight(retry,{},.01);
 assert(!retry.result&&!retry.traffic.parkedGuides);
});

for(const levelId of [undefined,'taxi'])test(`${levelId??'departure'}: catching a moving guide fails on contact, not the spacing threshold`,()=>{
 const s=createFlight('takeoff',{airportId:'daxing',levelId,operationsSeed:12});
 runUntil(s,f=>f.ground.standReleased&&!!f.traffic?.guide,()=>({}));
 const car=s.traffic.guide;
 // Start a closing run on the straight first segment of Y7.
 Object.assign(s,offset(car,0,28),{velocity:{x:23,y:0,z:0}});
 refreshAirData(s);
 car.speed=50/3.6;
 for(let n=0;n<200&&!s.result;n++){
  const x=car.x,z=car.z;
  advanceFlight(s,{},.01);
  assert.equal(s.traffic.guide,car);
  assert(Math.hypot(x-car.x,z-car.z)<=.01*50/3.6+1e-9);
  assert(car.speed<=50/3.6&&car.speed>0);
  if(n===30)assert(!s.result);
 }
 assert.equal(s.result?.success,false);
 assert.match(s.result.title,/FOLLOW ME/);
 assert(!s.ground.entryCleared);
});

test('all airframes have a contact envelope, with clear space ahead and under high wings',()=>{
 for(const [model,y] of [['a319',2.8],['a320',2.8],['a330-203',5.2],['a330-342',4.6],['a380',6]]){
  const s={airportId:'daxing',x:0,y,z:0,yaw:1.2,roll:0,pitch:0,aircraft:{model}};
  const touch=(x,z)=>{const v=offset(s,x,z);return guideContact(s,s,v,v);};
  assert(touch(0,aircraftContacts(s).nose[0].z-guideSUV.length/2),model);
  assert(!touch(0,-50),model);
  if(model==='a380')assert(!touch(36,13));
 }
});

test('fast pursuit keeps the same escort through 17R crossing, bends and withdrawal',()=>{
 const s={airportId:'daxing@17R',aircraft:{model:'a320'},time:0,velocity:{x:30,z:0},
  ground:{stage:'taxi',standReleased:true,routeIndex:1},traffic:{}};
 const track=guideTrack(s),leg=track.legs[0];
 Object.assign(s,guidePose(track,leg,1));
 stepGuide(s,.01,()=>false);
 const car=s.traffic.guide;
 let crossing=false,slowed=false,top=0;
 for(let n=0;s.traffic.guide&&n<track.length*3;n++){
  const d=car.d-23;
  Object.assign(s,guidePose(track,leg,d));
  while(track.line[s.ground.routeIndex].d<d)s.ground.routeIndex++;
  const before={...car};
  stepGuide(s,.1,()=>false);
  if(s.traffic.guide)assert.equal(s.traffic.guide,car);
  else assert.equal(s.traffic.parkedGuides.at(-1).id,car.id);
  assert(Math.hypot(car.x-before.x,car.z-before.z)<=50/36+1e-8);
  assert(car.speed<=50/3.6);
  top=Math.max(top,car.speed);
  if(car.reservation)crossing=true;
  if(car.d<leg.turn&&car.speed<top-1&&Math.abs(Math.sin(car.yaw-before.yaw))>.01)slowed=true;
  s.time+=.1;
 }
 assert.equal(top,50/3.6);
 assert(crossing&&slowed&&!s.traffic.guide);
});

test('arrival contact on a waiting guide and wingtip clearance use the visible variant',()=>{
 const s=rollout({airportId:'daxing',operationsSeed:12});
 runUntil(s,f=>!!f.traffic?.guide);
 const guide=s.traffic.guide;
 const taxi=structuredClone(s);
 Object.assign(s,offset(guide,0,17.6),{velocity:{x:0,y:0,z:0}});
 guide.speed=0;
 refreshAirData(s);
 advanceFlight(s,{brake:true},.01);
 assert.equal(s.result?.success,false);
 assert.match(s.result.title,/FOLLOW ME/);
 runUntil(taxi,f=>f.ground.runwayVacated);
 assert(!s.traffic.guide);
 assert(skipTaxiIn(taxi));
 advanceFlight(taxi,{},.01);
 assert(!taxi.result&&!taxi.traffic?.guide);
 const plane={airportId:'daxing',x:0,y:2.8,z:0,yaw:0,roll:0,pitch:0,aircraft:{model:'a320',variant:'wingtip-fence'}};
 const v=offset(plane,17.1,3.2);
 assert(!guideContact(plane,plane,v,v));
 // Lower the fence tip into the amber bar but keep it above the roof.
 plane.roll=.045;
 assert(guideContact(plane,plane,v,v));
 plane.aircraft.variant='sharklet';
 assert(!guideContact(plane,plane,v,v));
});


test('occupied arrival bay advances the pickup, never spawns on vacation',()=>{
 const s=rollout({airportId:'daxing',operationsSeed:12});
 s.traffic={};
 stepGuide(s,.04,()=>false);
 const first=offset(s.traffic.guide,0,2.5);
 s.traffic={};
 stepGuide(s,.04,p=>Math.hypot(p.x-first.x,p.z-first.z)<12);
 const next=offset(s.traffic.guide,0,2.5);
 assert(Math.hypot(next.x-first.x,next.z-first.z)>=12);
 s.traffic={};
 stepGuide(s,.04,()=>true);
 assert(!s.traffic.guide);
 s.ground.runwayVacated=true;s.ground.stage='taxi-in';
 stepGuide(s,.04,()=>false);
 assert(!s.traffic.guide&&!guiding(s));
});

test('rollout retry keeps the staged body, go-around and scene changes discard it',()=>{
 const s=rollout({airportId:'lax',aircraft:{model:'a380'},operationsSeed:12});
 advanceTraffic(s,.04);
 saveCheckpoint(s,'rollout');
 const car=s.traffic.guide;
 assert(car&&!guiding(s));
 const retry=restoreCheckpoint(s);
 advanceFlight(retry,groundPilot(retry),.04);
 assert.equal(retry.traffic.guide.x,car.x);
 assert.equal(retry.traffic.guide.z,car.z);
 for(const change of [{goAround:true},{airportId:'daxing',ground:null},{result:{success:false}}]){
  const copy=Object.assign(structuredClone(s),change);
  advanceTraffic(copy,.04);
  assert(!copy.traffic?.guide&&!copy.traffic?.parkedGuides);
 }
});

test('missed bend stops the guide, then the same van waits for clearance and accelerates without snapping',()=>{
 const s=createFlight('takeoff',{airportId:'daxing',operationsSeed:12});
 Object.assign(s.ground,{stage:'taxi',standReleased:true});
 Object.assign(s,{x:-190,z:-951,yaw:Math.PI,velocity:{x:0,y:0,z:5}});
 s.airData.groundSpeed=5;
 const car={id:'player/follow',start:0,d:421,speed:3};
 s.traffic={guide:car};
 for(let j=0;j<12;j++)stepGuide(s,.1,()=>false);
 assert.equal(car.speed,0);
 const at=car.d;
 for(let j=0;j<10;j++){
  const previous={x:s.x,z:s.z};
  s.z+=.5;s.time+=.1;
  afterGroundPhysics(s,previous,.1,{});
  stepGuide(s,.1,()=>true);
 }
 assert.equal(groundTarget(s).index,4);
 assert(groundTarget(s).crossTrack<1&&groundTarget(s).z>s.z);
 assert.equal(car.d,at);
 for(let j=0;j<10;j++){
  const {x,z,speed}=car;
  stepGuide(s,.1,()=>false);
  assert.equal(s.traffic.guide,car);
  assert(car.speed>speed&&car.speed-speed<=.280001);
  assert(Math.hypot(car.x-x,car.z-z)<=car.speed*.1+1e-6);
 }
 assert(car.d>at&&!s.ground.heldShort&&!s.ground.entryCleared);
});

test('747 staged guide opens the gap after release, yields and resumes without replacing the vehicle',()=>{
 for(const {model} of AIRLINE_AIRCRAFT){
  const s={airportId:'daxing',aircraft:{model},time:0,velocity:{x:0,z:0},traffic:{},
   ground:{stage:'gate',distance:0,routeIndex:1}};
  const tick=(blocked=false)=>{
   stepGuide(s,.05,()=>blocked);
   s.time+=.05;
  };
  tick();
  const car=s.traffic.guide,start=car.d;
  s.ground.stage='leaving';
  tick();
  assert.equal(car.speed,0);
  Object.assign(s,departureOf(s).handoff);
  Object.assign(s.ground,{standReleased:true,stage:'taxi'});
  for(let i=0;i<20;i++)tick(true);
  assert.equal(car.d,start);
  assert.equal(car.speed,0);
  let peak=0;
  for(let i=0;i<300;i++){
   const {speed,x,z}=car;
   tick();
   assert.equal(car,s.traffic.guide);
   assert(car.speed<=speed+2.8*.05+1e-8&&car.speed>=speed-3.5*.05-1e-8);
   assert(Math.hypot(car.x-x,car.z-z)<=50/3.6*.05+1e-8);
   peak=Math.max(peak,car.speed);
  }
  if(model==='b747-400'){
   assert(peak>8&&car.speed<.2);
   assert(car.d>95&&car.d<110);
  }else assert.equal(car.d,start);
 }
});

test('747 arrival waits for runway vacation and slows as the guide turns across the nose',()=>{
 // Start beyond the earlier TAXI exit so the B4 turn is next.
 const s=rollout({airportId:'lax',aircraft:{model:'b747-400'},operationsSeed:12,randomEvents:false},-1270);
 const g=s.ground;
 s.traffic={};
 stepGuide(s,.1,()=>false);
 const car=s.traffic.guide,start=car.d;
 assert.equal(g.exit,'B4');
 const track=guideTrack(s),leg=track.legs.find(l=>l.start===car.start);
 const d=start-73;
 Object.assign(s,guidePose(track,leg,d));
 g.routeIndex=track.line.findIndex(p=>p.d>d);
 s.velocity={x:0,z:0};
 stepGuide(s,.1,()=>false);
 assert.equal(car.d,start);
 Object.assign(g,{stage:'taxi-in',runwayVacated:true});
 stepGuide(s,.1,()=>true);
 assert.equal(car.d,start);
 for(let i=0;i<100;i++)stepGuide(s,.1,()=>false);
 assert.equal(s.traffic.guide,car);
 assert(car.d-d>93);
 s.velocity.z=-4;
 stepGuide(s,.1,()=>false);
 assert.equal(car.state,'lead');
 s.yaw-=.7;
 for(let i=0;i<5;i++)stepGuide(s,.1,()=>false);
 assert.equal(car.state,'hold');
});
