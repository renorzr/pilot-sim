import test from'node:test';
import assert from'node:assert/strict';
import{phraseGapFrames}from'../src/audio/pcm-wave.js';
import{PhraseAudioCache,phrasePCM,joinPhrasePCM}from'../src/comms/phrase-audio.js';
import{radioPhrasePlan,RADIO_PHRASES}from'../src/comms/phrases.js';
import{CommsPlayback}from'../src/comms/playback.js';
import{radioClipDuration}from'../src/comms/radio.js';
import{FlightRecording}from'../src/replay/flight-recording.js';
import{createFlight}from'../src/flight.js';

function fixture(samples){const pcm=new Int16Array(samples),buffer=joinPhrasePCM([new Uint8Array(pcm.buffer)],0);return{buffer,record:{file:'fixture.wav',frames:samples.length,bytes:buffer.byteLength,sha256:'a'.repeat(64)}};}
const tick=()=>new Promise(r=>setImmediate(r));
test('assembly preserves actual PCM, inserts only the requested silence and rejects truncated/wrong-format data',()=>{
 const a=fixture([400,-1200,3200]),b=fixture([-20,60]);
 const joined=joinPhrasePCM([phrasePCM(a.buffer,a.record),phrasePCM(b.buffer,b.record)],10);
 const samples=new Int16Array(joined,44);assert.equal(samples.length,245);assert.deepEqual([...samples.slice(0,3)],[400,-1200,3200]);assert(samples.slice(3,243).every(n=>n===0));assert.deepEqual([...samples.slice(243)],[-20,60]);
 assert.throws(()=>phrasePCM(a.buffer.slice(0,-2),a.record));const bad=a.buffer.slice(0);new DataView(bad).setUint32(24,48000,true);assert.throws(()=>phrasePCM(bad,a.record));
});
test('shared chunks download once, assembled sources survive while active and evicted/disposed URLs are released',async()=>{
 const f=fixture([1000,-1000,2000,-2000]),revoked=[];let downloads=0,urls=0;
 const cache=new PhraseAudioCache({phrases:{a:f.record,b:f.record},maxJoined:1,fetcher:async()=>{downloads++;return{ok:true,arrayBuffer:async()=>f.buffer};},makeURL:()=>`blob:test-${++urls}`,revokeURL:url=>revoked.push(url)});
 const p={key:'one',parts:['a','b'],gapMs:90},q={key:'two',parts:['b','a'],gapMs:90};
 const url=await cache.prepare(p);assert.equal(downloads,2);assert.equal(await cache.prepare(p),url);cache.protect(url);await cache.prepare(q);assert.equal(downloads,2);assert.equal(cache.ready(p),url);assert(!revoked.includes(url));cache.protect(null);cache.dispose();assert(revoked.includes(url));assert.equal(cache.stats().pcmBytes,0);
});
test('missing/corrupt fragments never produce incomplete audio, and disposal during download creates no orphan URL',async()=>{
 let release,made=0;const f=fixture([1,2,3]),cache=new PhraseAudioCache({phrases:{a:f.record},fetcher:()=>new Promise(r=>release=r),makeURL:()=>{made++;return'blob:late';},revokeURL(){}}),pending=cache.prepare({key:'late',parts:['a'],gapMs:0});
 cache.dispose();release({ok:true,arrayBuffer:async()=>f.buffer});assert.equal(await pending,null);assert.equal(made,0);
 const broken=new PhraseAudioCache({phrases:{a:f.record},fetcher:async()=>({ok:false}),makeURL:()=>{throw Error('Must not create audio');}});assert.equal(await broken.prepare({key:'bad',parts:['a'],gapMs:90}),null);assert.equal(broken.stats().failures,1);broken.dispose();
});
test('every approved speaker and both languages retain airport-independent phrase identities without touching emergencies/history',()=>{
 for(const language of['zh','en'])for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:[null]){
  const lga=radioPhrasePlan('lga-preparation-0',language,actor),jfk=radioPhrasePlan('jfk-preparation-0',language,actor);assert(lga&&jfk);assert(lga.budget>=lga.duration);assert.equal(radioClipDuration('lga-preparation-0',language,actor),lga.budget+.2);
  if(lga.parts.length&&jfk.parts.length){const shared=lga.parts.filter(p=>jfk.parts.includes(p));assert(shared.length>=1);for(const id of shared)assert.equal(RADIO_PHRASES[id].actor,lga.actor);}
  assert.equal(radioPhrasePlan('dual-0',language,actor),null);assert.equal(radioPhrasePlan('us1549-mayday-0',language,actor),null);
 }
 assert.equal(radioPhrasePlan('lga-preparation-0','zh','unknown'),null);
});
class Media{constructor(){this.paused=true;this.ended=false;this.currentTime=0;this.duration=5;this.readyState=4;this.src='';this.volume=.7;}play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}removeAttribute(){this.src='';}get currentSrc(){return this.src;}load(){}}
test('assembled speech keeps one clock across view changes/pause; cold fallback does not swap mid-line; replay retains its actual source',async()=>{
 const old=globalThis.Audio;globalThis.Audio=Media;
 try{
  const p=new CommsPlayback();let ready=null;const protectedURLs=[];p.phrases={warm(){},ready:()=>ready,protect:url=>protectedURLs.push(url),stats:()=>({}),dispose(){}};
  p.effects={preset:'vhf',setDry(){},update(){},silence(){},level:()=>0,dispose(){}};
  const s={airportId:'lga',time:1,radio:{language:'zh',pilotVoice:'h',towerVoice:'e',pending:[],active:{id:1,clip:'lga-preparation-0',role:'pilot',started:1}}};
  p.update(s,true,false);await tick();const original=p.radio.src,firstPlan=radioPhrasePlan('lga-preparation-0','zh','h');assert(original.includes((firstPlan.fallback??firstPlan.source).file));assert.equal(s.radio.active.audioSource.kind,'whole');
  ready='blob:assembled';p.radio.currentTime=.8;p.update(s,true,false,1,{exterior:true});assert.equal(p.radio.src,original);assert.equal(p.radio.currentTime,.8);
  s.radio.active={id:2,clip:'lga-preparation-0',role:'pilot',started:2};s.time=2;p.update(s,true,false);assert.equal(p.radio.src,ready);assert.equal(s.radio.active.audioSource.kind,'phrases');await tick();p.radio.currentTime=.5;p.update(s,false,false);assert(p.radio.paused);p.update(s,true,false);assert.equal(p.radio.currentTime,.5);assert.equal(p.radio.src,ready);
  const plan=radioPhrasePlan('lga-preparation-0','zh','h');s.radio.active.audioSource={kind:'whole',language:'zh',actor:'h',...plan.source};s.replayAudio={segment:0,attempt:0,cycle:1};s.time=2.8;p.update(s,true,false,1,{replay:true});assert(p.radio.src.includes(plan.source.file));assert(Math.abs(p.radio.currentTime-.8)<1e-8);p.dispose();
 }finally{globalThis.Audio=old;}
});
test('in-memory recording captures a late audio selection while keeping clip/voice metadata',()=>{
 const s=createFlight(null,{levelId:'lga-takeoff',pilotVoice:'h',towerVoice:'e'}),recording=new FlightRecording();s.time=1;s.radio.active={id:1,clip:'lga-preparation-0',role:'pilot',started:1};recording.observe(s);s.time=1.1;s.radio.active.audioSource={kind:'whole',language:'zh',actor:'h',file:'assets/radio/example.mp3',sha256:'a'.repeat(64)};recording.observe(s);s.time=2;recording.observe(s);const sampled=recording.sample(0,1.5);assert.equal(sampled.radio.active.audioSource.file,'assets/radio/example.mp3');assert.equal(sampled.radio.pilotVoice,'h');
});

