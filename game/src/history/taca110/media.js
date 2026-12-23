import assets from './voice-assets.json' with {type:'json'};
import {siteUrl} from '../../urls.js';

const exchange=['taca110-mayday','taca110-ack'];
export const tacaClip=(id,language='zh')=>assets.clips[language][id];
export function tacaClipUrl(id,language){
 const clip=tacaClip(id,language);
 return siteUrl(clip.path)+'?v='+clip.sha256.slice(0,16);
}
export function preloadTacaSpeech(s){
 if(!s.taca110||s.taca110.practice||!globalThis.fetch)return;
 for(const id of exchange){
  fetch(tacaClipUrl(id,s.radio.language),{cache:'force-cache'}).catch(()=>{});
 }
}
export function queueTacaDistress(s){
 const r=s.radio,event='taca110-mayday';
 if(r.fired[event]||s.propulsion.availableThrustN!==0)return;
 r.fired[event]=true;
 // Keep the active transmission and its release gap. The pair must not expire
 // behind it, even when the media clock is waiting for a cold decode.
 r.pending.unshift(...exchange.map(clip=>{
  const {role,text,channel,actor}=tacaClip(clip);
  return {clip,event,role,text,channel,speakerVoice:actor,emergency:'distress'};
 }));
}
export function tacaSpeaker(role,language){
 if(role==='tower')return language==='zh'?'新奥尔良 · 空管':'New Orleans · ATC';
 return role==='copilot'?'TACA 110 · F/O':'TACA 110 · CAPT';
}
