import test from 'node:test';
import assert from 'node:assert/strict';
import {updateFlightAlerts} from '../src/sim/alerts.js';
import {createFlight,advanceFlight,saveCheckpoint,restoreCheckpoint,confirmAction,beginGoAround,getInstruction,setDetent,radioAltitude} from '../src/flight.js';
import {eventCount,planAirlineEvents,advanceAirlineEvents,assessAirlineEvents} from '../src/missions/airline-events.js';
import {sampleWeather} from '../src/sim/weather.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {t} from '../src/i18n/index.js';
import {pilotInput} from './pilot.mjs';

const route=(eventSeed,options={})=>createFlight(null,{levelId:'pkx-hgh',eventSeed,...options});
const events=s=>s.airline.eventPlan.events;
function fly(s,done,max=1500){
 for(let i=0;i<max*50&&!done(s)&&!s.result;i++)advanceFlight(s,pilotInput(s),.02);
 assert(done(s),JSON.stringify([s.time,s.airline.phase,s.result?.title,events(s)]));
}

test('count boundaries, enabled by default, disabled, zero and isolated missions',()=>{
 assert.deepEqual([0,.699999,.70,.909999,.91,.999999].map(eventCount),[0,0,1,1,2,2]);
 const off=route(4,{randomEvents:false}),zero=route(0);
 assert(!off.airline.eventPlan.enabled);
 assert(zero.airline.eventPlan.enabled);
 assert.equal(events(off).length+events(zero).length,0);
 assert.deepEqual(off.weather,zero.weather);
 for(const levelId of ['takeoff','history-us1549','xiaoshan-landing'])assert(!route(4,{levelId}).airline);
 for(const model of ['a319','a320','a380','a330-342']){
  const s=route(4,{aircraft:{model}});
  assert.deepEqual(s.airline.eventPlan,planAirlineEvents(s,{eventSeed:4}));
  assert(events(s)[0].engine<s.engines.length);
  assert.equal(events(s)[1].type,'gust');
 }
});

test('single engine failure survives checkpoint and rewind without a second draw',()=>{
 const s=route(2);
 fly(s,s=>s.airborne&&radioAltitude(s)>300);
 saveCheckpoint(s,'climb');
 const hit=s=>events(s)[0].status==='active';
 fly(s,hit,60);
 const e=events(s)[0],before=restoreCheckpoint(s);
 assert.equal(events(before)[0].status,'pending');
 fly(before,hit,60);
 assert.equal(events(before)[0].id,e.id);
 assert.equal(events(before)[0].firedAt,e.firedAt);
 assert.equal(s.engines[e.engine].thrustN,0);
 assert(s.alerts.items.some(v=>v.eventId===e.id));
 assert.match(t(getInstruction(s),'en'),/Engine failure/);
 confirmAction(s);saveCheckpoint(s,'failure');
 const after=restoreCheckpoint(s);
 advanceFlight(after,{},.02);
 assert.equal(after.engines[e.engine].status,'failed');
 assert.equal(events(after)[0].acknowledgedAt,e.firedAt);
 assert.equal(events(after)[0].firedAt,e.firedAt);
});

test('gust and alert seeking follows recorded time, including expiration',()=>{
 const s=route(69),r=new FlightRecording();
 fly(s,s=>s.airborne&&radioAltitude(s)>350);
 r.observe(s);
 for(let i=0;i<2000&&events(s)[0].status!=='passed';i++){
  advanceFlight(s,pilotInput(s),.02);r.observe(s);
 }
 const e=events(s)[0];
 assert.equal(e.status,'passed');
 assert.deepEqual(r.events.filter(v=>v.type==='fault').map(v=>v.time),[e.firedAt]);
 const during=r.sample(0,e.firedAt+4);
 assert(during.alerts.items.some(v=>v.eventId===e.id));
 assert.equal(during.airline.eventPlan.events[0].id,e.id);
 assert.notEqual(sampleWeather(during.weather,during,during.time).wind.x,
  sampleWeather({...during.weather,routeGust:null},during,during.time).wind.x);
 assert(!r.sample(0,e.firedAt-.5).weather.routeGust);
 assert(!r.sample(0,s.time).weather.routeGust);
 assert.equal(r.sample(0,e.firedAt+4).weather.routeGust.start,e.firedAt);
});

for(const [seed,phases] of [[2136,'takeoff takeoff'],[371,'approach approach'],[1304,'takeoff approach'],[30,'approach']]){
 test('integrated windows and cruise cut: '+phases,()=>{
  const s=route(seed),ids=events(s).map(e=>e.id);
  assert.equal(events(s).map(e=>e.phase).join(' '),phases);
  fly(s,s=>events(s).every(e=>e.firedAt!=null));
  const list=events(s);
  assert.deepEqual(list.map(e=>e.id),ids);
  if(list.length===2)assert(list[1].firedAt-list[0].firedAt>=20);
  if(phases.includes('approach'))assert(s.airline.cruiseSkipped&&s.weather.approach);
  if(seed===30){
   assert(!s.systems.autoThrustAvailable&&s.systems.thrustLocked);
   setDetent(s,'CL');advanceFlight(s,{},.02);
   assert.equal(list[0].status,'manual');
  }
  if(seed===1304){
   fly(s,s=>!!s.result);
   assert(s.result.levelCleared,s.result.title);
   assert(events(s).every(e=>e.status==='passed'));
  }
 });
}

