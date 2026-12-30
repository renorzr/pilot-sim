import {bodyPoint} from '../src/sim/body-transform.js';
import {tractors} from '../src/traffic/tractors.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {standProgress,standInstruction} from '../src/missions/stand-guidance.js';
import {t} from '../src/i18n/index.js';
import {guideTrack,guidePose} from '../src/traffic/follow-me.js';
import {tugContact} from '../src/traffic/guide-contact.js';
import {departureOf} from '../src/missions/ground.js';
import {ARRIVAL_TAXI} from '../src/missions/taxi-in.js';
import {AIRPORTS,airportOf,airportRunwayId,runwayOptions,runwayOf} from '../src/airports/registry.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../src/missions/aircraft-selection.js';
import {aircraftArrival} from '../src/missions/aircraft-ground.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {cityRay,sweptCityContact} from '../src/terrain/city-obstacles.js';
import {buildings} from './ground-buildings.mjs';
import {pavement,wheelCheck} from '../../ops/lib/arrival-clearance.mjs';
import {stageTug,atTowEntry,towTrack,beginDock,approachTrack,TOW_EXIT} from '../src/traffic/arrival-tow.js';
import {aircraftContacts} from '../src/aircraft/contact-anchors.js';
import {offset} from '../src/traffic/routes.js';
import {terrainHeight} from '../src/terrain/heightfield.js';
import inventory from '../src/airports/data/airport-operations.json' with {type:'json'};
import {sceneryFrame} from '../src/regions/scenery-frame.js';

function pickup(points,stop,aircraft){
 let remaining=0;
 for(let i=points.length-1;i>0&&remaining<50;i--){
  const a=points[i-1],b=points[i],length=Math.hypot(a.x-b.x,a.z-b.z);
  const yaw=Math.atan2(b.x-a.x,a.z-b.z);
  for(let d=Math.min(length,50-remaining);d>=0;d-=.5){
   const s={...offset({...b,yaw},0,d),airData:{groundSpeed:3},
    aircraft,ground:{stand:stop.ref,stage:'taxi-in',arrival:true,runwayVacated:true,routeIndex:i,points,stop}};
   if(atTowEntry(s))return s;
  }
  remaining+=length;
 }
}

test('tow capture requires low speed, route progress, heading and room to stop',()=>{
 const {exits,stand}=ARRIVAL_TAXI.hongkong;
 const s=pickup(exits[0].points,stand);
 assert(s);
 for(const patch of [{airborne:true},{airData:{groundSpeed:7}},{yaw:s.yaw+Math.PI},
  {...offset(s,15,0)},{...offset(stand,0,3)},{ground:{...s.ground,routeIndex:1}},
  {ground:{...s.ground,runwayVacated:false}}])assert(!atTowEntry({...s,...patch}));
});

