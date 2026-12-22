import bank from '../comms/flight-voices.json' with {type:'json'};
import {joinPhrasePCM} from '../comms/phrase-audio.js';
import {siteUrl} from '../urls.js';

// Generic accident mixes already contain two spoken identifiers and overlapping
// responders. Rebuild from the individual sources, never trim the old mix.
export function flightMix(asset,flight,language){
 if(!flight||!asset||asset.kind==='procedural')return asset;
 const events=structuredClone(asset.events),first=events[0],last=events.at(-1);
 function replace(event,key){
  const take=bank.phrases[bank.labels[key]];
  Object.assign(event,{text:take.text,duration:take.duration,sourcePath:take.file});
 }
 replace(first,first.voice+':tower:'+flight.digits+':continue');
 const delay=Math.max(0,first.at+first.duration+.1-events[1].at);
 for(const event of events.slice(1))event.at+=delay;
 if(last.id==='land-confirm-generic')replace(last,'field-'+language+':'+flight.digits);
 return {kind:asset.kind,events,dynamic:true,duration:last.at+last.duration+.65,revealAt:last.at+last.duration*.78};
}

export async function renderFlightMix(asset){
 const rate=24000,context=new OfflineAudioContext(1,Math.ceil(rate*asset.duration),rate);
 const compressor=context.createDynamicsCompressor();
 compressor.connect(context.destination);
 const tracks=new Map();
 for(const event of asset.events){
  if(!tracks.has(event.sourcePath))tracks.set(event.sourcePath,fetch(siteUrl(event.sourcePath)).then(response=>{
   if(!response.ok)throw Error('Missing flight prelude recording');
   return response.arrayBuffer();
  }).then(data=>context.decodeAudioData(data)));
 }
 await Promise.all(tracks.values());
 for(const event of asset.events){
  const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
  source.buffer=await tracks.get(event.sourcePath);
  filter.type='bandpass';filter.frequency.value=1550;filter.Q.value=.65;
  gain.gain.value=event.role==='background'?.12:.9;
  source.connect(filter).connect(gain).connect(compressor);
  source.start(event.at);
 }
 const buffer=await context.startRendering();
 const pcm=Int16Array.from(buffer.getChannelData(0),v=>32767*Math.min(1,Math.max(-1,v)));
 return new Blob([joinPhrasePCM([new Uint8Array(pcm.buffer)],0)],{type:'audio/wav'});
}