import {readRadio,spokenText,synthesisText} from '../../ops/lib/radio-pronunciation.mjs';
import basic from '../src/comms/phrase-catalogue.json' with {type:'json'};
import runway from '../src/comms/runway-catalogue.json' with {type:'json'};
import hk from '../src/comms/hongkong-radio.json' with {type:'json'};
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

test('YJ1115 Mandarin touchdown keeps the complete 接地 take between the callsign and 减速中',async()=>{
 const {flightPlan}=await import('../src/comms/flight-radio.js');
 const {flightIdentity}=await import('../src/missions/flight-identity.js');
 const flight=flightIdentity('pudong','xiaoshan');
 assert.equal(flight.number,'YJ1115');
 for(const actor of ['xiaoxiao','e','g','h','j']){
  const plan=flightPlan({flight,clip:'touchdown-0',role:'pilot',speakerVoice:actor},'zh');
  const parts=plan.parts.map(id=>RADIO_PHRASES[id]);
  assert.equal(plan.text,'云际一一一五，接地，减速中。');
  assert.deepEqual(parts.map(p=>p.text),['云际','一一','一五','接地，','减速中。']);
  assert.deepEqual(plan.seams,[-240,-360,2160,2160]);
  const pcm=parts.map(p=>{
   assert.equal(p.actor,actor);
   assert(plan.key.includes(p.sha256));
   const bytes=readFileSync(new URL('../../public/'+p.file,import.meta.url));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),p.sha256);
   return phrasePCM(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),p);
  });
  const wav=joinPhrasePCM(pcm,plan.seams);
  assert.equal(wav.byteLength,44+2*plan.frames);
  assert.equal(plan.duration,plan.frames/24000);
  if(actor==='xiaoxiao'){
   const cut=parts.at(-2);
   assert.equal(cut.source.clip,'touchdown-0');
   assert.equal(cut.source.start*24000,23520);
   assert.equal(cut.frames,9120);
   // Pin the auditioned join, including both syllables, pauses and the flight number.
   assert.equal(createHash('sha256').update(Buffer.from(wav)).digest('hex'),'0bcf1d2f5b626107b0fd83f96ca3b6464e1e9ce37d0c0cd0db979ffaf303589c');
  }
 }
});

