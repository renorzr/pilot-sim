import test from'node:test';import assert from'node:assert/strict';
import{createFlight,advanceFlight,restoreCheckpoint,toggleGear,setWeather}from'../src/flight.js';
import{qf32Damage}from'../src/history/qf32/damage.js';
import{triggerQf32,qf32SetEngine,qf32AlternateGear,qf32Question,chooseQf32,qf32Disembark}from'../src/history/qf32/runtime.js';
import{qf32Performance,applyQf32Damage}from'../src/history/qf32/performance.js';
import{qf32Clip,qf32Cast,qf32MediaReady}from'../src/history/qf32/media.js';
import{setRadioLanguage}from'../src/comms/radio.js';
import{availableThrust}from'../src/sim/engines.js';
import{createAirportPresentation,advanceAirportPresentation}from'../src/views/airport-presentation.js';
import{FlightRecording}from'../src/replay/flight-recording.js';
import{normalizeHistoricalProgress,recordHistoricalResult}from'../src/history/progress.js';
import{qf32FailureWave}from'../src/audio/qf32-failure.js';
import{failureMixKey}from'../src/failure/presentation.js';
import{flyQf32}from'./helpers/qf32-flight.mjs';
const start=(qf32={})=>createFlight(null,{levelId:'history-qf32',qf32});
const tick=(s,seconds,input={})=>{for(let i=0;i<Math.round(seconds*100);i++)advanceFlight(s,input,.01);};
test('historical damage is fixed; seeded correlated challenges vary within tested capability bounds',()=>{
 const modes=new Set();for(let seed=0;seed<500;seed++){assert.deepEqual(qf32Damage('historical',seed),qf32Damage('historical',0));const a=qf32Damage('random',seed);assert.deepEqual(a,qf32Damage('random',seed));modes.add(a.id);assert(a.brakes>0&&a.rollAuthority>.5&&a.flapMax>=3&&a.leakKgS>0);}
 assert.equal(modes.size,3);assert.throws(()=>qf32Damage('unknown',2));
});
test('fault onset integrates continuously; the opening cannot freeze or relocate the real aircraft',()=>{
 const a=start(),b=structuredClone(a),p=createAirportPresentation(a);const before={x:a.x,y:a.y,z:a.z};for(let i=0;i<1700;i++){advanceAirportPresentation(p,.01,true);advanceFlight(b,{},.01);}
 for(const key of['x','y','z','pitch','roll','speed'])assert(Math.abs(a[key]-b[key])<1e-7,key);assert(!p.active&&a.qf32.triggered);assert(Math.hypot(a.x-before.x,a.z-before.z)>1500);assert.equal(a.engines[1].damageCause,'qf32-uncontained');assert(a.engines[1].irrecoverable);assert(!a.systems.autoThrustAvailable&&a.systems.apAvailable);
});
test('checkpoint retry retains the exact seed and damage without affecting other scenarios',()=>{
 const s=start({damageMode:'random',seed:187});tick(s,16);const r=restoreCheckpoint(s);assert.deepEqual(r.qf32.damage,s.qf32.damage);assert.equal(r.qf32.seed,187);assert(r.mission.practice);assert.equal(r.engines[1].status,'failed');assert(!createFlight(null,{levelId:'a380-takeoff'}).qf32);
});
test('wrong-engine commands change real capacity and are recoverable; failed number two cannot restart',()=>{
 const s=start();triggerQf32(s);const before=availableThrust(s);assert(qf32SetEngine(s,3,false));assert(availableThrust(s)<before*.8);assert(!qf32SetEngine(s,1,true));assert(qf32SetEngine(s,3,true));assert.equal(availableThrust(s),before);assert(!s.result);
});
test('normal gear failure cannot be cured by repeated G, alternate extension takes time and cannot retract',()=>{
 const s=start();triggerQf32(s);assert.equal(toggleGear(s),false);tick(s,6);assert.equal(s.gearPosition,0);assert(qf32AlternateGear(s));tick(s,1);assert(s.gearPosition>0&&s.gearPosition<.2);tick(s,30);assert(s.gearPosition>.98);assert.equal(toggleGear(s),false);assert.equal(s.gear,true);
});
test('performance changes with actual mass, damage and remaining reverse capability',()=>{
 const s=start();triggerQf32(s);const p=qf32Performance(s);s.weight=400;const lighter=qf32Performance(s);assert(lighter.targetSpeedKt<p.targetSpeedKt);assert(lighter.requiredM<p.requiredM);qf32SetEngine(s,2,false);const noReverse=qf32Performance(s);assert(noReverse.requiredM>lighter.requiredM);assert(p.requiredM<p.runwayM);assert.equal(p.estimated,true);
});
test('a decision changes live flight demands and the option order is stable only within this seed',()=>{
 const s=start({damageMode:'random',seed:19});triggerQf32(s);s.radio.pending=[];s.radio.active=null;s.time+=2;const q=qf32Question(s);assert.equal(q.id,'stabilize');assert.deepEqual(q,qf32Question(s));assert(chooseQf32(s,'climb'));assert.equal(s.qf32.desiredAltitude,10000);assert.equal(s.qf32.errors,1);assert(!s.result);
});
test('fixed crew, digit-spoken callsign and bilingual recordings survive language changes',()=>{
 assert(qf32MediaReady());const s=start({seed:3}),damage=structuredClone(s.qf32.damage);assert.equal(s.radio.pilotVoice,'h');assert.equal(qf32Cast.zh.checker,'j');assert(qf32Clip('qf32-opening-tower','zh').spokenText.includes('澳航三二'));setRadioLanguage(s,'en');assert.deepEqual(s.qf32.damage,damage);assert.equal(s.radio.pilotVoice,'h');assert.equal(qf32Clip('qf32-handover','en').voice,'guy');
});
test('shutdown cannot repair severed engine-one control; unsafe exits never report completion',()=>{
 const s=start();triggerQf32(s);s.qf32.stage='ground-exit';assert.equal(qf32SetEngine(s,0,false),false);assert.equal(s.engines[0].status,'running');assert.equal(qf32Disembark(s),false);assert(!s.result);
});
test('QF32 failure radio uses its own callsign context instead of Cactus or Skyline',()=>{
 const s=start();s.result={success:false};s.impact={type:'terrain'};assert.match(failureMixKey(s),/^land\.qf32\.e\./);setRadioLanguage(s,'en');assert.match(failureMixKey(s),/^land\.qf32\.aria\./);
});
test('recording samples the original damage and fault onset without re-rolling during replay',()=>{
 const s=start({damageMode:'random',seed:255}),r=new FlightRecording();r.observe(s);for(let i=0;i<1800;i++){advanceFlight(s,{},.01);r.observe(s);}const before=r.sample(0,5),after=r.sample(0,17);assert(!before.qf32.triggered);assert(after.qf32.triggered);assert.equal(after.qf32.seed,255);assert.deepEqual(after.qf32.damage,s.qf32.damage);assert.equal(before.engines[1].status,'running');assert.equal(after.engines[1].status,'failed');assert.equal(after.engines[1].damageCause,'qf32-uncontained');assert(after.aerodynamics.liftMax);assert(r.events.some(e=>e.type==='fault'));
});
test('damage modes and assistance modes keep separate historical records and reject malformed keys',()=>{
 let progress=normalizeHistoricalProgress(null);for(const damageMode of['historical','random'])for(const mode of['guided','challenge']){const s=start({damageMode,mode,seed:10});s.result={levelCleared:true,physicalSuccess:true,score:80};progress=recordHistoricalResult(progress,s);}assert.equal(Object.keys(progress.records).length,4);assert.deepEqual(normalizeHistoricalProgress(progress),progress);
 const bad=structuredClone(progress);bad.records['history-qf32:random:guided:1'].damageMode='historical';assert.equal(Object.keys(normalizeHistoricalProgress(bad).records).length,3);
});
test('original impact sound has two strong onsets and a quiet decaying tail',()=>{
 const w=qf32FailureWave(),a=w.channels[0],rms=(lo,hi)=>Math.sqrt(a.subarray(lo*w.rate,hi*w.rate).reduce((n,v)=>n+v*v,0)/((hi-lo)*w.rate));assert(a.every(Number.isFinite));assert(rms(.38,.5)>rms(.25,.35)*2);assert(rms(5,6)<rms(0,.2)*.1);
});
test('historical and all three authored random groups can complete through actual integrated flight',()=>{
 const seeds=[];for(const group of['green-wing','brake-wiring','leading-edge']){let seed=0;while(qf32Damage('random',seed).id!==group)seed++;seeds.push(seed);}
 for(const options of[{},...seeds.map(seed=>({damageMode:'random',seed}))]){const s=flyQf32(options);assert(s.result?.success,JSON.stringify({options,result:s.result,stage:s.qf32.stage}));assert(s.touchdown.descent<6.5);assert(s.qf32.stopRemaining>0);assert(s.qf32.groundInspected&&s.qf32.foam&&s.qf32.rightExitReady);assert(s.time>600);assert(s.qf32.fuelBurned>0);assert(s.qf32.fuelLost>0);assert(s.qf32.controlChecked);}
});