test('go-around pauses the second event until the next final',()=>{
 const s=route(371);
 fly(s,s=>events(s)[0].firedAt!=null);
 const first=events(s)[0].firedAt;
 assert(beginGoAround(s));
 fly(s,s=>s.route?.active&&!s.route.inFinal);
 assert.equal(events(s)[1].status,'pending');
 fly(s,s=>events(s)[1].firedAt!=null);
 assert(s.route.inFinal);
 assert.equal(events(s)[0].firedAt,first);
 assert.equal(events(s).length,2);
});

test('pre-existing failure, expired window and early termination are never rerolled',()=>{
 const s=route(4);
 s.engines[1].status='failed';s.airborne=true;s.verticalSpeed=5;
 s.ground.takeoffCleared=true;s.airline.phase='climb';
 advanceAirlineEvents(s,700);advanceAirlineEvents(s,3100);
 assert.deepEqual(events(s).map(e=>e.status),['conflict','missed']);
 const early=route(371);early.result={success:false};assessAirlineEvents(early);
 assert(events(early).every(e=>e.status==='ended'));
});

test('staggered thrust failure and gust wait for takeover, replay preserves both IDs and lock',()=>{
 const s=route(210),r=new FlightRecording();
 s.airline.phase='climb';s.airborne=true;s.verticalSpeed=5;s.ground.takeoffCleared=true;
 for(const engine of s.engines){engine.status='running';engine.command=.42;}
 const tick=()=>{
  advanceAirlineEvents(s,1600);assessAirlineEvents(s);
  updateFlightAlerts(s);r.observe(s);
 };
 r.observe(s);s.time=.02;tick();
 assert(s.systems.thrustLocked);
 confirmAction(s);
 assert.match(t(getInstruction(s),'en'),/42%/);
 for(let i=1;i<=21;i++){s.time+=1;tick();}
 assert.equal(events(s)[1].status,'pending');
 setDetent(s,'CL');s.time+=.02;tick();
 assert.equal(events(s)[1].status,'active');
 assert.equal(events(s)[0].status,'manual');
 const locked=r.sample(0,1.02);
 assert(locked.systems.thrustLocked);
 assert.equal(locked.systems.heldCommands[0],.42);
 assert.equal(locked.airline.eventPlan.events[0].acknowledgedAt,.02);
 const latest=r.sample(0,s.time);
 assert(!latest.systems.thrustLocked);
 assert.equal(latest.weather.routeGust.start,s.time);
 assert.equal(latest.airline.eventPlan.events[1].id,events(s)[1].id);
 assert(!r.sample(0,0).weather.routeGust);
});

test('paired engine failure prevents another event until acknowledged and clear of hazards',()=>{
 const s=route(4);
 s.airline.phase='climb';s.airborne=true;s.verticalSpeed=5;
 for(const engine of s.engines)engine.status='running';
 advanceAirlineEvents(s,1600);
 assert(events(s).every(e=>e.status==='pending'));
 s.ground.takeoffCleared=true;
 advanceAirlineEvents(s,1600);updateFlightAlerts(s);
 s.time+=21;advanceAirlineEvents(s,1600);
 assert.equal(events(s)[1].status,'pending');
 confirmAction(s);s.terrain.level=2;advanceAirlineEvents(s,1600);
 assert.match(getInstruction(s),/PULL UP/);
 assert.equal(events(s)[1].status,'pending');
 s.terrain.level=0;advanceAirlineEvents(s,1600);
 assert.equal(events(s)[1].status,'active');
 assert.equal(s.engines.filter(e=>e.status==='failed').length,1);
});

test('route plan compatibility: fixed seed population covers both phase orders independently',t=>{
 const s=route(0),total=100000,counts=[0,0,0],pairs=[0,0,0,0];
 for(let eventSeed=0;eventSeed<total;eventSeed++){
  const {events}=planAirlineEvents(s,{eventSeed});
  assert(events.length<=2);
  counts[events.length]++;
  if(events.length!==2)continue;
  const [a,b]=events;
  assert.notEqual(a.id,b.id);
  assert(a.type==='gust'||b.type==='gust');
  pairs[2*Number(a.phase==='approach')+Number(b.phase==='approach')]++;
 }
 t.diagnostic('Counts (0/1/2): '+counts.join('/')+'; pairs (TT/TA/AT/AA): '+pairs.join('/'));
 for(const [i,expected] of [.70,.21,.09].entries())assert(Math.abs(counts[i]/total-expected)<.01);
 for(const n of pairs)assert(Math.abs(n/counts[2]-.25)<.025);
});

test('route plan compatibility: legacy replay seeks without generating a plan or gust',()=>{
 const s=route(0),recording=new FlightRecording();
 delete s.airline.eventPlan;
 recording.observe(s);
 s.time=.5;recording.observe(s);
 const segment=recording.segments[0];
 delete segment.base.airline.eventPlan;
 delete segment.audio.routeEvents;
 for(const time of [.5,0,.25]){
  const frame=recording.sample(0,time);
  assert.equal(frame.time,time);
  assert.equal(frame.airline.origin,s.airline.origin);
  assert.equal(frame.airline.eventPlan,undefined);
  assert.equal(frame.weather.routeGust,undefined);
  assert.equal(frame.weather.wind.speedKt,s.weather.wind.speedKt);
 }
});