for(const base of AIRPORTS)test('tow clearance '+base.id,()=>{
 let routes=0,models=0;
 for(const option of runwayOptions(base.id)){
  const airportId=airportRunwayId(base.id,option.id),airport=airportOf(airportId);
  const pack=ARRIVAL_TAXI[airportId],surface=pavement(airport,departureOf(airportId)?.handoff);
  const contact=buildings(airport),checked=new Set();
  const bays=inventory[base.id].stands.map(sceneryFrame(base,airport).point)
   .filter(p=>Math.hypot(p.x-pack.stand.x,p.z-pack.stand.z)<200);
  const clear=(p,r)=>bays.every(b=>Math.hypot(p.x-b.x,p.z-b.z)>b.radius+r);
  routes+=pack.exits.length;
  for(const {model} of AIRLINE_AIRCRAFT){
   if(!airportSupportsAircraft(airportId,model))continue;
   const aircraft={model},nose=aircraftContacts(model).nose[0].z;
   const {stand:stop,exits}=aircraftArrival(pack,aircraft);
   const off=wheelCheck(surface,model),geometry=aircraftDefinition(model).geometry.cityEnvelope;
   for(const {ref,points} of exits){
    const entry=pickup(points,stop,aircraft),label=[airportId,model,ref].join(' ');
    assert(entry,label+' capture');
    models++;
    const start=offset(entry,0,-2.5),key=[model,start.x,start.z,start.yaw].join('/');
    const sample={...entry,airportId,time:0,ground:{...entry.ground,since:0}};
    const waitingCar=stageTug(sample);
    assert(waitingCar,label+' early staging');
    const centre=offset(waitingCar.bay,0,tractors[waitingCar.tractor].length/2);
    const track=guideTrack(sample);
    for(const leg of track.legs){
     for(let d=leg.start;d<=leg.end+1;d+=1){
      const q=guidePose(track,leg,Math.min(leg.end,d));
      assert(Math.hypot(q.x-centre.x,q.z-centre.z)>9,label+' escort clearance');
     }
    }
    if(checked.has(key))continue;
    checked.add(key);
    const state={...sample,...start,airData:{groundSpeed:0}};
    const staged=playerTug(state,false);
    let previous;
    for(let d=Math.max(0,track.length-130);d<=track.length;d++){
     const q=guidePose(track,{turn:Infinity},d);
     const plane={...q,airportId,aircraft,pitch:0,roll:0,y:runwayOf(state).ground};
     assert(!tugContact(previous??plane,plane,staged,staged,tractors[staged.tractor]),label+' standby aircraft clearance');
     previous=plane;
    }
    assert(stageTug(state),label+' staging');
    const waiting=state.ground.tow;
    assert.equal(stageTug(state),waiting);
    const car=playerTug({...state,time:0,ground:{...state.ground,since:0}},false);
    assert.equal(car.state,'standby');
    assert.equal(car.coverage,1);
    assert(beginDock(state),label+' dock');
    assert.equal(state.ground.tow.tractor,car.tractor);
    const {line}=towTrack(state.ground.tow),spec=tractors[state.ground.tow.tractor];
    let prev=null,rear;
    function tug(p){
     const y=terrainHeight(p.x,p.z,airportId)+.9;
     const a={...p,y},b={...offset(p,0,spec.length),y};
     assert(clear(offset(p,0,spec.length/2),Math.hypot(spec.length,spec.width)/2),label+' tug bay');
     assert(!cityRay(a,b,airportId,{horizontal:spec.width/2,vertical:spec.height/2}),label+' tug obstacle');
     for(const x of [-spec.track/2,spec.track/2])for(const z of [spec.front,spec.rear]){
      const q=offset(p,x,z);
      assert(surface(q.x,q.z),label+' tug pavement');
     }
    }
    tug(car);
    const path=approachTrack(state.ground.tow);
    for(const p of path.line)tug(p);
    for(let i=0;i<line.length;i++){
     const p=line[i];
     assert(Math.abs(p.steer)<spec.limit,label+' steering '+p.steer);
     const hitch={...offset(p,0,nose),yaw:p.tugYaw};
     const body={...offset({...hitch,yaw:p.barYaw},0,spec.pin),yaw:p.tugYaw};
     const axle=offset(body,0,spec.rear);
     if(rear){
      const mid=(axle.yaw+rear.yaw)/2;
      assert(Math.abs((axle.x-rear.x)*Math.cos(mid)+(axle.z-rear.z)*Math.sin(mid))<.0005,label+' skid');
     }
     rear=axle;
     if(i%10&&i!==line.length-1)continue;
     for(const [x,,z] of aircraftDefinition(model).geometry.silhouette)
      assert(clear(offset(p,x,z),1),label+' wing or tail');
     const pose={...p,airportId,aircraft,y:runwayOf({airportId,aircraft}).ground,pitch:0,roll:0};
     assert(!off(p.x,p.z,p.yaw),label+' wheels');
     assert(!contact(p,geometry)&&!sweptCityContact(prev??pose,pose),label+' airframe');
     prev=pose;
     tug(body);
     if(!i)for(let gap=.5;gap<=TOW_EXIT;gap+=.5)tug(offset(body,0,gap));
    }
   }
  }
 }
 console.log(base.id,routes,'routes',models,'aircraft routes');
});

import {beforeTaxiInPhysics,skipTow} from '../src/missions/taxi-in.js';
import {createFlight,saveCheckpoint,restoreCheckpoint} from '../src/flight.js';
import {playerTug} from '../src/traffic/service.js';
import {FlightRecording} from '../src/replay/flight-recording.js';

