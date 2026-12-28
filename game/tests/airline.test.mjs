import test from 'node:test';import assert from 'node:assert/strict';import {stat}from'node:fs/promises';import * as THREE from'three';
import {createFlight,advanceFlight,advanceSimulation,stepFlaps,KT,skipCruise,restoreCheckpoint,beginGoAround,setEngineStatus,FT}from'../src/flight.js';
import {AIRPORTS,XIAOSHAN,DAXING,airportOf}from'../src/airports/registry.js';
import {vertexHeight,terrainHeight,terrainConfig}from'../src/terrain/heightfield.js';
import {departureOf,groundActive,skipTaxi,skipAirportIntro}from'../src/missions/ground.js';
import {createDestinationPreview} from '../src/views/destination-preparation.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {createCruiseTransition,cruiseVisualFlight} from '../src/views/cruise-transition.js';
import {airlineRetryOptions,drawTimePlan,updateAirline,canSkipCruise,arrivalPreview,routeDistance}from'../src/missions/airline.js';
import {AIRLINE_ROUTES,AIRPORT_MISSIONS,LEVELS,nextLevel}from'../src/missions/catalog.js';
import {groundPilot}from'./ground-pilot.mjs';import {pilotInput,flyLevel}from'./pilot.mjs';
import {normalizeProgress,recommendedLevel,recordResult}from'../src/missions/progress.js';
import{radioPhrasePlan}from'../src/comms/phrases.js';
import {t}from'../src/i18n/index.js';
import{integratedCruise,integratedFixtures,cruiseSpec}from'./helpers/integrated-fixtures.mjs';import {setRadioLanguage,clipUrl}from'../src/comms/radio.js';
import xiaoshanRadio from'../src/comms/xiaoshan-radio.json' with{type:'json'};import airlineRadio from'../src/comms/airline-radio.json' with{type:'json'};
function until(s,predicate,input=pilotInput,max=1500){for(let i=0;i<max*50&&!predicate(s)&&!s.result;i++)advanceFlight(s,input(s),.02);assert(predicate(s),JSON.stringify({result:s.result,airline:s.airline,ground:s.ground}));return s;}
function cruiseReady(id='pkx-hgh'){return integratedCruise({levelId:id});}

