import test from'node:test';import assert from'node:assert/strict';
import{createFlight,advanceFlight}from'../src/flight.js';
import{breakWindshield,sichuanCrew,sichuanMask}from'../src/history/sichuan/runtime.js';
import{updateOxygen,MASK_STEPS,maskHold,maskMove,maskLayout,maskPath,releaseMask}from'../src/history/sichuan/oxygen.js';
import{updateSichuanEnvironment}from'../src/history/sichuan/environment.js';
const start=()=>{const s=createFlight(null,{levelId:'history-sichuan8633'});breakWindshield(s);s.sichuan.upsetDirection={pitch:1,roll:1};return s;};
test('first officer stays injured, all saved crew-flying flags are revoked and relief support never flies',()=>{const s=start();Object.assign(s.sichuan,{secondJoined:true,crewFly:true,crewThrust:true});assert(!sichuanCrew(s));for(let i=0;i<5000&&!s.result;i++)advanceFlight(s,{stick:{pitch:0,roll:-.03}},.01);assert.equal(s.sichuan.copilotState,'injured');assert(!s.sichuan.crewFly&&!s.sichuan.crewThrust);assert(!s.radio.pending.some(e=>/copilot-ready|copilot-return|crew-fly/.test(e.clip)));});
for(const pitch of[-1,1])for(const roll of[-1,1])test(`unattended pitch ${pitch}, roll ${roll} develop beyond normal limits and keep their direction`,()=>{
 const s=start();s.sichuan.upsetDirection={pitch,roll};const initial={pitch:s.pitch,roll:s.roll};advanceFlight(s,{},.01);assert(Math.abs(s.roll-initial.roll)<.01&&Math.abs(s.pitch-initial.pitch)<.01);
 for(let i=0;i<499;i++)advanceFlight(s,{},.01);
 assert(!s.result);assert(s.roll*roll>60*Math.PI/180);assert((s.pitch-initial.pitch)*pitch>25*Math.PI/180);
 const before={pitch:s.pitch,roll:s.roll};for(let i=0;i<100;i++)advanceFlight(s,{},.01);
 assert(!s.result);assert((s.roll-before.roll)*roll>0);assert((s.pitch-before.pitch)*pitch>0);
});
test('holding a keyboard command while the mouse works the mask cannot cancel the unattended tendency',()=>{const s=start();sichuanMask(s);s.sichuan.maskTask.step='draw';maskHold(s,true);for(let i=0;i<350;i++)advanceFlight(s,{pitch:-1,steer:-1},.01);assert(s.roll>.8);assert(s.pitch>.3);});
test('unprotected high-altitude exposure still overwhelms oxygen and causes substantial cold within a minute',()=>{const s=start();s.sichuan.cabinAltitude=9800;s.y+=9800-6000;for(let i=0;i<6000;i++){s.time+=.01;updateOxygen(s,.01,()=>.5);updateSichuanEnvironment(s,.01);}assert(s.sichuan.hypoxia>.65);assert(s.sichuan.coldStress>.25);assert(!s.sichuan.maskEffective);});
test('mask has four actionable stages, with rotations, straps and separate testing removed',()=>{assert.deepEqual(MASK_STEPS,['release','draw','seal','oxygen','fitting']);});
test('jumping over a bend or completing the drag instantly still resets the entire task',()=>{const s=start();sichuanMask(s);let t=s.sichuan.maskTask;t.step='draw';maskHold(s,true);maskMove(s,maskPath(s).at(-1));assert.equal(s.sichuan.maskTask.step,'release');t=s.sichuan.maskTask;t.step='draw';maskHold(s,true);const p=maskPath(s);for(let i=0;i<p.length-1;i++)for(let j=1;j<=4;j++)maskMove(s,{x:p[i].x+(p[i+1].x-p[i].x)*j/4,y:p[i].y+(p[i+1].y-p[i].y)*j/4});assert(t.progress>.97);releaseMask(s);assert.equal(s.sichuan.maskTask.step,'release');});

