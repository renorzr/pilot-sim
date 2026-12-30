import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {aircraftRegistry,aircraftDefinition,createAircraftRegistry,DEFAULT_DEFINITION,validateAircraftDefinition} from '../src/aircraft/registry.js';
import {resolveAircraft,DEFAULT_AIRCRAFT} from '../src/aircraft/catalog.js';
import {KT,createFlight,advanceFlight,restoreCheckpoint,saveCheckpoint,setMotion,minimumSelectableSpeed,cycleAutoBrake,toggleGear,stepFlaps,setEngineStatus} from '../src/flight.js';
import {flightLimits} from '../src/sim/flight-envelope.js';
import {highLiftStatus,stepConfiguration} from '../src/sim/configuration.js';
import {managedApproachSpeed} from '../src/aircraft/systems.js';
import {refreshAirData} from '../src/sim/aerodynamics.js';
import {stepEngines,engineYawMoment} from '../src/sim/engines.js';
import {stepAttitude} from '../src/sim/controls.js';
import {createAircraftRig} from '../src/aircraft/rig.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {soundTargets} from '../src/audio/soundscape.js';
import {captureAircraftBaseline} from './helpers/aircraft-baseline.mjs';

function fixture(){
 const d=structuredClone(DEFAULT_DEFINITION);d.id='fixture';d.name='Non-playable test fixture';d.defaultAppearance.model='fixture';
 d.engines=[-8,-4,4,8].map((x,id)=>({id,key:'test-'+id,side:x<0?'left':'right',maxThrustN:90000,yawArmM:-x,audioPan:x/12}));
 d.visual.rig.fans=d.engines.map(e=>({engine:e.id,node:'TestFan'+e.id,key:e.key,axis:'z'}));
 return createAircraftRegistry([d]).resolve({model:'fixture',definitionVersion:1});
}

test('undamaged takeoff, approach, engine-out, go-around and historical trajectories retain pre-refactor numerics',async()=>{
 const expected=JSON.parse(await readFile(new URL('fixtures/a320-before-foundation.json',import.meta.url))),actual=captureAircraftBaseline();
 function compare(a,b,path){
  if(typeof a==='number'){assert(Number.isFinite(b),path);assert(Math.abs(a-b)<=1e-9+Math.abs(a)*1e-12,path+': '+a+' != '+b);}
  else if(a&&typeof a==='object'){assert(b&&typeof b==='object',path);assert.equal(Array.isArray(a)?a.length:Object.keys(a).length,Array.isArray(b)?b.length:Object.keys(b).length,path);for(const key of Object.keys(a))compare(a[key],b[key],path+'.'+key);}
  else assert.equal(b,a,path);
 }
 // The legacy go-around keeps FULL/3 flaps at TOGA beyond their speed
 // limit. Its first ten seconds remain an exact baseline; later damage is
 // intentionally covered by flight-envelope.test, rather than frozen here.
 expected['go-around']=expected['go-around'].slice(0,2);actual['go-around']=actual['go-around'].slice(0,2);
 // Runway support intentionally changes takeoff and the ground part of approach.
 // Keep the archived file intact; exact air and water fixtures still guard regression.
 delete expected.takeoff;delete actual.takeoff;
 expected.approach=expected.approach.filter(frame=>frame.y>8);actual.approach=actual.approach.slice(0,expected.approach.length);
 // The archived single-engine dive still held 1+F at 234 kt. Retain the
 // exact trace through 30 s, then verify the physical ARS transition.
 const dive=actual['single-engine'].at(-1);
 assert(dive.speed*KT>210&&dive.flapPosition>0&&dive.flapPosition<1);
 for(const trace of [actual,expected])trace['single-engine']=trace['single-engine'].filter(frame=>frame.speed*KT<210);
 compare(expected,actual,'baseline');
});

test('versioned definitions are immutable, isolated and reject unsupported identities and invalid adapters',()=>{
 assert.deepEqual([...new Set(aircraftRegistry.list().map(d=>d.id))],['a320','a380','a319','a330-203','a330-342','a321-211','737-300','b747-400'],'only completed aircraft ship');
 assert.equal(aircraftDefinition({y:100}),DEFAULT_DEFINITION);assert.equal(resolveAircraft({model:'a320'}).definitionVersion,1);
 assert.throws(()=>aircraftDefinition({model:'a320',definitionVersion:999}));assert.throws(()=>resolveAircraft({model:'missing'}));assert.throws(()=>{DEFAULT_DEFINITION.engines[0].maxThrustN=1;},TypeError);
 for(const mutate of [d=>d.engines[1].id=0,d=>d.flaps.angles.pop(),d=>d.controls.law='missing',d=>d.visual.rig.transforms[0].signal='nonexistent']){const d=structuredClone(DEFAULT_DEFINITION);mutate(d);assert.throws(()=>validateAircraftDefinition(d));}
 const d=fixture();assert.equal(d.engines.length,4);assert.equal(DEFAULT_DEFINITION.engines.length,2);
});

