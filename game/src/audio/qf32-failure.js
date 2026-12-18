import {SECOND_IMPACT,FAILURE_REPORT} from '../history/qf32/timing.js';

// Two pressure fronts with a short metal crack and a slower, falling bass resonance.
export function qf32FailureWave(rate=24000){
 const out=new Float32Array(rate*7);
 let seed=5291,phase=0;
 const impacts=[0,SECOND_IMPACT];
 for(let i=0;i<out.length;i++){
  const t=i/rate;
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const noise=seed/2147483648-1;
  let value=0;
  for(const at of impacts){
   const a=t-at;
   if(a<0)continue;
   const bass=2*Math.PI*(46*a+2.8*(1-Math.exp(-a*18)));
   const hit=.88*Math.sin(bass)*Math.exp(-a*8)+.34*noise*Math.exp(-a*26);
   const rumble=(.19*Math.sin(bass)+.09*Math.sin(2*bass))*Math.exp(-a*1.65);
   value+=(hit+rumble)*Math.min(1,a*1200);
  }
  phase+=2*Math.PI*(65+250*Math.exp(-t/1.4))/rate;
  value+=Math.sin(phase)*.09*Math.exp(-t/1.8)+noise*.04*Math.exp(-t/1.2);
  const fade=Math.exp(-Math.max(0,t-FAILURE_REPORT+.25)*3);
  out[i]=Math.tanh(value)*Math.min(1,t*1000)*fade;
 }
 return{rate,channels:[out]};
}
export class Qf32FailureAudio{
 constructor(context){this.context=context;this.gain=context.createGain();this.gain.connect(context.destination);const wave=qf32FailureWave(context.sampleRate);this.buffer=context.createBuffer(1,wave.channels[0].length,wave.rate);this.buffer.copyToChannel(wave.channels[0],0);}
 update(s,playing,{exterior=false,duck=1}={}){
  const q=s.qf32,age=q?.triggered?s.time-q.triggeredAt:Infinity;
  if(age<0||age>=7){this.reset();return;}
  if(!playing){this.stop();return;}
  this.gain.gain.value=(exterior?.62:.35)*duck;
  const rewind=this.lastAge!==undefined&&age<this.lastAge-.05;
  this.lastAge=age;
  // Web Audio can finish before a slow simulation reaches the buffer end.
  if(rewind){this.stop();this.finished=false;}
  if(this.source||this.finished)return;
  const source=this.context.createBufferSource();
  source.buffer=this.buffer;
  source.connect(this.gain);
  source.onended=()=>{
   if(this.source===source){source.disconnect();this.source=null;this.finished=true;}
  };
  source.start(0,Math.min(6.99,age));
  this.source=source;
 }
 stop(){if(this.source){this.source.onended=null;try{this.source.stop();}catch{}this.source.disconnect();this.source=null;}}
 reset(){this.stop();this.finished=false;this.lastAge=undefined;}
 dispose(){this.reset();this.gain.disconnect();}
}
