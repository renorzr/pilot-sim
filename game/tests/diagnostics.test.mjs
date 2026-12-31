import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera} from 'three';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {createTrigger} from '../src/diagnostics/trigger.js';
import {createRecorder,groundData} from '../src/diagnostics/recorder.js';
import {displayedFrame} from '../src/diagnostics/frame.js';
import {pack,LIMIT} from '../src/diagnostics/download.js';
import {createFlight,advanceFlight,skipPushback} from '../src/flight.js';
import {departureProgress} from '../src/missions/ground.js';

const context={s:{levelId:'test',operationsSeed:42,time:2,warning:'SECRET',ground:null},screen:'menu',rate:1};
function keys(subject,list){assert.deepEqual(Object.keys(subject).sort(),list.split(' ').sort());}

test('7700 across screens, inclusive boundary, rolling prefix and cancellation',()=>{
 for(const screen of ['menu','flight','pause','replay']){
  let t=0,download;
  const recorder=createRecorder(()=>({...context,screen,replay:{paused:true}}),()=>t,s=>{download=s;});
  for(const key of '7700'){recorder.key({key});t+=1000;}
  assert.equal(download.summary.trigger.screen,screen);
 }
 for(const [sequence,expected] of [['77700',true],['77070',false],['7x700',false],['7070',false]]){
  const trigger=createTrigger();
  assert.equal([...sequence].some((key,i)=>trigger.press({key},i)),expected);
 }
 for(const extra of [{shiftKey:true},{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true},{keyCode:229},
  {repeat:true},{target:{isContentEditable:true}},{target:{closest:()=>true}},{defaultPrevented:true},'blur','timeout']){
  const trigger=createTrigger();
  assert.equal(trigger.press({key:'7'},0),false);
  trigger.press({key:'7',...extra},1);
  if(extra==='blur')trigger.reset();
  trigger.press({key:'0'},2);
  assert.equal(trigger.press({key:'0'},extra==='timeout'?3001:3),false);
 }
});

test('24 hours, bounded error storm, detached snapshot, allowlisted ZIP and compact fallback',async()=>{
 let t=0;
 const r=createRecorder(()=>context,()=>t);
 for(;t<86400000;t+=500)r.tick();
 for(let i=0;i<50000;i++)r.issue('exception','TypeError');
 t+=50;r.issue('exception','TypeError');
 r.issue('resource','SECRET?token=SECRET',404);
 r.issue('rejection','SECRET');
 const frozen=r.snapshot();
 r.issue('exception','TypeError');
 assert.equal(frozen.timeline.samples.length,119);
 const storm=frozen.timeline.events[0];
 assert.equal(storm.count,50001);assert.equal(storm.last-storm.t,50);
 assert(frozen.timeline.samples.every(s=>s.t>=t-60000));
 const {blob}=pack(frozen);
 assert(blob.size<LIMIT);
 const files=unzipSync(new Uint8Array(await blob.arrayBuffer()));
 keys(files,'summary.json timeline.json');
 const decode=name=>JSON.parse(new TextDecoder().decode(files[name+'.json']));
 const header=decode('summary'),timeline=decode('timeline');
 keys(header,'version build windowMs environment flight trigger displayed droppedEvents droppedSamples units trimmed');
 keys(header.environment,'browser touch width height pixelRatio language');
 keys(header.flight,'level mode aircraft airport runway number origin destination timeOfDay operationsSeed eventSeed weatherSeed damageSeed recordingSeed');
 keys(timeline,'version events samples');
 keys(timeline.samples[0],'t screen level airport operationsSeed time phase speed altitude rate controls ground performance replay');
 keys(header.trigger.controls,'pitch roll rudder throttle brake gear flaps autopilot');
 for(const e of timeline.events)keys(e,'type reason code count t last');
 assert(!JSON.stringify([header,timeline]).includes('SECRET'));
 for(const fail of [()=>{throw Error('SECRET');},()=>new Uint8Array(LIMIT+1)]){
  const fallback=pack(frozen,fail);
  assert(fallback.blob.size<=LIMIT);
  const json=JSON.parse(await fallback.blob.text());
  assert.equal(json.summary.fallback,true);assert.equal(json.timeline.samples.length,12);
  assert.equal(json.summary.trimmed.count,107);
  assert(!JSON.stringify(json).includes('SECRET'));
 }
 for(let i=0;i<500;i++)r.issue('resource','IMG',i);
 const limited=r.snapshot();
 assert(limited.timeline.events.length<=128&&JSON.stringify(limited.timeline.events).length<=32768);
 assert(limited.summary.droppedEvents>0);
 t+=60001;
 assert.equal(r.snapshot().timeline.events.length,0);
 assert.equal(r.snapshot().timeline.samples.length,0);
});

test('byte limit trims oldest first, preserving trigger and events',async()=>{
 const r=createRecorder(()=>context);
 r.tick();
 const snap=r.snapshot(),row=snap.timeline.samples[0];
 snap.timeline.samples=Array.from({length:4000},(_,t)=>({...row,t}));
 const {blob,extension}=pack(snap);
 assert.equal(extension,'zip');assert(blob.size<=LIMIT);
 const files=unzipSync(new Uint8Array(await blob.arrayBuffer()));
 const summary=JSON.parse(new TextDecoder().decode(files['summary.json']));
 const timeline=JSON.parse(new TextDecoder().decode(files['timeline.json']));
 assert(summary.trimmed.count>0);
 assert.equal(summary.trimmed.from,0);assert.equal(summary.trimmed.to,timeline.samples[0].t-1);
 assert.equal(timeline.samples.at(-1).t,3999);assert.equal(timeline.events.length,1);
 assert.equal(summary.trigger.time,2);
});