for(const model of [...AIRLINE_AIRCRAFT.map(a=>a.model),'a330-203'])test('arrival coupling '+model,()=>{
 // Deterministic stopped pickup on a real stand lead. Include the historical
 // A330 definition at the component boundary without enabling new missions.
 const s=createFlight('takeoff',{airportId:'daxing',aircraft:{model},operationsSeed:11});
 const {stand:stop,exits}=aircraftArrival(ARRIVAL_TAXI.daxing,s);
 const entry=pickup(exits[0].points,stop,s.aircraft);
 Object.assign(s,offset(entry,0,-2.5),{ground:{...entry.ground,stage:'tow-stop',since:0}});
 beforeTaxiInPhysics(s,.02);
 const spec=tractors[s.ground.tow.tractor];
 assert.equal(spec.id,['a380','b747-400'].includes(model)?'tpx500-v1':model==='737-300'?'tmx150-v1':'tpx200-v1');
 const stages=new Set();
 for(let i=0;i<3000&&s.ground.stage!=='parking';i++){
  s.time+=.02;
  beforeTaxiInPhysics(s,.02);
  const g=s.ground,v=playerTug(s,false);
  if(g.stage==='parking')break;
  if(v.lift)assert.equal(v.clamp,1);
  if(g.stage==='tow-in'){
   assert.equal(v.lift,spec.lift);
   const pin=offset({...v,yaw:v.yaw+v.hinge},0,-spec.pin),anchor=aircraftContacts(s).nose[0];
   const nose=bodyPoint(s,{x:0,y:anchor.y+v.r+spec.lift+(s.runwayContact?.compression?.NoseGear??0),z:anchor.z});
   assert(Math.abs(v.deck+spec.lift+v.r-nose.y)<1e-6);
   assert(Math.hypot(pin.x-nose.x,pin.z-nose.z)<1e-6);
  }
  if(stages.has(g.stage)||s.time-g.since<.3)continue;
  stages.add(g.stage);
  saveCheckpoint(s,'tow');
  const retry=restoreCheckpoint(s),rec=new FlightRecording();
  rec.observe(s);
  for(const q of [retry,rec.sample(0,s.time)]){
   const restored=playerTug(q,false);
   assert.equal(restored.tractor,v.tractor);
   assert.equal(restored.lift,v.lift);
   assert(Math.hypot(restored.x-v.x,restored.z-v.z)<.0001);
  }
  assert(skipTow(retry)&&!skipTow(retry));
  assert(!retry.ground.coupling&&!playerTug(retry,false));
  assert.equal(retry.x,stop.x);assert.equal(retry.z,stop.z);
 }
 assert.equal(stages.size,3);
 assert.equal(s.ground.stage,'parking');
 assert(!s.ground.coupling&&playerTug(s,false).state==='standby');
 assert(Math.hypot(s.x-stop.x,s.z-stop.z)<.001);
});

function hongqiao(depth,side=0,yaw=0){
 const s=createFlight('landing',{airportId:'hongqiao',runwayId:'18L',aircraft:{model:'a320'},operationsSeed:12});
 const {stand:stop,exits:[{points,ref:exit}]}=ARRIVAL_TAXI[s.airportId];
 assert.equal(exit,'H4');assert.equal(stop.ref,'410');
 Object.assign(s,offset(stop,side,depth,yaw),{airborne:false,landed:true,pitch:0,roll:0,y:runwayOf(s).ground,
  velocity:{x:0,y:0,z:0},ground:{arrival:true,stage:'taxi-in',stand:stop.ref,points,stop,exit,routeIndex:points.length-1,
   since:s.time,distance:0,runwayVacated:true}});
 s.airData.groundSpeed=0;
 stageTug(s);
 return s;
}

test('410 stand line, 100 m instruction, 50 m staging and bilingual remedies',()=>{
 const s=hongqiao(100);
 assert.match(standInstruction(s),/减速/);
 assert(!standProgress(hongqiao(100.1)).near);
 const tug=playerTug(s,false);
 for(const d of [50.1,50,49.9,0,-14]){
  Object.assign(s,offset(s.ground.stop,0,d));
  const p=standProgress(s);
  assert.equal(p.passed,d<0);
  assert(Math.abs(p.distance-Math.abs(d))<.001);
  assert(Math.abs(p.route-Math.max(d,0))<.001);
  assert.equal(playerTug(s,true).x,tug.x);
 }
 for(const f of [hongqiao(28,6),hongqiao(28,0,.6)]){
  assert(atTowEntry(f));assert.match(standInstruction(f),/自动接管/);
  assert.match(t(standInstruction(f),'en'),/takeover/);
 }
 const far=hongqiao(-18);
 assert(!atTowEntry(far));assert.match(standInstruction(far),/滑过过远/);
});