test('two independent real-airport frames retain source runway geometry, labels and true bearings',()=>{
 assert.equal(AIRPORTS.length,11);assert.equal(XIAOSHAN.ident,'ZSHC');assert.equal(XIAOSHAN.iata,'HGH');assert.equal(XIAOSHAN.runway.id,'07');assert(XIAOSHAN.runway.width>44&&XIAOSHAN.runway.width<46);assert(XIAOSHAN.runway.length>3500&&XIAOSHAN.runway.length<3700);assert(XIAOSHAN.runway.heading>60&&XIAOSHAN.runway.heading<65);assert.notEqual(XIAOSHAN.data,DAXING.data);
 for(const airport of AIRPORTS){const source=airport.data.runways.find(r=>r.ends.some(e=>e.id===airport.runway.id));for(const end of source.ends){const e={...end,...end.threshold},p=airport.project(e.longitude,e.latitude),q=airport.unproject(p.x,p.z);assert(Math.abs(q.longitude-e.longitude)<1e-8&&Math.abs(q.latitude-e.latitude)<1e-8);if(e.id===airport.runway.id)assert(Math.hypot(p.x,p.z)<.001);else {assert(Math.abs(p.x)<.001);if(end.declaredDistances)assert.equal(airport.runway.length,source.ends.find(e=>e.id===airport.runway.id).declaredDistances.lda);else assert(Math.abs(p.z+airport.runway.length)<.001);}}}
 assert.equal(airportOf('training').runway.heading,270);
});
test('Xiaoshan uses its own source DEM triangles for rendered ground and terrain contact',()=>{
 const cfg=terrainConfig('xiaoshan'),g=new THREE.PlaneGeometry(cfg.width,cfg.depth,cfg.columns,cfg.rows);g.rotateX(-Math.PI/2);const p=g.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,vertexHeight(p.getX(i),p.getZ(i),'xiaoshan'));const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));m.updateMatrixWorld();
 for(const[x,z]of[[0,-100],[-1500,22000],[5000,13000],[-21000,-19300],[17000,-23200]]){const h=new THREE.Raycaster(new THREE.Vector3(x,10000,z),new THREE.Vector3(0,-1,0)).intersectObject(m)[0];assert(h);assert(Math.abs(h.point.y-terrainHeight(x,z,'xiaoshan'))<.02);}
 assert.equal(terrainHeight(0,-100,'xiaoshan'),0);assert(XIAOSHAN.data.dem.heights.some(h=>h>500));g.dispose();m.material.dispose();
});
test('Xiaoshan starts at source stand 251, preserves permissions and permits a complete manual taxi',()=>{
 const s=createFlight(null,{levelId:'xiaoshan-takeoff'}),d=departureOf(s);assert.equal(s.ground.stand,'251');assert.equal(s.x,d.stand.x);assert.equal(s.radio.pending[0].clip,'xiaoshan-preparation-0');assert.equal(s.radio.pending[0].text,xiaoshanRadio.zh.preparation[0][1]);
 until(s,s=>!groundActive(s),s=>groundPilot(s)||{});assert(s.ground.distance>2200&&!s.ground.skipped);assert(s.ground.heldShort&&s.ground.lineupComplete&&s.ground.manualEntryDistance>200);assert(Math.abs(s.x)<6);assert(!s.result);
});
for(const id of['xiaoshan-takeoff','xiaoshan-landing'])test(`${id} completes via physical controls with no normal-flight terrain alerts`,()=>{const s=flyLevel(createFlight(null,{levelId:id}),800);assert(s.result?.levelCleared,JSON.stringify(s.result));assert(!s.terrain.events.some(e=>e.level>0));if(id.endsWith('landing'))assert(s.landed&&s.gates.every(g=>g.passed&&!g.preset));});
for(const id of['pkx-hgh','hgh-pkx'])test(`${id} completes departure, explicit cruise cut, destination preparation and actual landing`,()=>{
 const s=createFlight(null,{randomEvents:false,levelId:id,pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g'});let captured=false;
 until(s,s=>!!s.result,s=>{
  if(!captured&&canSkipCruise(s)){integratedFixtures.remember(cruiseSpec({levelId:id}),s);captured=true;}
  // Follow the same early CONF 1 selection as the browser pilot. The
  // clean A320 needs room to slow down before the 1,000 ft gate.
  if(s.airline.phase==='approach'&&!s.landed&&!s.flaps&&s.z<19500&&s.speed*KT<228)stepFlaps(s);
  return pilotInput(s);
 },1600);
 assert(s.result?.levelCleared,JSON.stringify({result:s.result,gates:s.gates}));assert.equal(s.airportId,s.airline.destination);assert(s.airline.cruiseSkipped&&s.airline.phase==='complete');assert(s.airline.departureEvidence.manualEntryDistance>200);assert(s.landed&&s.touchdown.gearPosition>.98&&s.touchdown.checklistConfirmed);assert.equal(s.gates.filter(g=>g.passed&&!g.preset).length,2);assert(!s.terrain.events.some(e=>e.level>0));assert.equal(s.levelId,id);
});
test('cruise skip rejects gate, early climb and an unavailable engine; position is never moved by a rejected skip',()=>{
 const initial=createFlight(null,{randomEvents:false,levelId:'pkx-hgh'}),p={x:initial.x,y:initial.y,z:initial.z};assert(!skipCruise(initial));assert.deepEqual({x:initial.x,y:initial.y,z:initial.z},p);
 const s=cruiseReady();setEngineStatus(s,0,'failed');const pos={x:s.x,y:s.y,z:s.z};assert(!skipCruise(s));assert.deepEqual({x:s.x,y:s.y,z:s.z},pos);assert.equal(s.engines[0].status,'failed');assert.equal(s.airportId,'daxing');
});
test('cross-airport cut keeps mass, system failures, spool, language and departure evidence, never preconfigures landing',()=>{
 const s=cruiseReady();s.systems.autoThrustAvailable=false;s.systems.ils={localizer:false,glideSlope:false};s.engines[0].health=.8;setRadioLanguage(s,'en');const before={time:s.time,spool:s.engines.map(e=>e.spool),weight:s.weight};assert(skipCruise(s));assert.equal(s.airportId,'xiaoshan');assert.equal(s.weight,before.weight);assert.equal(s.radio.language,'en');assert.equal(s.engines[0].health,.8);assert.deepEqual(s.engines.map(e=>e.spool),before.spool);assert(!s.systems.autoThrustAvailable&&!s.systems.ils.localizer);assert.equal(s.gearPosition,0);assert.equal(s.flapPosition,0);assert(!s.autoPilot&&!s.apprArmed&&!s.landingChecklistConfirmed);assert(s.airline.navigation.kind==='arrival'&&Math.abs(Math.hypot(s.x,s.z)-28000)<.01);assert.equal(s.gates.length,0);assert(arrivalPreview(s));assert(s.time>before.time+4000);assert(s.airline.departureEvidence.takeoffCleared);assert(!skipCruise(s));
 const restored=restoreCheckpoint(s);assert.equal(restored.airportId,'xiaoshan');assert(restored.mission.practice);assert(!restored.systems.ils.localizer);assert.equal(restored.airline.destination,'xiaoshan');
});
test('arrival preview is pausable and freezes physical motion while radio and independent camera skip advance',()=>{
 const s=cruiseReady();assert(skipCruise(s));const p={x:s.x,y:s.y,z:s.z,velocity:structuredClone(s.velocity)};advanceSimulation(s,{},0);assert.deepEqual({x:s.x,y:s.y,z:s.z,velocity:s.velocity},p);assert(skipAirportIntro(s));assert(s.airline.introSkipped);for(let i=0;i<100;i++)advanceFlight(s,{throttle:1,pitch:1,steer:1},.02);assert.deepEqual({x:s.x,y:s.y,z:s.z,velocity:s.velocity},p);assert.equal(s.flapPosition,0);until(s,s=>s.airline.phase==='arrival',()=>({}));assert(!s.ground);assert.equal(s.airportId,'xiaoshan');
});
test('a destination go-around continues the same city flight and still requires a real subsequent landing',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'pkx-hgh'});let requested=false,returned=false;for(let i=0;i<100000&&!s.result;i++){const input=pilotInput(s);if(s.airline.phase==='approach'&&(s.y-2.8)*FT<700&&!requested){assert(beginGoAround(s));requested=true;}advanceFlight(s,input,.02);if(s.mission.recovery?.stage==='return')returned=true;}
 assert(requested&&returned);assert(s.result?.levelCleared,JSON.stringify(s.result));assert.equal(s.levelId,'pkx-hgh');assert.equal(s.airportId,'xiaoshan');assert(s.landed&&s.airline.cruiseSkipped);assert(s.airline.departureEvidence.takeoffCleared);
});
test('route menus and airport mission briefings have bilingual catalog coverage',()=>{for(const l of[...AIRLINE_ROUTES,...AIRPORT_MISSIONS])for(const x of[l.title,l.category,l.duration,l.goal,l.focus,l.description,l.keys,...l.objectives])assert(!/\p{Script=Han}/u.test(t(x,'en')),x);assert(routeDistance('daxing','xiaoshan')>1000&&routeDistance('daxing','xiaoshan')<1200);assert.equal(routeDistance('daxing','xiaoshan'),routeDistance('xiaoshan','daxing'));});
test('new self-hosted radio assets match language timing, airport/runway and cache fingerprints',async()=>{for(const[prefix,pack]of[['xiaoshan',xiaoshanRadio],['airline',airlineRadio]])for(const lang of['zh','en'])for(const[key,lines]of Object.entries(pack[lang]))for(let i=0;i<lines.length;i++){const id=`${prefix}-${key}-${i}`;assert(pack.durations[lang][id]>0);assert((await stat(new URL(`../../public/assets/radio/${lang==='en'?'en/':''}${id}.mp3`,import.meta.url))).size>1000);const plan=radioPhrasePlan(id,lang,null);assert(clipUrl(id,lang).includes(plan?.source.kind==='assembled'?plan.source.sha256.slice(0,16):pack.version));assert(!/\p{Script=Han}/u.test(t(lines[i][1],'en')));}});
test('city routes and airport practices do not change the 18 A320 training records or recommendations',()=>{assert.equal(LEVELS.length,18);assert.equal(AIRPORT_MISSIONS.length,22);assert.equal(AIRLINE_ROUTES.length,110);const p=normalizeProgress({levels:{takeoff:{bestScore:95},'daxing-takeoff':{bestScore:90,revision:2},'pkx-hgh':{bestScore:97}}});assert.equal(recommendedLevel(p).id,'taxi');assert.equal(p.levels['daxing-takeoff'].bestScore,90);assert.equal(p.levels['pkx-hgh'].bestScore,97);assert.equal(nextLevel('pkx-hgh').id,'hgh-pkx');assert.equal(nextLevel('hgh-pkx').id,'pkx-sin');assert.equal(nextLevel('lax-landing').id,'lga-takeoff');});

