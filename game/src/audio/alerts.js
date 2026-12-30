import {siteUrl} from '../urls.js';

import durations from '../comms/durations.json' with {type:'json'};
const speech={windshear:'a7b5b4313649277a',gear:'a762d9c22ccaf10d',flaps:'c7ff379753fdfdf7'};
const lengths={windshear:durations['call-wind-shear'],gear:1.2,flaps:1.35,gearHorn:1,takeoffHorn:1.5,master:.94};
export function alertWave(rate=24000,kind='normal'){
 const data=new Float32Array(Math.ceil(rate*(lengths[kind]??.7)));
 const horn=kind==='gearHorn'||kind==='takeoffHorn',fast=kind==='overspeed';
 const pulses=kind==='gearHorn'?[0]:kind==='takeoffHorn'?[0,.5,1]:kind==='master'?[0,.31,.62]:fast?[0,.16,.32,.48]:[0,.23];
 const length=kind==='gearHorn'?1:horn||kind==='master'?.28:fast?.11:.2;
 for(let i=0;i<data.length;i++){
  const t=i/rate;
  for(const at of pulses){
   const u=t-at;
   if(u<0||u>=length)continue;
   const envelope=Math.min(1,u/.009)*Math.min(1,(length-u)/.04);
   const hz=horn?400:kind==='master'?1046:fast?1200:880;
   data[i]+=(Math.sin(2*Math.PI*hz*u)*.27+Math.sin(2*Math.PI*(horn?800:660)*u)*.1)*envelope;
  }
 }
 return{data,rate,duration:data.length/rate};
}

function due(s,item){
 if(item.sound==='silent'||item.acknowledged||item.silenced||s.time<item.started)return null;
 const pending=item.configuration&&item.soundedAt==null;
 if(pending&&s.replayAudio)return null;
 const age=pending?0:s.time-(item.soundedAt??item.started);
 if(age<0)return null;
 const cycle=item.repeat?Math.floor(age/item.repeat):0,offset=age-cycle*(item.repeat??0);
 if(offset>=(lengths[item.sound]??.7))return null;
 return {key:item.id+':'+cycle,item,offset};
}
function cues(s){
 if(s.result||s.water||s.presentationKind)return [];
 // Filter by playback window before sorting. A quiet interval is not a veto.
 return (s.alerts?.items??[]).map(v=>due(s,v)).filter(Boolean).sort(({item:a},{item:b})=>
  (b.level==='warning')-(a.level==='warning')||(b.priority??40)-(a.priority??40)||b.started-a.started);
}
export function audibleAlert(s){return cues(s)[0]??null;}

export class AlertAudio{
 constructor(context,destination){
  this.context=context;this.gain=context.createGain();this.gain.gain.value=.65;this.gain.connect(destination);
  this.starts=0;this.buffers={};this.sources=new Map();
  if(context.decodeAudioData)for(const kind of Object.keys(speech))this.loadVoice(kind);
 }
 async loadVoice(kind){
  try{
   const path=kind==='windshear'?'assets/radio/call-wind-shear':'assets/gpws/too-low-'+kind;
   const response=await fetch(siteUrl(path+'.mp3?v='+speech[kind]));
   if(!response.ok)throw Error('GPWS audio HTTP '+response.status);
   const buffer=await this.context.decodeAudioData(await response.arrayBuffer());
   if(!this.buffers)return;
   this.buffers[kind]=buffer;
   // A slow render can cross the entire remaining Mode 4 window. Start on
   // decode while this exact activation is still live, even between frames.
   if(this.pendingVoice?.item.sound===kind){
    const {item,s,rate}=this.pendingVoice;
    this.pendingVoice=null;
    if(!s.result&&!s.water&&!s.presentationKind&&s.alerts?.items.includes(item)&&
       (!this.context.state||this.context.state==='running')){
     const cue=due(s,item);
     if(cue)this.play('voice',cue,s,rate);
    }
   }
  }catch(error){console.warn('GPWS',kind,error);}
 }
 stop(channel){
  const current=this.sources.get(channel);
  if(current){this.sources.delete(channel);current.source?.stop();}
 }
 play(channel,cue,s,rate){
  const current=this.sources.get(channel);
  if(current?.key===cue.key){
   if(current.source)current.source.playbackRate.value=rate;
   return;
  }
  const {item,offset}=cue,kind=item.sound??(item.key==='envelope-overspeed'?'overspeed':'normal');
  if(!this.buffers[kind]){
   if(speech[kind]){
    this.pendingVoice={s,item,rate};
    return;
   }
   const w=alertWave(24000,kind),buffer=this.context.createBuffer(1,w.data.length,w.rate);
   buffer.getChannelData(0).set(w.data);this.buffers[kind]=buffer;
  }
  if(offset>=this.buffers[kind].duration)return;
  this.stop(channel);
  const source=this.context.createBufferSource();
  source.buffer=this.buffers[kind];source.playbackRate.value=rate;source.connect(this.gain);
  const entry={source,key:cue.key,item};
  source.onended=()=>{source.disconnect();entry.source=null;};
  source.start(0,offset);this.sources.set(channel,entry);this.starts++;
  if(item.configuration&&!s.replayAudio&&item.soundedAt==null){
   // Simultaneous causes share one horn/chime, but keep independent lifetimes.
   for(const v of s.alerts.items)if(v.sound===kind&&v.soundedAt==null)v.soundedAt=s.time;
   s.alerts.revision++;
  }
 }
 update(s,audible,{duck=1,rate=1}={}){
  const domain=s.replayAudio?`${s.replayAudio.segment}:${s.replayAudio.attempt}:${s.replayAudio.cycle}:${s.replayAudio.epoch??0}`:null;
  if(domain!==this.domain||this.lastTime!==undefined&&s.time<this.lastTime)this.pause();
  this.domain=domain;this.lastTime=s.time;this.gain.gain.value=.65*duck;
  if(!audible||this.context.state&&this.context.state!=='running'||s.result||s.water||s.presentationKind){this.pause();return;}
  this.pendingVoice=null;
  const ready=cues(s);
  // Flight-envelope/engine sounds, configuration tones and GPWS have separate
  // sources. Acknowledging a tone cannot interrupt speech or an unrelated cue.
  const channels=new Map();
  for(const cue of ready){
   const v=cue.item,channel=speech[v.sound]?'voice':!v.configuration?'alert':'tone';
   if(!channels.has(channel))channels.set(channel,cue);
  }
  for(const [channel,current] of this.sources){
   const active=s.alerts?.items.find(v=>v.id===current.item.id);
   if(active?.configuration&&active.silenced&&current.key===active.id+':0'&&current.source&&!channels.has(channel))continue;
   if(!channels.has(channel))this.stop(channel);
  }
  for(const [channel,cue] of channels)this.play(channel,cue,s,rate);
 }
 pause(){this.pendingVoice=null;for(const channel of this.sources.keys())this.stop(channel);}
 stats(){
  const playing=[...this.sources.values()].filter(v=>v.source);
  const first=playing[0];
  return{active:!!first,starts:this.starts,key:first?.key??null,alert:first?.item.key??null,sounds:playing.map(v=>v.item.sound??v.item.key)};
 }
 dispose(){this.pause();this.gain.disconnect();this.buffers=null;}
}
