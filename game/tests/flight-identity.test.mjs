import test from 'node:test';
import assert from 'node:assert/strict';
import {AIRLINE_ROUTES} from '../src/missions/catalog.js';
import {flightIdentity} from '../src/missions/flight-identity.js';
import {normalizeProgress,missionRecord} from '../src/missions/progress.js';
import {createFlight} from '../src/flight.js';
import {holdRadioForPlayback,queueRadio,repeatRadio,updateRadio,setRadioLanguage} from '../src/comms/radio.js';
import {wakeFor,slot,flightScripts,callsign,digitText,slotParts} from '../src/comms/flight-script.js';
import {readRadio} from '../../ops/lib/radio-pronunciation.mjs';
import {flightPlan} from '../src/comms/flight-radio.js';
import {RADIO_PHRASES} from '../src/comms/phrases.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {banks} from '../src/comms/runway-radio.js';
import base from '../src/comms/phrase-catalogue.json' with {type:'json'};

test('fixed allocations cover 55 regional pairs independently of display order',()=>{
 const ids=new Set();
 for(const route of [...AIRLINE_ROUTES].reverse()){
  const {origin,destination,flight}=route;
  const pair=[origin,destination],us=pair.filter(id=>['jfk','lga','lax'].includes(id)).length;
  const region=us===2?'41':us?'31':pair.some(id=>['changi','kansai'].includes(id))?'21':pair.includes('hongkong')?'12':'11';
  assert.equal(flightIdentity(origin,destination),flight);
  assert.match(flight.digits,/^\d{4}$/);
  assert.equal(flight.digits.slice(0,2),region);
  assert.equal(flight.number,'YJ'+flight.digits);
  assert.equal(flight.planId,'YJI'+flight.digits);
  const n=Number(flight.digits);
  assert.equal(Number(flightIdentity(destination,origin).digits),n%2?n+1:n-1);
  ids.add(n);
 }
 assert.equal(ids.size,110);
 assert.equal(flightIdentity('daxing','hongqiao').number,'YJ1101');
 assert.equal(flightIdentity('hongqiao','daxing').number,'YJ1102');
 const route=AIRLINE_ROUTES.find(r=>r.id==='pkx-sha');
 const progress=normalizeProgress({levels:{'pkx-sha':{revision:route.revision,bestScore:86}},aircraftRecords:{'pkx-sha:a319':{revision:route.revision,bestScore:89}}});
 assert.equal(missionRecord(progress,route).bestScore,86);
 assert.equal(missionRecord(progress,route,'a319').bestScore,89);
});

