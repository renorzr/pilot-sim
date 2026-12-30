import '../../ops/lib/recorded-airports.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {FlightRecording,RECORDING_HZ} from '../src/replay/flight-recording.js';
import {buildHighlights,createReplay,replayFrame,replayStatus,advanceReplay,changeReplayClip} from '../src/replay/highlights.js';
import {replayCameraPose} from '../src/replay/replay-camera.js';
import {FlightCameraRig} from '../src/views/camera-rig.js';
import {createViewState} from '../src/views/view-state.js';
import {createFlight,advanceSimulation} from '../src/flight.js';
import {advanceAtRate} from '../src/sim/time-acceleration.js';
const fixture=()=>createFlight(null,{levelId:'takeoff'});
function track(seconds=35){const r=new FlightRecording(),s=fixture();r.observe(s);for(let i=1;i<=seconds*100;i++){s.time=i/100;s.z=-s.time*70;s.airborne=s.time>=10;s.y=s.airborne?3+(s.time-10)*8:2.8;s.roll=s.time>22?.2:0;r.observe(s);}return{r,s};}
test('all accelerated physics ticks feed a fixed-rate recording without changing flight results',()=>{
 const a=fixture(),b=structuredClone(a),r=new FlightRecording();r.observe(a);
 for(let i=0;i<40;i++){advanceAtRate(a,{},.1,4,{onStep:(s,input)=>r.observe(s,input)});advanceAtRate(b,{},.1,4);}
 assert.deepEqual(a,b);assert.equal(r.stats().segments.length,1);assert.equal(r.stats().frames,1+Math.round(a.time*RECORDING_HZ));assert.equal(r.sample(0,a.time).time,a.time);
 const before=r.stats().frames;advanceSimulation(a,{},0,{onStep:s=>r.observe(s)});assert.equal(r.stats().frames,before);
});
test('sample interpolation preserves double-precision positions, shortest angular paths, and stepped configuration',()=>{
 const s=fixture(),r=new FlightRecording();s.x=23456.123456789;s.yaw=Math.PI-.01;r.observe(s);s.time=.05;s.x+=.2;s.yaw=-Math.PI+.01;s.gear=false;s.gearPosition=.8;s.engines[0].status='failed';r.observe(s);
 const q=r.sample(0,.025);assert(Math.abs(q.x-(s.x-.1))<1e-9);assert(Math.abs(Math.abs(q.yaw)-Math.PI)<1e-6);assert(q.gear);assert(Math.abs(q.gearPosition-.9)<1e-6);assert.equal(q.engines[0].status,'running');assert.equal(r.sample(0,.05).engines[0].status,'failed');assert.equal(r.sample(0,.05).gear,false);q.weather.visibility=1;assert.notEqual(r.sample(0,.025).weather.visibility,1);
});
test('critical events keep their exact tick and full recording is retained after settlement',()=>{
 const{r,s}=track();s.time+=.01;s.result={success:true,score:98};r.observe(s);const original=structuredClone(s),stats=r.stats();assert(stats.sealed);assert(stats.events.some(e=>e.type==='takeoff'&&e.time===10));assert(stats.frames>=701);
 const replay=createReplay(r);replay.director.complete();replay.loading=false;for(let i=0;i<400;i++){replay.loading=false;advanceReplay(replay,.5);}assert(replay.cycles>0);assert.equal(r.stats().frames,stats.frames);assert.deepEqual(s,original);r.observe({...s,time:1000});assert.equal(r.stats().frames,stats.frames);
});
test('skip, airport changes and retries form separate interpolation domains and attempts',()=>{
 const{r,s}=track(12);const firstCount=r.stats().frames;s.x+=10000;r.observe(s);assert.equal(r.segments.length,2);s.airportId='lax';s.time+=600;r.observe(s);assert.equal(r.segments.length,3);assert.equal(r.sample(0,9999).x,0);assert.equal(r.sample(2,-9999).x,s.x);
 s.time=5;s.result=null;r.retry(s);for(let i=0;i<100;i++){s.time+=.01;r.observe(s);}s.result={success:false};r.observe(s);assert.equal(r.stats().attempts,2);assert(r.stats().frames>firstCount);assert(buildHighlights(r).every(c=>r.segments[c.segment].attempt===2));assert.equal(r.segments[3].reason,'retry');
});
test('highlights include touchdown and failure, suppress overlap and never bridge source gaps',()=>{
 const{r,s}=track(65);s.time=65.01;s.landed=true;s.airborne=false;r.observe(s);s.time=65.02;s.result={success:false};r.observe(s);
 const clips=buildHighlights(r);assert(clips.length>=2&&clips.length<=6);assert(clips.some(c=>c.type==='failure'));for(const c of clips){const seg=r.segments[c.segment];assert(c.start>=seg.start&&c.end<=seg.end);assert(c.duration>0&&c.duration<=9.01);}
 // In a successful landing, touchdown wins over the generic completion event.
 const {r:land,s:p}=track(20);p.time=20.01;p.landed=true;p.airborne=false;land.observe(p);for(let i=0;i<500;i++){p.time+=.01;land.observe(p);}p.result={success:true};land.observe(p);assert(buildHighlights(land).some(c=>c.type==='touchdown'));
});
test('pause, menu/visibility hold, loading and clip controls preserve recorded motion',()=>{
 const{r}=track(),p=createReplay(r);p.director.complete();advanceReplay(p,.5);assert.equal(p.elapsed,0);p.loading=false;advanceReplay(p,.5,{visible:false});assert.equal(p.elapsed,0);p.paused=true;advanceReplay(p,.5);assert.equal(p.elapsed,0);assert.equal(replayFrame(p).opacity,0);p.paused=false;advanceReplay(p,.5);assert.equal(p.elapsed,.5);const i=p.index;changeReplayClip(p,-1);assert.equal(p.index,(i-1+p.clips.length)%p.clips.length);assert(p.loading);assert.equal(p.elapsed,0);assert.equal(replayStatus(p).count,p.clips.length);
});
test('failure settlement starts with the scored final incident view while normal replay keeps its ordering',()=>{
 const{r,s}=track();s.time+=.01;s.result={success:false};r.observe(s);const before=r.stats();
 const failure=createReplay(r,{airportId:s.airportId,preferFailure:true});failure.director.complete();assert.equal(failure.clips[failure.index].type,'failure');assert.equal(failure.startIndex,failure.index);assert.equal(failure.elapsed,0);assert(['air-follow','airport-observer','runway-side'].includes(failure.clips[failure.index].camera.template));
 const normal=createReplay(r,{airportId:s.airportId});normal.director.complete();assert.equal(normal.index,0);assert.deepEqual(r.stats(),before);
});
test('ground cameras are fixed, air shots track, and terrain constraints cannot mutate recorded aircraft',()=>{
 const{r}=track(),s=r.sample(0,13),a=r.sample(0,10),t={kind:'ground',anchor:a,elapsed:1,duration:8,index:0};
 const pose=replayCameraPose(s,t),later={...s,z:s.z-300};assert.deepEqual(pose.position,replayCameraPose(later,{...t,elapsed:5}).position);assert.notDeepEqual(pose.target,replayCameraPose(later,t).target);
 const air=replayCameraPose({...s,y:600},{...t,kind:'air'});assert(Math.hypot(air.position[0]-s.x,air.position[2]-s.z)<145);
 const before=structuredClone(s),view=createViewState('cockpit'),selected={...view},cam=new THREE.PerspectiveCamera(36,1.6,.7,30000),rig=new FlightCameraRig(cam,{heightAt:()=>45});cam.setViewOffset(1600,1000,40,70,1600,1000);
 rig.update(s,view,.1,{replay:t});assert.equal(rig.stats().mode,'replay-ground');assert(cam.position.y>=47.5);assert.deepEqual(s,before);assert.deepEqual(view,selected);assert.equal(cam.view.enabled,false);
});
test('playing and paused replay retain full-canvas framing across panel toggles',()=>{
 const {r}=track(),p=createReplay(r),view=createViewState('exterior');
 p.director.complete();p.loading=false;
 const makeRig=()=>new FlightCameraRig(new THREE.PerspectiveCamera(36,1.6,.7,30000),{heightAt:()=>0});
 const baseline=makeRig(),actual=makeRig();
 function sample(rig,frame,panel){
  const {state,shot}=frame,cam=rig.camera;
  // Even callers using the old panel flag must get the same full frame.
  rig.update(state,view,.1,{replay:panel===undefined?shot:{...shot,panel}});
  return {position:cam.position.toArray(),orientation:cam.quaternion.toArray(),fov:cam.fov,
   projection:cam.projectionMatrix.toArray(),target:rig.target.toArray()};
 }
 for(const paused of [false,true]){
  p.paused=paused;
  const start=replayStatus(p);
  for(const panel of [true,false,true,false,true]){
   advanceReplay(p,.1);
   const frame=replayFrame(p);
   assert.deepEqual(sample(actual,frame,panel),sample(baseline,frame));
   assert.equal(p.index,start.index);
   if(paused)assert.deepEqual(replayStatus(p),start);
  }
  if(!paused)assert.equal(p.elapsed,start.elapsed+.5);
 }
});
test('one full hour retains every sample in compact memory without browser persistence',()=>{
 const s=fixture(),r=new FlightRecording();r.observe(s);for(let i=1;i<=3600*RECORDING_HZ;i++){s.time=i/RECORDING_HZ;s.z=-s.time*90;r.observe(s);}const stats=r.stats();assert.equal(stats.frames,72001);assert.equal(stats.duration,3600);assert(stats.bytes<40*1024*1024,stats.bytes+' bytes');assert.equal(r.sample(0,3599.975).time,3599.975);assert.equal(r.segments.length,1);
});
test('an almost immediate failure holds a recorded frame visibly instead of looping black',()=>{
 const r=new FlightRecording(),s=fixture();r.observe(s);s.time=.01;s.result={success:false};r.observe(s);const p=createReplay(r);p.director.complete();assert.equal(p.clips.length,1);p.loading=false;advanceReplay(p,.5);assert.equal(replayFrame(p).state.time,.01);assert.equal(replayFrame(p).opacity,0);assert(p.clips[0].duration>=3);assert.equal(r.stats().frames,2);
});
test('sparse dialogue, clearance, callout and result context remains separate from clip planning',()=>{
 const r=new FlightRecording(),s=fixture();r.observe(s);s.time=.05;s.radio.active={id:1,clip:'takeoff-0',started:.05,until:3};s.calloutSequence=1;s.callouts=[{id:1,time:.05,text:'ONE HUNDRED'}];s.atc.issuedAt=.05;r.observe(s);s.time=.1;s.result={success:false,title:'test'};r.observe(s);
 assert(r.timeline.some(e=>e.type==='radio'&&e.data.pilotVoice===s.radio.pilotVoice));assert(r.timeline.some(e=>e.type==='callouts'));assert(r.timeline.some(e=>e.type==='clearance'));assert(r.timeline.some(e=>e.type==='result'&&e.data.title==='test'));assert.equal(r.sample(0,.05).radio.active.clip,'takeoff-0');assert(buildHighlights(r).every(c=>c.type!=='radio'));s.radio.active.clip='changed';assert.equal(r.timeline.find(e=>e.type==='radio'&&e.data.line).data.line.clip,'takeoff-0');
});

