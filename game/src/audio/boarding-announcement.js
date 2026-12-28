import {airportBaseId} from '../airports/registry.js';
import {siteUrl} from '../urls.js';
import clips from './boarding-clips.json' with {type:'json'};
import sounds from './boarding-sounds.json' with {type:'json'};

export function boardingSource(airline){
 if(!airline)return null;
 const key=[airportBaseId(airline.origin),airportBaseId(airline.destination),airline.flight?.number].join('/');
 const clip=clips[key];
 return clip?siteUrl('assets/boarding-announcements/'+clip.sha256.slice(0,20)+'.mp3'):null;
}

const shared=name=>siteUrl('assets/boarding-announcements/'+sounds[name].sha256.slice(0,20)+'.flac');

// Keep only the selected flight. On activation the briefing takes ownership
// of the decoder and pending downloads, so closing the planner cannot cut it off.
export function createBoardingPlayer(host=window){
 let prepared;
 function dispose(){
  prepared?.stop();
  prepared=null;
 }
 function select(src){
  if(!src){dispose();return;}
  prepared??=prepare(host);
  prepared?.select(src);
 }
 function play(src,muted=false){
  select(src);
  const session=prepared;
  prepared=null;
  return session?.start(muted)??null;
 }
 return {select,play,dispose};
}

function prepare(host){
 const Context=host.AudioContext||host.webkitAudioContext;
 if(!Context)return null;
 let context;
 try{context=new Context();}catch{return null;}
 const output=context.createGain(),pending=new AbortController(),sources=new Set();
 output.connect(context.destination);
 let selected,voice,voiceRequest;
 const closed=()=>pending.signal.aborted;
 function setMuted(muted){output.gain.value=muted?0:1;}
 function stop(){
  if(closed())return;
  pending.abort();
  voiceRequest?.abort();
  detachRetry();
  host.removeEventListener('pagehide',stop);
  context.removeEventListener('statechange',stateChanged);
  output.disconnect();
  for(const source of sources){
   source.onended=null;
   source.stop();
   source.disconnect();
  }
  sources.clear();
  context.close().catch(()=>{});
 }
 function detachRetry(){
  host.removeEventListener('click',retry);
  host.removeEventListener('keydown',retry);
 }
 function retry(event){
  if(!closed()&&event.isTrusted&&!event.repeat&&event.key!=='Escape')resume();
 }
 function stateChanged(){
  if(context.state==='suspended'&&!closed()){
   // Browsers may leave resume() pending instead of rejecting it.
   host.addEventListener('click',retry);
   host.addEventListener('keydown',retry);
  }else detachRetry();
 }
 function resume(){
  if(context.state==='suspended')context.resume().catch(stateChanged);
 }
 async function load(url,signal=pending.signal){
  try{
   const response=await host.fetch(url,{signal});
   if(!response.ok||signal.aborted)return null;
   const data=await response.arrayBuffer();
   if(!signal.aborted)return await context.decodeAudioData(data);
  }catch{/* A missing track must not interrupt the rest of the briefing. */}
  return null;
 }
 function schedule(buffer,when,loop=false,onended){
  const node=context.createBufferSource();
  node.buffer=buffer;
  node.loop=loop;
  node.connect(output);
  sources.add(node);
  node.onended=()=>{
   sources.delete(node);
   node.disconnect();
   if(!closed())onended?.();
  };
  node.start(when,loop?Math.random()*buffer.duration:0);
 }

 const terminal=load(shared('terminal')),chime=load(shared('chime'));
 function select(src){
  if(selected===src)return;
  voiceRequest?.abort();
  selected=src;
  voiceRequest=new AbortController();
  voice=load(src,voiceRequest.signal);
 }
 async function round(due){
  const tone=await chime;
  if(closed())return;
  const start=Math.max(due,context.currentTime);
  if(tone)schedule(tone,start);
  const speech=await voice;
  if(closed()||!speech)return;
  const when=Math.max(start+(tone?.duration??0),context.currentTime);
  // Full decoded buffers play at unity rate. Use their precise end on the
  // audio clock even if the main thread delivers the ended event late.
  schedule(speech,when,false,()=>round(when+speech.duration+30));
 }
 function start(muted){
  setMuted(muted);
  host.addEventListener('pagehide',stop);
  context.addEventListener('statechange',stateChanged);
  stateChanged();
  resume();
  terminal.then(buffer=>{
   if(closed())return;
   const zero=context.currentTime+.025;
   if(buffer)schedule(buffer,zero,true);
   return round(zero+5);
  }).catch(stop);
  return {stop,setMuted};
 }
 return {select,start,stop};
}
