import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,setMotion,saveCheckpoint,restoreCheckpoint,beginGoAround,toggleGear,skipCruise,minimumSelectableSpeed,KT} from '../src/flight.js';
import {canSkipCruise} from '../src/missions/airline.js';
import {pilotInput} from './pilot.mjs';
import {flightLimits,updateFlightEnvelope,speedLimitedDescent} from '../src/sim/flight-envelope.js';
import {updateFlightAlerts,acknowledgeAlerts} from '../src/sim/alerts.js';
import {stepConfiguration} from '../src/sim/configuration.js';
import {refreshAirData,trimAlpha} from '../src/sim/aerodynamics.js';
import {stepAttitude} from '../src/sim/controls.js';
import {audibleAlert,alertWave} from '../src/audio/alerts.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {t} from '../src/i18n/index.js';

// Numerical fixtures exercise sustained hazards without pretending to be
// end-to-end flight evidence. Runtime path coverage below uses real integrators.
function fixture(){const s=createFlight('landing');Object.assign(s,{y:4000,flaps:0,flapPosition:0,slatAngle:0,gear:false,gearPosition:0,pitch:0,roll:0});s.airData.ias=200/KT;s.airData.loadFactor=1;s.verticalSpeed=0;return s;}
function hold(s,seconds){for(let i=0;i<Math.round(seconds*100)&&!s.result;i++){s.time+=.01;updateFlightEnvelope(s,.01);updateFlightAlerts(s);}return s;}
const active=(s,key)=>s.alerts.items.some(a=>a.key===key);