// Replay scenery must not inherit the strict all-detail gate used for live
// destination handoffs. These fixtures deliberately never finish detail work.
import {createAirportWorldManager} from '../src/views/airport-world-manager.js';
import {prepareReplayScenery} from '../src/replay/replay-scenery.js';
function sceneryFixture(){
 const records=[],installed=new Set();let details=0;
 const document={createElement(){return{ownerDocument:document,style:{},children:[],setAttribute(){},appendChild(n){n.parent=this;this.children.push(n);},remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}};}};
 const host=document.createElement(),worlds=createAirportWorldManager({host,createWorld(node,ready,error,id,progress,{activate}){
  const r={id,ready,error,updates:0,disposed:0,deactivated:0};records.push(r);if(activate)installed.add(id);
  return{update(){r.updates++;},activate(){installed.add(id);},deactivate(){installed.delete(id);r.deactivated++;},settled(){details++;return new Promise(()=>{});},dispose(){installed.delete(id);r.disposed++;}};
 }});return{worlds,records,installed,host,detailWaits:()=>details};
}
function twoAirportRecording(){const{r,s}=track(35);s.airportId='lax';s.time+=600;s.x+=5000;r.observe(s);for(let i=0;i<1000;i++){s.time+=.01;s.z-=.7;r.observe(s);}s.result={success:true};r.observe(s);return r;}
test('ready airport clips cut immediately even when optional city work never settles',()=>{
 const f=sceneryFixture(),{r}=track(),p=createReplay(r);p.director.complete();f.worlds.useAirport('training');f.records[0].ready();
 for(let i=0;i<12;i++){prepareReplayScenery(f.worlds,p);assert(!p.loading);advanceReplay(p,.2);changeReplayClip(p,1);}
 assert.equal(f.detailWaits(),0);assert.equal(f.records.length,1);assert.equal(f.records[0].disposed,0);f.worlds.dispose();
});
test('replay starts in the resident airport, prepares the other early and swaps two retained worlds across loops',()=>{
 const f=sceneryFixture(),r=twoAirportRecording(),p=createReplay(r,{airportId:'lax'});p.director.complete();assert.equal(p.clips[p.index].airportId,'lax');f.worlds.useAirport('lax');f.records[0].ready();prepareReplayScenery(f.worlds,p);
 assert(!p.loading);assert.equal(f.records.length,2);assert.equal(f.worlds.prepared().id,'training');assert.deepEqual([...f.installed],['lax']);f.records[1].ready();prepareReplayScenery(f.worlds,p);
 for(let i=0;i<18;i++){changeReplayClip(p,1);prepareReplayScenery(f.worlds,p);assert(!p.loading);assert.equal(f.records.length,2);assert.equal(f.host.children.length,2);assert.deepEqual([...f.installed],[p.clips[p.index].airportId]);}
 assert(f.records.every(r=>!r.disposed));assert.equal(f.detailWaits(),0);assert(f.records.some(r=>r.deactivated));f.worlds.retainDestination(null);assert.equal(f.host.children.length,1);f.worlds.dispose();assert.equal(f.host.children.length,0);assert.equal(f.installed.size,0);
});
test('base data still gates a newly encountered airport, while live destination warming remains strict',()=>{
 const f=sceneryFixture(),p=createReplay(twoAirportRecording());p.director.complete();f.worlds.useAirport('training');prepareReplayScenery(f.worlds,p);assert(p.loading);f.records[0].ready();prepareReplayScenery(f.worlds,p);assert(!p.loading);
 changeReplayClip(p,1);while(p.clips[p.index].airportId==='training')changeReplayClip(p,1);prepareReplayScenery(f.worlds,p);assert(p.loading);f.records[1].ready();prepareReplayScenery(f.worlds,p);assert(!p.loading);assert.equal(f.detailWaits(),0);f.worlds.dispose();
 const live=sceneryFixture();live.worlds.useAirport('training');live.records[0].ready();live.worlds.prefetch('lax');live.records[1].ready();live.worlds.warmPrepared({airportId:'lax'},{});live.worlds.useAirport('lax');assert(!live.worlds.ready());assert.equal(live.detailWaits(),1);live.worlds.dispose();
});