const flight=model=>createFlight(null,{levelId:'pkx-sha',randomEvents:false,aircraft:{model},pilotVoice:'xiaoxiao',towerVoice:'g'});
test('first contacts, frequency changes, same tower go-around, alternate and replay',()=>{
 for(const id of ['a319','a320','a321','a321-211','737-300'])assert.equal(wakeFor(id),null);
 const s=flight('a330-342'),r=s.radio;
 updateRadio(s);
 assert.match(r.active.text,/云际一一零一重型/);
 setRadioLanguage(s,'en');
 assert.match(r.active.text,/CLOUDLINE one one zero one HEAVY/);
 const recording=new FlightRecording();
 recording.observe(s);s.time+=.3;recording.observe(s);
 const recorded=recording.sample(0,.2);
 assert.equal(recorded.airline.flight.number,'YJ1101');
 assert.equal(recorded.radio.active.audioSource.version,r.active.audioSource.version);
 function next(){
  s.time=r.active.until+.01;updateRadio(s);s.time+=.6;updateRadio(s);
  return r.active;
 }
 assert.doesNotMatch(next().text,/HEAVY/);
 for(const [event,suffix] of [['taxi',false],['lineup',true],['takeoff',false],['departure-climb',true],['cruise-climb',true],['arrival-brief',true],['final',true],['goaround',false],['final',false],['route-mayday',false],['route-pan',false]]){
  if(event==='arrival-brief')s.airportId='hongqiao';
  while(r.active)next();
  assert(repeatRadio(s,event,{priority:0}));
  updateRadio(s);
  while(r.active?.role==='tower')next();
  assert.equal(r.active?.suffix==='heavy',suffix,event);
  assert.match(r.active.text,/CLOUDLINE one one zero one/);
  assert.equal((r.active.text.match(/HEAVY/g)||[]).length,Number(suffix));
 }
 s.airportId='pudong';s.airline.destination='pudong';
 repeatRadio(s,'arrival-brief',{priority:2});s.time+=2;updateRadio(s);
 assert.match(r.active.text,/one one zero one HEAVY/);
});
test('preemption before playback, super and training isolation',()=>{
 const s=flight('a380');setRadioLanguage(s,'en');
 queueRadio(s,'route-mayday',true);s.time=3;updateRadio(s);
 assert.match(s.radio.active.text,/MAYDAY.*CLOUDLINE one one zero one SUPER/);
 const practice=createFlight(null,{levelId:'daxing-takeoff'});updateRadio(practice);
 assert.match(practice.radio.active.text,/云际三二零/);
 assert.equal(practice.radio.active.flight,undefined);
});
for(const language of ['en','zh'])test(language+' flight audio slots, timing and cast',()=>{
 const plans=[base,...banks].flatMap(b=>Object.entries(b.clips)).filter(([,c])=>c.language===language&&slot.test(c.text));
 for(const [key,c] of plans){
  const clip=key.split(':').at(-1);
  check(clip,c.role,c.actor);
 }
 for(const [clip,[role]] of Object.entries(flightScripts(language)))for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:[role==='pilot'?'guy':'aria'])check(clip,role,actor);
 for(const {flight} of AIRLINE_ROUTES)for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:['guy','aria']){
  if(actor!=='aria')for(const suffix of [null,'heavy','super'])check('ground-preparation-0','pilot',actor,flight,suffix);
  if(actor!=='aria')check('ground-taxi-1','pilot',actor,flight);
  if(actor!=='guy')check('ground-taxi-0','tower',actor,flight);
 }
 function check(clip,role,speakerVoice,flight=AIRLINE_ROUTES[0].flight,suffix=null){
  const p=flightPlan({clip,role,speakerVoice,flight,suffix},language);
  assert(!slot.test(p.text),clip);
  let frames=0;
  for(const id of p.parts){
   const part=RADIO_PHRASES[id];
   assert.equal(part.actor,speakerVoice,clip);assert.equal(part.role,role,clip);
   assert(!slot.test(part.text),clip);frames+=part.frames;
  }
  const takes=p.parts.map(id=>RADIO_PHRASES[id]),i=takes.findIndex(t=>['云际','CLOUDLINE'].includes(t.text));
  assert(i>=0,clip);
  assert(p.text.includes(callsign(flight.digits,language)));
  assert.equal(p.seams.length,p.parts.length-1);
  assert.equal(p.seams[i],-240);assert.equal(p.seams[i+1],language==='zh'?(flight.digits[2]==='1'?-360:240):-144);
  for(const [j,digits] of [[1,flight.digits.slice(0,2)],[2,flight.digits.slice(2)]]){
   const take=takes[i+j];
   assert.equal(take.text,digitText(digits,language));
   assert.equal(take.spokenText,readRadio('flight',digits,language));
   assert.equal(take.intonation,j===2&&i+j===takes.length-1?'end':'continue',clip);
  }
  if(suffix)assert.equal(p.seams[i+2],0);
  assert.equal(p.frames,frames+p.seams.reduce((a,b)=>a+b,0));
  assert.equal(p.duration,p.frames/24000);
  assert(p.key.includes(p.seams.join(',')));
 }
});

import {flightMix} from '../src/failure/flight-mix.js';
import assets from '../src/failure/voice-assets.json' with {type:'json'};
import {saveCheckpoint,restoreCheckpoint} from '../src/flight.js';

test('retry preserves previously contacted units and the flight and restores the active transmission',()=>{
 const s=flight('a330-342');setRadioLanguage(s,'en');updateRadio(s);
 const line=s.radio.active;
 assert(!s.radio.contacts[line.unit]);
 s.time=.1;
 holdRadioForPlayback(s,{...line,elapsed:.1,language:'en'},.02,100);
 saveCheckpoint(s,'gate');
 const retry=restoreCheckpoint(s);
 assert.equal(retry.airline.flight.number,'YJ1101');
 assert.equal(retry.radio.active.text,s.radio.active.text);
 assert(retry.radio.contacts['daxing:ground']);
 assert.notEqual(retry.radio.contacts,s.radio.contacts);
});