test('YJ1106 tower keeps 保持 and the complete climb clearance after the callsign',async()=>{
 const {flightPlan}=await import('../src/comms/flight-radio.js');
 const {flightIdentity}=await import('../src/missions/flight-identity.js');
 const flight=flightIdentity('xiaoshan','daxing'),clip='airline-departure-climb-0';
 assert.equal(flight.number,'YJ1106');
 // Pin the auditioned samples, including the onset of 爬 after the second pause.
 const recordings={
  e:'d4b3d1447f39a5ef1897c4cce1ebd308a198f5fdd7906cba2f2d028d0c807ef1',
  g:'24eac700bd18f15b6a9251d97e0bc1428119617043d4de36ed57c8b4e688a38d',
  h:'739a9dba69b089591c0e170b36aaf0a968fd75906bb5d4a8066b1eb79d50b85c',
  j:'2088387a01cfd6d9b70845a961bfec01f25d3de6e2db48c84cc2897c329cf391',
  xiaoxiao:'88b63bcce3e712edbf18c4713b8acd61bd93f01b156af6ccfeecfe1391e6c514',
 };
 for(const [actor,expected] of Object.entries(recordings)){
  const plan=flightPlan({flight,clip,role:'tower',speakerVoice:actor},'zh');
  const parts=plan.parts.map(id=>RADIO_PHRASES[id]);
  assert.equal(plan.text,'云际一一零六，保持跑道方向，爬升至许可高度。');
  assert.deepEqual(parts.map(p=>p.text),['云际','一一','零六','保持跑道方向，','爬升至许可高度。']);
  assert.deepEqual(plan.seams,[-240,240,2160,2160]);
  const [heading,climb]=parts.slice(-2);
  assert.equal(heading.source.sha256,climb.source.sha256);
  assert.equal(heading.source.end,climb.source.start);
  const pcm=parts.map(p=>{
   assert.equal(p.actor,actor);
   assert.equal(p.role,'tower');
   assert(plan.key.includes(p.sha256));
   const data=readFileSync(new URL('../../public/'+p.file,import.meta.url));
   assert.equal(createHash('sha256').update(data).digest('hex'),p.sha256);
   return phrasePCM(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),p);
  });
  const wav=joinPhrasePCM(pcm,plan.seams);
  assert.equal(wav.byteLength,44+2*plan.frames);
  assert.equal(plan.duration,plan.frames/24000);
  assert.equal(createHash('sha256').update(Buffer.from(wav)).digest('hex'),expected,actor);
 }
});

