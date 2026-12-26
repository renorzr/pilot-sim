import test from'node:test';import assert from'node:assert/strict';
import{createFlight,restoreCheckpoint}from'../src/flight.js';
import{historicalClip,assignHistoricalCast}from'../src/history/media.js';
import{setRadioLanguage}from'../src/comms/radio.js';
import{createHistoricalRescue,advanceHistoricalPresentation}from'../src/history/presentation.js';
import{finishAirportPresentation}from'../src/views/airport-presentation.js';
import{rescueLine,switchRescueLanguage,preloadRescueAudio}from'../src/history/rescue-media.js';
import{t}from'../src/i18n/index.js';
// Presentation-only fixtures, not manufactured flight/browser evidence.
function successful(outcome='controlled'){
 const s=createFlight(null,{levelId:'history-us1549',historical:{practice:true,finalApproach:true}});s.water={phase:'complete',fatal:null,firstImpact:{time:1},waterSpeed:1};s.result={success:true,physicalSuccess:true,levelCleared:false,waterOutcome:outcome,score:70};return s;
}
test('historical captain and first officer ignore random/preferences and retain identities across retries/languages',()=>{
 for(const pilotVoice of['e','g','h','j','xiaoxiao'])for(const copilotVoice of['e','g','h','j','xiaoxiao']){
  const s=createFlight(null,{levelId:'history-us1549',historical:{pilotVoice,copilotVoice}});assert.equal(s.radio.pilotVoice,'h');assert.equal(s.radio.copilotVoice,'g');assert(!['h','g'].includes(s.radio.towerVoice));
  assignHistoricalCast(s.radio,{pilotVoice,copilotVoice,towerVoice:pilotVoice});assert.equal(s.radio.pilotVoice,'h');assert.equal(s.radio.copilotVoice,'g');assert(!['h','g'].includes(s.radio.towerVoice));
  for(const lang of['en','zh']){setRadioLanguage(s,lang);assert.equal(s.radio.pilotVoice,'h');assert.equal(s.radio.copilotVoice,'g');assert.equal(historicalClip('us1549-commit-0',lang,pilotVoice).voice,lang==='en'?'guy':'h');assert.equal(historicalClip('us1549-commit-1',lang,copilotVoice).voice,lang==='en'?'andrew':'g');}
  const retry=restoreCheckpoint(s);assert.equal(retry.radio.pilotVoice,'h');assert.equal(retry.radio.copilotVoice,'g');
 }
});
test('successful rescue picks actual damage outcome, distinct full voices and a complete sub-twenty-second timeline',()=>{
 for(const outcome of['controlled','damaged-survival']){
  const s=successful(outcome),before=structuredClone(s),p=createHistoricalRescue(s);assert(p.duration>=17&&p.duration<20);assert.equal(p.outcome,outcome==='controlled'?'controlled':'damaged');assert.equal(new Set(p.asset.events.slice(1,4).map(e=>e.voice)).size,3);assert.equal(p.asset.events.at(-1).voice,'g');assert.equal(p.visual.radio.active,null);assert.deepEqual(p.visual.radio.pending,[]);assert.deepEqual(s,before);
  if(outcome!=='controlled')assert(p.asset.events.find(e=>e.id==='field').text.includes('损伤'));
 }
 const bad=successful();bad.water.fatal='capsize';assert.equal(createHistoricalRescue(bad),null);bad.water.fatal=null;bad.result.physicalSuccess=false;assert.equal(createHistoricalRescue(bad),null);
});
test('media clock aligns rescue captions while physics/result remain frozen and pause/skip stop its clock',()=>{
 const s=successful(),before=structuredClone(s),p=createHistoricalRescue(s),cue=p.asset.events.find(e=>e.id==='dispatch');advanceHistoricalPresentation(p,.01,true,{media:{ready:true,playing:true,elapsed:cue.at+.1}});assert.equal(p.elapsed,cue.at+.1);assert.equal(rescueLine(p).id,'dispatch');assert.equal(p.visual.time,s.time+p.elapsed);
 const paused=p.elapsed;advanceHistoricalPresentation(p,.5,false,{media:{ready:true,playing:true,elapsed:paused+1}});assert.equal(p.elapsed,paused);assert.deepEqual(s,before);finishAirportPresentation(p);assert(!p.active);assert.deepEqual(s,before);
});
test('muted, unavailable or stalled media cannot trap a rescue and language switching restarts only the current cue',()=>{
 for(const media of[{bypass:true},{ready:false},{ready:true,playing:true,elapsed:1}]){const p=createHistoricalRescue(successful());for(let i=0;i<70;i++)advanceHistoricalPresentation(p,.5,true,{media});assert(!p.active);}
 const p=createHistoricalRescue(successful()),cue=p.asset.events.find(e=>e.id==='dispatch');p.elapsed=cue.at+.4;p.started=true;assert(switchRescueLanguage(p,'en'));assert.equal(p.elapsed,p.asset.events.find(e=>e.id==='dispatch').at);assert.equal(rescueLine(p).voice,'guy');assert(switchRescueLanguage(p,'zh'));assert.equal(rescueLine(p).voice,'yunxi');
 for(const e of p.asset.events)assert(!/\p{Script=Han}/u.test(t(e.text,'en')),e.text);
});
test('preloading fetches only this controllers two outcomes and tolerates denied storage/network',async()=>{
 const s=successful(),urls=[];await preloadRescueAudio(s,{fetchFn:async(url,options)=>{urls.push(url);assert.equal(options.cache,'force-cache');throw Error('offline');}});assert.equal(urls.length,2);assert(urls.every(url=>url.includes('zh-mix-'+s.radio.towerVoice+'.')));
});