test('IAS smoothly reduces the upset to zero across the complete final approach speed band',async()=>{const{windshieldUpsetFactor}=await import('../src/history/sichuan/environment.js'),{KT}=await import('../src/sim/constants.js'),s=start();let previous=0;for(let k=100;k<=300;k++){s.airData.ias=k/KT;const scale=windshieldUpsetFactor(s);assert(scale>=previous&&scale>=0&&scale<=1);if(k<=175)assert.equal(scale,0);if(k>=280)assert.equal(scale,1);previous=scale;}s.airData.ias=174.99/KT;const a=windshieldUpsetFactor(s);s.airData.ias=175.01/KT;assert(Math.abs(windshieldUpsetFactor(s)-a)<1e-6);});
test('slowing removes added torque without snapping the existing upset; accelerating restores it',async()=>{const{KT}=await import('../src/sim/constants.js'),s=start();Object.assign(s,{pitch:.35,roll:.8});s.sichuan.handsAway=3;s.airData.ias=280/KT;updateSichuanEnvironment(s,.01);assert(s.systems.rollBuffetRate>.3);const pose={pitch:s.pitch,roll:s.roll};s.airData.ias=155/KT;updateSichuanEnvironment(s,.01);assert.equal(s.systems.pitchBuffetRate,0);assert.equal(s.systems.rollBuffetRate,0);assert.deepEqual({pitch:s.pitch,roll:s.roll},pose);s.airData.ias=250/KT;updateSichuanEnvironment(s,.01);assert(s.systems.rollBuffetRate>.15);});
test('trimmed final approach can remain steady with released controls and continuous physical descent',()=>{const s=createFlight(null,{levelId:'history-sichuan8633',sichuan:{finalApproach:true}}),initial={x:s.x,y:s.y,z:s.z,pitch:s.pitch,roll:s.roll};for(let i=0;i<1200;i++)advanceFlight(s,{},.01);assert(!s.result&&!s.autoPilot);assert(s.speed*1.94384<175);assert(Math.abs(s.roll-initial.roll)<.005);assert(Math.abs(s.pitch-initial.pitch)<.005);assert(s.z<initial.z-500);assert(s.y<initial.y);assert.equal(s.systems.rollBuffetRate,0);assert.equal(s.systems.pitchBuffetRate,0);});

test('each axis samples independently, stays latched without correction, and rearms after sustained control',()=>{
 for(const pitch of[-1,1])for(const roll of[-1,1]){
  const s=start(),q=s.sichuan;q.upsetDirection=null;let calls=0;
  const samples=[pitch<0?.1:.9,roll<0?.1:.9];
  const random=()=>{assert(calls<2,'no per-frame resampling');return samples[calls++];};
  for(let i=0;i<1000;i++){s.time+=.01;updateSichuanEnvironment(s,.01,random);if(i>12){assert.equal(Math.sign(s.systems.pitchBuffetRate),pitch);assert.equal(Math.sign(s.systems.rollBuffetRate),roll);}}
  assert.equal(calls,2);assert.deepEqual(q.upsetDirection,{pitch,roll});
  const saved=structuredClone(s);updateSichuanEnvironment(saved,.01,()=>{throw Error('checkpoint direction must survive');});assert.deepEqual(saved.sichuan.upsetDirection,q.upsetDirection);
  // A brief touch cannot swap the direction or reset an established tendency.
  q.controlling=true;updateSichuanEnvironment(s,.1,random);q.controlling=false;updateSichuanEnvironment(s,.01,random);assert.deepEqual(q.upsetDirection,{pitch,roll});
  q.controlling=true;for(let i=0;i<70;i++)updateSichuanEnvironment(s,.01,random);assert.equal(q.upsetDirection,null);assert.equal(q.handsAway,0);
  // A new episode can select the opposite pair; identical pairs remain valid.
  q.controlling=false;let next=0;for(let i=0;i<30;i++)updateSichuanEnvironment(s,.01,()=>{next++;return(next===1?pitch:roll)>0?.1:.9;});
  assert.equal(next,2);assert.deepEqual(q.upsetDirection,{pitch:-pitch,roll:-roll});
 }
});
test('mask resets and low-speed flight cannot reroll an uncorrected upset',()=>{
 const s=start(),q=s.sichuan;q.upsetDirection={pitch:-1,roll:1};q.handsAway=1.17;
 const noSample=()=>{throw Error('uncorrected direction must remain');};
 sichuanMask(s);maskHold(s,true);releaseMask(s);updateSichuanEnvironment(s,.01,noSample);assert.deepEqual(q.upsetDirection,{pitch:-1,roll:1});
 s.airData.ias=155/1.94384;updateSichuanEnvironment(s,.01,noSample);assert.equal(s.systems.pitchBuffetRate,0);assert.equal(s.systems.rollBuffetRate,0);
 s.airData.ias=280/1.94384;updateSichuanEnvironment(s,.01,noSample);assert(s.systems.pitchBuffetRate<0&&s.systems.rollBuffetRate>0);
});
