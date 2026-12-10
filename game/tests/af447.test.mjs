import test from 'node:test';import assert from 'node:assert/strict';
import {createFlight,advanceFlight,restoreCheckpoint,setMotion,toggleAP,toggleAutoThrust,confirmAction,beginGoAround,KT,RAD} from '../src/flight.js';
import {createAirDataSensors,updateAirDataSensors,indicatedAirspeed} from '../src/sim/air-data-sensors.js';
import {refreshAirData,criticalAlpha,liftCoefficient} from '../src/sim/aerodynamics.js';
import {stepEngines} from '../src/sim/engines.js';import {aircraftDefinition} from '../src/aircraft/registry.js';
import {updateStallWarning} from '../src/sim/stall-warning.js';import {assessAf447} from '../src/history/af447/assessment.js';
import {airportOf,seaAt} from '../src/airports/registry.js';import {airportShotContext} from '../src/replay/shot-context.js';
import {advanceAtRate} from '../src/sim/time-acceleration.js';import {surfaceHeight,sweptContact} from '../src/terrain/heightfield.js';
import {recoveryPilot} from './helpers/af447-pilot.mjs';
const make=(mode='challenge')=>createFlight(null,{levelId:'history-af447',af447:{mode}});
test('presets are physically consistent, separate stall from warning and fixed A330 only',()=>{
 for(const mode of ['guided','challenge']){const s=make(mode);assert.equal(s.aircraft.model,'a330-203');assert.equal(s.af447.mode,mode);assert.equal(s.airData.stalled,mode==='challenge');assert(Math.abs(s.airData.alpha-(s.pitch-s.airData.gamma))<1e-12);assert.equal(s.airData.ias,s.speed);assert.equal(s.gearPosition,0);assert.equal(s.flapPosition,0);assert.equal(s.af447.stableSeconds,0);assert(!s.autoPilot);assert(!s.autoThrust);}
 assert.throws(()=>createFlight(null,{levelId:'history-af447',aircraft:{model:'a320'}}));assert.throws(()=>createFlight(null,{levelId:'pvg-sha',aircraft:{model:'a330-203'}}));
});
test('persistent sensor distortion is measurement-only and systems never auto restore',()=>{
 const s=make('guided'),before=structuredClone({v:s.velocity,a:s.airData,speed:s.speed});
 for(const age of [0,12,30,48,60,600,3600,86400]){s.airDataSensors.age=age;updateAirDataSensors(s);assert.deepEqual({v:s.velocity,a:s.airData,speed:s.speed},before);}
 assert.equal(s.airDataSensors.phase,'unreliable');assert.notEqual(indicatedAirspeed(s),s.speed);toggleAP(s);toggleAutoThrust(s);assert(!s.autoPilot&&!s.autoThrust);assert(!s.systems.apAvailable&&!s.systems.fdAvailable&&!s.systems.alphaProtectionAvailable);assert.equal(s.systems.flightControlLaw,'alternate');
 beginGoAround(s);assert(!s.goAround);assert.equal(s.throttle,1);assert(!s.systems.thrustLocked);confirmAction(s);assert(!s.result);
});
test('stall warning becomes inoperative below 60 kt measurements and sounds again when valid, independently of physical stall',()=>{
 const s=make(),emit=()=>{};s.airDataSensors.sources=s.airDataSensors.sources.map(v=>({...v,ias:40/KT,aoaValid:false}));updateStallWarning(s,.01,emit);assert(!s.stallWarning.active);assert(!s.stallWarning.available);assert(s.airData.stalled);assert(!s.result);
 s.airDataSensors.sources[0]={ias:180/KT,mach:.4,aoaValid:true,valid:true};updateStallWarning(s,.01,emit);assert(s.stallWarning.active);assert(s.stallWarning.available);assert(s.airData.stalled);
});
test('lift decreases and drag increases beyond peak; high thrust does not reset stall or motion',()=>{
 const s=make(),d=aircraftDefinition(s),c=criticalAlpha(0,null,d);assert(liftCoefficient(c+.2,0,null,d)<liftCoefficient(c,0,null,d));
 const moderate=make('guided');moderate.pitch=.22;refreshAirData(moderate);const before=moderate.airData.cd;moderate.pitch+=.1;refreshAirData(moderate);assert(moderate.airData.cd>before);const v=structuredClone(s.velocity);s.throttle=1;s.systems.thrustLocked=false;const spool=s.engines[0].spool;stepEngines(s,0,.01);assert(s.engines[0].spool>spool&&s.engines[0].spool<1);assert(s.airData.stalled);assert.deepEqual(s.velocity,v);
});
test('brief safety or warning silence cannot complete; renewed instability resets observation',()=>{
 const s=make();for(let i=0;i<12000&&!s.result;i++){advanceFlight(s,recoveryPilot(s),.01);if(s.af447.stableSeconds>8)break;}
 assert(s.af447.recoverySeen&&s.af447.stableSeconds>8&&!s.result);s.roll=12*RAD;assessAf447(s,.01);assert.equal(s.af447.stableSeconds,0);assert(!s.result);
 s.airDataSensors.sources.forEach(v=>{v.aoaValid=false;});updateStallWarning(s,.01,()=>{});assessAf447(s,.01);assert(!s.result);
 s.pitch+=.4;refreshAirData(s);assessAf447(s,.01);assert(s.airData.stalled);assert.equal(s.af447.stableSeconds,0);
});
test('entire ocean is zero-level water; continuous contact uses independent A330 probes',()=>{
 const s=make();assert(!airportOf(s).region);assert.equal(airportShotContext('af447').landmarks.length,0);assert(seaAt(s,1e6,-1e6));for(const [x,z]of [[0,0],[1e8,-1e8],[-100000,400000]])assert.equal(surfaceHeight(x,z,s),0);
 const previous={x:1e5,y:10,z:-1e5,yaw:0,pitch:0,roll:0},current={...s,...previous,y:-10};const hit=sweptContact(previous,current);assert.equal(hit.type,'water');assert(hit.y>0&&hit.y<10);
 const noseUp={...s,pitch:20*RAD,roll:0,x:0,z:0,y:2};const tailHit=sweptContact({...noseUp,y:20},noseUp);assert(tailHit.y>8,'aft belly descends when nose rises');
});
test('retry restores complete current preset and fault timeline; checkpoint retry is practice',()=>{
 const s=make();for(let i=0;i<200;i++)advanceFlight(s,{pitch:-1,throttle:1},.01);s.result={success:false};const r=restoreCheckpoint(s);assert.equal(r.af447.mode,'challenge');assert(r.airData.stalled);assert.equal(r.time,0);assert.equal(r.airDataSensors.age,57);assert(r.systems.thrustLocked);assert(r.mission.practice);assert(!r.result);assert.equal(r.stickPitch,0);
 const fresh=make(s.af447.mode);assert(!fresh.mission.practice);assert.deepEqual(fresh.af447,make().af447);
});
test('AF447 locks time acceleration to 1x',()=>{const a=make(),b=structuredClone(a);advanceAtRate(a,{},.5,8);advanceAtRate(b,{},.5,1);assert.deepEqual(a,b);});


