import sirens from './sirens.json' with {type:'json'};
import {incidentRecipe} from '../comms/flight-recipe.js';
import {flightDownload,PhraseAudioCache} from '../comms/phrase-audio.js';
import {trainingCall,trainingGaps} from '../comms/training-call.js';
import training from '../comms/training-voices.json' with {type:'json'};
import {callsign} from '../comms/flight-script.js';
import {pcmWave,phraseGapFrames} from '../audio/pcm-wave.js';
import {siteUrl} from '../urls.js';

// Generic accident mixes already contain two spoken identifiers and overlapping
// responders. Rebuild from the individual sources, never trim the old mix.
export function flightMix(asset,flight,language){
 if(!flight||!asset||asset.kind==='procedural')return asset;
 const events=structuredClone(asset.events),first=events[0],last=events.at(-1);
 function replace(event,actor,police=false){
  if(flight.training){
   const parts=trainingCall(flight,actor,police?'police':'tower');
   const seams=phraseGapFrames(trainingGaps(parts,language),parts.length);
   let frames=0;
   event.tracks=parts.map((id,i)=>{
    const take=training.phrases[id],offset=frames/24000;
    frames+=take.frames+(seams[i]??0);
    return {path:take.file,offset};
   });
   const name=callsign(flight.digits,language);
   const [lead,tail]=[parts[0],parts.at(-1)].map(id=>training.phrases[id].text);
   event.text=police?[lead,name,tail].join(language==='zh'?'':' '):name+'…';
   event.duration=frames/24000;
   delete event.sourcePath;
   return;
  }
  const recipe=incidentRecipe(actor,language,flight.digits,police);
  delete event.sourcePath;
  Object.assign(event,{recipe,text:recipe.text,duration:recipe.duration});
 }
 replace(first,first.voice);
 const delay=Math.max(0,first.at+first.duration+.1-events[1].at);
 for(const event of events.slice(1))event.at+=delay;
 if(last.id==='land-confirm-generic')replace(last,'field-'+language,true);
 return {kind:asset.kind,events,dynamic:true,duration:last.at+last.duration+.65,revealAt:last.at+last.duration*.78};
}

// Same envelope as ops/rescue_sirens.py. Apply after callsign substitution,
// never multiply overlapping envelopes or cut off a vehicle at a short ending.
export function sirenEnvelope(events, frames, rate){
 const {attack,release,floor,fade}=sirens.duck;
 const gain=new Float32Array(frames).fill(1);
 const fadeAt=events.at(-1).at-.2;
 for(const {at,duration} of events){
  const end=at+duration;
  const limit=Math.min(frames,Math.ceil((end+release)*rate));
  for(let i=Math.max(0,Math.ceil((at-attack)*rate));i<limit;i++){
   const t=i/rate,gap=Math.max(0,(at-t)/attack,(t-end)/release);
   gain[i]=Math.min(gain[i],floor+(1-floor)*gap);
  }
 }
 for(let i=Math.max(0,Math.floor((fadeAt-fade)*rate));i<frames;i++){
  gain[i]=Math.min(gain[i],Math.max(0,(fadeAt-i/rate)/fade));
 }
 return gain;
}

async function decodeTracks(context,events,stem,signal,onError){
 const cache=new PhraseAudioCache(),tracks=new Map(),queue=new Set([stem]);
 for(const event of events){
  if(event.recipe)for(const id of event.recipe.parts)queue.add(id);
  else if(event.tracks)for(const track of event.tracks)queue.add(track.path);
  else queue.add(event.sourcePath);
 }
 const pending=[...queue];
 async function worker(){
  while(pending.length){
   signal?.throwIfAborted();
   const path=pending.shift();
   try{
    if(cache.phrases[path]){
     tracks.set(path,await cache.part(path,true,signal));
    }else{
     const audio=await flightDownload(path,async options=>{
      const response=await fetch(siteUrl(path),options);
      if(!response.ok)throw Error('HTTP '+response.status);
      const data=await response.arrayBuffer();
      signal?.throwIfAborted();
      return context.decodeAudioData(data);
     },signal);
     tracks.set(path,audio);
    }
   }catch(error){
    signal?.throwIfAborted();
    onError(error.message);
   }
  }
 }
 try{await Promise.all([worker(),worker()]);}finally{cache.dispose();}
 for(const event of events){
  signal?.throwIfAborted();
  const {recipe}=event;
  if(recipe){
   const parts=recipe.parts.map(id=>tracks.get(id));
   if(parts.every(Boolean))tracks.set(recipe.key,await context.decodeAudioData(pcmWave(parts,recipe.seams)));
  }
  event.failed=event.tracks?event.tracks.some(t=>!tracks.has(t.path)):!tracks.has(recipe?.key??event.sourcePath);
 }
 return tracks;
}

export async function renderFlightMix(asset,signal,onError=console.error){
 const rate=24000,frames=Math.ceil(rate*asset.duration);
 const context=new OfflineAudioContext(2,frames,rate);
 const stem=sirens.stems[asset.kind];
 const tracks=await decodeTracks(context,asset.events,stem.path,signal,onError);
 signal?.throwIfAborted();
 const compressor=context.createDynamicsCompressor();
 compressor.connect(context.destination);
 for(const event of asset.events){
  if(event.failed)continue;
  const sources=event.tracks??[{path:event.recipe?.key??event.sourcePath,offset:0}];
  for(const {path,offset} of sources){
   const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
   source.buffer=tracks.get(path);
   filter.type='bandpass';filter.frequency.value=1550;filter.Q.value=.65;
   gain.gain.value=event.role==='background'?.12:.9;
   source.connect(filter).connect(gain).connect(compressor);
   source.start(event.at+offset);
  }
 }
 const speech=await context.startRendering();
 signal?.throwIfAborted();
 // Add the stereo stem outside the speech compressor so it cannot pump
 // the voices. Leave headroom with one linked gain for both channels.
 const bed=tracks.get(stem.path),duck=sirenEnvelope(asset.events,frames,rate);
 const samples=new Float32Array(2*frames);
 let peak=0;
 for(let channel=0;channel<2;channel++){
  const voice=speech.getChannelData(channel),vehicles=bed?.getChannelData(channel)??[];
  for(let i=0;i<frames;i++){
   const value=voice[i]+(i<vehicles.length?vehicles[i]*duck[i]:0);
   samples[2*i+channel]=value;
   peak=Math.max(peak,Math.abs(value));
  }
 }
 const scale=32767*Math.min(1,.88/peak);
 const pcm=Int16Array.from(samples,v=>Math.round(v*scale));
 return new Blob([pcmWave([new Uint8Array(pcm.buffer)],0,rate,2)],{type:'audio/wav'});
}
