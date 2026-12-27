import {airportBaseId} from '../airports/registry.js';
import {siteUrl} from '../urls.js';
import clips from './boarding-clips.json' with {type:'json'};

export function boardingSource(airline){
 if(!airline)return null;
 const key=[airportBaseId(airline.origin),airportBaseId(airline.destination),airline.flight?.number].join('/');
 const clip=clips[key];
 return clip?siteUrl('assets/boarding-announcements/'+clip.sha256.slice(0,20)+'.mp3'):null;
}

// One element per briefing. The file contains the entire language sequence,
// so even a stalled download cannot start the inter-announcement clock early.
export function playBoarding(audio,src,host=window){
 let closed=false,timer=null;
 function detachRetry(){
  host.removeEventListener('click',retry);
  host.removeEventListener('keydown',retry);
 }
 function stop(){
  if(closed)return;
  closed=true;
  detachRetry();
  host.clearTimeout(timer);
  audio.removeEventListener('ended',ended);
  audio.removeEventListener('error',stop);
  audio.pause();
  audio.removeAttribute('src');
  audio.load(); // Abort a pending fetch/play as well as audible playback.
 }
 function retry(event){
  if(!event.isTrusted||event.repeat||event.key==='Escape')return;
  detachRetry();
  play();
 }
 async function play(){
  if(closed)return;
  timer=null;
  try{
   await audio.play();
  }catch(error){
   if(closed)return;
   if(error.name!=='NotAllowedError')return stop();
   host.addEventListener('click',retry);
   host.addEventListener('keydown',retry);
  }
 }
 function ended(){
  if(!closed&&timer===null)timer=host.setTimeout(play,30000);
 }
 audio.addEventListener('ended',ended);
 audio.addEventListener('error',stop);
 audio.src=src;
 play();
 return stop;
}
