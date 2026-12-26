import test from'node:test';import assert from'node:assert/strict';
import{FailureAudio}from'../src/audio/failure-audio.js';
class FakeAudio{constructor(){this.readyState=3;this.currentTime=0;this.paused=true;this.ended=false;this.playbackRate=1;this.src='';}get currentSrc(){return this.src;}load(){if(!this.src)this.currentTime=0;}play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}removeAttribute(){this.src='';}}
const plan=id=>({id,key:id,src:'https://example.invalid/'+id+'.mp3',active:true,paused:false,started:true,elapsed:0,asset:{duration:10,events:[]}});
test('one media source pauses/resumes at its offset, never loops and stops immediately on retry',async()=>{
 const old=globalThis.Audio;globalThis.Audio=FakeAudio;try{const a=new FailureAudio(),p=plan('a');a.update(p);await Promise.resolve();assert(!a.media.paused);assert.equal(a.sourceChanges,1);assert.equal(a.media.playbackRate,1);a.media.currentTime=3.1;p.elapsed=3.1;p.paused=true;a.update(p);assert(a.media.paused);assert.equal(a.state().elapsed,3.1);p.paused=false;a.update(p);await Promise.resolve();assert(!a.media.paused&&a.media.currentTime===3.1);assert.equal(a.sourceChanges,1);a.stop();assert(a.media.paused&&!a.media.src);assert.equal(a.stats().activeVoices.length,0);a.update({...p,active:false});assert.equal(a.sourceChanges,1);}finally{globalThis.Audio=old;}
});
test('unmute seeks to the current sequence time and cannot replay an old announcement',async()=>{
 const old=globalThis.Audio;globalThis.Audio=FakeAudio;try{const a=new FailureAudio(),p=plan('b');a.update(p);await Promise.resolve();p.elapsed=5;a.update(p,{muted:true});assert(a.media.paused&&a.media.muted);p.elapsed=7;a.update(p);await Promise.resolve();assert.equal(a.media.currentTime,7);assert(!a.media.muted);assert.equal(a.sourceChanges,1);}finally{globalThis.Audio=old;}
});
test('an aborted old playback promise cannot block or restart a later result',async()=>{
 const old=globalThis.Audio;globalThis.Audio=FakeAudio;try{const a=new FailureAudio();let reject;a.media.play=()=>new Promise((_,r)=>{reject=r;});a.update(plan('old'));a.stop();a.media.play=FakeAudio.prototype.play;a.update(plan('new'));reject(Object.assign(new Error('old aborted'),{name:'AbortError'}));await Promise.resolve();await Promise.resolve();assert.equal(a.id,'new');assert(!a.pending&&!a.blocked);}finally{globalThis.Audio=old;}
});

test('TACA rescue tracks ship with their exact byte counts and versioned content hashes',async()=>{
 const {stat}=await import('node:fs/promises');
 const {createReadStream}=await import('node:fs');
 const {createHash}=await import('node:crypto');
 const {default:tracks}=await import('../src/history/taca110/failure-assets.json',{with:{type:'json'}});
 for(const lang of ['zh','en'])for(const kind of ['land','water']){
  const item=tracks[lang][kind];
  assert.equal(item.path,`assets/history/taca110/${kind}-${lang}-${item.sha256.slice(0,16)}.mp3`);
  const file=new URL('../../public/'+item.path,import.meta.url);
  assert.equal((await stat(file)).size,item.bytes);
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  assert.equal(hash.digest('hex'),item.sha256);
 }
});

import {flightMix,renderFlightMix,sirenEnvelope} from '../src/failure/flight-mix.js';
import scenes from '../src/failure/voice-assets.json' with {type:'json'};
import sirens from '../src/failure/sirens.json' with {type:'json'};

test('playing seeks use the existing clock without another play request',async t=>{
 t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected fetch')});
 const old=globalThis.Audio;globalThis.Audio=FakeAudio;
 try{
  const a=new FailureAudio(),p=plan('seek');
  a.update(p);await Promise.resolve();
  for(const elapsed of [5,1.25]){
   p.elapsed=elapsed;a.update(p);
   assert.equal(a.state().elapsed,elapsed);
   assert.equal(a.playRequests,1);
  }
  a.update({...p,active:false});
  assert(!a.media.src&&a.media.paused);
 }finally{globalThis.Audio=old;}
});

