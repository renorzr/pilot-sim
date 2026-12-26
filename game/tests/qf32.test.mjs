import test from'node:test';import assert from'node:assert/strict';
import{createFlight,advanceFlight,restoreCheckpoint,toggleGear,setWeather}from'../src/flight.js';
import {aircraftResources} from '../src/aircraft/catalog.js';
import{qf32Damage}from'../src/history/qf32/damage.js';
import{triggerQf32,qf32SetEngine,qf32AlternateGear,qf32Question,chooseQf32,qf32Disembark}from'../src/history/qf32/runtime.js';
import{qf32Performance,applyQf32Damage}from'../src/history/qf32/performance.js';
import{qf32Clip,qf32Cast,qf32MediaReady}from'../src/history/qf32/media.js';
import{setRadioLanguage}from'../src/comms/radio.js';
import{availableThrust}from'../src/sim/engines.js';
import{createAirportPresentation,advanceAirportPresentation}from'../src/views/airport-presentation.js';
import{historicalCamera,skipHistoricalPrelude}from'../src/history/presentation.js';
import{FlightCameraRig}from'../src/views/camera-rig.js';
import{FlightRecording}from'../src/replay/flight-recording.js';
import{normalizeHistoricalProgress,recordHistoricalResult}from'../src/history/progress.js';
import{qf32FailureWave,Qf32FailureAudio}from'../src/audio/qf32-failure.js';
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
 assert(qf32MediaReady());const s=start({seed:3}),damage=structuredClone(s.qf32.damage);assert.equal(s.radio.pilotVoice,'h');assert.equal(qf32Cast.zh.checker,'j');assert(qf32Clip('qf32-opening-tower','zh').spokenText.includes('澳航三两'));setRadioLanguage(s,'en');assert.deepEqual(s.qf32.damage,damage);assert.equal(s.radio.pilotVoice,'h');assert.equal(qf32Clip('qf32-handover','en').voice,'guy');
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
test('QF32 fault report starts once after the second impact and continues into the cockpit',()=>{
 for(const [language,skip] of [['zh',false],['en',true]]){
  const s=start(),p=createAirportPresentation(s);
  setRadioLanguage(s,language);
  advanceAirportPresentation(p,.5,true);
  if(skip){assert(s.radio.active);assert(skipHistoricalPrelude(p));}
  while(!s.qf32.triggered)advanceAirportPresentation(p,.01,true);
  assert.equal(s.radio.active,null);
  assert.equal(s.radio.pending[0].clip,'qf32-failure');
  while(!s.radio.active&&p.active)advanceAirportPresentation(p,.01,true);
  const report=s.radio.active;
  assert(p.active&&report?.clip==='qf32-failure');
  assert(Math.abs(report.started-s.qf32.triggeredAt-.38-1.5)<.011);
  assert.equal(report.channel,'intercom');
  assert.equal(qf32Clip(report.clip,language).text,language==='zh'?'二号发动机温度异常。保持操纵，核对指示。':'Number two engine temperature abnormal. Maintain control and cross-check.');
  while(p.active)advanceAirportPresentation(p,.01,true);
  tick(s,1);assert.equal(s.radio.active,report);
  tick(s,5);assert.equal(s.radio.history.filter(l=>l.clip===report.clip).length,1);
 }
});
test('QF32 completed impacts cannot retrigger on a slow cockpit frame but replay can rewind',()=>{
 const starts=[];
 const audio=new Qf32FailureAudio({
  sampleRate:24000,createGain:()=>({gain:{},connect(){},disconnect(){}}),
  createBuffer:()=>({copyToChannel(){}}),
  createBufferSource:()=>({connect(){},disconnect(){},stop(){},start:(_,age)=>starts.push(age)}),
 });
 const at=age=>audio.update({time:age,qf32:{triggered:true,triggeredAt:0}},true);
 at(0);at(2);audio.source.onended();at(5);at(6);
 assert.deepEqual(starts,[0]);
 at(.25);assert.deepEqual(starts,[0,.25]);
 at(8);at(0);assert.deepEqual(starts,[0,.25,0]);audio.dispose();
});
test('original impact sound has two strong onsets and a quiet decaying tail',()=>{
 const w=qf32FailureWave(),a=w.channels[0],rms=(lo,hi)=>Math.sqrt(a.subarray(lo*w.rate,hi*w.rate).reduce((n,v)=>n+v*v,0)/((hi-lo)*w.rate));assert(a.every(v=>Number.isFinite(v)&&Math.abs(v)<.96));assert(rms(0,.1)>.33);assert(rms(1,1.3)>.04);assert(rms(2,3)<.012);assert(rms(.38,.5)>rms(.25,.35)*2);assert(rms(5,6)<rms(0,.2)*.1);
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

import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {readFile} from 'node:fs/promises';
import {createAircraftVisual} from '../src/aircraft/visual.js';
import {createQf32Effects} from '../src/history/qf32/effects.js';
import {breach} from '../src/history/qf32/damage-visual.js';

test('QF32 intro mirrors the original orbit and frames the A380 through onset and an early skip',()=>{
 // Skyline 380 UV1 mesh extrema in aircraft coordinates, including the wing fences.
 const outline=[
  [0,.04,-32],[0,3.67,40.7],[-.14,18.1,34.5],[.11,18.1,38.8],
  [-39.9,5.2,17.5],[39.9,5.2,17.5],[-12.8,-4.42,-8],[12.8,-4.42,-8],
 ].map(point=>new THREE.Vector3(...point));
 for(const skip of [false,true]){
  const s=start(),p=createAirportPresentation(s);
  const rigs=[4/3,16/10,16/9,2.6].map(aspect=>
   new FlightCameraRig(new THREE.PerspectiveCamera(43,aspect,.7,30000),{heightAt:()=>0}));
  const strike=skip?3:15,strikeStep=strike*100;
  const scene=new THREE.Scene(),fx=createQf32Effects(scene);
  const up=new THREE.Vector3(0,1,0);
  let launch;
  for(let i=0;i<strikeStep+200;i++){
   assert(p.active);
   if(skip&&i===strikeStep){
    const before=historicalCamera(s,p);
    assert(skipHistoricalPrelude(p));
    assert.deepEqual(historicalCamera(s,p),before);
   }
   const rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(s.pitch,-s.yaw,-s.roll,'YXZ'));
   // Original starboard orbit in heading coordinates, independent of pitch and bank.
   const u=i/1700,angle=.9+.7*THREE.MathUtils.smoothstep(u,0,1);
   const starboard=new THREE.Vector3(160*Math.sin(angle),32+8*Math.sin(u*Math.PI),160*Math.cos(angle));
   const world=point=>new THREE.Vector3().copy(point).applyQuaternion(rotation).add(s);
   if(i===strikeStep+20)fx.update(s);
   for(const rig of rigs){
    rig.update(s,{mode:'exterior'},.01,{history:p});
    const {camera}=rig;
    camera.updateMatrixWorld();
    const offset=camera.position.clone().sub(s).applyAxisAngle(up,s.yaw);
    assert(offset.x<0);
    offset.x*=-1;
    assert(offset.distanceTo(starboard)<1e-6);
    assert.equal(camera.fov,42);
    assert(rig.target.distanceTo(new THREE.Vector3(s.x,s.y+1,s.z))<1e-6);
    const points=outline.map(point=>world(point).project(camera));
    for(const pt of points)assert(Math.abs(pt.x)<.95&&Math.abs(pt.y)<.95&&Math.abs(pt.z)<1);
    const screen=world(breach).project(camera);
    assert(Math.abs(screen.x)<.95&&Math.abs(screen.y)<.95&&Math.abs(screen.z)<1);
    if(i===strikeStep+20){
     const [,...shards]=scene.children[0].children;
     assert(shards.length>0);
     for(const shard of shards){
      const pt=shard.position.clone().project(camera);
      assert(shard.visible&&Math.abs(pt.x)<1&&Math.abs(pt.y)<1&&Math.abs(pt.z)<1);
     }
    }
   }
   advanceAirportPresentation(p,.01,true);
   if(i<strikeStep-1)assert(!p.struck);
   if(i>=strikeStep){
    assert(p.struck);
    launch??=s.qf32.launch;
    assert.equal(s.qf32.launch,launch);
   }
  }
  fx.dispose();
  assert(!p.active);
  assert(Math.abs(launch.time-strike)<.011);
 }
});

test('QF32 shell cut exposes the core and survives checkpoint, approach and restart',async()=>{
 const s=start(),{asset}=aircraftResources(s.aircraft);
 const data=await readFile(new URL('../../public/'+asset.path,import.meta.url));
 async function build(appearance){
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  return createAircraftVisual({THREE,scene,appearance});
 }
 const model=await build(s.aircraft),get=n=>model.group.getObjectByName(n);
 const core=get('QF32-engine-core'),hole=get('QF32-wing-puncture');
 const ray=new THREE.Raycaster(new THREE.Vector3(-17,breach.y,breach.z),new THREE.Vector3(1,0,0));
 function check(state,on){
  model.update(state);
  for(const n of ['Nacelle_outer_2','Reverser_cowl_2','Swept_main_wing_L'])assert.equal(get(n).visible,!on);
  assert.equal(core.visible,on);assert.equal(hole.visible,on);
  if(!on)return;
  const hits=ray.intersectObject(core);
  assert(hits.length&&hits[0].point.x>breach.x+.35&&hits[0].point.x<-14);
  for(const group of [core,hole])group.traverse(m=>{
   if(m.isMesh)assert(m.geometry.attributes.position.array.every(Number.isFinite));
  });
 }
 check(s,false);
 const vaneCentre=new THREE.Box3().setFromObject(get('QF32-cascades')).getCenter(new THREE.Vector3());
 assert(vaneCentre.distanceTo(new THREE.Vector3(-12.8,-2.3,-3.6))<.05);
 const shellHit=ray.intersectObject(get('Nacelle_outer_2'))[0];
 assert(Math.abs(shellHit.point.x-breach.x)<.05);
 tick(s,16);check(s,true);check(restoreCheckpoint(s),true);
 check(start({finalApproach:true}),true);check(start(),false);
 model.dispose();
 const normal=await build({model:'a380'});
 assert(!normal.group.getObjectByName(core.name));
 normal.dispose();
});

test('QF32 ejection follows the recorded launch in world space across turns and seeks',()=>{
 const s=start(),r=new FlightRecording(),scene=new THREE.Scene(),fx=createQf32Effects(scene);
 const root=scene.children[0],[smoke,flash,...shards]=root.children;
 while(!s.qf32.triggered){advanceFlight(s,{},.01);r.observe(s);}
 fx.update(s);
 const point=new THREE.Vector3().copy(breach).applyEuler(new THREE.Euler(s.pitch,-s.yaw,-s.roll,'YXZ')).add(s);
 assert(flash.visible&&flash.position.distanceTo(point)<1e-6);
 assert(smoke.geometry.attributes.puffAlpha.array[0]>.5);
 for(const m of shards)assert(m.visible&&m.position.distanceTo(point)<1e-6);
 for(let i=0;i<300;i++){advanceFlight(s,{},.01);r.observe(s);}
 const frame=r.sample(0,15.65);
 fx.update(frame);
 assert(!flash.visible);
 const positions=shards.map(m=>m.position.clone());
 const alpha=()=>Math.max(...smoke.geometry.attributes.puffAlpha.array);
 const peak=alpha();assert(peak>0);
 fx.update({...frame,roll:.6,yaw:1,x:100});
 shards.forEach((m,i)=>assert(m.position.equals(positions[i])));
 fx.update(r.sample(0,14));assert(!root.visible);
 fx.update(r.sample(0,18));assert(shards.every(m=>!m.visible));
 fx.update(r.sample(0,15.65));assert.equal(alpha(),peak);
 shards.forEach((m,i)=>assert(m.visible&&m.position.equals(positions[i])));
 fx.update({...frame,airborne:false,landed:true,speed:10});assert(alpha()>0&&alpha()<peak);
 fx.update({...frame,airborne:false,landed:true,speed:0});assert.equal(alpha(),0);
 fx.update(start({finalApproach:true}));assert(!smoke.visible&&shards.every(m=>!m.visible));
 delete frame.qf32.launch;
 fx.update(frame,()=>null);assert(shards.every(m=>!m.visible));
 fx.dispose();assert(!scene.children.length);
});

test('QF32 smoke responds to crosswind while old recordings use the sampled launch pose',()=>{
 const s=start(),scene=new THREE.Scene(),fx=createQf32Effects(scene);
 triggerQf32(s);
 const launch=structuredClone(s.qf32.launch);
 delete s.qf32.launch;
 tick(s,.5);
 const sample=time=>{assert.equal(time,launch.time);return launch;};
 fx.update(s,sample);
 const [smoke,,fragment]=scene.children[0].children;
 assert(fragment.visible);
 const first=fragment.position.clone(),before=new THREE.Matrix4(),after=new THREE.Matrix4();
 smoke.getMatrixAt(0,before);
 setWeather(s,{wind:{speedKt:35,directionDeg:s.weather.referenceHeading+90}});
 fx.update(s,sample);smoke.getMatrixAt(0,after);
 assert(after.elements[12]<before.elements[12]-.5);
 assert(fragment.position.equals(first));
 tick(s,100);
 fx.update(s,sample);assert(!smoke.visible&&!fragment.visible);
 fx.dispose();
});

import {stepFlaps,KT} from '../src/flight.js';
test('QF32 disabled slats stay in while the slow trailing edge travels',()=>{
 const s=start();triggerQf32(s);s.speed=190/KT;assert(stepFlaps(s));assert(stepFlaps(s));
 tick(s,1);assert.equal(s.slatAngle,0);assert.equal(s.flaps,2);
 assert(Math.abs(s.flapPosition-.08)<1e-6);
 const r=new FlightRecording();r.observe(s);assert.equal(r.sample(0,s.time).slatAngle,0);
});