import {restoreCheckpoint} from '../src/flight.js';
import {pilotInput} from './pilot.mjs';
import {groundPilot} from './ground-pilot.mjs';
function recordedAirline({taxiRetries=0}={}){
 let s=createFlight(null,{randomEvents:false,levelId:'jfk-pkx'});const r=new FlightRecording();r.observe(s);let retries=0,enteredTaxi=null;
 for(let i=0;i<200000&&!s.result;i++){
  if(s.ground?.stage==='taxi-in'){
   enteredTaxi??=s.time;
   if(retries<taxiRetries&&s.time-enteredTaxi>=2){s=restoreCheckpoint(s);r.retry(s);retries++;enteredTaxi=s.time;}
  }
  const manualTaxi=s.ground?.stage==='taxi-in'&&(retries<taxiRetries||taxiRetries&&s.time-enteredTaxi<2);
  const input=manualTaxi?groundPilot(s,{skip:false}):pilotInput(s);r.observe(s,input);
  advanceSimulation(s,input,.02,{onStep:(state,input)=>r.observe(state,input)});
 }
 assert(s.result?.success,JSON.stringify(s.result));assert.equal(retries,taxiRetries);return{r,s};
}
for(const taxiRetries of [0,1,2])test(`JFK to Daxing retains all flight milestones after ${taxiRetries} arrival-taxi retries`,()=>{
 const{r,s}=recordedAirline({taxiRetries}),clips=buildHighlights(r),types=clips.map(c=>c.type);
 for(const type of ['takeoff','final','touchdown'])assert(types.includes(type),type+': '+types);
 assert(!types.includes('parked'));assert(clips.length>=4&&clips.length<=6);assert(clips.some(c=>c.type==='turn'&&c.airportId==='jfk'));assert(r.events.some(c=>c.type==='turn'&&r.segments[c.segment].airportId==='daxing'));
 assert.equal(r.attempt,taxiRetries+1);if(taxiRetries){assert(clips.some(c=>c.type==='takeoff'&&c.attempt===1));assert(clips.some(c=>c.type==='touchdown'&&c.attempt===1));assert(r.events.some(c=>c.type==='parked'&&c.attempt===r.attempt));assert(s.mission.practice);}
 const before=structuredClone(s);const p=createReplay(r,{airportId:'daxing'});p.director.complete();p.loading=false;advanceReplay(p,.5);assert(replayFrame(p));assert.deepEqual(s,before);
 for(const c of clips){const seg=r.replaySegments().find(s=>s.id===c.segment);assert(seg&&c.start>=seg.start&&c.end<=seg.end);}
});
test('checkpoint lineage removes the discarded future while retaining full raw attempts and earlier successes',()=>{
 const{r,s}=track(35);s.result={success:false};r.observe(s);const rawFrames=r.stats().frames,checkpoint=r.sample(0,20);r.retry(checkpoint);r.observe(checkpoint);
 for(let i=1;i<=500;i++){checkpoint.time=20+i/100;checkpoint.z-=.7;checkpoint.roll=.3;r.observe(checkpoint);}checkpoint.result={success:true};r.observe(checkpoint);
 const path=r.replaySegments(),clips=buildHighlights(r);assert.equal(path[0].end,20);assert.equal(r.segments[0].end,35);assert(r.stats().frames>rawFrames);assert(r.events.some(e=>e.type==='failure'));
 assert(clips.some(c=>c.type==='takeoff'&&c.attempt===1));assert(!clips.some(c=>c.type==='failure'));assert(!clips.some(c=>c.type==='turn'&&c.attempt===1));assert(clips.every(c=>c.segment!==0||c.end<=20));
 const checkpoint2=r.sample(0,12);r.retry(checkpoint2);assert.equal(r.replaySegments()[0].end,12);assert(!r.replaySegments().some(s=>s.attempt===2));assert(r.segments.some(s=>s.attempt===2));
});