for(const depth of [-14,0,.03])test('410 physical tow from '+depth+' m, no jumps through shutdown',()=>{
 const s=hongqiao(depth);
 assert(atTowEntry(s));
 let prev=playerTug(s,false),moved=false;
 s.ground.stage='tow-stop';
 for(let i=0;i<2500&&s.ground.stage!=='parking';i++){
  s.time+=.02;beforeTaxiInPhysics(s,.02);
  const v=playerTug(s,false);
  assert.equal(v.tractor,prev.tractor);assert.equal(v.id,prev.id);
  assert.equal(v.coverage,1);
  assert(Math.hypot(v.x-prev.x,v.z-prev.z)<.32,[i,s.ground.stage,prev.x,prev.z,prev.yaw,v.x,v.z,v.yaw,v.travel]);
  if(s.ground.stage==='tow-in'&&s.ground.tow.speed>.01){
   moved=true;
   assert.equal(Math.sign(s.velocity.x),Math.sign(depth));
  }
  prev=v;
 }
 assert.equal(moved,!!depth);
 assert.equal(s.ground.stage,'parking',s.ground.towIssue);
 assert(Math.hypot(s.x-s.ground.stop.x,s.z-s.ground.stop.z)<1e-5);
});

test('stopped posture is rechecked and a parked escort can block or release the grant',()=>{
 const unsafe=hongqiao(30);
 assert(atTowEntry(unsafe));
 unsafe.ground.stage='tow-stop';
 Object.assign(unsafe,offset(unsafe.ground.stop,3,-18));
 beforeTaxiInPhysics(unsafe,.02);
 assert.match(unsafe.ground.towIssue,/无安全/);
 for(const temporary of [false,true]){
  const s=hongqiao(-14),g=s.ground;
  g.stage='tow-stop';
  s.traffic={parkedGuides:[{...offset(s,0,-17),length:5}]};
  beforeTaxiInPhysics(s,.02);
  assert.equal(g.stage,'tow-stop');assert.match(g.towIssue,/占用/);
  assert.equal(playerTug(s,false).state,'standby');
  if(temporary)s.traffic.parkedGuides=[];
  s.time+=temporary?1:21;
  beforeTaxiInPhysics(s,.02);
  if(temporary)assert.equal(g.stage,'tow-dock');
  else{
   assert(!g.towFailed&&s.brake);
   assert.match(t(standInstruction(s),'en'),/no safe detour/);
   s.traffic.parkedGuides=[];s.time+=1.1;beforeTaxiInPhysics(s,.02);
   assert.equal(g.stage,'tow-dock');
  }
 }
});

test('standby survives replay, retry and view sampling; an explicit cut clears the job',()=>{
 const s=hongqiao(50);
 const {x,z,tractor}=playerTug(s,false);
 s.traffic={ticks:1,airport:s.airportId,delays:{},blocks:{},parkedGuides:[
  {...offset(s.ground.stop,32,64),length:5,id:'player/follow',state:'standby'}]};
 saveCheckpoint(s,'standby');
 const rec=new FlightRecording();
 rec.observe(s);
 const retry=restoreCheckpoint(s);
 for(const f of [retry,rec.sample(0,s.time)]){
  const v=playerTug(f,true);
  assert.equal(v.tractor,tractor);
  assert.equal(v.x,x);assert.equal(v.z,z);
  assert.equal(f.traffic.parkedGuides.length,1);
 }
 assert.equal(stageTug(retry),retry.ground.tow);
 retry.ground.stage='tow-stop';
 assert(skipTow(retry)&&!playerTug(retry,true)&&!retry.traffic.parkedGuides);
});

import {afterTaxiInPhysics} from '../src/missions/taxi-in.js';
import {advanceTraffic,towOccupied} from '../src/traffic/dispatch.js';
import {updateRadio} from '../src/comms/radio.js';
import {wrap,RAD} from '../src/sim/constants.js';

