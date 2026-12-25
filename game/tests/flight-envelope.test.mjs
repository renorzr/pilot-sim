import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,setMotion,saveCheckpoint,restoreCheckpoint,beginGoAround,toggleGear,skipCruise,minimumSelectableSpeed,KT} from '../src/flight.js';
import {canSkipCruise} from '../src/missions/airline.js';
import {pilotInput} from './pilot.mjs';
import {aircraftRegistry} from '../src/aircraft/registry.js';
import {stepDynamics} from '../src/sim/dynamics.js';
import {flightLimits,flapDamageLimitKt,createFlightEnvelope,updateFlightEnvelope,speedLimitedDescent} from '../src/sim/flight-envelope.js';
import {updateFlightAlerts,acknowledgeAlerts} from '../src/sim/alerts.js';
import {stepConfiguration} from '../src/sim/configuration.js';
import {refreshAirData,trimAlpha} from '../src/sim/aerodynamics.js';
import {stepAttitude} from '../src/sim/controls.js';
import {audibleAlert,alertWave} from '../src/audio/alerts.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {t} from '../src/i18n/index.js';

// Numerical fixtures exercise sustained hazards without pretending to be
// end-to-end flight evidence. Runtime path coverage below uses real integrators.
function fixture(d){const s=createFlight('landing',{aircraft:d?.defaultAppearance});Object.assign(s,{y:4000,flaps:0,flapPosition:0,slatAngle:0,gear:false,gearPosition:0,pitch:0,roll:0});s.airData.ias=200/KT;s.airData.loadFactor=1;s.verticalSpeed=0;return s;}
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
 for(let i=1;i<=2700&&!s.result;i++){
  if(s.airborne&&s.verticalSpeed>1&&s.gear)toggleGear(s);
  advanceFlight(s,{},.01);
  if(i===2400){
   assert(active(s,'envelope-overspeed'));assert.equal(s.flightEnvelope.damage.flaps,0);
   assert(s.flightEnvelope.exposure.flaps[3]>0&&s.flightEnvelope.exposure.flaps[3]<4);
  }
 }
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
 const s=fixture();s.flightEnvelope.damage.structure=.2;s.flightEnvelope.exposure.positiveLoad=2;const r=new FlightRecording();r.observe(s);
 s.time=.1;s.airData.loadFactor=2.6;const position=[s.x,s.y,s.z,...Object.values(s.velocity)];updateFlightEnvelope(s,.1);r.observe(s);
 assert(s.flightEnvelope.damageIncreasing);assert.deepEqual([s.x,s.y,s.z,...Object.values(s.velocity)],position);
 const damage=s.flightEnvelope.damage.structure;s.time=.2;s.airData.loadFactor=1;updateFlightEnvelope(s,.1);r.observe(s);
 assert(!s.flightEnvelope.damageIncreasing);assert.equal(s.flightEnvelope.damage.structure,damage);
 assert(r.sample(0,.1).flightEnvelope.damageIncreasing);assert(!r.sample(0,.2).flightEnvelope.damageIncreasing);
});