test('preview replay seeks across approach installation, activation and archived attempts without leaking future state',()=>{
 const s=createFlight(null,{levelId:'sin-hkg'}),r=new FlightRecording();
 r.observe(s);
 s.time=.25;s.weather.approach={installedAt:s.time,startedAt:null,seed:73};r.observe(s);
 s.time=.5;s.weather.approach.startedAt=s.time;
 s.approachAttempts=[{reason:'unstable'}];s.landingAttempts.push({abortedAt:s.time});r.observe(s);
 const latest=r.sample(0,.5);
 assert.equal(latest.weather.approach.startedAt,.5);
 assert.deepEqual(latest.approachAttempts,s.approachAttempts);
 assert.deepEqual(latest.landingAttempts,s.landingAttempts);
 assert.equal(r.sample(0,.25).weather.approach.startedAt,null);
 assert.equal(r.sample(0,0).weather.approach,undefined);
 assert.deepEqual(r.sample(0,0).landingAttempts,[]);
});

import {airportOf} from '../src/airports/registry.js';
import {layoutIdentity} from '../src/airports/layout-identity.js';

test('seeking dated Hong Kong recordings resolves both visible and prefetched runway worlds',()=>{
 const ids=['hongkong@07L','hongkong-legacy-v2@07L','hongkong-2010-legacy-v1','hongkong-2010-v1','hongkong-legacy-v1@07L','hongkong-legacy-v3@07L'];
 const recording=new FlightRecording(),f=sceneryFixture();
 for(const id of ids){
  const a=airportOf(id),airportId=a.recordedFrameId||id;
  const state=createFlight(null,{levelId:a.historicalLayout?'history-cx780':'hongkong-landing'});
  Object.assign(state,{time:0,airportId,airportLayout:{...layoutIdentity(a),runwayFrame:airportId}});
  recording.startSegment(state);
  state.time=5;recording.write(state);
 }
 const clips=recording.replaySegments().map(s=>({id:s.id,segment:s.id,airportId:s.airportId,start:0,end:5,duration:5,recordedDuration:5,time:2}));
 const replay={clips,recording,index:0,elapsed:0,fade:0};
 try{
  for(const index of [0,1,2,3,4,5,3,1,0]){
   replay.index=index;replay.elapsed=index%2?4.8:.2;
   prepareReplayScenery(f.worlds,replay);
   for(const r of f.records)if(!r.disposed)r.ready();
   prepareReplayScenery(f.worlds,replay);
   assert.equal(f.worlds.current().id,ids[index]);
   assert.equal(f.worlds.prepared().id,ids[(index+1)%ids.length]);
   assert.deepEqual([...f.installed],[ids[index]]);
   assert.equal(replayFrame(replay).state.airportLayout.manifestHash,airportOf(ids[index]).data.manifestHash);
   assert(!replay.loading);
  }
 }finally{f.worlds.dispose();}
});