test('accident montage uses the flight number for the tower and the police confirmation',()=>{
 for(const language of ['zh','en']){
  const voice=language==='zh'?'xiaoxiao':'aria';
  const original=assets.mixes[language]['land.generic.'+voice+'.a.long'];
  const mix=flightMix(original,flightIdentity('hongqiao','daxing'),language);
  for(const event of [mix.events[0],mix.events.at(-1)])assert.match(event.text,/一一零二|one one zero two/);
  assert(mix.events[1].at>mix.events[0].at+mix.events[0].duration);
  assert.equal(flightMix(original,null,language),original);
 }
});

import {readFile} from 'node:fs/promises';
import {PhraseAudioCache,phrasePCM} from '../src/comms/phrase-audio.js';
import {CommsPlayback} from '../src/comms/playback.js';

test('cold bilingual flight playback assembles measured PCM, retries a failed part and keeps replay offset',async()=>{
 const old=globalThis.Audio;
 globalThis.Audio=class{
  constructor(){this.paused=true;this.currentTime=0;this.src='';this.readyState=4;}
  pause(){this.paused=true;}
  play(){this.paused=false;return Promise.resolve();}
  load(){}
  removeAttribute(){this.src='';}
 };
 try{
  for(const language of ['zh','en']){
   const s=flight('a330-342');setRadioLanguage(s,language);updateRadio(s);
   const player=new CommsPlayback(),line=s.radio.active,plan=flightPlan(line,language);
   let failed=false,blob;const requests=[];
   const records=new Map(plan.parts.map(id=>[RADIO_PHRASES[id].file,RADIO_PHRASES[id]]));
   player.phrases=new PhraseAudioCache({makeURL:b=>{blob=b;return 'blob:flight';},revokeURL(){},fetcher:async (url,options)=>{
    requests.push({url,options});
    if(!failed){failed=true;return {ok:false};}
    const file=url.slice(1).split('?')[0],take=records.get(file);
    if(!take)return {ok:false};
    const hash=take.sha256;
    const data=await readFile(new URL('../../public/'+file,import.meta.url)).catch(()=>readFile(new URL('../../authoring/cloudline/'+hash.slice(0,2)+'/'+hash+'.wav',import.meta.url)));
    return new Response(data);
   }});
   player.warmKey=[language,s.radio.pilotVoice,s.radio.towerVoice,s.airportId,true].join(':');
   s.radio.pending=[];
   player.update(s,true,false);assert.equal(player.radio.src,'');
   assert.equal(await player.phrases.prepare(plan),'blob:flight');
   assert.equal(player.radio.src,'blob:flight');
   assert.equal(blob.size,44+Math.round(line.duration*24000)*2);
   assert.equal(player.phrases.stats().downloads,plan.parts.length+1);
   const attempts=requests.filter(r=>r.url===requests[0].url);
   assert.equal(attempts.length,2);assert.equal(attempts[1].options.cache,'reload');
   assert(requests.every(r=>r.url.includes('.wav?')));
   assert.equal(await player.phrases.prepare(plan),'blob:flight');
   assert.equal(requests.length,plan.parts.length+1);
   s.time+=.4;s.replayAudio={segment:0,attempt:0};
   player.update(s,true,false,1,{replay:true});
   assert.equal(player.radio.currentTime,.4);
   assert.equal(player.radio.src,'blob:flight');
   player.dispose();
  }
 }finally{globalThis.Audio=old;}
});

test('an urgent preemption while a crew take is loading does not consume the suffix',()=>{
 const s=flight('a380');updateRadio(s);
 assert.equal(s.radio.active.suffix,'super');
 queueRadio(s,'route-mayday',true);s.time=3;updateRadio(s);
 assert.match(s.radio.active.text,/云际一一零一超级重型/);
});