test('the shared engine integrator supports four unequal mounting arms, shutdown and independent reverse',()=>{
 const d=fixture(),s=createFlight('takeoff');s.engines=d.engines.map(e=>({id:e.id,side:e.side,status:'running',health:1,spool:.5,lever:.5,n1:60,thrustN:0}));s.autoThrust=false;s.throttle=.5;s.airborne=true;
 stepEngines(s,80,0,d);assert.equal(s.totalThrustN,s.engines.reduce((n,e)=>n+e.thrustN,0));assert.equal(s.propulsion.asymmetricMoment,0);assert.equal(s.thrust,s.totalThrustN/360000);
 setEngineStatus(s,0,'failed');stepEngines(s,80,0,d);assert(s.propulsion.asymmetricMoment<0);assert.equal(s.engines[0].thrustN,0);assert.equal(s.propulsion.asymmetricMoment,engineYawMoment(s.engines,d.engines));
 s.landed=true;s.airborne=false;s.throttle=0;s.reverse=true;stepEngines(s,0,.01,d);assert.equal(s.engines[0].thrustN,0);assert(s.engines.slice(1).every(e=>e.thrustN<0));
 const sounds=soundTargets(s);assert.equal(sounds.engines.length,4);assert.equal(sounds.engineNoise,.75);assert(sounds.wind>=0);
});

test('aerodynamic area and control response are supplied by the definition rather than global A320 constants',()=>{
 const s=createFlight('landing'),d=structuredClone(DEFAULT_DEFINITION);s.airborne=true;const a=structuredClone(refreshAirData(s));d.airframe.wingArea*=2;const b=refreshAirData(s,d);assert.equal(b.lift,a.lift*2);assert.equal(b.drag,a.drag*2);
 const one=structuredClone(s),two=structuredClone(s);one.autoPilot=two.autoPilot=false;one.stickPitch=two.stickPitch=.5;d.controls.pitchCommandRate*=2;stepAttitude(one,.02);stepAttitude(two,.02,d);assert(two.controls.pitchCommand===one.controls.pitchCommand*2);assert(two.pitchRate>one.pitchRate);
});

test('one rig drives any declared engine count, respects failures and freezes when paused',()=>{
 const d=fixture(),nodes=new Map(d.visual.rig.fans.map(f=>[f.node,new THREE.Group()])),rig=createAircraftRig(name=>nodes.get(name),d),s=createFlight('takeoff');
 s.engines=d.engines.map(e=>({id:e.id,status:e.id===2?'failed':'running',n1:e.id===2?0:60,spool:.5,thrustN:100}));rig.update(s,0);s.time=.1;const a=rig.update(s,.1);assert.equal(Object.keys(a.fanAngles).length,4);assert.equal(a.fanAngles['test-2'],0);assert(a.fanAngles['test-3']>0);assert.deepEqual(rig.update(s,0).fanAngles,a.fanAngles);
});

test('new flights, retries, historical variants and replay retain definition identity; legacy state resolves to version 1',()=>{
 for(const levelId of ['takeoff','short-landing','history-us1549']){
  const s=createFlight(null,{levelId}),r=new FlightRecording();assert.equal(s.aircraft.definitionVersion,1);r.observe(s);assert.equal(r.sample(0,s.time).aircraft.definitionVersion,1);assert.equal(restoreCheckpoint(s).aircraft.definitionVersion,1);
  const legacy=structuredClone(s);delete legacy.aircraft.definitionVersion;delete legacy.checkpoint.aircraft.definitionVersion;assert.equal(aircraftDefinition(legacy),DEFAULT_DEFINITION);assert.equal(restoreCheckpoint(legacy).aircraft.definitionVersion,1);
 }
 assert.deepEqual(createFlight('takeoff').aircraft,{...DEFAULT_AIRCRAFT});
});

test('additional engines replay their sampled state and an appearance change starts a separate versioned segment',()=>{
 const s=createFlight('takeoff');s.engines.push({...s.engines[0],id:2},{...s.engines[1],id:3});const r=new FlightRecording();r.observe(s);
 s.time=.1;s.engines[2].spool=.6;s.engines[2].n1=68.8;s.engines[3].status='failed';s.engines[3].thrustN=0;r.observe(s);
 const sampled=r.sample(0,.1);assert.equal(sampled.engines.length,4);assert(Math.abs(sampled.engines[2].spool-.6)<1e-6);assert.equal(sampled.engines[3].status,'failed');assert(r.segments[0].chunks[0].extraEngines.byteLength>0);
 s.time=.2;s.aircraft.variant='wingtip-fence';r.observe(s);assert.equal(r.segments.length,2);assert.equal(r.sample(0,.1).aircraft.variant,'sharklet');assert.equal(r.sample(1,.2).aircraft.variant,'wingtip-fence');
});

