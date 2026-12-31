import {holdRadioForPlayback,updateRadio} from '../src/comms/radio.js';
import test from 'node:test';import assert from 'node:assert/strict';
import{CommsPlayback}from'../src/comms/playback.js';
class Media{
 constructor(){this.paused=true;this.ended=false;this.currentTime=0;this.duration=4;this.readyState=4;this.src='';}
 play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}removeAttribute(){this.src='';}get currentSrc(){return this.src;}
}
globalThis.Audio=Media;
test('urgent terrain speech cannot be interrupted by a lower-priority height cue',()=>{
 const p=new CommsPlayback();p.update({time:1},true,false);assert(p.say('Terrain, terrain, pull up'));const src=p.callout.src;assert(p.say('Twenty, retard'));assert.equal(p.callout.src,src);assert.equal(p.calloutPriority,3);p.dispose();
});
test('pause resumes a current terrain alert, but unmuting does not replay a stale warning',async()=>{
 const p=new CommsPlayback();p.update({time:1},true,false);p.say('Terrain, terrain, pull up');p.callout.currentTime=1;await new Promise(resolve=>setImmediate(resolve));
 p.update({time:2},false,false);assert(p.callout.paused);p.update({time:2},true,false);assert(!p.callout.paused);assert.equal(p.callout.currentTime,1);
 p.update({time:2},true,true);assert(p.callout.paused);p.update({time:12},true,false);assert(p.callout.paused);p.dispose();
});

test('a delayed frame or resumed transmission does not repeatedly seek an active MP3',async()=>{
 const p=new CommsPlayback(),s={time:1,radio:{active:{id:1,clip:'circuit-takeoff-0',started:0}}};p.update(s,true,false);await new Promise(resolve=>setImmediate(resolve));
 p.radio.currentTime=1;const src=p.radio.src;s.time=4;p.update(s,true,false);assert.equal(p.radio.currentTime,1);assert.equal(p.radio.src,src);
 p.update(s,false,false);assert(p.radio.paused);p.update(s,true,false);assert(!p.radio.paused);assert.equal(p.radio.currentTime,1);p.dispose();
});


test('stall speech has priority, ducks radio, pauses/mutes and stops immediately on recovery',async()=>{
 const p=new CommsPlayback(),s={time:1,stallWarning:{active:true}};p.update(s,true,false);assert(p.say('Stall, stall'));assert.equal(p.calloutPriority,4);const src=p.callout.src;p.say('Five hundred');assert.equal(p.callout.src,src);await new Promise(r=>setImmediate(r));
 p.update(s,true,false);assert.equal(p.radio.volume,.15);p.update(s,false,false);assert(p.callout.paused);p.update(s,true,false);assert(!p.callout.paused);p.update(s,true,true);assert(p.callout.paused);
 s.stallWarning.active=false;p.update(s,true,false);assert(p.callout.paused&&!p.callout.src);p.dispose();
});


test('a pilot declaration is not covered by ordinary height speech, while critical cockpit warnings still take priority',()=>{
 const p=new CommsPlayback();p.update({time:1,radio:{active:{id:1,clip:'dual-0',started:1,emergency:'distress',role:'pilot'}}},true,false);assert(p.say('One thousand'));assert.equal(p.callout.src,'');assert(p.say('Autopilot off'));assert(p.callout.src.includes('call-ap-off'));assert(p.say('Terrain, terrain, pull up'));assert.equal(p.calloutPriority,3);p.dispose();
});

test('recorded radio enables anonymous CORS before any source or Web Audio connection',()=>{
 const p=new CommsPlayback();assert.equal(p.radio.crossOrigin,'anonymous');assert.equal(p.callout.crossOrigin,'anonymous');assert.equal(p.radio.src,'');p.dispose();
});

test('historical VHF keeps its caption during catch-up, releases on end or stalled audio',async()=>{
 const line={channel:'vhf',started:5,until:11.3,clip:'cx780-mayday'};
 const s={cx780:{},time:11,radio:{active:line,history:[],pending:[]}};
 const media={clip:line.clip,started:5,elapsed:3.4};
 for(const change of [{bypass:true},{failed:true},{started:4},{clip:'cx780-fault'}]){
  holdRadioForPlayback(s,{...media,...change},2,0);
  assert.equal(line.until,11.3);
 }
 holdRadioForPlayback(s,media,2,0);
 s.time=13;updateRadio(s);
 assert.equal(s.radio.active,line);
 holdRadioForPlayback(s,{...media,elapsed:5.8},1,2100);
 s.time=14;updateRadio(s);
 assert.equal(s.radio.active,line);
 for(const [end,at] of [[{ended:true},2200],[{},4200]]){
  holdRadioForPlayback(s,{...media,elapsed:5.8,...end},1,at);
  assert(line.until<14.1);
 }
 s.time=14.1;updateRadio(s);
 assert.equal(s.radio.active,null);
 assert.equal(s.radio.history.length,1);
});

