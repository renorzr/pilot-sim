import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {stat,readFile,readdir} from 'node:fs/promises';
import {AIRPORTS,runwayOptions} from '../src/airports/registry.js';
import {AIRLINE_ROUTES} from '../src/missions/catalog.js';
import {boardingSource,createBoardingPlayer} from '../src/audio/boarding-announcement.js';
import clips from '../src/audio/boarding-clips.json' with {type:'json'};
import sounds from '../src/audio/boarding-sounds.json' with {type:'json'};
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
  assert.equal(clip.script,sha(JSON.stringify(['terminal-v2',lines])),key);
  assert.deepEqual(clip.parts.map(([lang])=>lang),languages[origin],key);
  let end=0;
  for(const [index,[lang,start,duration]] of clip.parts.entries()){
   assert.equal(lines[index].lang,lang);
   assert.ok(lines[index].text.includes(passengerNumber(flight.number,lang)),key);
   assert.ok(Math.abs(start-end-(index ? .25/.81 : 0))<.002&&duration>14&&duration<21,key);
   end=start+duration;
  }
  assert.ok(Math.abs(clip.seconds-end-1)<.026,key);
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
 for(const [kind,seconds] of [['terminal',16.7],['chime',2.75]]){
  const clip=sounds[kind],name=clip.sha256.slice(0,20)+'.flac',file=new URL(name,folder);
  assert.equal((await stat(file)).size,clip.bytes);
  const data=await readFile(file);
  assert.equal(sha(data),clip.sha256);
  assert.equal(data.toString('ascii',0,4),'fLaC');
  // STREAMINFO: 20-bit rate, 3-bit channel count minus one, 36-bit sample count.
  const info=data.readBigUInt64BE(18);
  assert.equal(info>>44n,24000n);
  assert.equal((info>>41n)&7n,1n);
  assert.equal(Number(info&0xfffffffffn)/24000,seconds);
  assert.equal(clip.seconds,seconds);
  files.add(name);
 }
 assert.equal((await readdir(folder)).length,files.size);
 assert.equal(boardingSource(null),null);
});

const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({delay,fail,blocked=false,src='current.mp3'}={}){
 const inputs=new Map(),nodes=[],requests=[],gate=Promise.withResolvers();
 const output={gain:{value:1},connect(){},disconnect(){this.disconnected=true;}};
 const clock=Object.assign(new EventTarget(),{
  currentTime:0,state:blocked?'suspended':'running',attempts:0,
  async resume(){
   if(++this.attempts===1)throw new DOMException('denied','NotAllowedError');
   this.state='running';
   this.dispatchEvent(new Event('statechange'));
  },
  async close(){this.state='closed';},
  createGain:()=>output,
  createBufferSource(){
   return {
    connect(target){assert.equal(target,output);},
    disconnect(){this.disconnected=true;},
    start(when,offset){Object.assign(this,{when,offset});nodes.push(this);},
    stop(){this.stopped=true;}
   };
  },
  async decodeAudioData(kind){
   if(delay===kind)await gate.promise;
   if(fail===kind)throw Error('decode');
   return {kind,duration:sounds[kind]?.seconds??36.623};
  }
 });
 const host={
  AudioContext:class{constructor(){return clock;}},
  addEventListener:(name,fn)=>inputs.set(name,fn),
  removeEventListener:name=>inputs.delete(name),
  async fetch(url,{signal}){
   const kind=Object.keys(sounds).find(k=>url.endsWith(sounds[k].sha256.slice(0,20)+'.flac'))??'voice';
   requests.push({url,signal});
   return {ok:fail!=='http-'+kind,arrayBuffer:async()=>kind};
  }
 };
 const player=createBoardingPlayer(host);
 const session=src&&player.play(src);
 return {clock,inputs,nodes,output,requests,player,release:gate.resolve,...session};
}

test('timing uses decoded loop start and actual PA end on the audio clock',async t=>{
 const random=t.mock.method(Math,'random',()=>.75);
 const f=fixture({delay:'terminal'});
 await settle();
 assert.equal(f.nodes.length,0);
 f.clock.currentTime=12;
 f.release();await settle();
 const [bed,tone,pa]=f.nodes;
 assert.deepEqual(f.nodes.map(n=>n.buffer.kind),['terminal','chime','voice']);
 assert.ok(bed.when>=12&&bed.loop);
 assert.equal(bed.offset,.75*sounds.terminal.seconds);
 assert.equal(tone.when,bed.when+5);
 assert.equal(pa.when,tone.when+tone.buffer.duration);
 assert.equal(random.mock.callCount(),1);
 f.setMuted(true);assert.equal(f.output.gain.value,0);
 f.setMuted(false);assert.equal(f.output.gain.value,1);
 assert.equal(f.nodes.length,3);
 const end=pa.when+pa.buffer.duration;
 f.clock.currentTime=end+.4; // Delayed event delivery on a busy UI thread.
 tone.onended();pa.onended();await settle();
 assert.equal(f.nodes[3].when,end+30);
 assert.equal(f.nodes[4].when,end+30+tone.buffer.duration);
 assert.equal(random.mock.callCount(),1);
 assert.equal(f.requests.length,3);
 assert.equal(f.output.gain.value,1);
 const late=f.nodes[4].onended;
 f.stop();f.stop();late();await settle();
 assert.equal(f.nodes.length,5);
 assert.ok(f.nodes.every(n=>n.disconnected)&&bed.stopped&&f.nodes[3].stopped&&f.nodes[4].stopped);
 assert.equal(f.clock.state,'closed');
});

