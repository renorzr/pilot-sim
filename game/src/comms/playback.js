import {ci605CallValid,ci605AudioStarted} from '../history/ci605/rollout.js';
import {flightPlan} from './flight-radio.js';
import {clipUrl,calloutClip} from './radio.js';
import {RadioPresets} from './radio-presets.js';
import {radioVoiceFor} from './pilot-voices.js';
import {radioPhrasePlan,radioPhrasePrefetch,phraseSourceUrl,RADIO_PHRASE_VERSION} from './phrases.js';
import {PhraseAudioCache} from './phrase-audio.js';
import {siteUrl} from '../urls.js';
function validCi605Line(s,line){
 return line.storyRound?!s.result&&line.storyRound===s.kaiTak?.round&&line.storyStage===s.ci605?.story?.stage:
  ci605CallValid(s,line);
}
export class CommsPlayback {
 constructor(){this.radio=new Audio();this.callout=new Audio();this.radio.crossOrigin=this.callout.crossOrigin='anonymous';this.radio.preload=this.callout.preload='auto';this.key=null;this.prepared=null;this.blocked=false;this.played=0;this.running=false;this.requests=new WeakSet();
  this.mediaEvents=['playing','pause','ended','emptied','loadeddata','canplay','waiting'];this.onRadioEvent=event=>{
   if(this.intercom&&(event.type==='loadeddata'||event.type==='playing')){
    const {state,line}=this.intercom;
    if(state.radio.active===line&&state.radio.language===this.language&&validCi605Line(state,line)){
     if(event.type==='loadeddata')this.play(this.radio);
     else if(!this.radio.paused){
      if(line.storyRound)line.audioSource??={onset:state.time,language:this.language};
      else ci605AudioStarted(state,line);
     }
    }
   }
   this.updateEffects();
  };
  for(const event of this.mediaEvents)this.radio.addEventListener?.(event,this.onRadioEvent);
 }
 connect(context){if(!this.effects){this.effects=new RadioPresets(context,this.radio);this.effects.setPreset('vhf');this.phrases=new PhraseAudioCache();this.key=null;}}
 skipFlight(line,message){
  this.mediaMissing=true;
  console.error('Skipping flight radio',line.clip,message);
  this.onFlightError?.(message);
 }
 sourceFor(line,actor,{replay=false}={}){
  if(line.flight){
   this.sourceUrl=null;this.assembly='flight';this.phraseCount=0;
   if(!this.phrases)return null;
   const plan=flightPlan(line,this.language);
   this.phraseCount=plan.parts.length;
   if(plan.key!==line.audioSource?.version){
    this.skipFlight(line,'Incompatible flight recording');
    return null;
   }
   const ready=this.phrases.ready(plan);
   if(!ready){
    // Never start the legacy whole take while the correct flight loads.
    const key=this.key,serial=this.loadSerial;
    this.loading=true;
    this.phrases.prepare(plan).then(url=>{
     if(serial!==this.loadSerial||key!==this.key)return;
     this.loading=false;
     if(!url){this.skipFlight(line,this.phrases.joined.get(plan.key)?.error??'Assembly failed');return;}
     this.phrases.protect(url);
     this.radio.src=url;
     if(replay)this.radio.currentTime=Math.max(0,this.simTime-(line.audioSource.onset??line.started));
     if(this.running)this.play(this.radio);
    });
   }
   return ready;
  }
  const original=clipUrl(line.clip,this.language,actor,line.role==='pilot'?'clean':'radio');
  this.assembly='original';this.phraseCount=0;this.sourceUrl=original;
  const plan=this.phrases&&radioPhrasePlan(line.clip,this.language,actor);
  if(!plan)return original;
  const recorded=replay&&line.audioSource?.language===this.language&&line.audioSource?.actor===plan.actor?line.audioSource:null;
  if(recorded?.kind==='whole' && (recorded.sha256===plan.source.sha256 || recorded.sha256===plan.fallback?.sha256)){
   this.assembly='recorded-whole';this.sourceUrl=siteUrl(`${recorded.file}?v=${recorded.sha256.slice(0,16)}`);return this.sourceUrl;
  }
  const ready=plan.parts.length?this.phrases.ready(plan):null;
  const backup=plan.fallback??plan.source;
  this.sourceUrl=phraseSourceUrl({...plan,source:backup});this.phraseCount=plan.parts.length;
  if(plan.parts.length)this.phrases.warm([plan]);
  this.assembly=ready?'phrases':plan.fallback?'phrases-file':plan.parts.length?'source-loading':'shared-whole';
  // Record only the audio choice, without changing any flight state or timing.
  // Replays keep the original whole take if it played during a cold download.
  if(!replay)line.audioSource={...(!ready?backup:{}),kind:ready?'phrases':'whole',version:RADIO_PHRASE_VERSION,language:this.language,actor:plan.actor};
  return ready||this.sourceUrl;
 }
 updateEffects(){this.effects?.update(this.running&&this.hasRadioLine&&!this.radio.paused&&!this.radio.ended&&this.radio.readyState>=2,this.running,this.radio.volume/.7);}
 play(media){
  if(!media.paused||media.ended||this.requests.has(media)||this.blocked)return;
  this.requests.add(media);const p=media.play();
  p?.then(()=>{this.played++;}).catch(e=>{if(e.name==='NotAllowedError')this.blocked=true;}).finally(()=>this.requests.delete(media));
 }
 // The media clock continues during a long WebGL frame. Only trust a
 // decoded line in the active replay, never a pending seek or paused replay.
 replayTime(){
  if(this.loading||this.mediaMissing||!this.running||!this.replayDomain||!this.radioLine||this.radio.readyState<2||
     this.radio.seeking||this.radio.error||this.blocked||this.radio.paused&&!this.radio.ended)return;
  return (this.radioLine.onset??this.radioLine.started)+this.radio.currentTime/this.radio.playbackRate;
 }
 update(s,playing,muted,rate=1,{exterior=false,replay=false}={}){
  const audio=s.replayAudio;
  const span=audio?.radioSpan!=null?'taca:'+audio.radioSpan:audio?.segment+':'+audio?.attempt;
  const domain=replay?`${span}:${audio?.cycle??0}:${audio?.epoch??0}`:null;
  const jump=replay&&s.time-this.simTime>.8;
  const aligned=jump&&Math.abs(s.time-this.replayTime())<.15;
  const seek=replay&&(this.replayDomain!==domain||playing&&!muted&&!this.running||
   s.time<this.simTime-1e-5||jump&&!aligned);
  this.replayDomain=domain;
  this.simTime=s.time;this.running=playing&&!muted;
  this.language=s.radio?.language||'zh';
  this.pilotVoice=s.radio?.pilotVoice??null;
  this.towerVoice=s.radio?.towerVoice??null;
  this.copilotVoice=s.radio?.copilotVoice??null;
  if(this.phrases&&!s.ci605?.story&&!s.taca110&&!s.historical&&!s.qf32&&!s.sichuan&&!s.af447&&!s.ural178&&!s.cx780){
   const warmKey=[this.language,this.pilotVoice,this.towerVoice,s.airportId,!!s.airline].join(':');
   // The active line is prepared by sourceFor after checking the recorded
   // recipe version. Only predict the suffix for still-pending calls.
   const imminent=[...s.radio?.pending?.slice(0,4)||[]].filter(Boolean).map(l=>l.flight?flightPlan(l.role!=='pilot'||s.radio.contacts?.[l.unit]?l:{...l,suffix:l.wake},this.language):radioPhrasePlan(l.clip,this.language,this.language==='zh'?l.speakerVoice??radioVoiceFor(s.radio,l.role):null));
   this.phrases.warm(imminent);
   if(this.warmKey!==warmKey&&!s.airline?.flight&&!s.trainingFlight){this.warmKey=warmKey;this.phrases.warm(radioPhrasePrefetch(s));}
  }
  const line=s.radio?.active,actor=this.language==='zh'?line?.speakerVoice??radioVoiceFor(s.radio,line?.role):null;
  this.intercom=(line?.ci605Roll||line?.storyRound)&&!replay&&this.running?{state:s,line}:null;
  const internal=line?.channel==='intercom'||line?.role==='copilot',pa=line?.channel==='pa';
  this.effects?.setMask?.(!!s.sichuan?.maskEffective&&line?.role!=='tower'&&line?.role!=='pa');
  this.hasRadioLine=!!line;this.cleanPilot=internal||line?.role==='pilot'&&!exterior&&!pa;
  const preset=pa?'pa':'vhf';if(this.effects?.preset!==preset)this.effects?.setPreset?.(preset);this.effects?.setDry?.(this.cleanPilot);this.radioEmergencyPilot=!!line?.emergency&&line.role==='pilot';const key=line?`${this.language}:${actor??''}:${line.id}:${line.clip}:${line.started}:${line.flight?.number??''}:${line.flight?line.audioSource?.version:''}`:null;
  this.radioLine=line?{id:line.id,language:this.language,clip:line.clip,started:line.started,onset:line.audioSource?.onset}:null;
  // Decode the intercom take on the idle player during the two impacts.
  const preparing=!line&&!replay&&s.qf32&&s.radio.pending?.[0]?.clip==='qf32-failure';
  const roll=s.ci605?.roll;
  const prepareDisarm=!line&&!replay&&roll?.injectedAt&&!roll.ended&&!roll.nextCall&&s.autoBrakeDisarmed;
  const prepared=preparing?clipUrl('qf32-failure',this.language):prepareDisarm?clipUrl('ci605-disarm',this.language):null;
  if(key!==this.key||seek||prepared!==this.prepared){
   this.radio.pause();
   this.key=key;this.loadSerial=(this.loadSerial||0)+1;this.loading=false;
   this.mediaMissing=false;
   const url=line?this.sourceFor(line,actor,{replay}):prepared;
   this.phrases?.protect(line?url:null);
   if(url){
    if(seek||url!==this.prepared){
     this.radio.src=url;
     this.radio.currentTime=replay?Math.max(0,s.time-(line.audioSource?.onset??line.started))*(s.radio?.presentationRate||1):(line?.played??0);
    }
   }else{
    this.mediaMissing=!!line&&!this.loading&&(!line.flight||!!this.phrases);
    this.radio.removeAttribute('src');
   }
   this.prepared=prepared;
   if(!line){this.assembly=null;this.sourceUrl=null;this.phraseCount=0;}
  }
  this.radio.playbackRate=rate*(s.radio?.presentationRate||1);this.callout.playbackRate=rate;
  this.radio.muted=this.callout.muted=muted;
  if(this.callout.src.includes('/call-stall.mp3')&&!s.stallWarning?.active){this.callout.pause();this.callout.removeAttribute('src');this.callout.load?.();this.calloutPriority=0;}
  this.radio.volume=((this.callout.paused||this.callout.ended)?0.7:0.15)*(internal&&exterior&&!replay?(s.historical?.mode==='challenge'?0:.55):1);this.callout.volume=.85;
  if(!this.running){this.radio.pause();this.callout.pause();this.effects?.silence();return;}
  // Let the media clock run. Chasing the simulation with a seek each frame
  // can repeatedly reset MP3 decoding after pause (notably without HTTP Range).
  // Pause/rate control keep normal playback aligned; stale lines are discarded
  // by the event queue instead of seeking inside an active transmission.
  // Don't leave a pending play() on a cold intercom clip. Check the live
  // rollout at loadeddata, or here if already decoded on resume.
  const ready=!(line?.ci605Roll||line?.storyRound)||replay||this.radio.readyState>=2&&validCi605Line(s,line);
  if(ready&&line&&(!line.flight||this.phrases)&&!this.mediaMissing&&!this.loading)this.play(this.radio);
  if(this.calloutPriority>=2&&this.callout.src&&!this.callout.ended&&s.time-this.calloutStarted<Math.max(this.callout.duration||5,5))this.play(this.callout);
  this.updateEffects();
 }
 say(text){const clip=calloutClip(text);if(!clip||!this.running)return false;const priority=/call-stall/.test(clip)?4:/pull-up|wind-shear|all-engines/.test(clip)?3:/terrain|engine-one/.test(clip)?2:1;if(this.radioEmergencyPilot&&/^(call-h[0-9]|call-ap-on|call-checklist)/.test(clip))return true;if(!this.callout.paused&&!this.callout.ended&&priority<(this.calloutPriority||0))return true;this.calloutPriority=priority;this.calloutStarted=this.simTime||0;this.callout.pause();this.callout.src=clipUrl(clip);this.callout.currentTime=0;this.play(this.callout);return true;}
 resume(){this.blocked=false;}
 radioPlaybackState(){return{...this.radioLine,elapsed:this.loading?0:this.radio.currentTime,loading:this.loading||this.radio.readyState<2&&this.radio.currentTime===0,ended:!this.loading&&this.radio.ended,failed:this.mediaMissing||!this.loading&&!!this.radio.error,rate:this.radio.playbackRate};}
 pause(){this.running=false;this.intercom=null;this.radio.pause();this.callout.pause();this.effects?.silence();}
 reset(){this.loadSerial++;this.loading=false;this.pause();this.prepared=null;this.key=null;this.replayDomain=null;this.simTime=undefined;this.hasRadioLine=false;this.radioLine=null;this.calloutPriority=0;this.assembly=null;this.sourceUrl=null;this.phraseCount=0;this.warmKey=null;this.phrases?.protect(null);this.radio.removeAttribute('src');this.callout.removeAttribute('src');this.radio.load?.();this.callout.load?.();}
 stats(){return{language:this.language,pilotVoice:this.pilotVoice,towerVoice:this.towerVoice,copilotVoice:this.copilotVoice,mediaMissing:!!this.mediaMissing,radioClip:this.radioLine?.clip??null,radioAssembly:this.assembly??null,radioPhraseCount:this.phraseCount||0,radioSourceUrl:this.sourceUrl??null,radioPhraseCache:this.phrases?.stats()??null,radioEffect:!!this.effects&&!this.cleanPilot,radioPreset:this.cleanPilot?'dry':this.effects?.preset??null,radioSignalRms:this.effects?.level()||0,radioVolume:this.radio.volume,calloutPriority:this.calloutPriority||0,calloutTime:this.callout.currentTime,calloutDuration:Number.isFinite(this.callout.duration)?this.callout.duration:0,calloutPaused:this.callout.paused,carrierGain:this.effects?.carrierGain.gain.value||0,crackleGain:this.effects?.crackleGain.gain.value||0,pttClicks:this.effects?.clicks||0,radioSrc:this.radio.currentSrc,radioTime:this.radio.currentTime,radioPlaybackRate:this.radio.playbackRate,radioDuration:Number.isFinite(this.radio.duration)?this.radio.duration:0,radioPaused:this.radio.paused,radioReadyState:this.radio.readyState,radioEnded:this.radio.ended,contextState:this.effects?.context.state,calloutSrc:this.callout.currentSrc,played:this.played,blocked:this.blocked};}
 dispose(){this.reset();for(const event of this.mediaEvents)this.radio.removeEventListener?.(event,this.onRadioEvent);this.effects?.dispose();this.phrases?.dispose();}
}