test('a cold historical decoder gets a bounded start window while simulation catches up',async()=>{
 const active={channel:'vhf',clip:'us1549-mayday-0',started:8,until:16.2};
 const media={clip:active.clip,started:8,elapsed:0};
 const s={historical:{},time:10,radio:{active}};
 holdRadioForPlayback(s,media,2,0);
 s.time=16;
 holdRadioForPlayback(s,media,2,3000);
 assert(active.until>18);
 s.time=18;
 holdRadioForPlayback(s,media,2,8100);
 assert(active.until<18.1);
});

test('the preceding intercom line finishes before CX780 Mayday without changing other missions',async()=>{
 const active={channel:'intercom',clip:'cx780-fault',started:0,until:3.8};
 const media={clip:active.clip,started:0,elapsed:1.25};
 const s={time:2.5,radio:{active}};
 holdRadioForPlayback(s,media,2,0);
 assert.equal(active.until,3.8);
 s.cx780={};
 holdRadioForPlayback(s,media,2,0);
 assert(active.until>4.5);
});
test('QF32 arms the localized report silently and keeps the same decoder across the cut',()=>{
 const p=new CommsPlayback(),line={clip:'qf32-failure',role:'copilot',channel:'intercom',id:3,started:1.88};
 const s={time:0,qf32:{},radio:{language:'zh',pending:[line]}};
 const sources=[];
 Object.defineProperty(p.radio,'src',{set:url=>sources.push(url),get:()=>sources.at(-1)});
 p.update(s,true,false);
 assert.match(p.radio.src,/qf32\/zh\/failure-/);assert(p.radio.paused);
 s.radio.language='en';p.update(s,true,false);
 assert.match(p.radio.src,/qf32\/en\/failure-/);assert(p.radio.paused);
 s.radio.active=s.radio.pending.shift();s.time=line.started;
 p.update(s,true,false,1,{exterior:true});
 assert(!p.radio.paused);p.radio.currentTime=.12;s.time=2;
 p.update(s,true,false,1,{exterior:false});
 assert.equal(sources.length,2);assert.equal(p.radio.currentTime,.12);assert(!p.radio.paused);
 p.dispose();
});

test('gate preparation keeps the same player and position when the intro ends',()=>{
 const p=new CommsPlayback(),line={id:1,event:'preparation',clip:'ground-preparation-0',role:'pilot',started:.01};
 const s={time:4.9,radio:{language:'en',active:line,pending:[]}};
 let loads=0,source='';
 Object.defineProperty(p.radio,'src',{set:url=>{loads++;source=url;},get:()=>source});
 p.update(s,true,false,1,{exterior:true});
 p.radio.currentTime=3.2;
 s.time=5.1;
 p.update(s,true,false,1,{exterior:false});
 assert.equal(loads,1);
 assert.equal(p.radioPlaybackState().id,line.id);
 assert.equal(p.radio.currentTime,3.2);
 assert(!p.radio.paused);
 p.dispose();
});

test('only current gate preparation can extend the queue while media loads or progresses',()=>{
 const active={id:2,event:'preparation',clip:'ground-preparation-1',started:5,until:8};
 const s={ground:{stage:'gate'},time:7,radio:{active,language:'en'}};
 const media={id:2,clip:active.clip,started:5,elapsed:0,language:'en'};
 for(const change of [{id:1},{clip:'ground-preparation-0'},{started:4},{language:'zh'},{bypass:true},{failed:true},{ended:true},{elapsed:NaN}]){
  holdRadioForPlayback(s,{...media,...change},2,100);
  assert.equal(active.until,8);
 }
 active.event='taxi';
 holdRadioForPlayback(s,media,2,100);
 assert.equal(active.until,8);
 active.event='preparation';
 holdRadioForPlayback(s,media,2,100);
 assert(active.until>9);
 s.time=9;
 const deadline=active.until;
 holdRadioForPlayback(s,media,2,8100);
 assert.equal(active.until,deadline);
 media.elapsed=1;
 holdRadioForPlayback(s,media,2,8200);
 assert(active.until>11);
 s.time=11;
 const stalled=active.until;
 holdRadioForPlayback(s,media,2,10200);
 assert.equal(active.until,stalled);
});

