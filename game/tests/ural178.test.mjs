import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {prepareUral178Scene} from '../src/history/ural178/index.js';
import {height,commandUral} from '../src/history/ural178/runtime.js';
import {createFlight,restoreCheckpoint,advanceFlight,toggleGear,setLever} from '../src/flight.js';
import {airportOf} from '../src/airports/registry.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {createReplay,replayFrame,seekRecordedTime} from '../src/replay/highlights.js';
import {recordHistoricalResult,normalizeHistoricalProgress} from '../src/history/progress.js';
import {clipUrl} from '../src/comms/radio.js';
import {radioLineText} from '../src/i18n/index.js';

const frame=await prepareUral178Scene(null,p=>readFile(new URL('../../public/'+p,import.meta.url)));
test('history only, slope, banks, crop mask and reversible slide',()=>{
 const airport=airportOf(frame),{scenery}=airport,{strip}=scenery.landing;
 for(const station of [2400,8440,8580,9644.3,9647.3,9830]){
  const z=-station,probe=strip.sample(-700,z);
  assert.equal(probe.height,scenery.heightAt(-700,z));
  assert.equal(probe.id,scenery.surfaceAt(-700,z));
 }
 assert.ok(strip.sweep({x:-650,y:-17,z:-9641},{x:-650,y:-17,z:-9652}));
 const scene=new T.Scene(),world=scenery.buildWorld({scene,airport}),mesh=scene.getObjectByName('flattened maize');
 const draw=track=>world.updateEvent({ural178:{track},landed:true});
 const a={x:-710,z:-9200};draw([a]);const n=mesh.count;
 draw([a,{x:-711,z:-9203}]);assert.ok(mesh.count>n&&n>100);
 draw([]);assert.equal(mesh.count,0);draw([a]);assert.equal(mesh.count,n);
 scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});
});
test('RWY 12 through strike, belly slide, evacuation and recorded outcome',()=>{
 const s=createFlight(null,frame),u=s.ural178,rec=new FlightRecording();
 assert.equal(s.aircraft.livery,'ural-vq-boz-2019');
 assert.equal(s.runwayId,'12');assert.equal(s.weight,82.167);
 const checkpoints=new Map();
 setLever(s,.75);commandUral(s,'rotate');
 for(let i=0;i<19000&&!s.result;i++){
  if(!checkpoints.has(u.stage)&&['takeoff','strike','final'].includes(u.stage)){
   const retry=restoreCheckpoint(s);checkpoints.set(u.stage,retry);
   assert.equal(retry.ural178.stage,u.stage);assert.ok(retry.mission.practice);
   assert.equal(retry.airportLayout.layoutId,'uubw/2019-v3');
   assert.equal(retry.aircraft.model,'a321-211');
  }
  if(u.strikeAt&&s.time-u.strikeAt>5&&!u.choice){setLever(s,1);commandUral(s,'corn');}
  if(u.stage==='final'&&height(s)<37&&s.gear)toggleGear(s);
  if(-s.z>8450)setLever(s,0);
  advanceFlight(s,{},.01);rec.observe(s);
 }
 assert.equal(s.result?.outcome,'evacuated',u.stage);
 assert.equal(u.track[0].time,s.offField.touchdown.time);
 assert.equal(u.track.at(-1).time,u.stopAt);
 assert.ok(u.track.some(p=>p.break));
 assert.ok(u.track.some(p=>p.hits.some(h=>h.key==="right")));
 assert.ok(u.track.every(p=>Number.isFinite(p.speed)&&Number.isFinite(p.time)&&p.hits.length));
 const airport=airportOf(frame),scene=new T.Scene(),world=airport.scenery.buildWorld({scene,airport});
 const draw=time=>{
  world.updateEvent(rec.sample(0,time));
  return ['flattened maize','belly furrows','earth spray'].map(name=>{
   const m=scene.getObjectByName(name);
   return [m.count,m.instanceMatrix.array[12]];
  });
 };
 const t=s.offField.touchdown.time+2,first=draw(t);
 assert.ok(first.every(([n])=>n>0));assert.deepEqual(draw(t),first);
 const stopped=draw(u.stopAt+1),walking=draw(u.stopAt+5);
 assert.equal(walking[2][0],0);
 assert.ok(walking[0][0]>stopped[0][0]);
 assert.deepEqual(draw(u.stopAt+1),stopped);
 assert.ok(draw(t-3).every(([n])=>n===0));
 assert.deepEqual(draw(t),first);
 scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});
 assert.equal(u.evacuated,233);assert.equal(s.result.alternate,false);
 assert.equal(s.offField.strip,'corn');assert.equal(s.gearPosition,0);
 assert.ok(s.offField.speed<.25&&u.track.length>80);
 assert.equal(checkpoints.size,3);
 const strike=checkpoints.get('strike');
 assert.ok(strike.engines[0].health<.05&&strike.engines[1].health>.7);
 assert.equal(strike.radio.pending[0].event,'bird');
 assert.equal(rec.events.filter(e=>e.type==='complete').length,1);
 const replay=createReplay(rec),sample=time=>replayFrame({...replay,elapsed:time-replay.clips[0].start}).state;
 assert.equal(sample(u.stopAt+6).result,null);
 assert.ok(sample(u.stopAt+6).ural178.evacuated>0);
 assert.equal(sample(s.time).result.score,s.result.score);
 assert.equal(sample(u.strikeAt-.1).engines[0].health,1);
 assert.equal(sample(u.strikeAt+1).radio.active.event,'bird');
 assert.equal(sample(s.offField.touchdown.time-.2).ural178.track.length,0);
 assert.ok(sample(s.offField.touchdown.time+1).ural178.track.length>0);
 assert.equal(sample(u.stopAt+1).ural178.stage,'stopped');
 assert.equal(sample(u.stopAt+3).ural178.stage,'evacuation');
 for(const line of s.radio.history){
  for(const lang of ['zh','en'])assert.ok(clipUrl(line.clip,lang)&&radioLineText(line,lang));
  assert.notEqual(radioLineText(line,'zh'),radioLineText(line,'en'));
 }
 const p=recordHistoricalResult(normalizeHistoricalProgress(null),s);
 assert.equal(normalizeHistoricalProgress(p).records['history-ural178:guided:1'].bestScore,s.result.score);
 const bad=checkpoints.get('final'),failure=new FlightRecording();
 for(let i=0;!bad.result&&i<1200;i++){advanceFlight(bad,{pitch:-1},.01);failure.observe(bad);}
 assert.equal(bad.result?.outcome,'hard');assert.equal(bad.result.scores.safety,0);
 assert.equal(failure.sample(0,bad.time).result.success,false);
 assert.equal(bad.ural178.evacuated,0);
 commandUral(strike,'straight');assert.ok(strike.ural178.alternate);
});