test('manual cut carries weather, damage and archived assessments through preview and go-around retry',()=>{
 const s=cruiseReady();
 Object.assign(s.weather,{visibility:9100,cloudBase:840,rain:.36,overcast:.7,runwayFriction:.52,
  ambientTurbulence:0,timeOffset:17,gust:{seed:88,period:7,amplitude:.25},wind:{speedKt:6,directionDeg:192,vertical:.1}});
 s.flightEnvelope.damage.structure=.12;
 s.flightEnvelope.flapJam=s.flapPosition=.5;
 s.systems.ils.localizer=false;
 s.approachAttempts=[{reason:'earlier approach'}];
 s.landingAttempts=[{abortedAt:s.time-10}];
 s.taxiAssessment={penalty:2,events:[{points:2}]};
 s.mission.events.push({type:'fault',time:s.time});
 const before=structuredClone(s);
 assert(skipCruise(s));
 assert.equal(s.flapPosition,.5);
 assert.deepEqual(s.flightEnvelope,before.flightEnvelope);
 assert.deepEqual(s.alerts,before.alerts);
 assert.deepEqual(s.gates,[]);
 assert.equal(s.weather.approach,undefined);
 assert.equal(s.weather.referenceHeading,airportOf(s).runway.heading);
 assert.deepEqual(s.checkpoint.weather,s.weather);
 assert(s.checkpoint.radio.fired['arrival-brief']);
 until(s,s=>s.airline.phase==='arrival',()=>({}));
 assert(s.checkpoint.radio.fired['destination-established']);
 const installed=s.weather.approach;
 advanceFlight(s,{},.02);
 assert.equal(s.weather.approach,installed);
 s.weather.approach.startedAt=s.time;
 s.gates=[{height:1000,passed:false,issues:['speed']}];
 assert(beginGoAround(s,'unstable'));
 const r=restoreCheckpoint(s);
 assert(r.mission.practice&&r.goAround);
 assert.equal(r.mission.goAroundCount,1);
 assert.deepEqual(r.mission.recovery,s.mission.recovery);
 assert.deepEqual(r.weather.approach,s.weather.approach);
 assert.deepEqual(r.mission.events,before.mission.events);
 assert.equal(r.systems.ils.localizer,false);
 assert.deepEqual(r.airline.departureRouteEvidence,before.airline.navigation);
 assert.deepEqual(r.approachAttempts[0],before.approachAttempts[0]);
 assert.deepEqual(r.approachAttempts[1].gates,s.gates);
 for(const key of ['landingAttempts','taxiAssessment'])assert.deepEqual(r[key],before[key]);
 for(const key of ['visibility','cloudBase','rain','overcast','runwayFriction','ambientTurbulence','timeOffset','gust','wind'])
  assert.deepEqual(r.weather[key],before.weather[key],key);
 r.weather.gust.seed++;r.approachAttempts[1].gates.length=0;
 assert.equal(r.checkpoint.weather.gust.seed,88);
 assert.equal(r.checkpoint.approachAttempts[1].gates.length,1);
});