for(const d of aircraftRegistry.list())test(d.id+' v'+d.version+' starts clean and moves the actual takeoff surfaces independently of the lever',()=>{
 for(const airportId of [undefined,'daxing']){
  const s=createFlight('takeoff',{aircraft:{model:d.id,definitionVersion:d.version},airportId});
  assert.equal(s.ground?.stage,airportId?'gate':undefined);
  assert.ok(['0','UP'].includes(d.flaps.labels[0]));
  advanceFlight(s,{},.05);
  assert.equal(s.flaps,0);assert.equal(s.flapPosition,0);
  assert.equal(s.spoilersArmed,false);assert.equal(s.autoBrake,'OFF');assert.equal(s.autoThrust,false);
  assert.equal(toggleGear(s),false);
  assert.ok(stepFlaps(s));assert.equal(s.flapPosition,0);
  s.spoilersArmed=true;cycleAutoBrake(s);
  advanceFlight(s,{},.05);
  const increment=.05*d.flaps.rate/(d.flaps.stroke?.[1]??1);
  assert.equal(s.flapPosition,increment);
  saveCheckpoint(s,'moving');
  const recording=new FlightRecording();recording.observe(s);
  assert.ok(stepFlaps(s,-1));advanceFlight(s,{},.05);assert.equal(s.flapPosition,0);
  const restored=restoreCheckpoint(s),frame=recording.sample(0,restored.time);
  for(const state of [restored,frame]){
   assert.equal(state.flaps,1);assert.ok(Math.abs(state.flapPosition-increment)<1e-6);
   assert.equal(state.spoilersArmed,true);assert.equal(state.autoBrake,s.autoBrake);
  }
  advanceFlight(restored,{},.05);
  assert.equal(restored.flapPosition,2*increment);
  const flap=d.visual.rig.transforms.find(t=>t.signal==='flapAngle'||t.signal==='flapPosition');
  const joint=new THREE.Group(),rig=createAircraftRig(name=>name===flap.node?joint:null,d);
  const read=()=>joint[flap.property][flap.axis];
  rig.update(restored);const moving=read();
  assert.ok(stepFlaps(restored,-1));rig.update(restored);assert.equal(read(),moving);
  advanceFlight(restored,{},.05);rig.update(restored);assert.notEqual(read(),moving);
 }
});

