import incapAssets from'./history/sichuan/incapacitation-assets.json'with{type:'json'};
import{siteUrl}from'./urls.js';
import{incapacityVisual}from'./history/sichuan/incapacitation.js';
import {SichuanAudio}from'./audio/sichuan.js';
import {Qf32FailureAudio}from'./audio/qf32-failure.js';
import {AlertAudio} from './audio/alerts.js';
import {CommsPlayback} from './comms/playback.js';
import {FlightSoundscape} from './audio/soundscape.js';
import {FailureAudio} from './audio/failure-audio.js';
export class EngineAudio {
  constructor() { this.context = null; this.muted = false;this.comms=new CommsPlayback();this.failure=new FailureAudio();this.rescue=new FailureAudio();this.incapacity=new FailureAudio(); }
  async start() {
    this.comms.resume();
    this.failure.blocked=false;
    this.rescue.blocked=false;this.incapacity.blocked=false;
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.context = new AudioContext();this.comms.connect(this.context);this.failure.connect(this.context);this.rescue.connect(this.context);this.incapacity.connect(this.context);
      this.sichuan=new SichuanAudio(this.context);this.qf32Failure=new Qf32FailureAudio(this.context);this.soundscape=new FlightSoundscape(this.context);this.alerts=new AlertAudio(this.context,this.context.destination);
    }
    if (this.context.state === 'suspended') await this.context.resume();
  }
  update(state, playing,rate=1,listener={}) {
    const inc=!state.result?state.sichuan?.incapacitation:null,cockpit=inc?incapacityVisual(state).cockpit:1;
    if(inc||listener.rescue)this.comms.pause();else this.comms.update(state,playing,this.muted,rate,{exterior:listener.replay||(listener.radioExterior??listener.exterior??false),replay:!!listener.replay});
    if(inc&&listener.replay&&Math.abs((this.incapacity.media?.currentTime||0)-inc.elapsed)>.3)this.incapacity.pause();
    if(inc){const language=state.radio.language==='en'?'en':'zh',asset=incapAssets.clips[language][inc.awaken?'wake':'lost'];this.incapacity.update({id:`${state.levelId}:${state.sichuan.blackouts}:${inc.at}:${language}:${state.replayAudio?.segment??'live'}`,src:siteUrl(asset.path),asset,active:true,started:true,elapsed:inc.elapsed,paused:!playing},{audible:playing,muted:this.muted});}else this.incapacity.stop();
    if (!this.context) return;
    const safety=!this.comms.callout.paused&&!this.comms.callout.ended;
    const radio=!this.comms.radio.paused&&!this.comms.radio.ended;
    this.alerts.update(state,playing&&!this.muted&&!listener.rescue&&cockpit>0,{duck:cockpit*(safety?.3:radio?.6:1),rate});
    this.sichuan?.update(state,playing&&!this.muted,{...listener,duck:cockpit*(safety?.4:radio?.65:1)});
    this.qf32Failure?.update(state,playing&&!this.muted,{...listener,duck:cockpit*(safety?.4:radio?.65:1)});
    this.soundscape.update(state,playing&&!this.muted,{...listener,duck:cockpit*(listener.duck??(safety?.42:radio?.72:1))});
  }
  say(text) {
    if(this.comms.say(text))return;
    if(!text||this.muted||!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
    if(!window.speechSynthesis.getVoices().length)return;
    const voice=new SpeechSynthesisUtterance(text);voice.lang='en-US';voice.rate=1;voice.volume=.65;
    window.speechSynthesis.speak(voice);
  }
  cancelSpeech(){this.sichuan?.stop();this.qf32Failure?.stop();this.comms.pause();this.alerts?.pause();this.soundscape?.silence();this.failure.pause();this.rescue.pause();this.incapacity.pause();window.speechSynthesis?.cancel();}
  resetSpeech(){this.sichuan?.reset();this.qf32Failure?.reset();this.comms.reset();this.alerts?.pause();this.soundscape?.reset();this.failure.stop();this.rescue.stop();this.incapacity.stop();window.speechSynthesis?.cancel();}
  prepareRescue(plan){this.comms.reset();this.rescue.prepare(plan);window.speechSynthesis?.cancel();}
  updateRescue(plan,visible=true){this.rescue.update(plan,{audible:visible,muted:this.muted});}
  rescuePlaybackState(){return this.rescue.state(this.muted);}
  stopRescue(){this.rescue.stop();}
  prepareFailure(plan){this.failure.prepare(plan);}
  updateFailure(plan,visible=true){this.failure.update(plan,{audible:visible,muted:this.muted});}
  failurePlaybackState(){return this.failure.state(this.muted);}
  stopFailure(){this.failure.stop();}
  subscribeRadioEnd(listener){
    const element=this.comms.radio;
    // A seek or source change can restart the same recorded line.
    const events=['ended','playing','seeking','emptied','error'];
    for(const event of events)element.addEventListener(event,listener);
    return ()=>{for(const event of events)element.removeEventListener(event,listener);};
  }
  replayTime(){if(!this.muted&&this.context?.state==='running')return this.comms.replayTime();}
  radioPlaybackState(){const media=this.comms.radioPlaybackState();return{...media,bypass:this.muted||this.context?.state!=='running'||this.comms.blocked||media.failed};}
  stats(){return {...this.comms.stats(),sichuan:this.sichuan?.stats(),soundscape:this.soundscape?.stats(),alerts:this.alerts?.stats(),failure:this.failure.stats(),rescue:this.rescue.stats(),incapacitation:this.incapacity.stats()};}
  dispose() { this.sichuan?.dispose();this.qf32Failure?.dispose();this.comms.dispose();this.alerts?.dispose();this.soundscape?.dispose();this.cancelSpeech();this.failure.dispose();this.rescue.dispose();this.incapacity.dispose();this.context?.close(); }
}