test('AF447 replay preserves measured air data, warning and recovery state without changing legacy frame strides',async()=>{
 const {FlightRecording}=await import('../src/replay/flight-recording.js');
 const {indicatedAirspeed,indicatedSpeedValid}=await import('../src/sim/air-data-sensors.js');
 const s=make('guided'),r=new FlightRecording(),samples=[];r.observe(s);samples.push(structuredClone(s));
 for(let i=0;i<7500&&!s.result;i++){
  advanceFlight(s,recoveryPilot(s),.01);r.observe(s);
  if([999,2999,5999].includes(i)||s.result)samples.push(structuredClone(s));
 }
 assert(s.result?.physicalSuccess);
 for(const expected of samples){const frame=r.sample(0,expected.time);
  assert.equal(frame.af447.mode,'guided');assert.equal(frame.af447.stage,expected.af447.stage);
  assert.equal(frame.airDataSensors.phase,expected.airDataSensors.phase);
  assert.equal(frame.airDataSensors.disagree,expected.airDataSensors.disagree);
  assert.equal(indicatedSpeedValid(frame),indicatedSpeedValid(expected));
  assert(Math.abs(indicatedAirspeed(frame)-indicatedAirspeed(expected))<1e-4);
  assert(Math.abs(frame.af447.stableSeconds-expected.af447.stableSeconds)<1e-4);
  assert.equal(frame.stallWarning?.active??false,expected.stallWarning?.active??false);
  assert.equal(frame.systems.flightControlLaw,'alternate');assert(!frame.systems.apAvailable);
 }
 const first=r.sample(0,0);assert(Math.abs(indicatedAirspeed(first)-first.speed)>50/KT,'faulty measurement must not fall back to true airspeed');
 first.airDataSensors.sources[0].ias=999;assert.notEqual(r.sample(0,0).airDataSensors.sources[0].ias,999);
 const old=createFlight('takeoff'),legacy=new FlightRecording();legacy.observe(old);assert(!legacy.segments[0].chunks[0].af447);assert(!legacy.sample(0,0).af447);
});