test('route lighting uses displayed minutes and independent fair draws only above 180',()=>{
 for(const {estimatedMinutes:m,duration} of AIRLINE_ROUTES){
  assert.equal(m%5,0);
  assert.equal(duration,m<60?`全程约 ${m} 分钟`:`全程约 ${Math.floor(m/60)} 小时 ${m%60} 分钟`);
 }
 for(const m of [179,180,181]){
  const counts={};
  for(let i=0;i<100;i++)for(let j=0;j<100;j++){
   const draws=[i/100,j/100];
   const {departure,arrival}=drawTimePlan(m,()=>draws.shift());
   assert.equal(draws.length,m>180?0:1);
   assert.equal(departure,i<50?'day':'night');
   assert.equal(arrival,m<=180?departure:j<50?'day':'night');
   const key=departure+arrival;
   counts[key]=(counts[key]??0)+1;
  }
  assert.deepEqual(counts,m>180?{dayday:2500,daynight:2500,nightday:2500,nightnight:2500}:{dayday:5000,nightnight:5000});
 }
});
test('manual time applies at both ends without lighting draws or events',()=>{
 for(const timeOfDay of ['day','night']){
  const s=createFlight(null,{levelId:'pkx-sin',randomEvents:false,timeOfDay,lightingRandom:()=>assert.fail()});
  assert.equal(s.timeOfDay,timeOfDay);
  assert.equal(s.airline.timePlan,undefined);
  assert.equal(s.airline.eventPlan.events.length,0);
  assert.equal(createDestinationPreview(s.airline.destination,s).timeOfDay,timeOfDay);
 }
});
test('random lighting persists through cruise cut, go-around, retry, checkpoint and replay seeks',()=>{
 const draws=[0,.5],levelId='pkx-sin';
 const s=createFlight(null,{levelId,eventSeed:2,lightingRandom:()=>draws.shift()});
 assert.equal(draws.length,0);
 assert.equal(s.timeOfDay,'day');
 assert.equal(createDestinationPreview(s.airline.destination,s).timeOfDay,'night');
 const plan={departure:'day',arrival:'night'};
 assert.deepEqual(restoreCheckpoint(s).airline.timePlan,plan);
 until(s,canSkipCruise);
 const r=new FlightRecording(),transition=createCruiseTransition(s);
 r.observe(s);
 assert(skipCruise(s));
 r.observe(s);
 assert.equal(cruiseVisualFlight(transition).timeOfDay,'day');
 assert.equal(s.timeOfDay,'night');
 assert.equal(restoreCheckpoint(s).timeOfDay,'night');
 for(const index of [1,0,1]){
  const seg=r.segments[index];
  assert.equal(r.sample(index,seg.start).timeOfDay,index?'night':'day');
 }
 delete r.segments[1].base.timeOfDay;
 assert.equal(r.sample(1,r.segments[1].start).timeOfDay,'day');
 until(s,s=>s.airline.phase==='arrival',()=>({}));
 assert(beginGoAround(s,'unstable'));
 const restored=restoreCheckpoint(s);
 assert(restored.goAround);
 assert.equal(restored.timeOfDay,'night');
 assert.deepEqual(restored.airline.timePlan,plan);
 const retry=createFlight(null,{levelId,...airlineRetryOptions(restored.airline),lightingRandom:()=>assert.fail()});
 assert.equal(retry.timeOfDay,'day');
 assert.deepEqual(retry.airline.timePlan,plan);
 assert.equal(retry.airline.eventPlan.seed,2);
});