test('CI605 checks a cold intercom take again before play and seeks only the recorded performance',()=>{
 const p=new CommsPlayback();
 const active={id:7,clip:'ci605-disarm',ci605Roll:1,role:'copilot',channel:'intercom',started:7};
 const s={time:7,radio:{active,language:'zh'},ci605:{roll:{number:1}},landed:true,autoBrakeDisarmed:true,
  engines:[],airData:{groundSpeed:60},runwayContact:{supported:true,wheels:[{kind:'main',normalN:1200000}]}};
 try{
  p.radio.readyState=0;
  p.update(s,true,false);
  assert(p.radio.paused&&p.radio.src.includes('/ci605/speech/zh/'));
  // The decoder completes after takeover, before the queue is next drained.
  s.brake=true;s.wheelBrakeN=220000;p.radio.readyState=4;
  p.onRadioEvent({type:'loadeddata'});
  assert(p.radio.paused);
  p.update(s,true,false);
  assert(p.radio.paused);
  s.radio.active=null;p.update(s,true,false);
  assert(p.radio.paused&&!p.radio.src);
  s.radio.active={...active,audioSource:{onset:7.2,language:'zh'}};
  s.time=7.7;
  p.update(s,true,false,1,{replay:true});
  assert(!p.radio.paused&&Math.abs(p.radio.currentTime-.5)<1e-6);
  s.radio.active=null;p.update(s,true,false,1,{replay:true});
  assert(p.radio.paused);
 }finally{p.dispose();}
});

test('CI605 decoded audio starts between long frames, records once and never restarts on pause',()=>{
 const p=new CommsPlayback();
 const active={id:1,clip:'ci605-disarm',ci605Roll:1,role:'copilot',channel:'intercom',started:7};
 const s={time:7.1,z:-500,radio:{active,language:'zh'},ci605:{roll:{time:0,z:-20,number:1},timeline:[]},
  landed:true,autoBrakeDisarmed:true,engines:[],airData:{groundSpeed:60},
  runwayContact:{supported:true,wheels:[{kind:'main',normalN:1200000}]}};
 try{
  p.radio.readyState=0;p.update(s,true,false);
  assert(p.radio.paused);
  p.radio.readyState=4;p.onRadioEvent({type:'loadeddata'});
  assert(!p.radio.paused);
  p.onRadioEvent({type:'playing'});
  p.onRadioEvent({type:'playing'});
  assert.equal(s.ci605.timeline.length,1);
  assert.equal(active.audioSource.onset,7.1);
  p.pause();p.onRadioEvent({type:'loadeddata'});
  assert(p.radio.paused);
 }finally{p.dispose();}
});

test('CI605 primes the idle player silently and drops a prepared clip on early braking',()=>{
 const p=new CommsPlayback();
 const roll={number:1,injectedAt:3,nextCall:0};
 const s={time:6,ci605:{roll},radio:{language:'zh'},autoBrakeDisarmed:true};
 try{
  p.update(s,true,false);
  assert(p.radio.src.includes('/ci605/speech/zh/disarm-'));
  p.onRadioEvent({type:'loadeddata'});
  assert(p.radio.paused);
  roll.nextCall=3;
  p.update(s,true,false);
  assert(p.radio.paused&&!p.radio.src);
 }finally{p.dispose();}
});

test('CI605 story ignores cold loads after round, phase, language and retry changes',()=>{
 const p=new CommsPlayback();
 try{
  for(const change of [s=>s.kaiTak.round++,s=>s.ci605.story.stage='escape',
   s=>s.radio.language='en',s=>s.radio.active=null,()=>p.reset()]){
   const line={clip:'ci605-tower',role:'tower',id:1,started:1,storyRound:1,storyStage:'approach'};
   const s={time:1.1,radio:{active:line,language:'zh'},ci605:{story:{stage:'approach'}},kaiTak:{round:1}};
   p.radio.readyState=0;p.update(s,true,false);
   change(s);
   p.radio.readyState=4;p.onRadioEvent({type:'loadeddata'});p.onRadioEvent({type:'playing'});
   assert.ok(p.radio.paused&&!line.audioSource);
   p.reset();
  }
 }finally{p.dispose();}
});

test('a transmission assembled in the background waits for confirmed resume',async()=>{
 const {createFlight}=await import('../src/flight.js');
 const s=createFlight(null,{levelId:'pkx-sha',randomEvents:false,pilotVoice:'xiaoxiao',towerVoice:'g'});
 updateRadio(s);
 const p=new CommsPlayback(),pending=Promise.withResolvers();
 p.phrases={warm(){},ready:()=>null,prepare:()=>pending.promise,protect(){},dispose(){}};
 p.update(s,true,false);
 assert(p.loading);
 p.pause();
 pending.resolve('blob:assembled');
 await pending.promise;
 assert.equal(p.radio.src,'blob:assembled');
 assert(p.radio.paused);
 p.update(s,true,false);
 assert(!p.radio.paused);
 p.dispose();
});
