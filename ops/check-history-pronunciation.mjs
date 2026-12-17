// Targeted radio fixtures, separate from end-to-end flights.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readRadio,synthesisText} from './lib/radio-pronunciation.mjs';
import {createFlight} from '../game/src/flight.js';
import {FlightRecording} from '../game/src/replay/flight-recording.js';
import {radioClipDuration,clipUrl,setRadioLanguage,updateRadio} from '../game/src/comms/radio.js';
import {radioLineText} from '../game/src/i18n/index.js';
import {queueHistoricalOpening} from '../game/src/history/media.js';
import {queueHistorical} from '../game/src/history/comms.js';
import {queueQf32} from '../game/src/history/qf32/media.js';
import {queueSichuan} from '../game/src/history/sichuan/media.js';
import {queueCx780} from '../game/src/history/cx780/media.js';
import {queueAf447,AF447_RUNTIME_CLIPS} from '../game/src/history/af447/media.js';

const read=path=>JSON.parse(readFileSync(new URL('../game/src/history/'+path+'.json',import.meta.url)));
const scripts=['qf32','sichuan','cx780','af447'];
const stops=read('cx780/stop-mixes');
assert.equal(AF447_RUNTIME_CLIPS.length,0);
let count=0;
for(const lang of ['zh','en']){
 const cn=lang==='zh';
 for(const dir of scripts){
  const clips=read(dir+'/voice-assets').clips[lang];
  for(const [id,line] of Object.entries(read(dir+'/radio-script'))){
   const c=clips[id],label=[dir,lang,id].join('/');
   assert.equal(c.text,line[lang],label);
   if(line.channel!=='vhf'){assert.equal(c.spokenText,c.text,label);continue}
   const clip=dir+'-'+id;
   assert.equal(radioLineText({clip,text:line.zh},lang),c.text,label);
   assert.equal(radioClipDuration(clip,lang),c.duration+.2,label);
   assert.equal(clipUrl(clip,lang),'/'+c.path+'?v='+c.sha256.slice(0,16),label);
   if(dir==='cx780'){
    const spoken=c.text.replace(cn?'七八零':'seven eight zero',readRadio('flight','780',lang))
     .replace(cn?'零七左':'zero seven left',readRadio('runway','07L',lang));
    assert.equal(c.spokenText,spoken,label);
    assert.equal(c.synthesisText,synthesisText(spoken).replace('LEFT','left'),label);
   }
   count++;
  }
 }
 for(const mix of Object.values(stops[lang])){
  let next=0;
  for(const event of mix.events){
   const c=read('cx780/voice-assets').clips[lang][event.id];
   assert.equal(event.sourceSha256,c.sha256);
   assert.equal(event.duration,c.duration);
   assert(Math.abs(event.at-next)<.001);
   next=event.at+c.duration+.3;
  }
  assert(next<=mix.duration&&mix.duration-next<.1);
 }
 for(const [id,queue] of Object.entries({us1549:queueHistorical,qf32:queueQf32,sichuan:queueSichuan,cx780:queueCx780,af447:queueAf447})){
  const levelId='history-'+(id==='sichuan'?'sichuan8633':id);
  for(const mode of id==='cx780'?['challenge']:['guided','challenge']){
   const us=id==='us1549',archive=id==='af447';
   const script=read(us?'radio-script':id+'/radio-script');
   const events=us?{...script.zh,opening:read('opening-script').zh}:script;
   for(const [key,entry] of Object.entries(events)){
    if(!archive&&!(us?entry.some(row=>row[2]==='vhf'):entry.channel==='vhf'))continue;
    const s=createFlight(id==='cx780'?'landing':null,{levelId,[us?'historical':id]:{mode}});
    assert.equal((s.historical??s[id]).mode,mode);
    setRadioLanguage(s,lang);
    if(us&&key==='rescue')s.water={phase:'evacuation'};
    if(us&&key==='opening')queueHistoricalOpening(s);
    else if(archive)assert.equal(queue(s,key),false);
    else queue(s,key);
    const recording=new FlightRecording();
    for(let i=0;i<=400;i++){
     s.time=i/20;updateRadio(s);recording.observe(s);
    }
    if(archive){
     assert.equal(s.radio.pending.length+s.radio.history.length,0);
     assert(!s.radio.active&&!recording.sample(0,5).radio.active);
     continue;
    }
    // Some flights already have departure calls queued at creation.
    const lines=s.radio.history.filter(l=>us?l.clip.startsWith('us1549-'+key+'-'):l.clip===id+'-'+key);
    assert.equal(lines.length,us?entry.length:1,levelId+'/'+key);
    for(const [index,line] of lines.entries()){
     const caption=us?(key==='opening'?read('opening-script')[lang]:script[lang][key])[index][1]:entry[lang];
     const voice=line.speakerVoice??(line.role==='tower'?s.radio.towerVoice:s.radio.pilotVoice);
     const duration=radioClipDuration(line.clip,lang,voice);
     assert(Math.abs(line.until-line.started-duration)<.001,line.clip);
     assert(clipUrl(line.clip,lang,voice).includes('?v='));
     for(const offset of [.001,duration/2,duration-.2]){
      const frame=recording.sample(0,line.started+offset);
      assert.equal(frame.radio.active?.clip,line.clip);
      assert.equal(frame.radio.language,lang);
      assert.equal(radioLineText(frame.radio.active,lang),caption);
     }
     assert.notEqual(recording.sample(0,line.until+.1).radio.active?.clip,line.clip);
    }
   }
  }
 }
}
console.log(count,'VHF captions plus US1549, queue durations, stop sources and bilingual replay fixtures verified');

// An unchanged caption alone cannot identify the recording used by a mix.
const failures=read('../failure/voice-assets');
const historical=read('voice-assets'),qf32=read('qf32/voice-assets');
for(const lang of ['zh','en']){
 for(const [key,mix] of Object.entries(failures.mixes[lang])){
  const [,context,actor]=key.split('.');
  if(context!=='history'&&context!=='qf32')continue;
  const source=context==='history'?historical.clips[lang][actor]['us1549-lga-0']:qf32.clips[lang]['search-tower'];
  const call=failures.excerpts[lang][actor][context+'-call'];
  assert.equal(call.sourceSha256,source.sha256,key);
  assert.equal(call.sourcePath,source.path,key);
  assert.equal(mix.events[0].sourcePath,call.path,key);
  assert.equal(mix.events[0].duration,call.duration,key);
  const confirmation=mix.events.at(-1);
  assert.equal(confirmation.sourcePath,failures.speech[lang][confirmation.id].path,key);
 }
 const call=read('sichuan/voice-assets').clips[lang]['failure-call'];
 for(const mix of Object.values(read('sichuan/incapacitation-assets').clips[lang])){
  assert(mix.sources.some(s=>s.profile==='muffled-radio'&&s.path===call.path));
 }
 const event=read('sichuan/failure-assets')[lang].events[0];
 assert.equal(event.duration,call.duration);
 assert.equal(event.text,call.text);
}
console.log('Controller excerpts, failure and incapacitation sources verified');