test('a cold cut keeps the previous airport visible and a reversed cut supersedes it',()=>{
 const f=sceneryFixture(),p=createReplay(twoAirportRecording());p.director.complete();
 try{
  f.worlds.useAirport('training');f.records[0].ready();prepareReplayScenery(f.worlds,p);
  advanceReplay(p,.5);
  const start=p.index;
  do changeReplayClip(p,1);while(p.clips[p.index].airportId==='training');
  prepareReplayScenery(f.worlds,p);advanceReplay(p,.5);
  assert(p.loading);assert.equal(p.elapsed,0);assert.equal(f.worlds.current().id,'training');
  assert(replayFrame(p).opacity<1);assert.deepEqual([...f.installed],['training']);
  do changeReplayClip(p,-1);while(p.index!==start);
  p.paused=true;prepareReplayScenery(f.worlds,p);
  f.records[1].ready();prepareReplayScenery(f.worlds,p);advanceReplay(p,.5);
  assert(!p.loading);assert.equal(p.elapsed,0);assert.equal(replayFrame(p).opacity,0);
  assert.deepEqual([...f.installed],['training']);
 }finally{f.worlds.dispose();}
});

test('a late live warm-up cannot replace a prepared replay camera',async()=>{
 const f=sceneryFixture();let finish;
 try{
  f.worlds.useAirport('training');f.records[0].ready();
  f.worlds.prefetch('lax');f.records[1].ready();
  const pending=f.worlds.prepared();
  pending.view.settled=()=>new Promise(resolve=>{finish=resolve;});
  const live=f.worlds.warmPrepared({airportId:'lax'},{cinematic:true});
  const state={airportId:'lax'},options={replay:{index:1}};
  assert(f.worlds.prepareReplayFrame(state,options,'cut'));
  const count=f.records[1].updates;
  finish();await live;
  assert(f.worlds.prepareReplayFrame(state,options,'cut'));
  assert.equal(f.records[1].updates,count);
 }finally{f.worlds.dispose();}
});