test('all QF32 interface text and recorded dialogue have English coverage',async()=>{
 const {readFile}=await import('node:fs/promises'),{t}=await import('../src/i18n/index.js');const text=JSON.parse(await readFile(new URL('../src/history/qf32/text.json',import.meta.url))),script=JSON.parse(await readFile(new URL('../src/history/qf32/radio-script.json',import.meta.url)));
 for(const zh of Object.keys(text))assert(!/\p{Script=Han}/u.test(t(zh,'en')),zh);for(const c of Object.values(script))assert.equal(t(c.zh,'en'),c.en);
});

test('practice is explicitly manual and never plays a fresh normal departure or explosion',()=>{const s=start({finalApproach:true});assert(s.mission.practice&&!s.autoPilot);assert.equal(s.qf32.stage,'approach');assert(s.qf32.triggeredAt<0);assert(!s.radio.pending.some(l=>l.clip.includes('opening')));assert.equal(createAirportPresentation(s),null);});
test('crew decisions save the current stage rather than retrying from the initial fault',()=>{const s=start({damageMode:'random',seed:87});triggerQf32(s);s.time+=2;s.radio.active=null;s.radio.pending=[];chooseQf32(s,'level');const retry=restoreCheckpoint(s);assert.equal(retry.qf32.stage,'engine');assert.equal(retry.qf32.seed,87);assert.deepEqual(retry.qf32.damage,s.qf32.damage);});