test('seek across a retry follows the retained attempt and discards future damage',()=>{
 const s=createFlight(null,{...frame,ural178:{mode:'challenge'}}),rec=new FlightRecording();
 rec.observe(s);
 s.time=10;rec.write(s);
 s.time=12;s.ural178.alternate=true;rec.write(s);
 const retry=restoreCheckpoint(s);retry.time=10;
 rec.retry(retry);
 retry.time=20;retry.ural178.stage='strike';rec.write(retry);
 const replay=createReplay(rec);
 assert.equal(replay.clips.length,2);
 for(const [time,index] of [[19,1],[8,0],[10,1],[20,1]]){
  seekRecordedTime(replay,time);
  const {state}=replayFrame(replay);
  assert.equal(state.time,time);assert.equal(replay.index,index);
  assert.equal(state.ural178.alternate,false);assert.equal(state.ural178.mode,'challenge');
 }
});

test('loaded parts leave independent soil tracks across tile reload, seek and retry',()=>{
 const airport=airportOf(frame),scene=new T.Scene(),camera=new T.PerspectiveCamera();
 const world=airport.scenery.buildWorld({scene,airport}),s=createFlight(null,frame);
 const {recordContact}=airport.scenery.landing,rec=new FlightRecording();
 rec.observe(s);
 const {track}=s.ural178;
 s.offField={};
 const row=(id,x,z,localX,gear)=>({id,point:{x,z},fraction:0,impulse:2,localX,group:gear?{g:{id:gear}}:null});
 const body=z=>row('belly-5',-720,z);
 const left=z=>row('engine-50',-714,z,-5);
 const wheel=z=>row('MainGear_L-0',-726,z,0,'MainGear_L');
 function step(t,z,rows){
  Object.assign(s,{x:-720,z,yaw:Math.PI,time:t});
  recordContact(s,rows,t,.003,10);
 }
 step(.01,-9200,[body(-9200),left(-9200)]);
 step(.012,-9200.1,[body(-9200.1)]);
 step(.015,-9200.2,[body(-9200.2),wheel(-9200.2)]);
 step(.02,-9210,[body(-9210),wheel(-9210),left(-9210)]);
 step(.03,-9211,[]);
 assert.equal(s.offField.contacts.length,0);
 step(.04,-9225,[body(-9225)]);
 assert.equal(track.at(-1).break,true);
 assert.equal(track[0].hits[1].key,'left');
 assert.equal(track[2].hits[1].key,'wheel:MainGear_L');
 s.time=.05;rec.write(s);
 assert.equal(rec.sample(0,.014).ural178.track.length,2);
 assert.equal(rec.sample(0,.009).ural178.track.length,0);
 const draw=(state,h=5)=>{
  camera.position.set(-720,airport.scenery.heightAt(-720,-9200)+h,-9200);
  world.updateEvent(state,camera);
 };
 draw(rec.sample(0,.05));
 const shader={uniforms:{},vertexShader:'',fragmentShader:''};
 scene.getObjectByName('maize canopy').material.onBeforeCompile(shader);
 const map=shader.uniforms.trail.value;
 const [l,r,a]=airport.data.field.bounds;
 const mud=(x,z)=>map.image.data[4*((-z-a)*(r-l)+x-l)+1];
 assert.ok(mud(-714,-9200)>0);
 assert.equal(mud(-714,-9205),0); // engine unloaded while body remained supported
 assert.equal(mud(-720,-9217),0); // whole aircraft airborne
 for(let j=9201;j<9210;j++){
  assert.ok(mud(-720,-j)>0);
  assert.ok(mud(-726,-j)>0);
 }
 const tiles=()=>scene.getObjectsByProperty('name','standing maize').filter(m=>m.visible&&m.count);
 const roots=()=>tiles().map(m=>m.instanceMatrix.array[12]).sort();
 const initial=roots();
 assert.ok(initial.length>0);
 assert.equal(new Set(tiles().map(m=>m.geometry)).size,2);
 draw(s,350);assert.equal(tiles().length,0);assert.ok(mud(-720,-9225)>0);
 draw(rec.sample(0,.014));assert.equal(mud(-720,-9225),0);
 assert.deepEqual(roots(),initial);
 draw(rec.sample(0,.05));assert.ok(mud(-720,-9225)>0);
 const retry=restoreCheckpoint(s);rec.retry(retry);draw(retry);
 assert.equal(mud(-720,-9200),0);
 assert.equal(mud(-726,-9204),0);
 scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});
});