test('ducking follows actual flight events, holds across overlap and fades before confirmation',()=>{
 const mix=flightMix(scenes.mixes.en['land.generic.aria.a.long'],{digits:'1102'},'en');
 const {floor}=sirens.duck;
 const gain=sirenEnvelope(mix.events,Math.ceil(mix.duration*1000),1000);
 assert.equal(gain[0],1);
 for(const event of mix.events.slice(0,-1)){
  if(event.role==='background')continue;
  assert.ok(gain[Math.round(event.at*1000)]<=floor+.001);
 }
 const at=Math.round(mix.events.at(-1).at*1000);
 assert.equal(gain[at],0);
 const overlap=sirenEnvelope([{at:1,duration:1},{at:1.4,duration:1},{at:4,duration:.5}],5000,1000);
 assert(1>overlap[950]&&overlap[950]>floor);
 assert.equal(overlap[1500],Math.fround(floor));
 assert(overlap[2500]>floor&&overlap[2500]<1);
 assert.equal(overlap[2900],1);
});

test('dynamic stereo uses two workers, one decode per path and a valid interleaved PCM header',async t=>{
 const old=globalThis.OfflineAudioContext;
 const events=[.02,.06,.10,.14,1.3].map((at,i)=>({at,duration:.01,sourcePath:'take'+i%3}));
 let inflight=0,high=0,loads=0;
 t.mock.method(globalThis,'fetch',async()=>{
  high=Math.max(high,++inflight);loads++;
  await new Promise(resolve=>setImmediate(resolve));
  return {ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};
 });
 const node=()=>({connect:next=>next,start(){},frequency:{},Q:{},gain:{}});
 globalThis.OfflineAudioContext=class{
  constructor(channels,n,rate){assert.equal(channels,2);this.n=n;assert.equal(rate,24000);}
  createDynamicsCompressor=node;
  createBufferSource=node;
  createBiquadFilter=node;
  createGain=node;
  async decodeAudioData(){inflight--;return {getChannelData:i=>new Float32Array(this.n).fill(i?-.2:.4)};}
  async startRendering(){return {getChannelData:()=>new Float32Array(this.n)};}
 };
 try{
  const blob=await renderFlightMix({kind:'land',duration:1.5,events});
  const view=new DataView(await blob.arrayBuffer());
  assert.equal(loads,4);assert.equal(high,2);
  for(const [at,n] of [[22,2],[32,4],[34,16]])assert.equal(view.getUint16(at,true),n);
  assert.equal(view.getUint32(28,true),96000);
  assert.equal(view.getUint32(40,true),36000*4);
  assert(view.getInt16(44,true)>0&&view.getInt16(46,true)<0);
  assert.equal(view.getInt16(view.byteLength-2,true),0);
 }finally{globalThis.OfflineAudioContext=old;}
});

test('a retry cancels downloads and a late dynamic mix cannot replace the new source',async t=>{
 const {Audio,OfflineAudioContext}=globalThis;
 globalThis.Audio=FakeAudio;
 globalThis.OfflineAudioContext=class{};
 const pending=[];
 t.mock.method(globalThis,'fetch',(_,{signal})=>new Promise(resolve=>pending.push({signal,resolve})));
 try{
  const a=new FailureAudio(),p=plan('old');
  p.asset=flightMix(scenes.mixes.zh['water.generic.e.a.short'],{digits:'1102'},'zh');
  a.prepare(p);
  assert.equal(pending.length,2);
  const retry=plan('retry');a.update(retry);
  for(const {signal,resolve} of pending){
   assert(signal.aborted);resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(0)});
  }
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(a.media.src,retry.src);
  assert(!a.failed&&!a.mixUrl&&a.state().playing);
  a.dispose();
 }finally{Object.assign(globalThis,{Audio,OfflineAudioContext});}
});