import {skipUralRescue} from '../src/history/ural178/rescue.js';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const stopped=language=>({time:120,ural178:{stage:'complete'},result:{physicalSuccess:true},radio:{language}});
test('U6 178 plays only its three measured calls through ended, with matching preload and captions',async()=>{
 for(const language of ['zh','en']){
  const s=stopped(language),p=createHistoricalRescue(s),urls=[];
  await preloadRescueAudio(s,{fetchFn:async url=>{urls.push(url);return {ok:false};}});
  assert.equal(urls.length,3);
  for(const [index,url] of urls.entries()){
   assert.equal(p.src,url);assert.equal(p.index,index);
   assert.ok(p.asset.path.startsWith('assets/history/ural178/'));
   const bytes=await readFile(new URL('../../public/'+p.asset.path,import.meta.url));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),p.asset.sha256);
   const line=p.asset.events[0];
   assert.ok(line.at+line.duration<p.duration);
   advanceHistoricalPresentation(p,.1,true,{media:{ready:true,elapsed:line.at+.1}});
   assert.equal(rescueLine(p).id,'ural178-'+index);
   assert.equal(/\p{Script=Han}/u.test(line.text),language==='zh');
   advanceHistoricalPresentation(p,.5,true,{media:{ready:true,elapsed:p.duration}});
   assert.equal(p.index,index);assert.ok(p.active);
   advanceHistoricalPresentation(p,.1,true,{media:{ended:true}});
  }
  assert.ok(!p.active);assert.equal(rescueLine(p),null);
 }
});
test('U6 178 skip before speech, during speech, retry and unavailable clocks',()=>{
 const make=()=>createHistoricalRescue(stopped('zh'));
 const p=make();
 assert.ok(!skipUralRescue(p,{elapsed:0}));assert.ok(finishAirportPresentation(p));
 const q=make(),media={ready:true,playing:true,elapsed:2};
 advanceHistoricalPresentation(q,.1,true,{media});
 assert.ok(skipUralRescue(q,media));assert.ok(skipUralRescue(q,media));
 assert.ok(!switchRescueLanguage(q,'en'));
 advanceHistoricalPresentation(q,.5,true,{media:{...media,elapsed:3}});
 assert.ok(q.active&&rescueLine(q));
 advanceHistoricalPresentation(q,.5,true,{media:{ended:true}});
 assert.ok(!q.active);assert.equal(q.index,0);
 const retry=make();assert.ok(!retry.finishing&&switchRescueLanguage(retry,'en'));
 for(const clock of [{bypass:true},{ready:false},media,{ready:true,elapsed:0}]){
  const r=make();
  for(let i=0;i<85;i++)advanceHistoricalPresentation(r,.5,true,{media:clock});
  assert.ok(!r.active);
 }
});

test('Moskva rescue replaces the field call across language changes and skip',async()=>{
 for(const language of ['zh','en']){
  const s=stopped(language);
  s.result.outcome='river-afloat';
  s.mission={layoutId:'uubw/2019-v3'};
  const urls=[];
  await preloadRescueAudio(s,{fetchFn:async url=>{urls.push(url);return {ok:false};}});
  for(const skip of [false,true]){
   const p=createHistoricalRescue(s),end=()=>advanceHistoricalPresentation(p,.1,true,{media:{ready:true,ended:true}});
   end();
   assert.equal(p.index,1);
   assert.ok(p.river&&urls.includes(p.src));
   const bytes=await readFile(new URL('../../public/'+p.asset.path,import.meta.url));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),p.asset.sha256);
   assert.match(p.asset.events[0].text,language==='zh'?/莫斯科河/:/Moskva River/);
   assert.ok(switchRescueLanguage(p,language==='zh'?'en':'zh'));
   const media={ready:true,playing:true,elapsed:2};
   advanceHistoricalPresentation(p,.1,true,{media});
   assert.equal(rescueLine(p).id,'ural178-river-1');
   if(skip)assert.ok(skipUralRescue(p,media));
   end();
   if(!skip){assert.equal(p.index,2);end();}
   assert.equal(p.active,false);
   assert.equal(advanceHistoricalPresentation(p,.1),false);
  }
 }
});

import sirens from '../src/failure/sirens.json' with {type:'json'};
test('shore vehicles are staggered, quieter and more distant than their passing road counterparts',()=>{
 const {land,water,runway}=sirens.stems;
 assert.equal(land.timeline[0][0],'police');
 assert.equal(runway.timeline[0][0],'fire');
 assert.equal(new Set(water.timeline.map(c=>c[2])).size,3);
 for(const [vehicle,,,end,left,right,level,,cutoff] of water.timeline){
  const road=land.timeline.find(c=>c[0]===vehicle);
  assert(road&&level<road[6]&&cutoff<road[8]);
  assert(Math.abs(right-left)<Math.abs(road[5]-road[4]));
  assert(end*24000<=water.frames);
 }
});
