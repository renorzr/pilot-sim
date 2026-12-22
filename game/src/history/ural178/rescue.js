import riverCalls from './river.json' with {type:'json'};
import calls from './rescue.json' with {type:'json'};
import {siteUrl} from '../../urls.js';

const url=asset=>siteUrl(asset.path)+'?v='+asset.sha256.slice(0,16);
export async function preloadUralRescue(language,fetchFn,river=false){
 const assets=river?[...calls[language],riverCalls[language]]:calls[language];
 await Promise.all(assets.map(async asset=>{
  try{
   const response=await fetchFn(url(asset),{cache:'force-cache'});
   if(response.ok)await response.arrayBuffer();
  }catch{} // Playback can retry or use the caption clock.
 }));
}

// Each shot owns one media element source. The next one is only prepared
// after ended, so a slow frame cannot leak the next call on skip.
export function uralCall(language,index=0,river=false){
 const asset=river&&index===1?riverCalls[language]:calls[language][index];
 if(!asset)return null;
 const key=asset.events[0].id;
 return {river,language,index,asset,key,id:key+':'+language,src:url(asset),
  duration:asset.duration,started:false,preparing:0,elapsed:0,mediaBypass:false,
  mediaStall:0,lastMediaElapsed:null};
}

export function skipUralRescue(p,media){
 if(!p?.active||!p.visual?.ural178||p.kind!=='history-rescue')return false;
 if(p.finishing)return true;
 const line=p.asset.events[0],time=media?.elapsed??p.elapsed;
 if(!p.started||p.mediaBypass||media?.bypass||media?.ended||time<line.at||time>=line.at+line.duration)return false;
 p.finishing=true;
 return true;
}

export function advanceUralRescue(p,step,media){
 if(!p.started){
  p.preparing+=step;
  if(media&&!media.ready&&!media.bypass&&p.preparing<2)return;
  p.started=true;
  p.mediaBypass=!media||!media.ready;
 }
 if(media?.ended)p.elapsed=p.duration;
 else if(!p.mediaBypass&&media&&!media.bypass){
  // Never end a spoken line on the animation clock. Bound a stalled
  // decoder, including one that never enters the playing state.
  const time=media.elapsed;
  if(Number.isFinite(time)&&time>(p.lastMediaElapsed??-1)+.002){
   p.mediaStall=0;p.lastMediaElapsed=time;
   p.elapsed=Math.max(p.elapsed,Math.min(p.duration-.001,time));
  }else if((p.mediaStall+=step)>=2)p.mediaBypass=true;
 }else p.elapsed=Math.min(p.duration,p.elapsed+step);
 if(p.finishing&&(p.mediaBypass||media?.bypass))p.elapsed=p.duration;
 p.visual.time=p.baseTime+p.elapsed;
 if(p.elapsed<p.duration)return;
 const next=!p.finishing&&uralCall(p.language,p.index+1,p.river);
 if(next)Object.assign(p,next,{baseTime:p.visual.time});
 else p.active=false;
}