test('descent before the airport switch and arrival after it share one approach contact',()=>{
 const s=flight('a330-342'),r=s.radio;
 const destination=s.airline.destination;
 r.pending=[];r.towerVoices[destination]='h';
 queueRadio(s,'arrival-brief');updateRadio(s);
 assert.equal(r.active.unit,'hongqiao:approach');
 assert.equal(r.active.suffix,'heavy');
 assert.equal(r.pending[0].speakerVoice,'h');
 s.airportId=destination;queueRadio(s,'destination-established');
 for(let i=0;i<3;i++){
  s.time=r.active.until+.01;updateRadio(s);s.time+=.6;updateRadio(s);
 }
 assert.equal(r.active.role,'pilot');
 assert.equal(r.active.unit,'hongqiao:approach');
 assert(!r.active.suffix);
});

import {airlineLiveries,AIRLINE_AIRCRAFT} from '../src/missions/aircraft-selection.js';
import {runwayOptions} from '../src/airports/registry.js';
import {radioLineText} from '../src/i18n/index.js';

test('paint, aircraft and selected runway do not own the published flight identity',()=>{
 const runways={daxing:runwayOptions('daxing').at(-1).id,hongqiao:runwayOptions('hongqiao').at(-1).id};
 for(const {model} of AIRLINE_AIRCRAFT)for(const {id:livery} of airlineLiveries(model)){
  const s=createFlight(null,{levelId:'pkx-sha',aircraft:{model,livery},runways,randomEvents:false});
  assert.equal(s.aircraft.livery,livery);
  if(model==='b747-400')assert.equal(wakeFor(model),'heavy');
  assert.equal(s.airline.flight.number,'YJ1101');
  assert.equal(s.airline.flight.planId,'YJI1101');
  updateRadio(s);
  assert.equal(s.radio.active.unit,'daxing:ground');
  assert.equal(s.radio.active.suffix,wakeFor(model));
 }
});

test('standalone training preserves both recorded callsign captions',()=>{
 const s=createFlight(null,{levelId:'daxing-takeoff'});
 updateRadio(s);
 assert.match(radioLineText(s.radio.active,'zh'),/云际三二零/);
 setRadioLanguage(s,'en');
 assert.match(radioLineText(s.radio.active,'en'),/Cloudline three two zero/i);
 assert(!s.radio.active.flight);
});

import {failureStatus} from '../src/failure/presentation.js';
test('all dispatch confirmations retain field voices, digit order and caption boundaries',()=>{
 for(const language of ['zh','en'])for(const {flight} of AIRLINE_ROUTES){
  const voice=language==='zh'?'g':'aria',key='land.generic.'+voice+'.a.long';
  const asset=flightMix(assets.mixes[language][key],flight,language),event=asset.events.at(-1);
  const {parts,seams}=event.recipe,takes=parts.map(id=>RADIO_PHRASES[id]);
  assert.equal(parts.length,5);
  assert(takes.every(t=>t.actor==='field-'+language&&t.role==='police'));
  assert.equal(takes[2].spokenText,readRadio('flight',flight.digits.slice(0,2),language));
  assert.equal(takes[3].spokenText,readRadio('flight',flight.digits.slice(2),language));
  assert(event.text.includes(callsign(flight.digits,language)));
  assert.equal(event.duration,(takes.reduce((n,t)=>n+t.frames,0)+seams.reduce((a,b)=>a+b,0))/24000);
  const end=event.at+event.duration;
  assert.equal(asset.duration,end+.65);
  assert.equal(failureStatus({key,asset,elapsed:end-.001}).line.text,event.text);
  assert.equal(failureStatus({key,asset,elapsed:end}).line,null);
 }
});