test('automatic cuts reuse the prewarmed first frame with the current audio clock',()=>{
 const f=sceneryFixture(),p=createReplay(twoAirportRecording());p.director.complete();
 try{
  f.worlds.useAirport('training');f.records[0].ready();
  while(p.clips[(p.index+1)%p.clips.length].airportId==='training')changeReplayClip(p,1);
  prepareReplayScenery(f.worlds,p);f.records[1].ready();
  prepareReplayScenery(f.worlds,p);
  const next=f.records[1],preview=p.preview,reveal=p.revealId;
  for(const panel of [true,false,true]){
   const held=prepareReplayScenery(f.worlds,p,panel);
   assert.equal(p.preview,preview);
   assert.equal(p.revealId,reveal);
   assert(!held.committed&&!p.loading);
   assert.equal(next.updates,1);
  }
  p.elapsed=p.clips[p.index].duration-.01;
  advanceReplay(p,.02);
  const frame=prepareReplayScenery(f.worlds,p);
  assert(frame.committed);assert(!p.loading);assert.equal(next.updates,1);
  assert.equal(frame.state.time,frame.clip.start);assert.equal(frame.state.replayAudio.epoch,p.audioEpoch);
  assert.equal(frame.opacity,1);advanceReplay(p,.2);
  const moving=prepareReplayScenery(f.worlds,p);
  assert.equal(moving.opacity,.5);assert(!moving.committed);
  assert.equal(moving.state.time,frame.clip.start+.2);
  assert.equal(next.updates,1);
 }finally{f.worlds.dispose();}
});

import {stepFlaps,KT} from '../src/flight.js';
import {stepConfiguration,highLiftStatus} from '../src/sim/configuration.js';
test('lever and automatic selection step, both surfaces interpolate across seeks and old chunks remain coupled',()=>{
 const s=fixture(),r=new FlightRecording();r.observe(s);
 s.time=.02;stepFlaps(s);r.observe(s);
 s.time=.07;stepConfiguration(s,.05);r.observe(s);
 const q=r.sample(0,.045);
 assert.equal(r.sample(0,.019).flaps,0);assert.equal(q.flaps,1);assert(q.plusF);
 for(const k of ['slatAngle','flapPosition'])assert(Math.abs(q[k]-s[k]/2)<1e-6);
 s.airborne=true;s.speed=190/KT;
 for(let i=1;i<=20;i++){s.time=i/2;stepConfiguration(s,.5);r.observe(s);}
 s.time=10.01;s.speed=210/KT;stepConfiguration(s,.01);r.observe(s);
 for(let i=1;i<=12;i++){s.time=10+i/2;stepConfiguration(s,.5);r.observe(s);}
 for(const t of [16,10.005,10.01,16,12,10.005]){
  const f=r.sample(0,t);assert.equal(f.flaps,1);assert.equal(f.slatAngle,18);assert.equal(f.plusF,t<10.01);
  assert.equal(highLiftStatus(f).conf,t===16?'1':'1+F');
 }
 delete r.segments[0].chunks[0].highLift;
 const legacy=r.sample(0,10);assert.equal(legacy.slatAngle,undefined);assert.equal(legacy.flapPosition,1);
 assert.equal(highLiftStatus(legacy).conf,'1');
});