test('Cloudline radio uses context-specific readings without respelling captions',()=>{
 for(const [kind,input,zh,en] of [
  ['flight','320','三两洞','TREE TOO ZE-RO'],
  ['flight','01759A','洞幺拐五九Alpha','ZE-RO WUN SEV-en FIFE NIN-er Alpha'],
  ['runway','07L','洞拐左','ZE-RO SEV-en LEFT'],
  ['runway','18C','幺八中','WUN AIT CENTER'],
  ['runway','36R','三六右','TREE SIX RIGHT'],
  ['taxiway','J12','Juliett幺两','Juliett WUN TOO'],
  ['identifier','ZX','Zulu X-ray','Zulu X-ray'],
  ['waypoint','EKIVI','EKIVI','EKIVI'],
  ['waypoint','P23','PEE两三','Papa TOO TREE'],
  ['waypoint','JN213','Juliett November两幺三','Juliett November TOO WUN TREE'],
  ['frequency','130.000','幺三洞','WUN TREE ZE-RO DAY-SEE-MAL ZE-RO'],
  ['frequency','121.500','幺两幺点五','WUN TOO WUN DAY-SEE-MAL FIFE'],
  ['frequency','122.750','幺两两点拐五','WUN TOO TOO DAY-SEE-MAL SEV-en FIFE'],
  ['channel','122.750','幺两两点拐五洞','WUN TOO TOO DAY-SEE-MAL SEV-en FIFE ZE-RO'],
  ['altitude',4500,'四千五百','FOW-er TOU-SAND FIFE HUN-dred'],
  ['altitude',2150,'两千一百五十','TOO WUN FIFE ZE-RO'],
  ['altitude',7000,'拐千','SEV-en TOU-SAND'],
  ['level','FL059','五千九百英尺','FIFE TOU-SAND NIN-er HUN-dred FEET'],
  ['level','FL120','高度层幺两洞','FLIGHT LEVEL WUN TOO ZE-RO'],
  ['metricLevel',10100,'幺洞幺','WUN ZE-RO TOU-SAND WUN HUN-dred METERS']
 ]){
  assert.equal(readRadio(kind,input,'zh'),zh);
  assert.equal(readRadio(kind,input,'en'),en);
 }
 assert.equal(spokenText('云际三二零，跑道零七左。','zh'),'云际三两洞，跑道洞拐左。');
 assert.equal(spokenText('Cloudline three two zero','en'),'Cloudline TREE TOO ZE-RO');
 assert.equal(synthesisText(spokenText('Cloudline three two zero','en')),'Cloudline tree too zero');
 assert.equal(spokenText('A320 ILS Cactus Qantas','en'),'A320 ILS Cactus Qantas');
 assert.equal(spokenText('跑道07L，滑行道J12，航路点P23。','zh'),'跑道洞拐左，滑行道Juliett幺两，航路点PEE两三。');
});
test('Cloudline releases keep complete callsigns and identical dry and fallback recipes',()=>{
 const hash=b=>createHash('sha256').update(b).digest('hex');
 const normalize=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 for(const bank of [basic,runway,hk]){
  const {fingerprint,...content}=bank;
  assert.equal(hash(JSON.stringify(content)),fingerprint);
  for(const [key,p]of Object.entries(bank.clips)){
   assert.doesNotMatch(p.text,/Skyline|TREE|ZE-RO|FIFE|NIN-er|[洞幺拐]/i);
   if(!/云际|Cloudline/.test(p.text))continue;
   const parts=p.parts.map(id=>bank.phrases[id]);
   assert.equal(p.spokenText,spokenText(p.text,p.language),key);
   assert.equal(normalize(parts.map(q=>q.spokenText??q.text).join('')),normalize(p.spokenText),key);
   assert.equal(parts.filter(q=>/云际三两洞|Cloudline TREE TOO ZE-RO/.test(q.spokenText)).length,1,key);
   assert.equal(p.fallback.recipe,hash(JSON.stringify([parts.map(q=>q.sha256),p.gapMs])));
   assert.equal(p.source.sha256,p.fallback.sha256);
   assert(p.budget>=p.duration&&p.budget>=p.fallback.duration);
  }
 }
 // Compare the runtime join with the approved PCM output without publishing sample copies.
 for(const [language,actor,id,wavHash]of [
  ['en','aria','takeoff-0','ffce827f297134ece1790660c9a46cb09b7b666ef1cad8fcd3d8b50337e810e6'],
  ['zh','e','takeoff-1','978a82514a58bbd11a19f570758335568020258b3ced99cbc1446ee98b563b10']
 ]){
  const plan=radioPhrasePlan(id,language,actor);
  const parts=plan.parts.map(k=>{
   const p=RADIO_PHRASES[k],b=readFileSync(new URL('../../public/'+p.file,import.meta.url));
   return phrasePCM(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),p);
  });
  const wav=joinPhrasePCM(parts,plan.gapMs);
  assert.equal(wav.byteLength-44,Math.round(plan.duration*24000)*2);
  assert.equal(hash(Buffer.from(wav)),wavHash);
  const fallback=readFileSync(new URL('../../public/'+plan.fallback.file,import.meta.url));
  assert.equal(hash(fallback),plan.fallback.sha256);
 }
});

