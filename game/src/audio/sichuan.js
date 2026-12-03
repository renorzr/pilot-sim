// Original procedural open-windshield wind, impact and mask breathing.
export class SichuanAudio{
 constructor(context){this.c=context;this.nodes=[];const noise=context.createBuffer(1,context.sampleRate*2,context.sampleRate),a=noise.getChannelData(0);let seed=8633;for(let i=0;i<a.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;a[i]=seed/2147483648-1;}this.buffer=noise;
  for(const[role,freq]of[['wind',450],['breath',900]]){const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();source.buffer=noise;source.loop=true;filter.type='bandpass';filter.frequency.value=freq;filter.Q.value=role==='wind'?.35:.8;gain.gain.value=0;source.connect(filter);filter.connect(gain);gain.connect(context.destination);source.start();this[role]=gain;this.nodes.push({source,filter,gain});}
  const hit=context.createBuffer(1,context.sampleRate*1.2,context.sampleRate),b=hit.getChannelData(0);for(let i=0;i<b.length;i++){const t=i/context.sampleRate;b[i]=(Math.sin(t*2*Math.PI*(90-t*35))*.65+a[i%a.length]*.35)*Math.exp(-t*10)+a[i%a.length]*.09*Math.exp(-t*3);}this.hit=hit;
 }
 update(s,playing,{exterior=false,distance=85,duck=1}={}){const q=s.sichuan,c=this.c,t=c.currentTime;if(!q||!playing){this.wind.gain.setTargetAtTime(0,t,.04);this.breath.gain.setTargetAtTime(0,t,.04);this.stopHit();this.key=null;return;}
  const gain=duck*(exterior?Math.min(1,35/Math.max(10,distance)):.95),wind=q.broken?Math.min(.27,.1+(s.airData?.ias||0)/1000)*gain:0,breath=!exterior?(q.maskFitted?.065:Math.max(0,(q.coldStress||0)-.12)*.07)*Math.max(0,Math.sin((s.time%3.8)/3.8*Math.PI*2))*(1+(q.coldStress||0)*.35*Math.sin(s.time*19)):0;this.wind.gain.setTargetAtTime(wind,t,.06);this.breath.gain.setTargetAtTime(breath*duck,t,.04);
  const age=s.time-q.brokenAt;if(this.lastTime!=null&&(s.time<this.lastTime||s.time-this.lastTime>1)){this.stopHit();this.key=null;}this.lastTime=s.time;
  if(q.broken&&age>=0&&age<this.hit.duration&&this.key!==q.brokenAt){this.stopHit();const source=c.createBufferSource(),g=c.createGain();source.buffer=this.hit;g.gain.value=.6*gain;source.connect(g);g.connect(c.destination);source.start(0,age);this.source=source;this.hitGain=g;this.key=q.brokenAt;}
  this.values={wind,breath,maskEffective:!!q.maskEffective};
 }
 stopHit(){if(this.source){try{this.source.stop();}catch{}this.source.disconnect();this.hitGain.disconnect();this.source=null;}}
 stop(){for(const{gain}of this.nodes)gain.gain.value=0;this.stopHit();}
 reset(){this.stop();this.key=null;this.lastTime=null;}
 stats(){return this.values||{wind:0,breath:0,maskEffective:false};}
 dispose(){this.stop();for(const{source,filter,gain}of this.nodes){source.stop();source.disconnect();filter.disconnect();gain.disconnect();}}
}
