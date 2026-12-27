import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {stat,readFile,readdir} from 'node:fs/promises';
import {AIRPORTS,runwayOptions} from '../src/airports/registry.js';
import {AIRLINE_ROUTES} from '../src/missions/catalog.js';
import {boardingSource,playBoarding} from '../src/audio/boarding-announcement.js';
import clips from '../src/audio/boarding-clips.json' with {type:'json'};
import {boardingPlan,languages,passengerNumber} from '../../ops/boarding-script.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');
test('passenger spelling retains repetitions, zeros and ordinary letter names',()=>{
 assert.equal(passengerNumber('YJ1101','zh'),'Y J 一一零一');
 assert.equal(passengerNumber('YJ1101','en'),'Y J one one zero one');
 assert.equal(passengerNumber('YJ0127','zh'),'Y J 零一二七');
 assert.equal(passengerNumber('YJ0127','en'),'Y J zero one two seven');
});

test('every route has one complete, content-addressed PA in departure language order',async()=>{
 const china=new Set(['daxing','xiaoshan','shuangliu','hongqiao','pudong','hongkong']);
 const files=new Set(),plan=boardingPlan();
 const folder=new URL('../../public/assets/boarding-announcements/',import.meta.url);
 assert.equal(Object.keys(clips).length,AIRLINE_ROUTES.length);
 for(const {id} of AIRPORTS)assert.deepEqual(languages[id],china.has(id)?['zh','en']:['en'],id);
 for(const route of AIRLINE_ROUTES){
  const {origin,destination,flight}=route,key=[origin,destination,flight.number].join('/');
  const {lines}=plan.find(item=>item.key===key);
  const clip=clips[key],name=clip.sha256.slice(0,20)+'.mp3';
  assert.equal(clip.script,sha(JSON.stringify(['terminal-v1',lines])),key);
  assert.deepEqual(clip.parts.map(([lang])=>lang),languages[origin],key);
  let end=0;
  for(const [index,[lang,start,duration]] of clip.parts.entries()){
   assert.equal(lines[index].lang,lang);
   assert.ok(lines[index].text.includes(passengerNumber(flight.number,lang)),key);
   assert.ok(Math.abs(start-end-(index ? .25 : 0))<.001&&duration>9&&duration<21,key);
   end=start+duration;
  }
  assert.ok(clip.seconds>=end&&clip.seconds-end<.2,key);
  const src=boardingSource(route);
  assert.equal(src,'/assets/boarding-announcements/'+name);
  assert.equal(boardingSource({...route,flight:{number:flight.planId}}),null);
  for(const side of ['origin','destination']){
   for(const {id} of runwayOptions(route[side])){
    assert.equal(boardingSource({...route,[side]:route[side]+'@'+id}),src,key);
   }
  }
  const file=new URL(name,folder);
  assert.equal((await stat(file)).size,clip.bytes,key);
  const data=await readFile(file);
  assert.equal(sha(data),clip.sha256,key);
  assert.equal(data.toString('ascii',0,3),'ID3',key);
  files.add(name);
 }
 assert.equal(files.size,AIRLINE_ROUTES.length);
 assert.equal((await readdir(folder)).length,files.size);
 assert.equal(boardingSource(null),null);
});

function fixture(play=()=>Promise.resolve()){
 const inputs=new Map(),timers=new Map(),starts=[];
 let now=0;
 const host={
  addEventListener:(name,fn)=>inputs.set(name,fn),
  removeEventListener:name=>inputs.delete(name),
  setTimeout(fn,ms){timers.set(fn,now+ms);return fn;},
  clearTimeout:fn=>timers.delete(fn)
 };
 const audio=Object.assign(new EventTarget(),{
  play(){starts.push(now);return play();},
  pause(){this.paused=true;},
  removeAttribute(name){delete this[name];},
  load(){this.aborted=true;}
 });
 const stop=playBoarding(audio,'current.mp3',host);
 function advance(ms){
  now+=ms;
  for(const [fn,due] of timers)if(now>=due){timers.delete(fn);fn();}
 }
 return {audio,starts,inputs,timers,advance,stop,emit:type=>audio.dispatchEvent(new Event(type))};
}

test('no duration guess, only one timer per ended event, including slow or stalled playback',()=>{
 const f=fixture();
 f.advance(90000);
 assert.deepEqual(f.starts,[0]);
 for(let round=1;round<=2;round++){
  f.emit('ended');f.emit('ended');
  f.advance(29999);assert.equal(f.starts.length,round);
  f.advance(1);assert.equal(f.starts.length,round+1);
  f.advance(15000);
 }
 f.emit('ended');
 const [queued]=f.timers.keys();
 f.stop();queued();f.emit('ended');
 assert.equal(f.timers.size,0);
 assert.deepEqual(f.starts,[0,120000,165000]);
 assert.ok(f.audio.paused&&f.audio.aborted&&!f.audio.src);
});

test('autoplay rejection waits for a trusted gesture and never follows a departed flight',async()=>{
 const denied={name:'NotAllowedError'};
 const f=fixture(()=>Promise.reject(denied));
 await Promise.resolve();
 const click=f.inputs.get('click');
 click({isTrusted:false});assert.equal(f.starts.length,1);
 click({isTrusted:true});assert.equal(f.starts.length,2);
 assert.equal(f.inputs.size,0);
 f.stop();await Promise.resolve();
 assert.equal(f.inputs.size,0);
 click({isTrusted:true});assert.equal(f.starts.length,2);
 const waiting=fixture(()=>Promise.reject(denied));
 await Promise.resolve();waiting.stop();assert.equal(waiting.inputs.size,0);
});

test('media failure and playback rejection stop only the PA, including pending play',async()=>{
 for(const f of [fixture(()=>Promise.reject(new Error('decode'))),fixture(()=>new Promise(()=>{}))]){
  await Promise.resolve();f.emit('error');f.emit('ended');f.advance(31000);
  assert.ok(f.audio.paused&&f.audio.aborted&&!f.audio.src);
  assert.equal(f.inputs.size,0);
  assert.equal(f.starts.length,1);
 }
});

test('training, airport practice and historical briefings have no boarding source',async()=>{
 const {createFlight}=await import('../src/flight.js');
 for(const levelId of ['taxi','xiaoshan-takeoff','history-us1549']){
  const state=createFlight(null,{levelId});
  assert.equal(state.levelId,levelId);
  assert.equal(boardingSource(state.airline),null);
 }
});