test('actual configuration and altitude use one speed limit for warning and display',()=>{
 const s=fixture();s.y=100;assert.equal(flightLimits(s).maxKt,350);
 s.flaps=4;s.gear=true;assert.equal(flightLimits(s).maxKt,350,'selected switches do not extend surfaces');
 s.flapPosition=2;assert.equal(flightLimits(s).maxKt,200);s.flapPosition=0;s.gearPosition=.5;assert.equal(flightLimits(s).maxKt,250);
 s.gearPosition=0;s.y=11000;s.airData.density=.36;assert(flightLimits(s).maxKt<300,'Mach limit lowers IAS limit at altitude');
});
test('brief excursions debounce; sustained violations re-arm without repairing damage',()=>{
 const s=fixture();s.airData.ias=400/KT;hold(s,.2);assert(!active(s,'envelope-overspeed'));assert.equal(s.flightEnvelope.damage.structure,0);
 hold(s,8);assert(active(s,'envelope-overspeed'));const damage=s.flightEnvelope.damage.structure;assert(damage>0);acknowledgeAlerts(s);assert.equal(audibleAlert(s),null);
 hold(s,6.1);assert(audibleAlert(s));assert(s.flightEnvelope.damage.structure>damage);
 s.airData.ias=200/KT;hold(s,1);assert(!active(s,'envelope-overspeed'));assert(s.flightEnvelope.damage.structure>=damage);
});
test('high-altitude emergency descent is allowed; dangerous low descent triggers sink alert',()=>{
 const s=fixture();s.verticalSpeed=-30;hold(s,2);assert(!active(s,'envelope-sink'));assert.equal(s.flightEnvelope.damage.structure,0);
 s.y=150;hold(s,.7);assert(active(s,'envelope-sink'));assert.equal(s.flightEnvelope.damage.structure,0);
 s.verticalSpeed=-3.8;hold(s,1);assert(!active(s,'envelope-sink'));
});
test('shared descent guidance shallows near the speed limit without imposing motion or hiding exceedance',()=>{
 const s=fixture();setMotion(s,{speed:250/KT,verticalSpeed:-20});assert.equal(speedLimitedDescent(s,-45),-45);
 setMotion(s,{speed:(flightLimits(s).maxKt-5)/KT,verticalSpeed:-30});const pose=[s.x,s.y,s.z,s.pitch,s.roll,{...s.velocity}];
 const limited=speedLimitedDescent(s,-45);assert(limited> -45);assert.deepEqual([s.x,s.y,s.z,s.pitch,s.roll,{...s.velocity}],pose);assert.equal(speedLimitedDescent(s,5),5);
 s.airData.ias=400/KT;hold(s,.4);assert(active(s,'envelope-overspeed'));
});
test('bank and pitch warn without inventing damage; actual positive and negative load damage structure',()=>{
 const s=fixture();s.roll=1;s.pitch=.4;hold(s,4);assert(active(s,'envelope-bank'));assert(active(s,'envelope-pitch'));assert.equal(s.flightEnvelope.damage.structure,0);
 s.airData.loadFactor=3.5;hold(s,5);assert(active(s,'envelope-load'));assert(s.flightEnvelope.damage.structure>0);
 const n=fixture();n.airData.loadFactor=-1.5;hold(n,3);assert(active(n,'envelope-load'));assert(n.flightEnvelope.damage.structure>0);
});
test('severe sustained speed exceedance can cause structural failure without faking a collision',()=>{
 const s=fixture();s.airData.ias=520/KT;hold(s,40);assert.equal(s.result?.reason,'structural');assert(!s.result.success);assert.equal(s.impact,null);
});
test('leaving landing flaps extended at TOGA during a go-around now causes actual flap damage',()=>{
 const s=createFlight('landing',{pilotVoice:'h',towerVoice:'g',weather:{seed:23}});beginGoAround(s);s.autoPilot=true;
 for(let i=0;i<2400&&!s.result;i++){if(s.airborne&&s.verticalSpeed>1&&s.gear)toggleGear(s);advanceFlight(s,{},.01);}
 assert(s.flightEnvelope.damage.flaps>0);assert(active(s,'envelope-overspeed'));assert(!s.result);
});
test('flap and gear overspeed jam actual actuators, preserve selections and combine with scripted failures',()=>{
 const s=fixture();s.flapPosition=3;s.flaps=3;s.gearPosition=.4;s.airData.ias=330/KT;hold(s,45);
 assert(s.flightEnvelope.flapJam!=null);assert(s.flightEnvelope.gearJam!=null);assert(active(s,'damage-flaps'));assert(active(s,'damage-gear'));
 const actual=[s.flapPosition,s.gearPosition];s.flaps=0;s.gear=true;stepConfiguration(s,10);assert.deepEqual([s.flapPosition,s.gearPosition],actual);assert.equal(s.flaps,0);assert(s.gear);
 const q=fixture();q.systems.flapsJammed=true;q.flaps=4;stepConfiguration(q,1);assert.equal(q.flapPosition,0);
 q.systems.flapsJammed=false;stepConfiguration(q,1,{flapTarget:2,flapRate:.5,gearEnabled:false});assert(q.flapPosition>0&&q.flapPosition<.2);assert.equal(q.gearPosition,0);
});
test('progressive damage changes aerodynamic forces and control authority without changing pose or scripted polar',()=>{
 const s=fixture();setMotion(s,{speed:200/KT});const before=structuredClone(refreshAirData(s));s.flightEnvelope.damage.structure=.5;s.flightEnvelope.damage.flaps=.3;
 const polar=s.aerodynamics,pose=[s.x,s.y,s.z,s.pitch,s.roll],after=refreshAirData(s);assert(after.drag>before.drag);assert(after.lift<before.lift);assert.equal(s.aerodynamics,polar);assert.deepEqual([s.x,s.y,s.z,s.pitch,s.roll],pose);
 const clean=structuredClone(s);clean.flightEnvelope.damage.structure=0;clean.stickPitch=s.stickPitch=.5;stepAttitude(clean,.05);stepAttitude(s,.05);assert(s.pitchRate<clean.pitchRate);
});
test('damaged-airframe trim and minimum speed reflect actual reduced lift capability',()=>{
 const s=fixture();setMotion(s,{speed:250/KT,verticalSpeed:0});const healthy={alpha:trimAlpha(s),floor:minimumSelectableSpeed(s)};
 s.flightEnvelope.damage.structure=.6;assert(trimAlpha(s)>healthy.alpha);assert(minimumSelectableSpeed(s)>healthy.floor);
 s.pitch=trimAlpha(s)+s.airData.gamma;refreshAirData(s);assert(Math.abs(s.airData.loadFactor-1)<1e-8);
});
test('ground, water, presentation and incapacitation cannot accumulate new envelope damage',()=>{
 for(const patch of [{airborne:false},{water:{phase:'water-run'}},{presentationKind:'opening'},{sichuan:{incapacitation:{phase:'blackout'}}}]){
  const s=fixture();Object.assign(s,patch);s.airData.ias=520/KT;s.airData.loadFactor=8;hold(s,10);assert.equal(s.flightEnvelope.damage.structure,0);assert.equal(s.alerts.items.length,0);
 }
});
for(const levelId of [null,'history-us1549','history-qf32','history-sichuan8633'])test(`shared runtime safety runs after ${levelId??'ordinary flight'} integrator`,()=>{
 const s=levelId?createFlight(null,{levelId}):fixture();s.autoPilot=false;s.flaps=s.flapPosition=s.slatAngle=0;s.gear=false;s.gearPosition=0;
 setMotion(s,{speed:405/KT,verticalSpeed:0});for(let i=0;i<70&&!s.result;i++)advanceFlight(s,{},.01);
 assert(!s.result);assert(active(s,'envelope-overspeed'));assert(s.flightEnvelope.timers.overspeed.on<.72,'one safety pass per physics tick');
});
test('checkpoint and time-seeking replay preserve damage, jams, warning state and acknowledgement',()=>{
 const s=fixture();s.flapPosition=3;s.flaps=3;s.airData.ias=310/KT;hold(s,16);saveCheckpoint(s,'damage');const restored=restoreCheckpoint(s);assert.deepEqual(restored.flightEnvelope,s.flightEnvelope);
 const r=new FlightRecording();r.observe(s);const first=s.time;s.time+=.1;acknowledgeAlerts(s);r.observe(s);s.time+=.1;s.flightEnvelope.damage.structure=.2;s.flightEnvelope.revision++;r.observe(s);
 const early=r.sample(0,first),late=r.sample(0,s.time);assert.equal(early.flightEnvelope.flapJam,s.flightEnvelope.flapJam);assert(Math.abs(late.flightEnvelope.damage.structure-.2)<1e-6);assert(late.alerts.items.every(a=>a.acknowledged));assert(!early.alerts.items.every(a=>a.acknowledged));assert(early.flightEnvelope.conditions.length);
});
test('destination skip and preview retain cumulative damage and actual jammed positions',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'pkx-hgh'});
 for(let i=0;i<50000&&!canSkipCruise(s)&&!s.result;i++)advanceFlight(s,pilotInput(s),.02);
 assert(canSkipCruise(s));Object.assign(s.flightEnvelope,{flapJam:.5,gearJam:0,damage:{structure:.1,flaps:.5,gear:.6}});s.flapPosition=.5;
 const before=structuredClone(s.flightEnvelope.damage);assert(skipCruise(s));assert.deepEqual(s.flightEnvelope.damage,before);assert.equal(s.flapPosition,.5);assert.equal(s.gearPosition,0);
 for(let i=0;i<50;i++)advanceFlight(s,{},.02);
 assert.deepEqual(s.flightEnvelope.damage,before);assert.equal(s.flapPosition,.5);assert.equal(s.gearPosition,0);
});
test('all new bilingual warnings translate and overspeed has a distinct bounded electronic pattern',()=>{
 const s=fixture();s.flapPosition=3;s.gearPosition=.5;s.airData.ias=330/KT;s.roll=1;s.pitch=.4;s.airData.loadFactor=3;s.y=200;s.verticalSpeed=-30;hold(s,8);
 for(const c of s.flightEnvelope.conditions)assert(!/\p{Script=Han}/u.test(t(c.label,'en')),c.label);
 const normal=alertWave(),fast=alertWave(24000,'overspeed');assert.equal(normal.data.length,fast.data.length);assert.notDeepEqual(normal.data,fast.data);assert(fast.data.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
});
test('early actual damage reports its effects and a later jam or escalation re-arms the warning once',()=>{
 const s=fixture();s.flapPosition=2;s.flightEnvelope.damage={structure:.03,flaps:.03,gear:.03};hold(s,.01);
 assert.equal(s.flightEnvelope.flapJam,null);assert.equal(s.flightEnvelope.gearJam,null);
 assert(s.alerts.items.some(a=>a.key==='damage-flaps'&&a.label.includes('阻力增加')));
 assert(s.alerts.items.some(a=>a.key==='damage-gear'&&a.label.includes('刹车减弱')));
 assert(s.alerts.items.some(a=>a.key==='damage-structure'&&a.level==='caution'));
 const r=new FlightRecording();r.observe(s);acknowledgeAlerts(s);const sequence=s.alerts.sequence;s.flightEnvelope.damage.flaps=.5;s.flightEnvelope.damage.structure=.2;hold(s,.01);r.observe(s);
 assert(s.alerts.sequence>sequence);assert(s.alerts.items.some(a=>a.key==='damage-flaps'&&!a.acknowledged&&a.label.includes('卡滞')));assert(s.alerts.items.some(a=>a.key==='damage-structure'&&!a.acknowledged&&a.level==='warning'));
 const after=s.alerts.sequence;hold(s,.2);r.observe(s);assert.equal(s.alerts.sequence,after,'stable damage must not retrigger every frame');
 const replay=r.sample(0,s.time);assert(replay.alerts.items.some(a=>a.key==='damage-flaps'&&a.label.includes('卡滞')));
 for(const c of s.flightEnvelope.conditions)assert(!/\p{Script=Han}/u.test(t(c.label,'en')));
});

test('ongoing damage is observational, clears when growth stops and survives time-seeking replay',()=>{
 const s=fixture();s.flightEnvelope.damage.structure=.2;s.flightEnvelope.exposure.structure=3;const r=new FlightRecording();r.observe(s);
 s.time=.1;s.airData.loadFactor=2.6;const position=[s.x,s.y,s.z,...Object.values(s.velocity)];updateFlightEnvelope(s,.1);r.observe(s);
 assert(s.flightEnvelope.damageIncreasing);assert.deepEqual([s.x,s.y,s.z,...Object.values(s.velocity)],position);
 const damage=s.flightEnvelope.damage.structure;s.time=.2;s.airData.loadFactor=1;updateFlightEnvelope(s,.1);r.observe(s);
 assert(!s.flightEnvelope.damageIncreasing);assert.equal(s.flightEnvelope.damage.structure,damage);
 assert(r.sample(0,.1).flightEnvelope.damageIncreasing);assert(!r.sample(0,.2).flightEnvelope.damageIncreasing);
});