const oneProfiles=[
 // model, ARS, AES, slat, flap, VFE 1, VFE 1+F
 ['a319',210,100,18,10,230,215],
 ['a320',210,100,18,10,230,215],
 ['a321-211',210,100,18,10,235,225],
 ['a330-203',200,100,16,8,240,215],
 ['a330-342',200,100,16,8,240,215],
 ['a380',212,205,20,8,263,222],
];
for(const [model,ars,aes,slat,flap,vfe,plusLimit] of oneProfiles)test(model+' independent CONF 1 and 1+F surfaces, hysteresis, retry and recording',()=>{
 const s=createFlight('takeoff',{aircraft:{model}}),d=aircraftDefinition(s);
 assert.deepEqual(d.flaps.labels,['0','1','2','3','FULL']);
 assert.equal(s.flaps,0);assert.equal(s.slatAngle,0);assert.equal(s.flapPosition,0);
 const joints=new Map(['Slat_L','Flap_L_0'].map(k=>[k,new THREE.Group()]));
 const rig=createAircraftRig(k=>joints.get(k),d);
 function advance(kt,dt=15){
  setMotion(s,{speed:kt/KT});stepConfiguration(s,dt);refreshAirData(s);s.time+=dt;
 }
 function check(q,plus,moving=false){
  assert.equal(q.flaps,1);assert.equal(q.slatAngle,slat);
  assert.equal(highLiftStatus(q).conf,plus?'1+F':'1');assert.equal(highLiftStatus(q).moving,moving);
  assert.equal(flightLimits(q).flapKt,plus?plusLimit:vfe);
  if(!moving)assert.equal(q.flapPosition,Number(plus));
  rig.update(q,0);
  assert(Math.abs(joints.get('Flap_L_0').rotation.x-q.flapPosition*flap*Math.PI/180)<1e-6);
  assert(joints.get('Slat_L').position.z<0);
  assert(Math.abs(joints.get('Slat_L').rotation.x+slat*Math.PI/180)<1e-6);
 }
 function retry(plus,moving=false){
  saveCheckpoint(s,'high lift');const restored=restoreCheckpoint(s);
  check(restored,plus,moving);assert.equal(restored.plusF,s.plusF);
  const recording=new FlightRecording();recording.observe(s);
  const frame=recording.sample(0,s.time);check(frame,plus,moving);
  assert.equal(frame.plusF,s.plusF);assert(Math.abs(frame.airData.cl-s.airData.cl)<1e-6);
  recording.retry(restored);check(recording.sample(1,s.time),plus,moving);
  return restored;
 }
 assert(!stepFlaps(s,.5));
 assert(stepFlaps(s));advance(0);check(s,true);
 const legacy=rig.update({...s,slatAngle:undefined},0);
 assert.equal(legacy.slatFraction,1);assert.equal(legacy.flapAngle,.12);
 s.airborne=true;advance(ars-.1);check(s,true);
 const withFlaps={cl:s.airData.cl,cd:s.airData.cd,min:minimumSelectableSpeed(s),managed:managedApproachSpeed(s)};
 const z=joints.get('Slat_L').position.z;
 advance(ars,1);assert(!s.plusF);check(s,true,true);
 assert(s.flapPosition>0&&s.flapPosition<1);
 const mid=retry(true,true);
 mid.speed=(ars-.1)/KT;stepConfiguration(mid,15);check(mid,false);
 advance(ars+.1);check(s,false);
 advance(ars-.1);check(s,false);assert.equal(joints.get('Slat_L').position.z,z);
 assert(s.airData.cl<withFlaps.cl&&s.airData.cd<withFlaps.cd);
 assert(minimumSelectableSpeed(s)>withFlaps.min&&managedApproachSpeed(s)>withFlaps.managed);
 retry(false);
 advance(aes+.1);check(s,false);advance(aes);check(s,true);advance(aes-.1);check(s,true);
 advance(ars-.1);check(s,true);
 assert(stepFlaps(s,-1));advance(ars-.1);assert.equal(s.slatAngle,0);assert.equal(s.flapPosition,0);
 const clean=s.airData.cl;
 assert(stepFlaps(s));advance(ars-.1);check(s,false);assert(s.airData.cl>clean);
 advance(180);assert(stepFlaps(s));advance(180);assert.equal(s.flapPosition,2);
 assert(stepFlaps(s,-1));advance(ars-.1);check(s,true);const down=retry(true);
 stepConfiguration(down,10);check(down,true);
 assert(stepFlaps(s,-1));advance(vfe+1);assert(!stepFlaps(s));
 advance(aes-.1);assert(stepFlaps(s));advance(aes-.1);check(s,true);
});

test('hydraulics slow both high lift actuators, jams freeze both even across automatic retraction',()=>{
 const s=createFlight('takeoff');s.systems.hydraulicFailure=true;stepFlaps(s);stepConfiguration(s,1);
 assert(Math.abs(s.flapPosition-.22*.35)<1e-6);assert(Math.abs(s.slatAngle-3.96*.35)<1e-6);
 const actual=[s.slatAngle,s.flapPosition];s.systems.flapsJammed=true;s.airborne=true;s.speed=212/KT;
 stepConfiguration(s,10);assert.deepEqual([s.slatAngle,s.flapPosition],actual);assert(highLiftStatus(s).jam);assert(!stepFlaps(s,-1));
 s.systems.flapsJammed=false;s.flightEnvelope.flapJam=s.flapPosition;stepConfiguration(s,10);assert.deepEqual([s.slatAngle,s.flapPosition],actual);
});

test('all five detents retain their angular schedules, rapid selections retain direction',()=>{
 for(const [model,full] of [['a319',40],['a320',35],['a321-211',25],['a330-203',32],['a330-342',32],['a380',33]]){
  const s=createFlight('takeoff',{aircraft:{model}}),d=aircraftDefinition(s),rig=createAircraftRig(()=>null,d);
  for(let i=1;i<=4;i++){
   assert(stepFlaps(s));stepConfiguration(s,20);
   assert.equal(s.flaps,i);assert.equal(s.flapPosition,i);assert.equal(s.slatAngle,d.flaps.confOne.slatDegrees[i]);
   assert.equal(highLiftStatus(s).moving,false);
  }
  assert(!stepFlaps(s));assert(Math.abs(rig.update(s).flapAngle*180/Math.PI-full)<1e-4);
  s.airborne=true;s.speed=d.flaps.confOne.retractKt/KT;
  for(let i=0;i<3;i++)assert(stepFlaps(s,-1));
  stepConfiguration(s,30);assert.equal(s.flaps,1);assert.equal(s.flapPosition,0);
  s.speed=180/KT;assert(stepFlaps(s));assert(stepFlaps(s,-1));stepConfiguration(s,10);
  assert.equal(highLiftStatus(s).conf,'1+F');
 }
});
