import {rescueMix} from './ci605/rescue.js';
import {uralCall,preloadUralRescue} from './ural178/rescue.js';
import assets from './rescue-assets.json' with {type:'json'};
import {cx780StopAsset} from './cx780/media.js';
import {siteUrl} from '../urls.js';
const rank=e=>e.profile==='intercom'?100:e.profile==='dispatch'?80:e.profile==='responder'?70:e.profile==='field'?60:40;
export function rescueLine(p){return p?.asset?.events.filter(e=>p.elapsed>=e.at&&p.elapsed<e.at+e.duration).sort((a,b)=>rank(b)-rank(a))[0]||null;}
export function createRescueMedia(s){
 if(s.ural178)return uralCall(s.radio.language||'zh',0,s.result.outcome==='river-afloat');
 const language=s.radio.language||'zh',tower=language==='en'?'aria':s.radio.towerVoice,outcome=s.result.waterOutcome==='damaged-survival'?'damaged':'controlled',key=tower+'.'+outcome,asset=assets.mixes[language]?.[key];
 if(!asset)return null;
 return{id:`rescue:${s.time}:${key}`,key,asset,language,towerVoice:s.radio.towerVoice,outcome,src:siteUrl(asset.path)+'?v='+asset.sha256.slice(0,16),duration:asset.duration,started:false,preparing:0,elapsed:0,languageChanges:0};
}
export function advanceRescueMedia(p,step,media){
 if(!media){p.started=true;p.elapsed=Math.min(p.duration,p.elapsed+step);return;}
 if(!p.started){p.preparing+=step;if(!media.ready&&!media.bypass&&p.preparing<2)return;p.started=true;}
 if(media.ended)p.elapsed=p.duration;
 else if(!media.bypass&&!p.mediaBypass&&media.playing&&Number.isFinite(media.elapsed)){
  p.mediaStall=media.elapsed>(p.lastMediaElapsed??-1)+.002?0:(p.mediaStall||0)+step;p.lastMediaElapsed=media.elapsed;
  if(p.mediaStall>=2){p.mediaBypass=true;p.elapsed=Math.min(p.duration,p.elapsed+step);}else p.elapsed=Math.max(p.elapsed,Math.min(p.duration,media.elapsed));
 }else p.elapsed=Math.min(p.duration,p.elapsed+step);
}
export function switchRescueLanguage(p,language,media={}){
 if(!p?.active||!['history-rescue','cx780-stop'].includes(p.kind)||p.language===language)return false;
 if(p.visual?.ci605){
  Object.assign(p,rescueMix(language),{started:false,preparing:0,mediaBypass:false,mediaStall:0,lastMediaElapsed:null});
  p.id+=':'+language;
  return true;
 }
 if(p.visual?.ural178){
  if(p.finishing)return false;
  Object.assign(p,uralCall(language,p.index,p.river));return true;
 }
 if(Number.isFinite(media.elapsed))p.elapsed=Math.max(p.elapsed,Math.min(p.duration,media.elapsed));
 const current=rescueLine(p),key=p.kind==='cx780-stop'?p.outcome:(language==='en'?'aria':p.towerVoice)+'.'+p.outcome,asset=p.kind==='cx780-stop'?cx780StopAsset(key,language):assets.mixes[language]?.[key];if(!asset)return false;
 const next=current&&asset.events.find(e=>e.id===current.id),elapsed=next?next.at:Math.min(asset.duration,p.elapsed/p.duration*asset.duration);
 Object.assign(p,{key,language,asset,duration:asset.duration,src:siteUrl(asset.path)+'?v='+asset.sha256.slice(0,16),elapsed,started:false,preparing:0,mediaBypass:false,lastMediaElapsed:null,mediaStall:0});p.id+=':'+language+':'+(++p.languageChanges);return true;
}
export async function preloadRescueAudio(s,{fetchFn=globalThis.fetch}={}){
 if(s.ural178&&fetchFn)return preloadUralRescue(s.radio.language||'zh',fetchFn,['uubw/2019-v3','uubw/2019-v4'].includes(s.mission?.layoutId));
 if((!s.historical&&!s.cx780)||!fetchFn)return;const language=s.radio.language||'zh',tower=language==='en'?'aria':s.radio.towerVoice;
 const outcomes=s.cx780?['controlled','hot','fire']:['controlled','damaged'];
 await Promise.all(outcomes.map(async outcome=>{const item=s.cx780?cx780StopAsset(outcome,language):assets.mixes[language]?.[tower+'.'+outcome];if(!item)return;try{const r=await fetchFn(siteUrl(item.path)+'?v='+item.sha256.slice(0,16),{cache:'force-cache'});if(r.ok)await r.arrayBuffer();}catch{}}));
}