test('default and alternate end profiles queue matching bilingual approach captions, recordings and prefetch',async()=>{
 const {AIRPORTS,runwayOptions}=await import('../src/airports/registry.js');
 const {queueRadio}=await import('../src/comms/radio.js');
 const {radioPhrasePrefetch}=await import('../src/comms/phrases.js');
 const {radioLineText}=await import('../src/i18n/index.js');
 const {AIRPORT_RADIO}=await import('../src/comms/radio-packs.js');
 const {scripts}=await import('../src/comms/runway-radio.js');
 for(const base of AIRPORTS)for(const {id} of runwayOptions(base))for(const lang of ['zh','en']){
  const s=createFlight(null,{levelId:base.id+'-landing',runwayId:id});
  s.radio.language=lang;
  const warm=new Set(radioPhrasePrefetch(s).map(p=>p.key));
  const label=id.replace(/^(\d)([LRC]?)$/,'0$1$2');
  const pack=id===base.runway.id&&AIRPORT_RADIO[base.id]||scripts[label];
  assert(queueRadio(s,'approach'),s.airportId);
  const lines=s.radio.pending.filter(l=>l.event==='approach');
  assert.equal(lines.length,pack[lang].approach.length);
  lines.forEach((line,i)=>{
   const plan=radioPhrasePlan(line.clip,lang,line.speakerVoice);
   assert(plan&&warm.has(plan.key),line.clip);
   assert.equal(radioLineText(line,lang),pack[lang].approach[i][1],line.clip);
  });
 }
});

test('signed frame seams blend samples, preserve silence and reject overlapping fades',()=>{
 const a=new Uint8Array(new Int16Array([100,200,300,400]).buffer);
 const b=new Uint8Array(new Int16Array([500,600,700,800]).buffer);
 const samples=new Int16Array(joinPhrasePCM([a,b,a],[-3,2]),44);
 assert.deepEqual([...samples],[100,200,450,700,800,0,0,100,200,300,400]);
 for(const seams of [[],[-5,2],[-3,-2],[1.5,0]])assert.throws(()=>joinPhrasePCM([a,b,a],seams));
});

test('slow flight downloads are bounded and pending requests share the one reload',async t=>{
 const timeouts=[],options=[];
 t.mock.method(AbortSignal,'timeout',ms=>{
  assert(ms>0&&ms<4000);
  const control=new AbortController();timeouts.push(control);return control.signal;
 });
 const f=fixture([1,2,3]);
 const cache=new PhraseAudioCache({phrases:{a:f.record},fetcher:(_,o)=>{
  options.push(o);
  return new Promise((_,reject)=>o.signal.addEventListener('abort',()=>reject(o.signal.reason)));
 }});
 const plan={flight:true,key:'slow',parts:['a'],seams:[]};
 const first=cache.prepare(plan),second=cache.prepare({...plan,key:'also-slow'});
 assert.equal(options.length,1);
 timeouts[0].abort();await tick();
 assert.equal(options[1].cache,'reload');
 timeouts[1].abort();
 assert.equal(await first,null);assert.equal(await second,null);
 assert.equal(options.length,2);
 assert.match(cache.stats().lastError,/fixture.wav failed after 2 attempts/);
 cache.dispose();
});

test('training PCM uses the group and phrase gaps in order without changing any sample',()=>{
 const parts=[11,22,33,44].map(v=>new Uint8Array(Int16Array.of(v).buffer));
 const joinTraining=gaps=>joinPhrasePCM(parts,phraseGapFrames(gaps,parts.length));
 const samples=new Int16Array(joinTraining([12,12,90]),44);
 assert.equal(samples.length,4+24*(12+12+90));
 assert.equal(samples[0],11);
 assert.equal(samples[1+24*12],22);
 assert.equal(samples[2+24*24],33);
 assert.equal(samples.at(-1),44);
 assert.equal(samples.filter(v=>v!==0).length,4);
 assert.throws(()=>joinTraining([12,12]),/Invalid phrase gaps/);
 assert.throws(()=>joinTraining([12,-1,90]),/Invalid phrase gaps/);
});