const near=(actual,expected)=>assert(Math.abs(actual-expected)<1e-9,`${actual} vs ${expected}`);
function configure(s,d,part){
 s.flightEnvelope=createFlightEnvelope();
 s.gearPosition=part==='gear'?1:0;
 s.flapPosition=part==='flaps'?d.flaps.labels.length-1:0;
 s.slatAngle=d.flaps.confOne?.slatDegrees[s.flapPosition];
 return {structure:d.envelope.maxIasKt,gear:d.gear.extensionLimitKt,flaps:d.flaps.limitsKt.at(-1)}[part];
}
function expose(s,kt,seconds,g=1){
 s.airData.ias=kt/KT;s.airData.loadFactor=g;
 return updateFlightEnvelope(s,seconds);
}
for(const d of aircraftRegistry.list()){
 const name=d.id+' v'+d.version;
 for(const part of ['structure','flaps','gear']){
  test(name+' '+part+' inclusive upper bounds, sub-tick onset and recovery',()=>{
   const s=fixture(d);
   for(const [percent,at,above] of [[3,null,30],[5,30,15],[10,15,8],[20,8,4],[30,4,1.5]]){
    for(const side of [-.0001,0,.0001]){
     const limit=configure(s,d,part),delay=side>0?above:at,kt=limit*(1+(percent+side)/100);
     const f=expose(s,kt,.31);
     assert(f.conditions.some(c=>c.key==='envelope-overspeed'));
     expose(s,kt,(delay??60)-.31);
     assert.equal(f.damage[part],0,`${percent+side}% at ${delay??60}s`);
     if(!delay)continue;
     expose(s,kt,.01);
     const u=kt/limit-1.015,rate=part==='structure'?.8*u*u:.15*u+1.2*u*u;
     near(f.damage[part],rate*.01);
     assert(f.damageIncreasing);
     const damage=f.damage[part];
     expose(s,limit*1.02,1);
     assert.equal(f.damage[part],damage);assert(!f.damageIncreasing);
     expose(s,limit,20);
     assert(f.exposure[part].every(v=>v===0));
     assert.equal(f.damage[part],damage);
    }
   }
   const limit=configure(s,d,part),severe=limit*1.35;
   // A timely reduction clears risk gradually. Mild time cannot shorten
   // the severe grace period, but a brief return below it retains some risk.
   const f=expose(s,limit*1.04,29);
   expose(s,severe,1.4);assert.equal(f.damage[part],0);
   expose(s,limit,.2);near(f.exposure[part].at(-1),1);
   expose(s,severe,.45);assert.equal(f.damage[part],0);
   expose(s,severe,.1);
   const u=.35-.015;
   near(f.damage[part],.05*(part==='structure'?.8*u*u:.15*u+1.2*u*u));
   expose(s,severe,1);assert(f.damage[part]>.05);
   configure(s,d,part);
   for(let i=0;i<4;i++){expose(s,severe,1.49);expose(s,limit,1);}
   assert.equal(s.flightEnvelope.damage[part],0);
  });
 }
 test(name+' signed load and overspeed do not share grace periods',()=>{
  const s=fixture(d),limit=d.envelope.maxIasKt,high=d.envelope.maxG+1,low=d.envelope.minG-.5;
  for(let i=0;i<3;i++){
   expose(s,limit*1.35,1.4);
   expose(s,limit,1.9,high);
   expose(s,limit,1.9,low);
   assert.equal(s.flightEnvelope.damage.structure,0);
  }
  for(const g of [high,low]){
   expose(s,limit,2);
   const f=expose(s,limit,2,g),before=f.damage.structure;
   expose(s,limit,.1,g);assert(f.damage.structure>before);
   const after=f.damage.structure;
   expose(s,limit*1.35,1.5);assert.equal(f.damage.structure,after);
  }
  configure(s,d,'structure');
  // For 0.5 s only speed qualifies. Then the stronger load dominates.
  const f=expose(s,limit*1.35,2.25,high);
  near(f.damage.structure,.8*(.335**2*.5+(1/d.envelope.maxG)**2*.25));
 });
 test(name+' actuator travel, reversal, jams and damage limits',()=>{
  const s=fixture(d),{limitsKt,confOne,rate,stroke}=d.flaps;
  // A reversal through 0 must still command 1+F, even in flight.
  s.speed=((confOne?.extendKt??130)-1)/KT;
  assert.equal(flapDamageLimitKt(s),Infinity);
  for(let i=1;i<limitsKt.length;i++){
   s.flaps=i;
   const travel=(stroke?stroke[i]-stroke[i-1]:1)/rate;
   const from=i===2&&confOne?confOne.limitKt:limitsKt[i-1];
   const to=i===1&&confOne?confOne.limitKt:limitsKt[i];
   stepConfiguration(s,travel/2);near(s.flapPosition,i-.5);
   near(flapDamageLimitKt(s),(from+to)/2);
   s.flaps=i-1;stepConfiguration(s,travel/4);near(s.flapPosition,i-.75);
   near(flapDamageLimitKt(s),from+(to-from)/4);
   s.flaps=i;stepConfiguration(s,travel);near(flapDamageLimitKt(s),to);
  }
  s.flaps=0;stepConfiguration(s,60);assert.equal(flapDamageLimitKt(s),Infinity);
  if(confOne){
   s.slatAngle=confOne.slatDegrees[1];near(flapDamageLimitKt(s),limitsKt[1]);
   s.flapPosition=.5;near(flapDamageLimitKt(s),(limitsKt[1]+confOne.limitKt)/2);
   s.flightEnvelope.flapJam=.5;stepConfiguration(s,5);
   near(flapDamageLimitKt(s),(limitsKt[1]+confOne.limitKt)/2);
   s.flightEnvelope.flapJam=null;stepConfiguration(s,10);
  }
  const kt=d.gear.extensionLimitKt*1.24,travel=1/d.gear.rate;
  s.gear=true;const f=expose(s,kt,10);assert.equal(f.damage.gear,0);
  stepConfiguration(s,travel/2);near(s.gearPosition,.5);
  expose(s,kt,4.1);assert.equal(f.damage.gear,0);
  s.gear=false;stepConfiguration(s,travel/4);near(s.gearPosition,.25);
  expose(s,kt,2);near(f.exposure.gear[2],.1);
  s.gear=true;stepConfiguration(s,travel);near(s.gearPosition,1);
  expose(s,kt,4);assert.equal(f.damage.gear,0);
  expose(s,kt,.1);assert(f.damage.gear>0);
  s.gear=false;stepConfiguration(s,travel);near(s.gearPosition,0);
  const damage=f.damage.gear;expose(s,kt,10);assert.equal(f.damage.gear,damage);
  assert(f.exposure.gear.every(t=>t===0));
 });
}

test('checkpoint resumes each speed band and discards only ambiguous legacy exposure',()=>{
 const s=fixture();expose(s,490,1.25);saveCheckpoint(s,'exposure');
 const r=restoreCheckpoint(s);expose(r,490,.25);assert.equal(r.flightEnvelope.damage.structure,0);
 expose(r,490,.05);assert(r.flightEnvelope.damage.structure>0);
 Object.assign(s.flightEnvelope,{exposure:{structure:20,gear:20,flaps:20},
  damage:{structure:.1,gear:.6,flaps:.5},flapJam:.4,gearJam:.6});
 saveCheckpoint(s,'legacy');
 const old=restoreCheckpoint(s),f=expose(old,490,.1);
 assert.deepEqual(f.damage,s.flightEnvelope.damage);
 assert.equal(f.flapJam,.4);assert.equal(f.gearJam,.6);
 near(f.exposure.structure.at(-1),.1);assert.equal(f.exposure.positiveLoad,0);
});

test('overspeed gear damage still reduces braking after deceleration',()=>{
 const s=fixture();s.gear=true;s.gearPosition=1;
 const f=expose(s,330,6);
 assert(f.damage.gear>=.55);assert.equal(f.gearJam,1);
 const run=damage=>{
  const ground=createFlight('takeoff',{weather:{seed:23}});
  ground.flightEnvelope.damage.gear=damage;ground.brake=true;
  ground.weather.runwayFriction=1;setMotion(ground,{speed:60/KT,verticalSpeed:0});
  stepDynamics(ground,.01);
  return ground.airData.groundSpeed;
 };
 assert(run(f.damage.gear)>run(0));
});