test('rendered frustum includes partial airframes, separates hidden and behind, skips duplicate frames',()=>{
 const camera=new PerspectiveCamera(60,1,.5,1000),model=new Group(),rig={replayShot:{template:'air-follow',fallback:true}};
 camera.updateMatrixWorld();
 const frame=(x,z)=>{
  model.position.set(x,0,z);model.updateMatrixWorld();
  return displayedFrame(camera,model,rig,{width:400,height:400},{time:2},{index:3,elapsed:1});
 };
 const partial=frame(61,-100);
 assert(partial.aircraft.inFrame);assert(!frame(200,-100).aircraft.inFrame);assert(!frame(0,100).aircraft.inFrame);
 model.visible=false;
 const hidden=frame(0,-100);
 assert(hidden.aircraft.inFrame&&!hidden.aircraft.visible);
 keys(hidden,'airport clip elapsed recordedTime template part phase fallback adjusted viewport position orientation projection aircraft');
 keys(hidden.aircraft,'position orientation bounds visible inFrame occlusion');
 let t=0;
 const r=createRecorder(()=>({...context,screen:'replay',replay:{}}),()=>t);
 r.tick(partial);t=600;r.tick(partial);t++;r.tick(hidden);
 const snapshot=r.snapshot();
 assert.equal(snapshot.timeline.samples.filter(s=>s.frame).length,2);
 assert.equal(snapshot.summary.displayed.frame.template,'air-follow');
 assert.equal(snapshot.summary.displayed.frame.aircraft.visible,false);
});

test('FOLLOW ME departure uses physical bumper and mission station, no comparison after reroute',()=>{
 const s=createFlight('takeoff',{airportId:'changi',operationsSeed:12});
 for(let i=0;i<5000&&!s.ground.standReleased;i++){
  if(s.ground.stage==='leaving'&&!s.ground.pushSkipped)skipPushback(s);
  advanceFlight(s,{},.04);
 }
 const car=s.traffic.guide,d=groundData(s);
 assert(d.comparable);
 assert(Math.abs(d.gap-(car.d-departureProgress(s).d))<.001);
 assert(Math.abs(d.distance-Math.hypot(s.x-car.x,s.z-car.z))<.001);
 car.points=[];assert.equal(groundData(s).gap,null);
 delete s.traffic.guide;assert.equal(groundData(s).distance,null);
});

test('arrival stations share the assigned exit and disappear on changed exit or withdrawal',async()=>{
 const {guideTrack}=await import('../src/traffic/follow-me.js');
 const points=[{x:0,z:0},{x:30,z:40},{x:30,z:200}];
 const s={airportId:'changi',x:30,z:70,ground:{points,arrival:true,routeIndex:2,exit:'A',stand:'B'}};
 const track=guideTrack(s);
 // Fix a known leg independently of airport parking availability.
 track.legs=[{start:0,turn:170}];
 const car={x:30,z:107.5,d:115,start:0,key:'changi/B/A/210',points,state:'lead'};
 s.traffic={guide:car};
 const sample=groundData(s);
 keys(sample,'stage arrival stand exit routeIndex aircraftXZ guide distance comparable routeLength aircraftStation guideStation gap');
 keys(sample.guide,'xz state speed');
 assert.equal(sample.distance,37.5);
 assert.equal(sample.aircraftStation,80);
 assert.equal(sample.gap,35);
 s.ground.exit='C';assert.equal(groundData(s).gap,null);
 s.ground.exit='A';car.d=171;assert.equal(groundData(s).gap,null);
});

test('rapid cuts bound replay storage and leave the newest trigger intact',()=>{
 let t=0;
 const r=createRecorder(()=>({...context,screen:'replay',replay:{index:t}}),()=>t);
 for(;t<10000;t++)r.tick({clip:t,aircraft:{visible:true,inFrame:t%2===0}});
 const {summary,timeline}=r.snapshot();
 assert.equal(summary.displayed.frame.clip,9999);
 assert.equal(timeline.samples.length,420);
 assert(summary.droppedSamples>0&&summary.droppedEvents>0);
 assert(JSON.stringify(timeline.events).length<=32768);
});

test('dispatch phases survive reload with a bounded, allowlisted history',()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 let text;
 try{
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
   getItem:()=>text,setItem:(_,value)=>{text=value;}
  }});
  const first=createRecorder(()=>context);
  for(let i=0;i<100;i++)first.mark('models','lax',{percent:i,url:'SECRET'});
  first.mark('lost','lax');first.mark('SECRET','lax');
  const second=createRecorder(()=>context);
  second.mark('reload');second.mark('interrupted','lax');
  const rows=second.snapshot().summary.dispatch;
  assert.equal(rows.length,40);assert.equal(rows.at(-4).percent,99);
  assert.deepEqual(rows.slice(-3).map(e=>e.phase),['lost','reload','interrupted']);
  assert(!text.includes('SECRET'));
 }finally{if(original)Object.defineProperty(globalThis,'sessionStorage',original);else delete globalThis.sessionStorage;}
});