function xiaoshan(side,angle,depth=10){
 const s=createFlight('landing',{airportId:'xiaoshan',runwayId:'24',operationsSeed:12});
 const {stand:stop,exits:[{points,ref:exit}]}=ARRIVAL_TAXI[s.airportId];
 assert.equal(exit,'C4');assert.equal(stop.ref,'251');
 Object.assign(s,offset(stop,side,depth,angle*RAD),{airborne:false,landed:true,pitch:0,roll:0,y:runwayOf(s).ground,
  velocity:{x:0,y:0,z:0},ground:{arrival:true,stage:'taxi-in',stand:stop.ref,points,stop,exit,routeIndex:points.length-1,
   since:s.time,distance:0,runwayVacated:true},airline:{landingEvidence:{score:90}}});
 s.airData.groundSpeed=0;
 stageTug(s);
 return s;
}

test('251 handoff excludes failed missions, early progress, adjacent lanes and unsafe speeds',()=>{
 for(const change of [
  s=>s.result={success:false},s=>s.ground.stand='other',s=>s.ground.routeIndex=4,
  s=>{s.ground.runwayVacated=false;s.x=0;s.z=-800;s.yaw=0;},
  s=>Object.assign(s,offset(s.ground.stop,16,10)),s=>Object.assign(s,offset(s.ground.stop,0,55)),
  s=>s.airData.groundSpeed=5.9,s=>s.airborne=true,
 ]){
  const s=xiaoshan(4,20);
  change(s);
  assert(!atTowEntry(s));
  afterTaxiInPhysics(s,s,.02,{});
  assert.equal(s.ground.stage,'taxi-in');
 }
});

function settle(s){
 const g=s.ground,phases=new Set();
 let previous=playerTug(s,false);
 for(let i=0;i<4500&&!s.result;i++){
  s.time+=.02;
  beforeTaxiInPhysics(s,.02);
  updateRadio(s);
  assert(!g.towFailed,g.towIssue);
  const v=playerTug(s,false);
  assert.equal(previous.tractor,v.tractor);
  assert(Math.hypot(v.x-previous.x,v.z-previous.z)<.32,'continuous tug');
  if(g.stage==='tow-in'){
   const pin=offset({...v,yaw:v.yaw+v.hinge},0,-tractors[v.tractor].pin);
   const nose=offset(s,0,g.tow.nose);
   assert(v.clamp===1&&Math.hypot(pin.x-nose.x,pin.z-nose.z)<.001);
  }
  if(!phases.has(g.stage))assert.doesNotMatch(t(standInstruction(s)??'','en'),/\p{Script=Han}/u);
  phases.add(g.stage);
  previous=v;
 }
 assert.deepEqual([...phases],['tow-dock','tow-in','tow-release','parking','parked']);
 assert(!g.skipped&&!g.towSkipped&&s.result?.success&&s.brake);
 assert(Math.hypot(s.x-g.stop.x,s.z-g.stop.z)<.001&&Math.abs(wrap(s.yaw-g.stop.yaw))<.001);
 const result=s.result;
 beforeTaxiInPhysics(s,.02);
 assert(result===s.result&&s.radio.history.filter(l=>l.event==='parked'&&l.role==='pilot').length===1);
}

for(const [side,angle] of [[0,0],[4,0],[-6,0],[0,20],[0,-25],[4,20],[6,25],[-10.02,-22.02]]){
 test('251 stopped 10 m short, side '+side+' m, heading '+angle+' deg',()=>{
  const s=xiaoshan(side,angle);
  s.throttle=.1;s.reverse=true;
  afterTaxiInPhysics(s,s,.02,{});
  assert.equal(s.ground.stage,'tow-stop');
  assert(s.brake&&!s.reverse&&!s.throttle&&!atTowEntry(s));
  settle(s);
  if(side< -10)assert(s.ground.tow.turn>10);
 });
}

