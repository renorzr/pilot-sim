// Original procedural turbine-failure sound: two impacts and a decaying shaft.
export function qf32FailureWave(rate=24000){const out=new Float32Array(rate*7);let seed=5291,phase=0;for(let i=0;i<out.length;i++){const t=i/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const noise=seed/2147483648-1;let value=0;for(const at of[0,.38]){const a=t-at;if(a>=0)value+=(Math.sin(a*2*Math.PI*62)*.5+noise*.18)*Math.exp(-a*13);}phase+=2*Math.PI*(65+250*Math.exp(-t/1.4))/rate;value+=Math.sin(phase)*.09*Math.exp(-t/1.8)+noise*.04*Math.exp(-t/1.2);out[i]=Math.tanh(value)*Math.min(1,t*1000);}return{rate,channels:[out]};}
export class Qf32FailureAudio{
 constructor(context){this.context=context;this.gain=context.createGain();this.gain.connect(context.destination);const wave=qf32FailureWave(context.sampleRate);this.buffer=context.createBuffer(1,wave.channels[0].length,wave.rate);this.buffer.copyToChannel(wave.channels[0],0);}
 update(s,playing,{exterior=false,duck=1}={}){const q=s.qf32,age=q?.triggered?s.time-q.triggeredAt:Infinity;if(!playing||age<0||age>=7){this.stop();return;}this.gain.gain.value=(exterior?.42:.24)*duck;const rewind=this.lastAge!==undefined&&age<this.lastAge-.05;this.lastAge=age;if(this.source&&!rewind)return;if(rewind)this.stop();const source=this.context.createBufferSource();source.buffer=this.buffer;source.connect(this.gain);source.onended=()=>{if(this.source===source)this.source=null;};source.start(0,Math.min(6.99,age));this.source=source;}
 stop(){if(this.source){this.source.onended=null;try{this.source.stop();}catch{}this.source.disconnect();this.source=null;}}
 reset(){this.stop();this.lastAge=undefined;}
 dispose(){this.reset();this.gain.disconnect();}
}