import {sampleClouds,skyNight} from '../src/views/dynamic-clouds.js';
import {geoMove} from '../src/missions/route-geography.js';
test('cloud sampling seeks directly and old recordings fall back without route columns',()=>{
 const s=createFlight(null,{levelId:'pkx-sin',operationsSeed:48,timePlan:{departure:'night',arrival:'day'}});
 const r=new FlightRecording();
 s.airline.navigation={kind:'enroute',geo:geoMove(airportOf(s.airline.destination).data.airport,270,155000)};
 s.weather.wind.directionDeg=245;
 r.observe(s);
 const first=sampleClouds(s,s),initialNight=skyNight(s);
 s.time+=.1;s.airline.navigation.geo.longitude+=.001;r.observe(s);
 const later=r.sample(0,s.time);
 assert.notEqual(sampleClouds(later,later).u,first.u);
 const earlier=r.sample(0,0);
 assert.deepEqual(sampleClouds(earlier,earlier),first);
 assert.equal(skyNight(earlier),initialNight);
 delete r.segments[0].chunks[0].route;
 delete r.segments[0].base.airline.timePlan;
 const legacy=r.sample(0,0),field=sampleClouds(legacy,legacy);
 assert(Object.values(field).every(Number.isFinite));
 assert.deepEqual(sampleClouds(r.sample(0,0),legacy),field);
});

test('cloud core, edge and gap reproduce at the recorded eye after out-of-order seeks',()=>{
 const s=createFlight(null,{levelId:'lax-landing',runwayId:'7R',operationsSeed:2587});
 const recording=new FlightRecording(),live=[];
 const {x,z}=s;
 for(let i=0;i<=300;i++){
  s.time=i/20;s.x=x+24*s.time;s.z=z-110*s.time;
  recording.observe(s);
  live.push(sampleClouds(s,s).inside);
 }
 assert.equal(live[0],1);
 assert.equal(live[300],0);
 const edge=live.findIndex(v=>v>.3&&v<.7);
 assert(edge>0);
 for(const i of [300,edge,0,edge,300]){
  const frame=recording.sample(0,i/20);
  assert(Math.abs(sampleClouds(frame,frame).inside-live[i])<1e-6);
 }
});

import {skipTaxi} from '../src/missions/ground.js';
import {playerTug} from '../src/traffic/service.js';
import {createAirportOperations} from '../src/airports/airport-operations-world.js';

