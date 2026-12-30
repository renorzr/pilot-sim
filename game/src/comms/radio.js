import {ci605Clip} from '../history/ci605/media.js';
import {recordCi605Call,ci605AudioStarted} from '../history/ci605/rollout.js';
import uralRadio from '../history/ural178/departure-radio.json' with {type:'json'};
import {bindFlightLine,startFlightLine,recordContact,localizeFlightLine} from './flight-radio.js';
import {selectedRunway,localScripts,scripts} from './runway-radio.js';
import routeSignals from './route-signals.json' with {type:'json'};
import {cx780Clip,cx780ClipUrl} from '../history/cx780/media.js';
import {af447Clip,af447ClipUrl} from '../history/af447/media.js';
import {airportOf} from '../airports/registry.js';
import {sichuanClip,sichuanClipUrl}from'../history/sichuan/media.js';
import {qf32Clip,qf32ClipUrl}from'../history/qf32/media.js';
import {AIRPORT_RADIO,RADIO_PACKS} from './radio-packs.js';
import voiceVersion from './voice-version.json' with {type:'json'};
import {emergencyLevels,emergencyPriority,createEmergencyMonitor} from './emergency.js';
import exercise from './training-exercise.json' with {type:'json'};
import script from './script.json' with {type:'json'};
import durations from './durations.json' with {type:'json'};
import englishDurations from './durations.en.json' with {type:'json'};
import englishScript from './script.en.json' with {type:'json'};
import englishVersion from './voice-version.en.json' with {type:'json'};
import englishPilotClean from './english-pilot-clean.json' with {type:'json'};
import {siteUrl} from '../urls.js';
import {chooseRadioVoices,radioVoiceFor,voiceClip} from './pilot-voices.js';
import {tacaClip,tacaClipUrl} from '../history/taca110/media.js';
import {historicalClip,historicalClipUrl} from '../history/media.js';
import {radioPhrasePlan} from './phrases.js';
// Training scripts name a particular engine, flap detent and runway.
// Route declarations use the cast's recorded signal and full callsign.
const routeCalls={
 'route-mayday':{signal:'MAYDAY, MAYDAY, MAYDAY',reply:'distress-stall'},
 'route-pan':{signal:'PAN PAN, PAN PAN, PAN PAN',reply:'flaps'},
};
const signalClip=(id,language,voice)=>routeSignals[language==='en'?'en':voice]?.[id];
const dialogue=(s,key)=>{
 if(s.ural178){
  const prefix='ural178-';
  const lines=Object.entries(uralRadio.zh).filter(([id])=>id.startsWith(prefix+key+'-')).map(([,c])=>[c.role,c.text]);
  return {prefix,lines:lines.length?lines:null};
 }
 if(s.trainingFlight&&key==='exercise')return {lines:exercise.zh,prefix:''};
 const call=routeCalls[key];
 if(call)return {lines:[['pilot',call.signal+'. 塔台，云际三二零。'],script[call.reply][1]],clips:[key,call.reply+'-1']};
 const airport=airportOf(s),runway=selectedRunway(airport);
 const dynamic=!s.historical&&!s.qf32&&!s.sichuan&&!s.ural178&&!s.cx780&&scripts[runway];
 if(dynamic?.zh[key])return{lines:dynamic.zh[key],prefix:`rwy-${runway.toLowerCase()}-`};
 const group=airport.radioProfile?.group,local=localScripts[group];
 if(local?.zh[key])return{lines:local.zh[key],prefix:group+'-'};
 if(s.airline&&RADIO_PACKS.airline.zh[key])return{lines:RADIO_PACKS.airline.zh[key],prefix:'airline-'};
 const pack=AIRPORT_RADIO[group];if(pack?.zh[key])return{lines:pack.zh[key],prefix:group+'-'};
 if(s.ground&&RADIO_PACKS.ground.zh[key])return{lines:RADIO_PACKS.ground.zh[key],prefix:'ground-'};
 return{lines:script[key],prefix:''};
};
const clipPack=id=>RADIO_PACKS[id.split('-')[0]];
export function createRadio({airportId,destinationId,towerVoices={},destinationTowerVoice,...voices}={},random=Math.random){
 const pair=chooseRadioVoices({...voices,towerVoice:towerVoices[airportId]??voices.towerVoice},random),controllers={...towerVoices};
 if(airportId)controllers[airportId]=pair.towerVoice;
 if(destinationId&&destinationId!==airportId)controllers[destinationId]=chooseRadioVoices({pilotVoice:pair.pilotVoice,towerVoice:controllers[destinationId]??destinationTowerVoice},random).towerVoice;
 return{language:'zh',...pair,towerVoices:controllers,fired:{},pending:[],active:null,readyAt:0,sequence:0,history:[],emergency:null,monitor:createEmergencyMonitor()};
}
export const radioClipDuration=(id,language,voice=null)=>{
 if(id.startsWith('ci605-'))return ci605Clip(id,language).duration+.2;
 const signal=signalClip(id,language,voice);if(signal)return signal.duration+.2;
 if(id.startsWith('taca110-'))return tacaClip(id,language).duration+.2;
 if(id.startsWith('ural178-'))return uralRadio[language][id].duration+.2;
 if(id.startsWith('cx780-'))return(cx780Clip(id,language)?.duration??5)+.2;
 if(id.startsWith('af447-'))return(af447Clip(id,language)?.duration??5)+.2;
 if(id.startsWith('sichuan-'))return(sichuanClip(id,language)?.duration??5)+.2;
 if(id.startsWith('qf32-'))return(qf32Clip(id,language)?.duration??5)+.2;
 if(id.startsWith('us1549-'))return(historicalClip(id,language,voice)?.duration??5)+.2;
 const phrase=radioPhrasePlan(id,language,voice);if(phrase)return phrase.budget+.2;
 const selected=language==='zh'?voiceClip(voice,id):null;
 return(selected?.clean?.duration||selected?.duration||(language==='en'&&englishPilotClean.clips[id]?.duration)||clipPack(id)?.durations[language]?.[id]||(language==='en'?englishDurations:durations)[id]||5)+.2;
};
const clipDuration=radioClipDuration;
export function setRadioLanguage(s,language){
 const r=s.radio;if(!r||!['en','zh'].includes(language)||r.language===language)return;
 r.language=language;
 if(r.active){
  if(r.active.ci605Roll||r.active.storyRound)delete r.active.audioSource;
  delete r.active.played;r.active.started=s.time;if(r.active.flight)return localizeFlightLine(r.active,language);r.active.until=s.time+clipDuration(r.active.clip,language,r.active.speakerVoice??radioVoiceFor(r,r.active.role));}
}
function enqueue(s,key,priority=0,ttl=60){
 const r=s.radio;if(!r||!dialogue(s,key).lines)return false;
 if(r.active?.event===key||r.pending.some(line=>line.event===key))return false;
 if(priority&&priority>=Math.max(r.active?.priority||0,...r.pending.map(line=>line.priority||0))){
  r.pending=r.pending.filter(line=>(line.priority||0)>priority);r.active=null;r.readyAt=s.time+(priority>=3?2.6:priority===2?1.5:.35);
 }
 const custom=dialogue(s,key);
 const lines=custom.lines.map(([role,text],i)=>({clip:custom.clips?.[i]??`${custom.prefix}${key}-${i}`,event:key,role,text,speakerVoice:radioVoiceFor(r,role),priority,emergency:emergencyLevels[key]||null,expires:s.time+ttl}));
 r.pending.push(...lines.map(line=>bindFlightLine(s,line)));r.pending.sort((a,b)=>(b.priority||0)-(a.priority||0));return true;
}
export function queueRadio(s,key,priority=false){
 const r=s.radio;if(!r||r.fired[key]||!dialogue(s,key).lines)return false;
 const severity=emergencyLevels[key];
 if(key==='engine-stable'&&r.emergency?.event!=='engine')return false;
 if(severity==='distress'&&r.emergency?.level==='distress'&&key.startsWith('distress-'))return false;
 if(severity==='urgency'&&r.emergency?.level==='distress'&&key!=='engine-stable'&&!(key==='route-pan'&&r.emergency.event==='route-mayday'))return false;
 if(key==='distress-cancel'&&!['distress-wind','distress-terrain','distress-stall'].includes(r.emergency?.event))return false;
 r.fired[key]=true;
 const rank=key==='distress-cancel'?4:Math.max(emergencyPriority(key),priority?2:0);
 const added=enqueue(s,key,rank,120);
 if(added&&severity==='distress')delete r.fired['distress-cancel'];
 if(added&&severity){const previous=severity==='distress'&&r.emergency?.level==='urgency'?structuredClone(r.emergency):null;r.emergency={level:severity,event:key,declaredAt:s.time,previous};}
 if(added&&key==='distress-cancel'){delete r.fired[r.emergency.event];r.emergency=r.emergency?.previous||null;}
 return added;
}
export const repeatRadio=(s,key,{priority=1,ttl=25}={})=>enqueue(s,key,priority,ttl);
export function clearRadioEvents(s,prefix){
 const r=s.radio;if(!r)return;r.pending=r.pending.filter(line=>!line.event?.startsWith(prefix));
 if(r.active?.event?.startsWith(prefix)){r.active=null;r.readyAt=s.time+.35;}
}
// During catch-up a single rendered frame may consume seconds of simulation.
// Let each media-timed take finish before releasing its caption and queue slot.
// This state belongs to the live media element, never a checkpoint or replay.
const transmissionProgress=new WeakMap();
// A short call may both start and expire inside one catch-up frame. Give
// the player at least one opportunity to bind it, without delaying takeover.
const ci605FrameEnd=new WeakMap();
export const hasHistoricalRadio=s=>!!(s.ci605?.story||s.taca110||s.historical||s.qf32||s.sichuan||s.ural178||s.cx780);
export const isGatePreparation=(s,line)=>s.ground?.stage==='gate'&&line?.event==='preparation';
export function matchesRadioPlayback(radio,media){
 const line=radio?.active;
 return !!line&&!!media&&media.clip===line.clip&&media.started===line.started&&
  (!line.storyRound&&!line.flight&&line.event!=='preparation'||(media.id===line.id&&media.language===radio.language));
}
export function holdRadioForPlayback(s,media,step,now){
 if(s.ci605)ci605FrameEnd.set(s.radio,s.time+step+.011);
 const line=s.radio?.active;
 if(!line||(!line.flight&&!line.ci605Roll&&!isGatePreparation(s,line)&&!hasHistoricalRadio(s)))return;
 if(line.storyRound&&matchesRadioPlayback(s.radio,media)&&!media.bypass&&!media.loading&&!media.failed&&media.elapsed>0){
  line.audioSource??={onset:Math.max(line.started,s.time-media.elapsed),language:s.radio.language};
 }
 if(line.ci605Roll&&matchesRadioPlayback(s.radio,media)&&!line.audioSource&&
    !media.bypass&&!media.loading&&!media.failed&&media.elapsed>0){
  ci605AudioStarted(s,line);
 }
 // The APU checkpoint can fall inside the reply or the following intercom
 // line. Save a media offset, independent of stalls in the simulation clock.
 if(s.taca110&&line.played!=null&&s.time===s.checkpoint?.time&&!media?.clip&&!media?.bypass){
  // resetSpeech cleared the player. Let the first render bind the saved
  // offset even when the remaining tail is shorter than this frame.
  line.until=Math.max(line.until,s.time+step+.011);
 }
 if(s.taca110&&matchesRadioPlayback(s.radio,media)&&!media.bypass&&!media.failed&&Number.isFinite(media.elapsed)){
  line.played=media.elapsed;
 }
 if(line.flight&&matchesRadioPlayback(s.radio,media)&&media.failed){
  line.audioSource.failed=true;
  line.until=s.time;
  return;
 }
 if(line.flight&&matchesRadioPlayback(s.radio,media)&&media.elapsed>0&&!media.loading&&!media.failed){
  recordContact(s.radio,line);
  line.audioSource.onset??=Math.max(line.started,s.time-media.elapsed);
 }
 if(!matchesRadioPlayback(s.radio,media)||media.bypass||media.ended||media.failed||
    !Number.isFinite(media.elapsed))return;
 // Cold decoding gets a separate start window from a stalled playing stream.
 const previous=transmissionProgress.get(line);
 if(!previous||previous.started!==line.started||media.elapsed>previous.elapsed){
  transmissionProgress.set(line,{started:line.started,elapsed:media.elapsed,at:now});
 }else if(now-previous.at>=(media.elapsed===0?8000:2000)){
  if(line.flight&&!media.elapsed){line.audioSource.failed=true;line.until=s.time;}
  return;
 }
 // Include the possible partial tick carried from the last frame.
 line.until=Math.max(line.until,s.time+step+.011);
}
export function updateRadio(s){
 const r=s.radio;if(!r)return;
 if(r.active&&s.time>=r.active.until){recordContact(r,r.active);r.history.push(r.active);if(r.history.length>12)r.history.shift();r.active=null;r.readyAt=s.time+.55;}
 r.pending=r.pending.filter(line=>!line.expires||line.expires>s.time);
 if(!r.active&&r.pending.length&&s.time>=r.readyAt){
  const line=r.pending.shift();
  r.active={...line,id:++r.sequence,started:s.time};
  if(line.flight)startFlightLine(r,r.active);
  else r.active.until=s.time+clipDuration(line.clip,r.language,line.speakerVoice??radioVoiceFor(r,line.role));
  if(line.storyRound)r.active.until=Math.max(r.active.until,ci605FrameEnd.get(r)??0);
  if(line.ci605Roll){
   r.active.until=Math.max(r.active.until,ci605FrameEnd.get(r)??0);
   recordCi605Call(s,line,'call-start');
  }
 }
}
export function calloutClip(text=''){
 const fixed={'Autopilot on':'ap-on','Autopilot off':'ap-off','Go around':'go-around','Positive climb':'positive','Wind shear, wind shear, wind shear':'wind-shear','Engine one failure':'engine-one','All engines failure':'all-engines','Minimum':'minimum','Landing checklist complete':'checklist','Terrain ahead':'terrain','Terrain, terrain, pull up':'pull-up','Stall, stall':'stall'};
 if(fixed[text])return 'call-'+fixed[text];
 const height=[['One thousand','h1000'],['Five hundred','h500'],['Two hundred','h200'],['One hundred','h100'],['Fifty','h50'],['Forty','h40'],['Thirty','h30'],['Twenty','h20'],['Ten','h10']].find(([start])=>text.startsWith(start));
 return height?'call-'+height[1]:null;
}
// Script changes must also invalidate previously cached voice files.
let speechVersion=0;for(const char of JSON.stringify(script)+JSON.stringify(durations))speechVersion=(Math.imul(speechVersion,31)+char.charCodeAt(0))>>>0;
let englishSpeechVersion=0;for(const char of JSON.stringify(englishScript)+JSON.stringify(englishDurations))englishSpeechVersion=(Math.imul(englishSpeechVersion,31)+char.charCodeAt(0))>>>0;
export const clipUrl=(id,language='zh',voice=null,variant='radio')=>{
 if(id.startsWith('ci605-'))return siteUrl(ci605Clip(id,language).path);
 if(id.startsWith('taca110-'))return tacaClipUrl(id,language);
 if(id.startsWith('ural178-')){const c=uralRadio[language][id];return siteUrl(c.path)+'?v='+c.sha256.slice(0,16);}
 const signal=signalClip(id,language,voice);if(signal)return siteUrl('assets/route-alerts/'+signal.file+'?v='+signal.sha256.slice(0,16));
 if(id.startsWith('cx780-'))return cx780ClipUrl(id,language);
 if(id.startsWith('af447-'))return af447ClipUrl(id,language);
 if(id.startsWith('sichuan-'))return sichuanClipUrl(id,language);
 if(id.startsWith('qf32-'))return qf32ClipUrl(id,language);
 if(id.startsWith('us1549-'))return historicalClipUrl(id,language,voice);
 const composed=radioPhrasePlan(id,language,voice);if(composed?.source.kind==='assembled')return siteUrl(`${composed.source.file}?v=${composed.source.sha256.slice(0,16)}`);
 const selected=language==='zh'&&!id.startsWith('call-')?voiceClip(voice,id):null;
 if(selected){const item=variant==='clean'&&selected.clean?selected.clean:selected;return siteUrl(`assets/radio/pilots/${voice}/${item.file}?v=${item.sha256.slice(0,16)}`);}
 if(language==='en'&&variant==='clean'&&englishPilotClean.clips[id]){const item=englishPilotClean.clips[id];return siteUrl(`assets/radio/en/pilots/${item.file}?v=${item.sha256.slice(0,16)}`);}
 const english=language==='en'&&!id.startsWith('call-'),version=clipPack(id)?.version||(english?englishSpeechVersion.toString(36)+'-'+englishVersion.fingerprint:speechVersion.toString(36)+'-'+voiceVersion.fingerprint);
 return siteUrl(`assets/radio/${english?'en/':''}${id}.mp3?v=${version}`);
};