test('a second WAV failure skips promptly, reports the part and leaves first contact available',async t=>{
 const old=globalThis.Audio;
 globalThis.Audio=class{
  constructor(){this.paused=true;this.currentTime=0;this.src='';this.readyState=0;}
  pause(){}
  removeAttribute(){this.src='';}
 };
 t.after(()=>{globalThis.Audio=old;});
 const s=flight('a380'),r=s.radio;
 updateRadio(s);
 const line=r.active,plan=flightPlan(line,r.language),bad=RADIO_PHRASES[plan.parts[1]].file;
 const player=new CommsPlayback(),requests=[],errors=[];
 const records=new Map(plan.parts.map(id=>[RADIO_PHRASES[id].file,RADIO_PHRASES[id]]));
 t.mock.method(console,'error',()=>{});
 player.onFlightError=message=>errors.push(message);
 player.phrases=new PhraseAudioCache({fetcher:async(url,options)=>{
  requests.push({url,options});
  if(url.includes(bad))return new Response('corrupt');
  const file=url.slice(1).split('?')[0],take=records.get(file);
  const h=take.sha256;
  return new Response(await readFile(new URL('../../public/'+file,import.meta.url)).catch(()=>
   readFile(new URL('../../authoring/cloudline/'+h.slice(0,2)+'/'+h+'.wav',import.meta.url))));
 }});
 r.pending=[];
 const recording=new FlightRecording();recording.observe(s);
 player.update(s,true,false);
 assert.equal(await player.phrases.prepare(plan),null);
 const media=player.radioPlaybackState();
 assert(media.failed);assert.equal(player.radio.src,'');
 assert.equal(errors.length,1);assert(errors[0].includes(bad));assert.match(errors[0],/2 attempts/);
 assert(requests.every(r=>r.url.includes('.wav?')));
 const failed=requests.filter(r=>r.url.includes(bad));
 assert.equal(failed.length,2);assert.equal(failed[1].options.cache,'reload');
 s.time+=.12;
 holdRadioForPlayback(s,{...media,bypass:true},.02,200);updateRadio(s);
 assert(!r.active&&!r.contacts[line.unit]);
 recording.observe(s);assert.equal(recording.sample(0,.05).radio.active,null);
 assert(repeatRadio(s,'taxi',{priority:0}));
 s.time+=.6;updateRadio(s);assert(r.active);
 s.time=r.active.until+.01;updateRadio(s);s.time+=.6;updateRadio(s);
 assert.equal(r.active.suffix,'super');
 player.dispose();
});

test('late start is silent before onset on replay and a language change selects a new timed recipe',()=>{
 const s=flight('a330-342'),r=s.radio,rec=new FlightRecording();
 updateRadio(s);rec.observe(s);
 const line=r.active,original=line.audioSource.version;
 s.time=.7;holdRadioForPlayback(s,{...line,language:r.language,elapsed:.1},.02,700);rec.observe(s);
 assert.equal(rec.sample(0,.4).radio.active,null);
 assert.equal(rec.sample(0,.65).radio.active.audioSource.onset,.6);
 setRadioLanguage(s,'en');assert.notEqual(line.audioSource.version,original);
 assert.equal(line.until,s.time+flightPlan(line,'en').frames/24000);
 assert.equal(line.audioSource.onset,undefined);
});

test('an old recording cannot download or play a different recipe on the new clock',t=>{
 const old=globalThis.Audio;
 globalThis.Audio=class{
  constructor(){this.paused=true;this.currentTime=0;this.src='';this.readyState=0;}
  pause(){}
  removeAttribute(){this.src='';}
 };
 t.after(()=>{globalThis.Audio=old;});
 const s=flight('a330-342'),player=new CommsPlayback();
 updateRadio(s);s.radio.pending=[];
 s.radio.active.audioSource.version='previous-version';
 const errors=[];
 t.mock.method(console,'error',()=>{});
 player.onFlightError=message=>errors.push(message);
 player.phrases=new PhraseAudioCache({fetcher:()=>{throw Error('unexpected request');}});
 player.update(s,true,false,1,{replay:true});
 assert.equal(player.phrases.downloads,0);
 assert.equal(player.radio.src,'');
 assert.equal(errors.length,1);assert.match(errors[0],/Incompatible/);
 assert.equal(player.replayTime(),undefined);
 player.dispose();
});

import {LEVELS,OPTIONAL_CHALLENGES,HISTORICAL_MISSIONS} from '../src/missions/catalog.js';
import {trainingIdentity} from '../src/missions/flight-identity.js';
import {flightReport} from '../src/missions/flight-report.js';
import {readLogbook,logStart,logResult,recentFlight} from '../src/missions/logbook.js';
import {advanceFlight} from '../src/flight.js';
import {trainingCall} from '../src/comms/training-call.js';
import trainingBank from '../src/comms/training-voices.json' with {type:'json'};
import {createHash} from 'node:crypto';