test('251 checks new occupancy during approach and tow, then resumes at the held pose',()=>{
 const s=xiaoshan(4,20),g=s.ground;
 g.stage='tow-stop';
 for(const stage of ['tow-dock','tow-in']){
  for(let i=0;i<1800&&(g.stage!==stage||g.tow.elapsed<.5);i++){
   s.time+=.02;beforeTaxiInPhysics(s,.02);
  }
  assert.equal(g.stage,stage);
  const v=playerTug(s,false),recording=new FlightRecording();
  recording.observe(s);
  s.traffic={parkedGuides:[{...offset(g.stop,0,-19),length:5}]};
  s.time+=.11;beforeTaxiInPhysics(s,.02);
  assert(g.towIssue&&s.brake);
  assert.equal(playerTug(s,false).x,v.x);
  const held=s.time;
  recording.observe(s);
  s.time+=.04;beforeTaxiInPhysics(s,.02);
  recording.observe(s);
  s.traffic.parkedGuides=[];
  s.time+=.11;beforeTaxiInPhysics(s,.02);
  assert(!g.towIssue);
  recording.observe(s);
  const resumed=recording.sample(0,s.time),waiting=recording.sample(0,held+.02);
  assert(waiting.ground.towIssue&&!resumed.ground.towIssue);
  assert(Math.abs(waiting.ground.tow.elapsed-resumed.ground.tow.elapsed+.02)<1e-8);
  assert(Math.abs(waiting.recordedTraffic.tow.x-v.x)<1e-5);
 }
});

test('251 dispatcher clears a withdrawn guide from the reserved exit without teleporting',()=>{
 const s=xiaoshan(0,0),g=s.ground;
 g.stage='tow-stop';
 advanceTraffic(s,.02);
 const car={...offset(g.stop,0,-19,Math.PI/2),length:5,id:'player/follow',kind:'follow',state:'standby'};
 s.traffic.parkedGuides=[car];
 beforeTaxiInPhysics(s,.02);
 assert(g.towIssue&&car.yieldDistance);
 const rec=new FlightRecording(),start=s.time,x=car.x,positions=[];
 rec.observe(s);
 for(let i=0;i<300&&g.stage==='tow-stop';i++){
  const {x,z}=car;
  s.time+=.02;advanceTraffic(s,.02);beforeTaxiInPhysics(s,.02);
  assert(Math.hypot(x-car.x,z-car.z)<=.061);
  rec.observe(s);
  positions.push({time:s.time,x:car.x,z:car.z,state:car.state,lights:car.lights});
 }
 assert.equal(g.stage,'tow-dock');
 assert(!towOccupied(s));
 assert.notEqual(car.x,x);
 rec.write(s);
 for(const p of positions.reverse()){
  const t=rec.sample(0,p.time).traffic;
  assert(!t.guide&&t.parkedGuides.length===1);
  const v=t.parkedGuides[0];
  assert.equal(v.state,p.state);
  assert.equal(v.lights,p.lights);
  assert(Math.hypot(v.x-p.x,v.z-p.z)<1e-6);
 }
 assert.equal(rec.sample(0,start).traffic.parkedGuides[0].x,x);
});

test('251 replans around persistent traffic from the same bay, protecting the alternate sweep',()=>{
 const s=xiaoshan(0,0,30),g=s.ground;
 g.stage='tow-stop';
 s.traffic={parkedGuides:[{...offset(g.stop,11,-10),length:5}]};
 beforeTaxiInPhysics(s,.02);
 const first=g.tow;
 assert(g.towIssue&&towOccupied(s));
 s.time+=3.1;
 beforeTaxiInPhysics(s,.02);
 assert.equal(g.stage,'tow-dock');
 assert.equal(g.tow.tractor,first.tractor);
 assert(g.tow.backup!==first.backup&&!towOccupied(s));
 settle(s);
});

test('251 stopped escort can release its blocked withdrawal on safe pavement',()=>{
 const s=xiaoshan(0,0),g=s.ground;
 g.stage='tow-stop';
 const car={...offset(g.stop,30,25),speed:0,id:'player/follow',kind:'follow',length:5,state:'hold'};
 s.traffic={guide:car};
 beforeTaxiInPhysics(s,.02);
 assert(g.towIssue&&!g.tow.start);
 s.time+=3.1;beforeTaxiInPhysics(s,.02);
 assert.equal(s.traffic.parkedGuides?.[0],car);
 assert.equal(g.stage,'tow-dock');
});