test('YJ2101 night 107 to 17L records the departing guide before release and clears it on skip, retry and rewind',()=>{
 const s=createFlight(null,{levelId:'pkx-sin',aircraft:{model:'b747-400'},timeOfDay:'night',
  operationsSeed:11,randomEvents:false,pilotVoice:'e',towerVoice:'g'});
 const r=new FlightRecording();
 assert.equal(s.airline.flight.number,'YJ2101');
 assert.equal(s.ground.stand,'107');
 assert.equal(s.runwayId,'17L');
 assert.equal(s.timeOfDay,'night');
 r.observe(s);
 let bend;
 const advance=()=>advanceSimulation(s,groundPilot(s)??{},.05,{onStep:(state,input)=>{
  r.observe(state,input);
  if(!bend&&state.time>=37.61)bend={time:state.time,tug:playerTug(state,true)};
 }});
 while(s.time<100&&!s.result&&s.traffic.guide?.state!=='lead')advance();
 assert.equal(s.traffic.guide?.id,'player/follow');
 assert.equal(s.traffic.guide.state,'lead');
 const tow=r.sample(0,bend.time).recordedTraffic.tow;
 assert(Math.hypot(tow.x-bend.tug.x,tow.z-bend.tug.z)<.001);
 const taxi=s.time,car={...s.traffic.guide};
 for(let i=0;i<60;i++)advance();
 // Play a fixed two-second window with quarter-speed time steps. Restart
 // without consulting the live dispatcher or advancing through a seek.
 const clip={segment:0,start:taxi,end:taxi+2,time:taxi,duration:2,recordedDuration:2};
 const replay={recording:r,clips:[clip],index:0,startIndex:0,elapsed:0,cycles:0,fade:0};
 for(let i=0;i<120;i++){
  advanceReplay(replay,.025/4);
  const v=replayFrame(replay).state.traffic.guide;
  const exact=r.sample(0,taxi+replay.elapsed).traffic.guide;
  assert.equal(v.x,exact.x);
  assert.equal(v.beacon,exact.beacon);
 }
 replay.paused=true;
 const held=replayFrame(replay).state.traffic.guide;
 advanceReplay(replay,.5);
 assert.equal(replayFrame(replay).state.traffic.guide.x,held.x);
 replay.paused=false;
 for(let i=0;i<3;i++)advanceReplay(replay,.5);
 assert.equal(replay.cycles,1);
 assert.equal(replayFrame(replay).state.traffic.guide.x,r.sample(0,taxi).traffic.guide.x);
 assert(!s.ground.takeoffCleared);
 advance();
 assert(skipTaxi(s));
 r.observe(s);
 assert(!r.sample(0,s.time).traffic.guide);
 while(s.ground.stage==='skip'&&!s.result)advance();
 assert(s.ground.heldShort);
 assert(!r.sample(r.current.id,s.time).traffic?.guide);
 assert.equal(r.segments[0].trafficChannel.version,1);
 assert(!r.segments[0].chunks.some(c=>c.apron||c.runways));
 const retry=restoreCheckpoint(s);
 r.retry(retry);
 assert(!r.sample(r.current.id,retry.time).traffic?.guide);
 const q=r.sample(0,taxi);
 assert.equal(q.traffic.guide.state,'lead');
 assert.equal(q.traffic.guide.beacon,car.beacon);
 assert(Math.hypot(q.traffic.guide.x-car.x,q.traffic.guide.z-car.z)<.005);
 assert.equal(r.sample(0,1).traffic.guide.state,'hold');
 assert(!r.sample(0,0).traffic.guide);
 q.traffic.guide.x=0;
 assert.notEqual(r.sample(0,taxi).traffic.guide.x,0);
});

test('traffic grants between player rows, same-airport empty segments and pre-channel recordings',()=>{
 const s=createFlight(null,{levelId:'pkx-sin',operationsSeed:11,randomEvents:false});
 const r=new FlightRecording();
 r.observe(s);
 const m=s.traffic.runways[0];
 assert(m&&m.start===null);
 s.time=.01;m.start=s.time;r.observe(s);
 s.time=.03;s.ground.takeoffCleared=true;r.observe(s);
 s.time=.05;r.observe(s);
 assert.equal(r.sample(0,.009).recordedRunways[0].start,null);
 assert.equal(r.sample(0,.01).recordedRunways[0].start,.01);
 assert(r.sample(0,.03).ground.takeoffCleared);
 assert(r.sample(0,.04).traffic.blocks);
 const root=new THREE.Group(),ops=createAirportOperations(root,airportOf(s));
 const camera=new THREE.PerspectiveCamera(60,1,.1,20000);
 camera.position.set(s.x,1000,s.z);camera.lookAt(s.x,0,s.z);camera.updateMatrixWorld();
 const paint=frame=>{ops.update(frame,camera,false);return ops.stats();};
 const full=paint(r.sample(0,.05));
 assert(full.vehicles>0&&full.runways.length);
 delete s.traffic;delete s.ground;
 r.startSegment(s);
 const empty=r.sample(1,s.time);
 assert.equal(empty.recordedRunways.length,0);
 assert.equal(paint(empty).vehicles,0);
 assert.equal(ops.stats().calls,0);
 assert.equal(paint(r.sample(0,.05)).vehicles,full.vehicles);
 ops.dispose();
 const old=r.segments[0];
 delete old.trafficChannel;
 old.chunks[0].apron=[{since:0,stand:'107',traffic:{airport:'daxing',ticks:4,blocks:{},delays:{},
  guide:{id:'legacy',x:3,z:5,yaw:.7}}}];
 old.chunks[0].runways=[[{...m}]];
 const legacy=r.sample(0,0);
 assert(!legacy.recordedTraffic);
 assert.equal(legacy.traffic.guide.id,'legacy');
 assert.equal(legacy.recordedRunways[0].id,m.id);
});
