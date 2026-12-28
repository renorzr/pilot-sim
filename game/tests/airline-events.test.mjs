import {clearanceFor,updateATC} from '../src/comms/atc.js';
import {airportOf,runwayOf} from '../src/airports/registry.js';
import {FT,NM,RAD} from '../src/sim/constants.js';
import {altitudeMSLFt,selectedAltitudeMSLFt} from '../src/sim/altitude.js';
import {canSkipCruise,updateAirline} from '../src/missions/airline.js';
import {geoBearing,geoDistance} from '../src/missions/route-geography.js';
import {createCruiseTransition,advanceCruiseTransition,commitCruiseTransition} from '../src/views/cruise-transition.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,skipCruise,saveCheckpoint,restoreCheckpoint,confirmAction,beginGoAround,getInstruction,setDetent,radioAltitude,toggleAP,toggleAutoThrust,cycleAutoBrake,stepFlaps,toggleGear} from '../src/flight.js';
import {drawLevels,candidates,eventInstruction,planAirlineEvents,advanceAirlineEvents,assessAirlineEvents} from '../src/missions/airline-events.js';
import {sampleWeather} from '../src/sim/weather.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {t} from '../src/i18n/index.js';
import {flySelectedAircraft} from './helpers/selected-aircraft-pilot.mjs';
import {pilotInput} from './pilot.mjs';

import {eventCatalog,eventHint} from '../src/missions/event-catalog.js';
import {emergencyOptions,redirectFlight,emergencyLanding} from '../src/missions/airline-emergency.js';
import {indicatedAirspeed} from '../src/sim/air-data-sensors.js';
import {stepConfiguration} from '../src/sim/configuration.js';
import {engineCapacity,setEngineStatus} from '../src/sim/engines.js';
import {observeEmergency} from '../src/comms/emergency.js';
import {queueRadio,clipUrl,updateRadio,setRadioLanguage} from '../src/comms/radio.js';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import signals from '../src/comms/route-signals.json' with {type:'json'};

const route=(eventSeed,options={})=>createFlight(null,{levelId:'pkx-hgh',eventSeed,...options});
const events=s=>s.airline.eventPlan.events;
function fly(s,done,max=1500){
 for(let i=0;i<max*50&&!done(s)&&!s.result;i++)advanceFlight(s,pilotInput(s),.02);
 assert(done(s),JSON.stringify([s.time,s.airline.phase,s.result?.title,events(s)]));
}

test('independent thresholds, disabled switch, isolated missions and engine layouts',()=>{
 const offsets=[-Number.EPSILON,0,Number.EPSILON];
 for(const second of offsets)for(const third of offsets){
  const rolls=[1-Number.EPSILON/2,.4+second,.2+third];
  assert.deepEqual(drawLevels(()=>rolls.shift()),[true,second<0,third<0]);
  assert.equal(rolls.length,0);
 }
 const off=route(1181,{randomEvents:false}),on=route(1181);
 assert(!off.airline.eventPlan.enabled);assert.equal(events(off).length,0);
 assert.equal(events(on).length,3);assert.deepEqual(off.weather,on.weather);
 for(const levelId of ['takeoff','history-us1549','xiaoshan-landing'])assert(!route(4,{levelId}).airline);
 for(const model of ['a319','a320','a380','a330-342']){
  const s=route(1181,{aircraft:{model}});
  assert.deepEqual(s.airline.eventPlan,planAirlineEvents(s,{eventSeed:1181}));
  assert.deepEqual([1,2,3].map(i=>candidates(s,i,[]).length),[9,11,model==='a380'?6:7]);
 }
});

const engineEvent=s=>events(s).find(e=>e.level===3);
test('single engine failure survives checkpoint and rewind without a second draw',()=>{
 const s=route(131);
 fly(s,s=>s.airborne&&radioAltitude(s)>300);
 saveCheckpoint(s,'climb');
 const hit=s=>engineEvent(s).status==='active';
 fly(s,hit,60);
 const e=engineEvent(s),before=restoreCheckpoint(s);
 assert.equal(engineEvent(before).status,'pending');
 fly(before,hit,60);
 assert.equal(engineEvent(before).id,e.id);
 assert.equal(engineEvent(before).firedAt,e.firedAt);
 assert.equal(s.engines[e.engine].thrustN,0);
 assert(s.alerts.items.some(v=>v.eventId===e.id));
 assert.match(t(eventInstruction(s),'en'),/Engine failure/);
 if(s.flightEnvelope.conditions.length)assert.equal(getInstruction(s),s.flightEnvelope.conditions[0].label);
 confirmAction(s);saveCheckpoint(s,'failure');
 const after=restoreCheckpoint(s);
 advanceFlight(after,{},.02);
 assert.equal(after.engines[e.engine].status,'failed');
 assert.equal(engineEvent(after).acknowledgedAt,e.firedAt);
 assert.equal(engineEvent(after).firedAt,e.firedAt);
});