const lessons=[
 'taxi','takeoff','handling','energy','basic-landing','goaround',
 'autopilot','ils-approach','circuit','night-landing','crosswind','low-visibility',
 'rejected-takeoff','athr-failure','flap-jam','windshear','engine-out','dual-glide'
];
test('training allocations survive reordering, restart, practice, replay and separate logbook sessions',()=>{
 assert.deepEqual(LEVELS.map(l=>l.id),lessons);
 const numbers=new Set(AIRLINE_ROUTES.map(l=>l.flight.number));
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 for(const level of [...LEVELS].reverse().concat(OPTIONAL_CHALLENGES)){
  const {id,optionalFor,flight}=level;
  const i=lessons.indexOf(optionalFor??id);
  const number='YJ9'+(1+Math.floor(i/6))+'0'+(1+i%6);
  assert.equal(flight,trainingIdentity(optionalFor??id));
  assert.equal(flight.number,number,id);
  assert.equal(numbers.has(number),!!optionalFor);
  numbers.add(number);
  for(const language of ['zh','en']){
   const s=createFlight(null,{levelId:id});
   assert(!s.airline);
   assert.equal(s.trainingFlight.number,number);
   setRadioLanguage(s,language);advanceFlight(s,{},.02);
   const line=s.radio.active;
   assert.equal(line.flight.number,number);
   assert(!line.initialContact&&!line.suffix&&!line.unit);
   assert(radioLineText(line,language).includes(callsign(number.slice(2),language)),id);
   const recording=new FlightRecording();
   recording.observe(s);s.time+=.1;recording.observe(s);
   const frame=recording.sample(0,.08);
   assert.equal(frame.trainingFlight.number,number);
   assert.equal(frame.radio.active.text,line.text);
   assert.equal(frame.radio.active.audioSource.version,flightPlan(line,language).key);
   assert.equal(frame.radio.active.flight.number,number);
   saveCheckpoint(s,'radio');
   const retry=restoreCheckpoint(s);
   assert(retry.mission.practice);
   assert.equal(retry.trainingFlight.number,number);
   assert.equal(retry.radio.active.flight.number,number);
   const attempt=language==='zh'?s:retry;
   const book=logStart(storage,readLogbook(storage),attempt);
   attempt.result={success:true,levelCleared:true,score:92};
   assert.equal(flightReport(attempt).number,number);
   logResult(storage,book,attempt);
   const saved=readLogbook(storage);
   assert.equal(saved.entries[0].number,number);
   assert.equal(recentFlight(saved).number,number);
   assert.equal(saved.completed.filter(r=>r.id===id&&r.number===number).length,1);
  }
 }
 assert.equal(readLogbook(storage).completed.length,19);
 for(const level of HISTORICAL_MISSIONS)assert(!level.flight?.training);
});