test('autoplay retry resumes the same suspended clock only on a trusted gesture',async()=>{
 const f=fixture({blocked:true});await settle();
 const click=f.inputs.get('click');
 click({isTrusted:false});click({isTrusted:true,key:'Escape'});click({isTrusted:true,repeat:true});
 assert.equal(f.clock.attempts,1);
 click({isTrusted:true});await settle();
 assert.equal(f.clock.state,'running');
 assert.equal(f.inputs.has('click'),false);
 assert.equal(f.nodes.length,3);
 f.stop();click({isTrusted:true});
 assert.equal(f.clock.attempts,2);
 const waiting=fixture({blocked:true});
 waiting.inputs.get('pagehide')();await settle();
 assert.equal(waiting.inputs.size,0);
 assert.equal(waiting.nodes.length,0);
});

test('route changes and reopen discard late loads and draw fresh loop positions',async t=>{
 let position=.1;
 t.mock.method(Math,'random',()=>position);
 for(const delay of ['terminal','chime','voice']){
  const f=fixture({delay});await settle();
  const count=f.nodes.length;
  f.stop();f.release();await settle();
  assert.equal(f.nodes.length,count);
  assert.ok(f.requests.every(r=>r.signal.aborted)&&f.nodes.every(n=>n.stopped));
 }
 for(const src of ['current.mp3','current.mp3','next.mp3']){
  position+=.2;
  const f=fixture({src});await settle();
  assert.equal(f.nodes[0].offset,position*sounds.terminal.seconds);
  assert.equal(f.requests[2].url,src);
  f.stop();
  assert.ok(f.output.disconnected&&f.nodes.every(n=>n.stopped));
 }
});

test('missing tracks degrade independently and delayed voice cannot overlap the tone',async()=>{
 assert.equal(createBoardingPlayer({}).play('x'),null);
 for(const [fail,expected] of [['http-terminal',['chime','voice']],['chime',['terminal','voice']],['voice',['terminal','chime']]]){
  const f=fixture({fail});await settle();
  assert.deepEqual(f.nodes.map(n=>n.buffer.kind),expected);
  f.stop();
 }
 const f=fixture({delay:'voice'});await settle();
 const tone=f.nodes[1];
 f.clock.currentTime=tone.when+tone.buffer.duration+10;
 f.release();await settle();
 assert.equal(f.nodes[2].when,f.clock.currentTime);
 f.stop();
});

test('training, airport practice and historical briefings have no boarding source',async()=>{
 const {createFlight}=await import('../src/flight.js');
 for(const levelId of ['taxi','xiaoshan-takeoff','history-us1549']){
  const state=createFlight(null,{levelId});
  assert.equal(state.levelId,levelId);
  assert.equal(boardingSource(state.airline),null);
 }
});

test('selection warms shared tracks once, transfers only the latest flight and starts muted',async()=>{
 const f=fixture({src:null});
 const {player,requests,nodes}=f;
 player.select('old.mp3');
 player.select('old.mp3');
 player.select('next.mp3');
 await settle();
 assert.equal(requests.length,4);
 assert.equal(requests[2].signal.aborted,true);
 assert.equal(nodes.length,0);
 const session=player.play('next.mp3',true);
 player.dispose();
 await settle();
 assert.equal(requests.length,4);
 assert.equal(requests[3].url,'next.mp3');
 assert.equal(f.output.gain.value,0);
 assert.equal(nodes.length,3);
 assert.equal(nodes[0].loop,true);
 session.stop();
 assert.ok(requests.every(r=>r.signal.aborted));
});

test('a new click rechecks the flight and cancelling preparation never plays',async()=>{
 for(const cancel of [true,false]){
  const f=fixture({src:null,delay:'terminal'});
  f.player.select('old.mp3');
  const session=cancel?null:f.player.play('actual.mp3');
  f.player.dispose();
  assert.ok(f.requests[2].signal.aborted);
  if(session){
   assert.equal(f.requests[3].url,'actual.mp3');
   session.stop();
  }
  f.release();await settle();
  assert.equal(f.nodes.length,0);
  assert.equal(f.clock.state,'closed');
 }
});