test('gust and alert seeking follows recorded time, including expiration',()=>{
 const s=route(24),r=new FlightRecording();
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
  sampleWeather({...during.weather,routeCells:null},during,during.time).wind.x);
 assert(!r.sample(0,e.firedAt-.5).weather.routeCells);
 assert(!r.sample(0,s.time).weather.routeCells);
 assert.equal(r.sample(0,e.firedAt+4).weather.routeCells[e.id].start,e.firedAt);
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

for(const [seed,phase] of [[24,'climb'],[31,'approach']])test('continuous LGA–JFK: level 1 gust during '+phase,t=>{
 const s=route(seed,{levelId:'lga-jfk',aircraft:{model:'a319'}});
 const [planned]=events(s);
 assert.equal(planned.level,1);
 assert.equal(planned.type,'gust');
 let observed=false;
 flySelectedAircraft(s,{skip:false,taxiSkip:false,onStep(f){
  // Allow the continuous A319 arrival to slow from 215 kt before the
  // 1,000 ft gate. Keep both the gust and the real stability checks.
  if(f.mode==='landing'&&f.airborne&&!f.gear&&f.z<14500)toggleGear(f);
  const e=events(f)[0];
  if(observed||e.firedAt==null||f.time<e.firedAt+1)return;
  assert.equal(f.airline.phase,phase);
  assert.equal(e.id,planned.id);
  assert(f.alerts.items.some(a=>a.eventId===e.id&&a.label===eventCatalog.gust.label));
  assert.equal(f.weather.routeCells[e.id].start,e.firedAt);
  assert.notEqual(sampleWeather(f.weather,f,f.time).wind.x,sampleWeather({...f.weather,routeCells:null},f,f.time).wind.x);
  observed=true;
 }});
 assert(observed);
 assert.equal(events(s)[0].status,'passed');
 assert(s.result?.levelCleared,s.result?.title);
 assert.equal(s.airline.arrivalMode,'continuous');
 assert.equal(s.airline.phase,'complete');
 assert(s.touchdown&&s.landed&&s.airportId===s.airline.destination);
 t.diagnostic(JSON.stringify({seed,phase,firedAt:events(s)[0].firedAt,completedAt:s.time}));
});

// Reuse real route windows for population testing. Include manual AP-off
// flights, pending conflicts and every enabled seed, including all level combinations.
test('100k seeded flights: independent hits, conditional uniformity, caps and actual activations',t=>{
 const normal=route(0,{randomEvents:false}),windows=[];
 for(const condition of [s=>s.airborne&&radioAltitude(s)>750,s=>s.mode==='landing'&&s.z<=13000,s=>s.mode==='landing'&&s.z<=3200,s=>s.z<=2000]){
  fly(normal,condition);
  assert.equal(events(normal).length,0);
  assert(!normal.alerts.items.some(a=>a.eventId));
  windows.push({height:radioAltitude(normal),phase:normal.airline.phase,time:normal.time,airborne:normal.airborne,
   mode:normal.mode,x:normal.x,z:normal.z,verticalSpeed:normal.verticalSpeed,gear:normal.gear,gearPosition:normal.gearPosition,
   flapPosition:normal.flapPosition,autoPilot:normal.autoPilot,autoThrust:normal.autoThrust,autoThrustActive:normal.autoThrustActive});
 }
 const s=route(0),total=100000,masks=Array(8).fill(0),pools=new Map();
 let fired=0;
 function count(pool,type){
  const key=pool.join(',');
  if(!pools.has(key))pools.set(key,new Map(pool.map(k=>[k,0])));
  const counts=pools.get(key);
  assert(counts.has(type),type+' outside '+key);
  counts.set(type,counts.get(type)+1);
 }
 for(let eventSeed=0;eventSeed<total;eventSeed++){
  const p=planAirlineEvents(s,{eventSeed}),list=p.events,mask=p.hits.reduce((m,v,i)=>m+(v<<i),0);
  masks[mask]++;
  assert.equal(list[0]?.level,1);
  assert.deepEqual(list.map(e=>e.level),[1,2,3].filter(level=>p.hits[level-1]));
  for(const [i,e] of list.entries())count(candidates(s,e.level,list.slice(0,i)),e.type);
  const live={airline:{eventPlan:p},systems:{...s.systems},engines:s.engines.map(e=>({...e,status:'running'})),
   ground:{takeoffCleared:true},weather:{...s.weather},airData:s.airData,y:s.y,mission:{},landingConfig:s.landingConfig,vapp:s.vapp};
  for(const w of windows){
   Object.assign(live,w);live.airline.phase=w.phase;
   advanceAirlineEvents(live,w.height);
  }
  const e=list[0];
  if(e.firedAt!=null)fired++;
  if(e.originalType==='apOff'&&e.phase==='approach'&&list.length===1){
   count(candidates(s,1,[]).filter(k=>k!=='apOff'),e.type);
  }
 }
 t.diagnostic(JSON.stringify({total,fired,masks,pools:pools.size}));
 assert.equal(fired,total);
 // Bits 0, 1 and 2 represent levels 1, 2 and 3 respectively.
 const expectedRates=[0,.48,0,.32,0,.12,0,.08];
 for(const [mask,n] of masks.entries()){
  const expected=total*expectedRates[mask];
  if(!expected)assert.equal(n,0);
  else assert(Math.abs(n-expected)<4*Math.sqrt(expected),'mask '+mask+': '+n);
 }
 assert(pools.has(candidates(s,2,[{type:'light'}]).join(',')));
 assert(pools.has(candidates(s,1,[]).filter(k=>k!=='apOff').join(',')));
 for(const [key,map] of pools){
  const values=[...map.values()],mean=values.reduce((a,b)=>a+b,0)/values.length;
  assert(values.every(n=>Math.abs(n-mean)<4*Math.sqrt(mean)),key+' counts '+values);
 }
});

function short(...types){
 const s=createFlight('landing',types.includes('gear')?{scenario:'full'}:{}),a=route(0).airline;
 s.airline=a;a.navigation.complete=true;a.phase='approach';s.mission={kind:'airline'};
 s.autoPilot=true;s.autoThrustActive=true;
 a.eventPlan.events=types.map((type,i)=>({id:'short-'+i,level:eventCatalog[type].level,phase:'approach',distanceM:4000,status:'pending',type,engine:0}));
 if(types.includes('gear')){s.levelId='pkx-hgh';s.gear=true;s.gearPosition=0;a.eventPlan.events[0].distanceM=18500;}
 if(types.includes('flaps'))s.flapPosition=2;
 return s;
}
for(const [type,def] of Object.entries(eventCatalog))test('short final: '+def.name,()=>{
 const s=short(type),e=events(s)[0],r=new FlightRecording();
 r.observe(s);advanceFlight(s,{},.02);r.observe(s);
 assert.equal(e.status,'active');assert.equal(e.type,type);
 assert(s.alerts.items.some(a=>a.eventId===e.id&&a.label===(type==='engine'?'ENG 1 FAIL':def.label)));
 assert.equal(getInstruction(s),eventHint(type));assert(!/\p{Script=Han}/u.test(t(eventHint(type),'en')));
 const frame=r.sample(0,s.time);
 assert.equal(frame.airline.eventPlan.events[0].firedAt,s.time);
 assert(frame.alerts.items.some(a=>a.eventId===e.id));
 assert(!r.sample(0,.01).airline.eventPlan.events[0].firedAt);
 confirmAction(s);assert.equal(e.acknowledgedAt,s.time);
 if(def.duration){
  const base=structuredClone(s.weather);delete base.routeCells;delete base.routeBase;
  for(let i=0;i<199;i++){advanceFlight(s,{},.02);r.observe(s);}
  const w=s.weather,wind=sampleWeather(w,s,s.time).wind;
  if(['rain','storm','fog','mist','cloud'].includes(type)){
   assert(w.visibility<base.visibility);
   if(type==='rain'||type==='storm')assert(w.rain>0&&w.runwayFriction<base.runwayFriction);
   if(type==='cloud')assert(w.cloudBase<100);
  }else assert.notDeepEqual(wind,sampleWeather(base,s,s.time).wind);
  const during=r.sample(0,s.time);
  assert.equal(during.time,s.time);
  assert.equal(during.weather.runwayFriction,w.runwayFriction);
  assert.equal(during.systems.visualReferences,s.systems.visualReferences);
  for(const axis of ['x','y','z'])assert(Math.abs(during.airData.wind[axis]-wind[axis])<.01);
  s.time=e.firedAt+def.duration+.01;assessAirlineEvents(s);
  assert.equal(e.status,'passed');assert.deepEqual(w,base);return;
 }
 switch(type){
  case 'apOff':case 'ap':
   assert(!s.autoPilot);toggleAP(s);assert.equal(s.autoPilot,type==='apOff');break;
  case 'athrOff':case 'thrust':
   assert(!s.autoThrust);toggleAutoThrust(s);assert.equal(s.autoThrust,type==='athrOff');
   if(type==='thrust'){assert(frame.systems.thrustLocked);setDetent(s,'CL');assert(!s.systems.thrustLocked);}break;
  case 'gear':
   assert.equal(s.gearPosition,0);assert(frame.systems.gearFailure);
   assert(beginGoAround(s));toggleGear(s);toggleGear(s);stepConfiguration(s,1);assert(s.gearPosition>0);break;
  case 'flaps':assert(!stepFlaps(s));assert.equal(s.flapPosition,2);break;
  case 'brake':assert(!cycleAutoBrake(s));assert.equal(s.autoBrake,'OFF');assert(frame.systems.autoBrakeUnavailable);break;
  case 'ils':assert(!s.locCaptured&&!s.gsCaptured&&!s.systems.ils.localizer&&!s.autoPilot);break;
  case 'limit':assert.equal(frame.systems.thrustLimit,.7);assert(engineCapacity(s,s.engines[0])<engineCapacity({...s,systems:{}},s.engines[0])*.71);break;
  case 'engine':case 'dual':
   assert.equal(s.engines.filter(e=>e.thrustN===0).length,type==='engine'?1:2);
   assert.equal(frame.engines[0].status,'failed');assert.equal(r.sample(0,.01).engines[0].status,'running');break;
  case 'bird':assert(s.engines[0].health<.5&&s.engines[0].thrustN>0&&s.engines[0].thrustN<s.engines[1].thrustN);break;
  case 'hyd':{
   const healthy=structuredClone(s);healthy.systems.hydraulicFailure=false;
   for(const v of [s,healthy]){v.gear=false;v.flaps=0;stepConfiguration(v,1);}
   assert(s.gearPosition>healthy.gearPosition&&s.flapPosition>healthy.flapPosition&&frame.systems.brakeEffectiveness<1);break;
  }
  case 'speed':
   assert(!s.autoPilot&&!s.autoThrust&&Math.abs(indicatedAirspeed(s)-s.speed)>20);
   assert(Math.abs(indicatedAirspeed(frame)-indicatedAirspeed(s))<.01);
   s.time+=53;advanceAirlineEvents(s,300);assessAirlineEvents(s);
   assert(!s.airDataSensors&&s.systems.apAvailable&&s.systems.autoThrustAvailable);break;
  default:assert.fail(type);
 }
});

test('same-tick weather overlap, descending alert priority, independent expiry and seeking',()=>{
 const s=short('rain','fog','shear'),r=new FlightRecording();
 r.observe(s);advanceFlight(s,{},.02);r.observe(s);
 assert.equal(s.alerts.items.filter(a=>a.eventId).length,3);
 assert.deepEqual(r.events.filter(e=>e.type==='fault').map(e=>e.eventId),events(s).map(e=>e.id));
 assert.equal(getInstruction(s),eventHint('shear'));
 confirmAction(s);assert.equal(events(s).filter(e=>e.acknowledgedAt!=null).length,1);
 r.observe(s);
 assert.equal(r.events.filter(e=>e.type==='fault').length,3);
 assert.equal(getInstruction(s),eventHint('fog'));
 confirmAction(s);assert.equal(getInstruction(s),eventHint('rain'));
 for(let i=0;i<820;i++){advanceFlight(s,{},.02);r.observe(s);}
 assert.equal(events(s)[2].status,'passed');assert.equal(s.weather.visibility,370);assert(s.weather.rain>0);
 for(const time of [16,5,0,9]){
  const v=r.sample(0,time);
  assert.equal(Object.keys(v.weather.routeCells||{}).length,time===0?0:time===16?2:3);
  assert.equal(v.weather.runwayFriction,time===0?1:.76);
 }
});

test('real climb triggers three compatible events before acknowledgement, then routes to origin or alternate',()=>{
 const s=route(1181,{levelId:'jfk-pkx'});
 const ids=events(s).map(e=>e.id);
 fly(s,f=>events(f).every(e=>e.firedAt!=null));
 assert.deepEqual(events(s).map(e=>e.phase),Array(3).fill('takeoff'));
 assert(s.systems.hydraulicFailure&&s.systems.thrustLimit<1);
 assert.equal(s.alerts.items.filter(v=>v.eventId&&!v.acknowledged).length,3);
 const choices=emergencyOptions(s);
 assert.deepEqual(choices.map(c=>c.kind),['return','divert']);
 for(const {kind,airport} of choices){
  const f=structuredClone(s),position=[f.x,f.y,f.z];
  assert(redirectFlight(f,airport.id));
  assert.deepEqual([f.x,f.y,f.z],position);
  assert.equal(f.airline.diversion.kind,kind);
  advanceFlight(f,{},.02);
  assert.equal(f.airportId,airport.id);assert.equal(f.airline.navigation.kind,'arrival');
  assert(f.airline.navigation.points.length>0&&f.systems.hydraulicFailure);
  assert.deepEqual(events(f).map(e=>e.id),ids);
  assert(!emergencyLanding(f));assert(!f.result);
 }
});

test('triple final after a cruise cut, go-around and checkpoint retain identity and timing',()=>{
 const s=route(8304),ids=events(s).map(e=>e.id);
 fly(s,f=>events(f).every(e=>e.firedAt!=null));
 assert(s.airline.cruiseSkipped&&s.systems.autoBrakeUnavailable&&s.systems.hydraulicFailure);
 assert.deepEqual(events(s).map(e=>e.phase),Array(3).fill('approach'));
 const times=events(s).map(e=>e.firedAt);
 assert(beginGoAround(s));
 const after=restoreCheckpoint(s);
 for(let i=0;i<100;i++)advanceFlight(after,pilotInput(after),.02);
 assert.deepEqual(events(after).map(e=>e.id),ids);
 assert.deepEqual(events(after).map(e=>e.firedAt),times);
 assert(after.systems.autoBrakeUnavailable&&after.systems.hydraulicFailure);
});

test('emergency declarations reflect power and clearance and retain each recorded pilot',()=>{
 for(const [type,level] of [['engine','distress'],['dual','distress'],['bird','urgency'],['flaps','urgency']]){
  const s=short(type);advanceFlight(s,{},.02);
  assert.equal(s.radio.emergency.level,level);
  const line=s.radio.pending.find(l=>l.role==='pilot'&&l.emergency);
  assert.equal(line.speakerVoice,s.radio.pilotVoice);
  assert(!/左发|二七|二档/.test(line.text));
  assert.equal(line.text.split(level==='distress'?'MAYDAY':'PAN PAN').length,4);
  if(type==='engine'){
   s.terrain.clearanceFt=1600;s.verticalSpeed=1;s.speed=90;
   for(let i=0;i<21;i++)observeEmergency(s,1,queueRadio);
   assert.equal(s.radio.emergency.level,'urgency');assert.equal(s.engines[0].status,'failed');
  }
 }
 for(const [voice,clips] of Object.entries(signals))for(const [id,item] of Object.entries(clips)){
  const url=clipUrl(id,voice==='en'?'en':'zh',voice);
  const media=readFileSync(new URL('../../public'+url.split('?')[0],import.meta.url));
  assert.equal(createHash('sha256').update(media).digest('hex'),item.sha256);
 }
});

test('forced, return and alternate landings require actual touchdown and a stop, never route credit',()=>{
 for(const kind of ['forced','return','divert']){
  const s=short(...(kind==='forced'?['dual']:[]));
  s.airline.destination=s.airportId;s.airline.arrivalReached=true;
  if(kind!=='forced')s.airline.diversion={kind,target:s.airportId};
  else events(s)[0].distanceM=650;
  const r=new FlightRecording();
  let rolling=false;
  for(let i=0;i<5000&&!s.result;i++){
   advanceFlight(s,pilotInput(s),.02);r.observe(s);
   if(s.landed&&s.airData.groundSpeed>1){rolling=true;assert(!s.result);}
  }
  assert.equal(s.result?.disposition,kind,s.result?.title);
  assert(rolling&&s.touchdown&&s.airData.groundSpeed<.6&&!s.result.levelCleared);
  assert.equal(r.sample(0,s.time).result.disposition,kind);
 }
});

test('mixed phases preserve fired IDs across the manual cruise cut',()=>{
 const s=route(667),ids=events(s).map(e=>e.id);
 fly(s,f=>events(f)[0].firedAt!=null);const first=events(s)[0].firedAt;
 fly(s,f=>events(f)[1].firedAt!=null);
 assert(s.airline.cruiseSkipped&&s.systems.autoBrakeUnavailable);
 assert.equal(events(s)[0].firedAt,first);assert.equal(events(s)[0].status,'passed');
 assert.deepEqual(events(s).map(e=>e.id),ids);
});

test('a pending event survives a real circuit after the first final',()=>{
 const s=route(4503);
 fly(s,f=>events(f)[0].firedAt!=null);
 const first=events(s)[0].firedAt,id=events(s)[1].id;
 assert(beginGoAround(s));
 fly(s,f=>f.route?.active&&!f.route.inFinal);
 assert.equal(events(s)[1].status,'pending');
 fly(s,f=>events(f)[1].firedAt!=null);
 assert(s.route.inFinal&&events(s)[1].id===id&&events(s)[0].firedAt===first);
});

test('dual loss during an actual airline final ends only after runway contact and deceleration',()=>{
 const s=route(949);
 fly(s,f=>!!f.result);
 assert.equal(s.result.disposition,'forced',s.result.title);
 assert(s.touchdown&&s.airData.groundSpeed<.6&&s.radio.fired['route-mayday']);
});

test('powered diversion and return follow live guidance to their actual runway and stop',()=>{
 const departure=route(4,{levelId:'jfk-pkx'});
 fly(departure,s=>radioAltitude(s)>=2700);
 assert.equal(emergencyOptions(departure).length,2);
 for(const {kind,airport} of emergencyOptions(departure)){
  const s=structuredClone(departure);
  assert(redirectFlight(s,airport.id));
  fly(s,f=>!!f.result,1800);
  assert.equal(s.result.disposition,kind,kind+' '+s.result.title);
  assert(s.airportId===airport.id&&s.touchdown&&!s.result.levelCleared);
 }
});

test('disabled, missed and ended windows cannot fire and failed equipment only reselects within its level',()=>{
 const s=route(131);
 Object.assign(s,{airborne:true,verticalSpeed:5});s.airline.phase='climb';s.ground.takeoffCleared=true;
 s.engines.forEach(e=>e.status='running');s.engines[1].status='failed';
 const p=s.airline.eventPlan,id=engineEvent(s).id;
 p.enabled=false;advanceAirlineEvents(s,700);assert.equal(engineEvent(s).status,'pending');
 p.enabled=true;advanceAirlineEvents(s,700);
 const e=engineEvent(s);assert.equal(e.originalType,'engine');assert.equal(e.id,id);
 assert.equal(eventCatalog[e.type].level,3);assert(!['engine','bird','dual'].includes(e.type));
 const late=route(24);late.airline.phase='climb';advanceAirlineEvents(late,3101);
 assert.equal(events(late)[0].status,'missed');
 const early=route(24);early.result={success:false};assessAirlineEvents(early);
 assert.equal(events(early)[0].status,'ended');
});

test('A380: loss of one of four engines leaves three, no false twin-engine distress',()=>{
 const s=route(131,{aircraft:{model:'a380'}});
 s.airline.phase='climb';s.ground.takeoffCleared=true;s.airborne=true;s.verticalSpeed=5;
 s.engines.forEach(e=>e.status='running');
 const available=()=>s.engines.reduce((n,e)=>n+engineCapacity(s,e),0),before=available();
 advanceAirlineEvents(s,700);observeEmergency(s,.02,queueRadio);
 assert.equal(s.engines.filter(e=>e.status==='running').length,3);
 assert(Math.abs(available()/before-.75)<.001);assert.equal(s.radio.emergency.level,'urgency');
});

test('route shear needs sustained hazardous descent before MAYDAY',()=>{
 const s=short('shear');advanceFlight(s,{},.02);
 assert.equal(s.radio.emergency,null);
 s.verticalSpeed=-8;observeEmergency(s,1,queueRadio);assert.equal(s.radio.emergency,null);
 observeEmergency(s,.55,queueRadio);assert.equal(s.radio.emergency.event,'distress-wind');
});

test('low visibility at minimums requires a go-around cue even after acknowledgement',()=>{
 const s=short('fog');advanceFlight(s,{},.02);confirmAction(s);
 fly(s,f=>radioAltitude(f)<190,30);
 assert(!s.systems.visualReferences);assert.match(getInstruction(s),/MINIMUM/);
});

test('runway excursion cannot settle a diversion as safe',()=>{
 const s=short();s.airline.arrivalReached=true;s.airline.destination=s.airportId;
 s.airline.diversion={target:s.airportId,kind:'divert'};
 s.touchdown={time:0};s.airborne=false;s.landed=true;s.x=80;s.z=-120;s.airData.groundSpeed=.2;
 emergencyLanding(s);assert.equal(s.result.success,false);
});

test('time of day never consumes an event draw or changes hits, choices or counts',()=>{
 for(const levelId of ['sha-pvg','pkx-sin'])for(const seed of [0,2,3,8,73,1181]){
  const a=route(seed,{levelId,lightingRandom:()=>0});
  const b=route(seed,{levelId,lightingRandom:()=>.5});
  assert.notEqual(a.timeOfDay,b.timeOfDay);
  assert.deepEqual(a.airline.eventPlan,b.airline.eventPlan);
  assert.deepEqual(a.airline.eventPlan,planAirlineEvents(a,{eventSeed:seed}));
 }
});

for(const [levelId,target] of [['jfk-pkx','lga'],['hgh-pkx','hongqiao']]){
 test(levelId+' diversion resets qualification, preserves failures and settles once at the new runway',()=>{
  const s=route(495,{levelId});
  fly(s,canSkipCruise);
  const original=s.airline.destination;
  const alternate=emergencyOptions(s).find(o=>o.kind==='divert')?.airport;
  assert.equal(alternate?.id,target);
  const direct=structuredClone(s);
  assert(redirectFlight(direct,s.airline.origin));
  assert(direct.airline.arrivalReached&&direct.airline.phase==='arrival');
  assert(!canSkipCruise(direct)&&!createCruiseTransition(direct)&&!skipCruise(direct));

  assert(redirectFlight(s,target));
  const a=s.airline,n=a.navigation,tick=dt=>updateAirline(s,dt,{checkpoint:()=>{}});
  assert.equal(a.stableSeconds,0);assert(!canSkipCruise(s));
  assert.equal(a.diversion.original,original);
  assert.equal(n.arrivalRadial,geoBearing(alternate.data.airport,n.geoOrigin));
  tick(2.99);assert(!canSkipCruise(s)&&!createCruiseTransition(s)&&!skipCruise(s));
  s.engines[0].health=.5;tick(.01);assert.equal(a.stableSeconds,0);
  s.engines[0].health=.8;tick(2.99);assert(!canSkipCruise(s));
  tick(.01);assert(canSkipCruise(s));
  s.airDataSensors={};tick(.01);delete s.airDataSensors;
  assert.equal(a.stableSeconds,0);assert(!canSkipCruise(s));
  s.flightEnvelope.damage.structure=.12;
  if(target==='lga')s.flightEnvelope.gearJam=0;
  // The same-city route may hand off as soon as its scenery warms.
  for(let i=0;i<160;i++)advanceFlight(s,{},.02,{canEnterArrival:()=>false});
  assert(canSkipCruise(s)&&!a.cruiseSkipped&&s.systems.hydraulicFailure);
  assert(!createCruiseTransition(s,{automatic:true})&&!skipCruise(s,{automatic:true}));
  const p=createCruiseTransition(s),time=s.time,distance=geoDistance(n.geo,n.geoTarget);
  assert(Math.abs(distance-n.distanceToAirport)>100);
  for(let i=0;i<1000&&(p.phase!=='black'||p.radio.active||p.radio.pending.length||p.source.time+p.elapsed<p.radio.readyAt);i++)advanceCruiseTransition(p,.1);
  const sequence=s.radio.sequence,history=s.radio.history.length;
  s.terrain.level=1;assert(!commitCruiseTransition(p,s));s.terrain.level=0;
  assert.equal(s.time,time);assert.equal(a.skippedCruiseFuelKg,undefined);
  assert.equal(s.radio.sequence,sequence);assert.equal(s.radio.history.length,history);
  assert(commitCruiseTransition(p,s));
  const cut=s.airline,elapsed=distance/830000*3600;
  assert(Math.abs(s.time-time-elapsed)<1e-6);
  assert(Math.abs(cut.skippedCruiseFuelKg-elapsed*2500/3600)<1e-6);
  assert.equal(cut.cruiseSkipMode,'manual');assert.equal(cut.navigation.radial,n.arrivalRadial);
  assert.equal(s.airportId,target);assert.equal(s.runwayId,alternate.runway.id);
  assert(geoDistance(alternate.unproject(s.x,s.z),n.geoTarget)<.01);
  assert.equal(s.checkpoint.airportId,target);assert.equal(s.checkpoint.airline.diversion.target,target);
  assert(s.radio.pending.some(l=>l.event==='arrival-brief'&&l.unit===target+':approach'));
  assert.equal(s.radio.emergency.event,'route-pan');assert(s.systems.hydraulicFailure);
  assert.equal(s.engines[0].health,.8);if(target==='lga')assert.equal(s.flightEnvelope.gearJam,0);
  assert.equal(s.flightEnvelope.damage.structure,.12);
  assert.deepEqual(cut.eventPlan,a.eventPlan);assert.deepEqual(cut.diversion,a.diversion);
  assert(!commitCruiseTransition(p,s)&&!skipCruise(s));assert.equal(s.time,cut.previewStarted);
  assert.equal(cut.skippedCruiseFuelKg,s.checkpoint.airline.skippedCruiseFuelKg);
  fly(s,f=>f.airline.phase==='arrival');
  assert.equal(s.airline.navigation.kind,'arrival');assert.equal(s.airportId,target);
  if(target==='hongqiao'){
   fly(s,f=>!!f.result);
   assert.equal(s.result.disposition,'divert',s.result.title);
   assert(s.touchdown&&s.result.physicalSuccess&&!s.result.levelCleared&&s.result.score===0);
  }
 });
}

// Isolated ATC samples in the destination frame. Use the real seeded fault
// and radio queue, independently of the full flight / landing assessments.
function finalSample(destination='xiaoshan@24'){
 const s=route(6,{levelId:'pvg-hgh',runways:{xiaoshan:'24'},timePlan:{departure:'night',arrival:'night'}});
 const airport=airportOf(destination);
 Object.assign(s,{airportId:destination,runwayId:airport.runway.id,mode:'landing',ground:null,airborne:true,
  selectedAltitude:3000,x:4,z:3.7*NM,time:100,verticalSpeed:-2,speed:75});
 Object.assign(s.airline,{phase:'approach',destination,arrivalReached:true,navigation:{kind:'arrival',complete:true,points:[{alt:3000}]}});
 s.engines.forEach((_,i)=>setEngineStatus(s,i,'running'));
 s.y=runwayOf(s).ground+1767/FT-airport.elevationM;
 Object.assign(s.airData,{groundSpeed:77,groundTrack:3*RAD});
 s.radio.pending=[];
 return s;
}
function tickATC(s,seconds){
 for(let i=0;i<seconds*10;i++){s.time+=.1;updateATC(s,.1);updateRadio(s);}
}
function failILS(s){
 advanceAirlineEvents(s,(s.y-runwayOf(s).ground)*FT);
 assert.equal(s.systems.ils.glideSlope,false);
 assert.equal(s.gsCaptured,false);
}
for(const captured of [false,true])test('YJ1115 RWY 24: ILS fails '+(captured?'after':'before')+' G/S capture on visual final',()=>{
 const s=finalSample();
 assert.equal(s.airline.flight.number,'YJ1115');
 assert.equal(s.timeOfDay,'night');
 assert.equal(Math.round(altitudeMSLFt(s)),1767);
 assert.equal(Math.round(selectedAltitudeMSLFt(s)),3022);
 s.apprArmed=s.locCaptured=true;s.gsCaptured=captured;
 tickATC(s,7);
 assert.equal(s.atc.clearance.verticalMode,captured?'ils':'fixed');
 failILS(s);
 for(let i=0;i<35;i++){
  tickATC(s,1);
  assert.equal(s.atc.clearance.verticalMode,'visual');
  assert.equal(s.atc.clearance.altitude,null);
  s.z-=75;s.y-=4;
 }
 assert.equal(s.selectedAltitude,3000);
 assert.equal(s.atc.violations.length,0);
 assert(!s.atc.deviation&&!s.radio.active&&!s.radio.pending.length);
 assert(beginGoAround(s));
 tickATC(s,1);
 assert.equal(s.atc.clearance.key,'goaround');
 assert(s.atc.clearance.climb);
 assert.equal(s.atc.clearance.altitude,s.selectedAltitude);
});

test('visual final requires a current runway, visual contact and inbound geometry, even with a prior capture',()=>{
 const s=finalSample();s.gsCaptured=true;s.approachMonitor={issues:[]};failILS(s);
 for(const patch of [{z:0},{z:-30},{z:19000},{x:405},{runwayId:'07'},{airborne:false},
  {airData:{groundTrack:18*RAD,groundSpeed:75}},{airData:{groundTrack:Math.PI,groundSpeed:75}},
  {airline:{...s.airline,phase:'arrival'}},{airline:{...s.airline,destination:'xiaoshan'}}]){
  assert.equal(clearanceFor({...s,...patch}).altitude,3000);
 }
 tickATC(s,8);assert.equal(s.atc.clearance.verticalMode,'visual');
 s.systems.visualReferences=false;tickATC(s,7);
 assert.equal(s.atc.clearance.altitude,3000);
 assert.match(s.atc.deviation.text,/3022/);
 assert.equal(s.radio.active.event,'atc-low');
 assert(s.radio.pending.some(l=>l.event==='atc-low'));
 s.radio.pending.push({event:'atc-terrain',priority:1},{event:'engine',priority:2});
 s.systems.visualReferences=true;tickATC(s,.1);
 assert.equal(s.atc.clearance.verticalMode,'visual');
 assert(!s.radio.active&&!s.atc.deviation&&!s.atc.notified);
 assert.equal(s.atc.seconds,0);
 assert.deepEqual(s.radio.pending.map(l=>l.event),['atc-terrain','engine']);
 assert.deepEqual(s.atc.violations.map(v=>v.type),['low']);
 s.airData.groundTrack=22*RAD;tickATC(s,.1);
 assert.equal(s.atc.clearance.altitude,3000);
});

test('visual path uses the threshold datum and audible approach correction, not a fixed altitude readback',()=>{
 for(const destination of ['xiaoshan@24','shuangliu']){
  const s=finalSample(destination),r=runwayOf(s);
  const msl=(r.thresholdElevationM??airportOf(s).elevationM)+15.24+s.z*Math.tan(3*RAD);
  s.y=r.ground+msl-airportOf(s).elevationM;
  failILS(s);tickATC(s,15);
  assert(!s.atc.deviation);assert.equal(s.atc.violations.length,0);
  s.y-=80;tickATC(s,7);
  assert.equal(s.atc.deviation.type,'glide');
  assert.match(t(s.atc.deviation.text,'en'),/Below glide path/);
  assert.equal(s.radio.active.event,'atc-approach');
  assert.match(s.radio.active.text,/进近航迹.*复飞/);
  setRadioLanguage(s,'en');
  assert.match(s.radio.active.text,/correct approach track.*Go around/i);
  assert.deepEqual(s.atc.violations.map(v=>v.type),['glide']);
  s.terrain.level=2;s.terrain.escapeAltitudeFt=4100;tickATC(s,.1);
  assert.equal(s.atc.clearance.altitude,4100);assert.equal(s.atc.deviation.type,'terrain');
  assert.equal(s.selectedAltitude,3000);
 }
});

test('visual final retains speed, lateral and terrain protection through clearance changes',()=>{
 const s=finalSample();
 s.airline.approachClearance={revision:1,speedLimit:125};
 tickATC(s,10);
 assert.equal(s.atc.deviation.type,'speed');
 const seconds=s.atc.seconds;
 failILS(s);tickATC(s,3);
 assert(s.atc.seconds>seconds);
 assert.equal(s.atc.violations.at(-1).type,'speed');
 s.x=800;tickATC(s,7);
 assert.equal(s.atc.deviation.type,'approach');
 s.x=0;s.speed=60;s.terrain.level=2;s.terrain.escapeAltitudeFt=4100;
 tickATC(s,1);
 assert.equal(s.atc.clearance.verticalMode,'terrain');
 s.terrain.level=0;tickATC(s,2);
 assert.equal(s.atc.clearance.altitude,4100);
 tickATC(s,2);
 assert.equal(s.atc.clearance.verticalMode,'visual');
 assert.equal(s.atc.clearance.altitude,null);
});

test('crossing the threshold may continue an established flare, never initiate one',()=>{
 const s=finalSample();failILS(s);
 s.z=15;s.y=runwayOf(s).ground+16;
 tickATC(s,7);
 s.z=-200;s.y=runwayOf(s).ground+6;
 tickATC(s,7);
 assert.equal(s.atc.clearance.verticalMode,'visual');
 assert(!s.atc.deviation&&!s.atc.violations.length);
 s.systems.visualReferences=false;tickATC(s,.1);
 s.systems.visualReferences=true;tickATC(s,.1);
 assert.equal(s.atc.clearance.verticalMode,'fixed');
});