test('departure progression with faults does not qualify a manual skip until three uninterrupted healthy seconds',()=>{
 const s=cruiseReady(),a=s.airline,tick=dt=>updateAirline(s,dt,{checkpoint:()=>{}});
 assert.equal(a.phase,'cruise-ready');
 for(const block of [
  ()=>{s.engines[0].health=.5;},
  ()=>{s.airDataSensors={};},
  ()=>{s.terrain.level=1;},
  ()=>{s.stallWarning.active=true;},
 ]){
  block();tick(4);
  assert.equal(a.stableSeconds,0);
  if(s.engines[0].health===.5||s.airDataSensors)assert(a.departureStableSeconds>=3);
  s.engines[0].health=1;delete s.airDataSensors;s.terrain.level=0;s.stallWarning.active=false;
  for(let i=0;i<299;i++)tick(.01);
  assert(!canSkipCruise(s)&&!createCruiseTransition(s)&&!skipCruise(s));
  tick(.01);assert.equal(a.stableSeconds,3);assert(canSkipCruise(s));
 }
});

import {isDeepStrictEqual} from 'node:util';
import {runwayPose,runwayWindow,hasRunwayWindow} from '../src/traffic/runway-movements.js';

test('airline runway traffic clears before final, survives a missed approach and leaves the score unchanged',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'hgh-pkx',operationsSeed:11,pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g'});
 const pilot=q=>{
  if(q.airline.phase==='approach'&&!q.landed&&!q.flaps&&q.z<19500&&q.speed*KT<228)stepFlaps(q);
  return pilotInput(q);
 };
 until(s,q=>q.traffic?.runways?.some(m=>m.kind==='arrival'),pilot);
 const m=s.traffic.runways.find(m=>m.kind==='arrival');
 assert(hasRunwayWindow(runwayWindow(s),m.clear));
 const baseline=structuredClone(s);
 baseline.traffic.runways=[];
 baseline.traffic.nextEvaluation=Infinity;
 const missed=structuredClone(s);
 assert(beginGoAround(missed));
 const retry=restoreCheckpoint(missed);
 assert(retry.goAround&&retry.traffic.runways.find(q=>q.id===m.id).start===m.start);
 until(retry,q=>q.traffic.runways.find(p=>p.id===m.id).cleared,pilot,100);
 assert(!retry.result&&retry.z>150);
 const r=new FlightRecording(),phases=new Set();
 let threshold;
 for(let i=0;i<60000&&!s.result;i++){
  if(!m.cleared){
   phases.add(runwayPose(m,s.time).phase);
   r.observe(s);
  }
  if(s.z<=0&&!threshold)threshold=s.time;
  for(const q of [s,baseline])advanceFlight(q,pilot(q),.02);
  if(i%50===0){
   assert.equal(s.time,baseline.time);
   assert.equal(s.ground?.stage,baseline.ground?.stage);
   assert.equal(s.goAround,baseline.goAround);
   assert.equal(s.traffic.guide?.state,baseline.traffic.guide?.state);
  }
 }
 assert(s.result?.levelCleared&&threshold>m.cleared+6);
 assert.equal([...phases].join(','),'final,rollout,exit');
 for(const t of [m.clear-2,3,10]){
  const sample=r.sample(0,m.start+t);
  assert.equal(runwayPose(sample.recordedRunways.find(p=>p.id===m.id),sample.time).phase,runwayPose(m,m.start+t).phase);
 }
 for(const key of ['atc','mission','ground','airline','radio','gates','result','impact','taxiAssessment','time','touchdown'])
  assert(isDeepStrictEqual(s[key],baseline[key]),key);
});
