import {flightMix} from './flight-mix.js';
import tacaFailure from '../history/taca110/failure-assets.json' with {type:'json'};
import sichuanFailure from '../history/sichuan/failure-assets.json'with{type:'json'};
import assets from './voice-assets.json' with {type:'json'};
import {siteUrl} from '../urls.js';
const hash=value=>{let n=2166136261;for(const c of String(value))n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const transmissionRank=e=>e.profile==='confirmation'?100:e.role==='instructor'?80:e.profile==='dispatch'?75:e.profile==='responder'?65:e.profile==='field'?60:e.role==='tower'?40:10;
function failureCast(s){
 const context=s.cx780?'cx780':s.historical?'history':s.qf32?'qf32':'generic';
 const towerVoice=s.cx780?'e':s.radio?.towerVoice;
 const lang=s.radio?.language||'zh';
 return {context,towerVoice,lang,tower:lang==='en'?'aria':towerVoice};
}
export function failureKind(s){
 // A safe climb with too little fuel for another circuit ends in debrief.
 if(!s.result||s.result.success||s.ci605?.story||s.result.reason==='ci605-fuel')return null;
 if(s.taca110){
  const {physicalSuccess,outcome}=s.result;
  // An alternate ditching can save everyone without clearing the mission.
  if(physicalSuccess||outcome==='afloat')return null;
  if(s.water?.firstImpact||s.water?.fatal||s.impact?.type==='water'||outcome==='unstable')return 'water';
  if(['excursion','hard','obstacle','structural','fire','stopped'].includes(outcome)||s.impact)return 'land';
  return null;
 }
 if(s.result.physicalSuccess)return 'procedural';
 if(['veer-off','overrun'].includes(s.cx780?.failure))return 'runway';
 if(s.water?.fatal||s.impact?.type==='water')return 'water';
 if(s.impact?.type==='runway'||s.historical?.alternate||s.historical?.runwayContact||s.touchdown&&(s.touchdown.descent>=6.5||s.touchdown.gearPosition<.98||/接地|起落架|抬头/.test(s.result.title))||!s.airborne&&/冲出跑道|滑出跑道/.test(s.result.title))return 'runway';
 if(s.impact)return s.airborne?'land':'runway';
 return 'procedural';
}
export function failureMixKey(s,{repeat=0,seed=0}={}){
 const kind=failureKind(s);if(!kind)return null;
 if(s.taca110)return 'taca110.'+kind;
 if(s.sichuan)return 'sichuan-reconstruction';
 const variant=hash(seed+':'+s.levelId+':'+s.time)%2?'b':'a';if(kind==='procedural')return kind+'.'+variant;
 const {tower,context}=failureCast(s);
 return [kind,context,tower,variant,repeat?'short':'long'].join('.');
}
function resolveMix(key,language,flight){
 if(key.startsWith('taca110.'))return tacaFailure[language]?.[key.split('.')[1]];
 if(key==='sichuan-reconstruction')return sichuanFailure[language];
 return flightMix(assets.mixes?.[language]?.[key],flight,language);
}
const FADE_TO_BLACK=.85;
export function createFailurePrelude(s,{repeat=0,seed=0}={}){
 const key=failureMixKey(s,{repeat,seed});if(!key)return null;
 const language=s.radio?.language||'zh',flight=s.airline?.flight??s.trainingFlight,asset=resolveMix(key,language,flight);
 // Invalid/unavailable cast data must never substitute a different speaker.
 if(!asset)return null;
 return{id:`${seed}:${s.levelId}:${s.time}:${repeat}`,key,flight,family:s.taca110?'taca110':s.sichuan?'sichuan':null,kind:asset.kind,language,towerVoice:failureCast(s).towerVoice,asset,src:asset.dynamic?null:siteUrl(asset.path)+'?v='+asset.sha256.slice(0,16),active:true,paused:false,started:false,elapsed:0,preparing:0,revealElapsed:0,fadeIn:s.taca110?0:FADE_TO_BLACK,opacity:s.taca110?0:1,waiting:false,skipped:false,languageChanges:0};
}
export function advanceFailurePrelude(p,dt,{visible=true,replayReady=false,replayFailed=false,media={}}={}){
 if(!p?.active||p.paused||!visible)return;
 const step=clamp(Number.isFinite(dt)?dt:0,0,.5);
 if(p.fadeIn<FADE_TO_BLACK){
  p.fadeIn=Math.min(FADE_TO_BLACK,p.fadeIn+step);
  const u=p.fadeIn/FADE_TO_BLACK;
  p.opacity=u*u*(3-2*u);
  return;
 }
 if(!p.started){
  p.preparing+=step;
  if(!media.ready&&!media.bypass&&p.preparing<(p.asset.dynamic?8:2))return;
  p.started=true;
  if(p.family==='taca110')return; // Start the media at the exact requested offset.
 }
 if(media.ended)p.elapsed=p.asset.duration;
 else if(!media.bypass&&!p.mediaBypass&&media.playing&&Number.isFinite(media.elapsed)){
  p.mediaStall=media.elapsed>(p.lastMediaElapsed??-1)+.002?0:(p.mediaStall||0)+step;p.lastMediaElapsed=media.elapsed;
  if(p.mediaStall>=2){p.mediaBypass=true;p.elapsed=Math.min(p.asset.duration,p.elapsed+step);}else p.elapsed=Math.max(p.elapsed,Math.min(p.asset.duration,media.elapsed));
 }else p.elapsed=Math.min(p.asset.duration,p.elapsed+step);
 // The debrief remains usable even if the first replay frame never arrives.
 if(p.family==='taca110'&&p.elapsed>=p.asset.duration&&!replayReady){
  p.waitTime=(p.waitTime||0)+step;
  if(replayFailed||p.waitTime>=3)p.replayUnavailable=true;
 }
 if(p.elapsed>=p.asset.revealAt&&(replayReady||p.replayUnavailable))p.revealElapsed=Math.min(.9,p.revealElapsed+step);
 const u=clamp(p.revealElapsed/.9);p.opacity=1-u*u*(3-2*u);
 p.waiting=p.elapsed>=p.asset.duration&&!replayReady&&!p.replayUnavailable;
 if(p.elapsed>=p.asset.duration&&p.revealElapsed>=.9){p.active=false;p.opacity=0;}
}
export function finishFailurePrelude(p){if(!p)return;p.active=false;p.skipped=true;p.elapsed=p.asset.duration;p.revealElapsed=.9;p.opacity=0;p.waiting=false;}
export function pauseFailurePrelude(p,media={}){if(!p?.active)return;if(Number.isFinite(media.elapsed))p.elapsed=Math.max(p.elapsed,Math.min(p.asset.duration,media.elapsed));p.paused=true;}
export function switchFailureLanguage(p,language,media={}){
 if(!p?.active||p.language===language||p.family==='taca110'&&p.elapsed>=p.asset.duration)return false;
 if(Number.isFinite(media.elapsed))p.elapsed=Math.max(p.elapsed,Math.min(p.asset.duration,media.elapsed));
 const current=p.asset.events.filter(e=>!e.failed&&p.elapsed>=e.at&&p.elapsed<e.at+e.duration&&e.role!=='background').sort((a,b)=>transmissionRank(b)-transmissionRank(a))[0];
 const parts=p.key.split('.');if(!p.family&&p.kind!=='procedural')parts[2]=language==='en'?'aria':p.towerVoice;
 const key=parts.join('.'),asset=resolveMix(key,language,p.flight);if(!asset)return false;
 const next=current&&asset.events.find(e=>e.id===current.id),elapsed=next?next.at:Math.min(asset.duration,p.elapsed/p.asset.duration*asset.duration);
 Object.assign(p,{key,language,asset,src:asset.dynamic?null:siteUrl(asset.path)+'?v='+asset.sha256.slice(0,16),elapsed,started:false,preparing:0,waiting:false,mediaStall:0,lastMediaElapsed:null,mediaBypass:false});p.id+=':'+language+':'+(++p.languageChanges);return true;
}
export function failureStatus(p){
 if(!p)return null;
 const candidates=p.asset.events.filter(e=>!e.failed&&p.elapsed>=e.at&&p.elapsed<e.at+e.duration&&e.role!=='background');
 // The short CX780 call can finish during a slow first replay frame.
 // Show it through its 550 ms carrier lead-in without moving the audio clock.
 const first=p.asset.events[0];
 const leadIn=p.key.includes('.cx780.')&&p.key.endsWith('.short')&&p.elapsed<first.at;
 const line=leadIn?first:candidates.sort((a,b)=>transmissionRank(b)-transmissionRank(a))[0]||null;
 return{id:p.id,key:p.key,family:p.family,fadingIn:p.fadeIn<FADE_TO_BLACK,replayUnavailable:!!p.replayUnavailable,kind:p.kind,active:p.active,paused:p.paused,started:p.started,elapsed:p.elapsed,duration:p.asset.duration,opacity:p.opacity,revealing:p.revealElapsed>0,waiting:p.waiting,mediaBypass:!!p.mediaBypass,short:p.key.endsWith('.short'),line:line?{role:line.role,text:line.text,voice:line.voice,confirmation:line.profile==='confirmation'}:null};
}
export async function preloadFailureAudio(s,{fetchFn=globalThis.fetch}={}){
 if(!fetchFn)return;
 const {lang,tower,context}=failureCast(s);
 const mixes=s.taca110?Object.values(tacaFailure[lang]):s.sichuan?[sichuanFailure[lang]]:
  Object.entries(assets.mixes?.[lang]||{}).filter(([key])=>key.startsWith('procedural.')||key.includes(`.${context}.${tower}.`)).map(([,item])=>item);
 const paths=mixes.map(item=>siteUrl(item.path)+'?v='+item.sha256.slice(0,16));
 let i=0;await Promise.all(Array.from({length:2},async()=>{while(i<paths.length){try{const r=await fetchFn(paths[i++],{cache:'force-cache'});if(r.ok)await r.arrayBuffer();}catch{}}}));
}