test('training calls retain exact two-digit readings, speaker, role, sentence position and PCM timing',async()=>{
 const verified=new Set();
 for(const [id,p] of Object.entries(trainingBank.phrases)){
  const b=await readFile(new URL('../../public/'+p.file,import.meta.url)).catch(()=>readFile(new URL('../../authoring/cloudline/'+p.sha256.slice(0,2)+'/'+p.sha256+'.wav',import.meta.url)));
  assert.equal(b.length,p.bytes);
  assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256);
  const pcm=phrasePCM(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),p);
  const wave=new Int16Array(pcm.buffer,pcm.byteOffset,p.frames);
  assert.equal(wave[0],0);assert.equal(wave.at(-1),0);
  assert(wave.some(v=>Math.abs(v)>2000)&&wave.every(v=>Math.abs(v)<32767),id);
 }
 for(const {flight} of LEVELS)for(const language of ['zh','en']){
  const cn=language==='zh';
  function check(clip,role,speakerVoice,template){
   const plan=flightPlan({clip,event:clip.split('-')[0],role,speakerVoice,flight},language);
   const tone=slotParts(template)[1]?'continue':'end';
   const call=trainingCall(flight,speakerVoice,role,tone);
   const pos=plan.parts.indexOf(call[0]);
   assert(pos>=0,clip);
   assert.deepEqual(plan.parts.slice(pos,pos+3),call);
   assert.equal(plan.text,template.replace(slot,callsign(flight.digits,language)));
   const [name,first,last]=call.map(k=>RADIO_PHRASES[k]);
   assert.equal(name.text,cn?'云际，':'Cloudline,');
   for(const [part,digits] of [[first,flight.digits.slice(0,2)],[last,flight.digits.slice(2)]]){
    assert.equal(part.spokenText.slice(0,-1),readRadio('flight',digits,language));
   }
   assert.equal(first.intonation,'continue');
   assert.equal(last.intonation,tone);
   assert.equal(pos+3===plan.parts.length,tone==='end');
   let frames=0;
   for(const key of plan.parts){
    const part=RADIO_PHRASES[key];
    assert.equal(part.actor,speakerVoice,clip);
    assert.equal(part.role,role,clip);
    assert.equal(part.language,language);
    assert(!slot.test(part.text));
    verified.add(key);frames+=part.frames;
   }
   const gapFrames=plan.gapMs.reduce((n,ms)=>n+ms*24,0);
   assert.deepEqual(plan.seams,plan.gapMs.map(ms=>ms*24));
   assert.equal(plan.duration,(frames+gapFrames)/24000);
   assert(plan.key.endsWith('@'+plan.gapMs.join(',')));
  }
  for(const [key,p] of Object.entries(base.clips)){
   if(p.language===language&&['ground','training','daxing','changi'].includes(p.group)&&slot.test(p.text))
    check(key.split(':').at(-1),p.role,p.actor,p.text);
  }
  for(const [clip,[role,text]] of Object.entries(flightScripts(language))){
   if(/^(route-|hongkong-)/.test(clip))continue;
   for(const actor of cn?['e','g','h','j','xiaoxiao']:[role==='pilot'?'guy':'aria'])check(clip,role,actor,text);
  }
  const opening=(await import('../src/comms/training-exercise.json',{with:{type:'json'}})).default[language];
  opening.forEach(([role,text],i)=>{
   for(const actor of cn?['e','g','h','j','xiaoxiao']:[i?'guy':'aria'])check('exercise-'+i,role,actor,text);
  });
  const original=assets.mixes[language]['land.generic.'+(cn?'e':'aria')+'.a.long'];
  const mix=flightMix(original,flight,language);
  for(const event of [mix.events[0],mix.events.at(-1)]){
   assert(event.text.includes(callsign(flight.digits,language)));
   assert(!event.sourcePath);
   for(const track of event.tracks){
    const id=Object.keys(trainingBank.phrases).find(k=>trainingBank.phrases[k].file===track.path);
    assert(id);verified.add(id);
   }
  }
 }
 for(const id of Object.keys(trainingBank.phrases))assert(verified.has(id),id);
});

test('a training emergency can switch language without changing the recorded take or a legacy replay',()=>{
 const s=createFlight(null,{levelId:'engine-out',pilotVoice:'j',towerVoice:'e'});
 queueRadio(s,'engine',true);
 s.time=s.radio.readyAt;updateRadio(s);
 const recording=new FlightRecording();
 recording.observe(s);
 const first=s.radio.active.audioSource.version;
 assert.match(s.radio.active.text,/^MAYDAY, MAYDAY, MAYDAY\. 塔台，云际九三零五/);
 s.time+=.25;setRadioLanguage(s,'en');recording.observe(s);
 assert.match(s.radio.active.text,/^MAYDAY, MAYDAY, MAYDAY\. Tower, CLOUDLINE nine three zero five/);
 assert.notEqual(s.radio.active.audioSource.version,first);
 assert.equal(s.radio.active.until,s.time+flightPlan(s.radio.active,'en').duration);
 const earlier=recording.sample(0,s.time-.1);
 assert.equal(earlier.radio.active.audioSource.version,first);
 assert.equal(earlier.radio.language,'zh');

 const legacy=createFlight(null,{levelId:'takeoff'});
 delete legacy.trainingFlight;
 queueRadio(legacy,'takeoff');updateRadio(legacy);
 const old=new FlightRecording();old.observe(legacy);
 const frame=old.sample(0,0);
 assert(!frame.trainingFlight&&!frame.radio.active.flight);
 assert.match(frame.radio.active.text,/云际三二零/);
});
