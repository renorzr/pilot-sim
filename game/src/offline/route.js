import {airportOf,airportRunwayId} from '../airports/registry.js';
import {sceneryCacheId,scenerySourceId} from '../regions/scenery-source.js';
import {aircraftResources} from '../aircraft/catalog.js';
import {cockpitFrameAsset} from '../views/fcu-layout.js';
import {boardingSource} from '../audio/boarding-announcement.js';
import {RADIO_PHRASES} from '../comms/phrases.js';
import {banks,selectedRunway} from '../comms/runway-radio.js';
import catalogue from '../comms/phrase-catalogue.json' with {type:'json'};
import durations from '../comms/durations.json' with {type:'json'};
import {flightPlan} from '../comms/flight-radio.js';
import {flightScripts,slot,wakeFor} from '../comms/flight-script.js';
import {RADIO_VOICE_IDS} from '../comms/pilot-voices.js';
import {flightMix} from '../failure/flight-mix.js';
import failures from '../failure/voice-assets.json' with {type:'json'};
import sirens from '../failure/sirens.json' with {type:'json'};
import {siteUrl} from '../urls.js';

export function airportGroup(airport){
 const source=scenerySourceId(airport),region=sceneryCacheId(airport);
 return {id:airport.id,region,folders:[source,...(region==='new-york'?[region]:[])],
  layout:airport.scenery.citySource?.manifestPath?.replace(/manifest\.json$/,'')};
}

// Enumerate real recipes, including first-contact suffixes and either endpoint's
// random controller. No voice is chosen (or pinned) by preparing a route.
export function routeResources(route,runways,appearance,language){
 const airports=[route.origin,route.destination].map(id=>airportOf(airportRunwayId(id,runways[id])));
 const groups=new Set(['ground','airline','training',...airports.map(a=>a.radioProfile.group)]);
 const ends=new Set(airports.map(selectedRunway).filter(Boolean));
 const urls=new Set(),add=path=>urls.add(siteUrl(path));
 const parts=plan=>plan.parts.forEach(id=>add(RADIO_PHRASES[id].file));
 const flight=route.flight,wake=wakeFor(appearance.model);
 const line=(clip,role,speakerVoice)=>{
  const base={clip,role,speakerVoice,flight};
  parts(flightPlan(base,language));
  if(role==='pilot'&&wake)parts(flightPlan({...base,suffix:wake},language));
 };
 const special=flightScripts(language);
 for(const bank of [catalogue,...banks])for(const [key,p] of Object.entries(bank.clips)){
  if(p.language!==language||!(groups.has(p.group)||p.group==='runways'&&ends.has(p.runwayId)))continue;
  const clip=key.split(':')[2];
  if(slot.test(p.text))line(clip,p.role,p.actor);
  else{
   parts(p);
   add((p.fallback??p.source).file);
  }
 }
 for(const [clip,[role,text]] of Object.entries(special)){
  if(!slot.test(text)||clip.startsWith('hongkong-')&&!groups.has('hongkong'))continue;
  for(const voice of language==='zh'?RADIO_VOICE_IDS:[null])line(clip,role,voice);
 }
 for(const id of Object.keys(durations))if(id.startsWith('call-'))add('assets/radio/'+id+'.mp3');
 for(const [key,asset] of Object.entries(failures.mixes[language])){
  if(!key.startsWith('procedural.')&&!key.includes('.generic.'))continue;
  add(asset.path);
  const mix=flightMix(asset,flight,language);
  if(!mix.dynamic)continue;
  add(sirens.stems[mix.kind].path);
  for(const event of mix.events){
   if(event.recipe)parts(event.recipe);
   else if(event.tracks)event.tracks.forEach(t=>add(t.path));
   else add(event.sourcePath);
  }
 }
 const boarding=boardingSource(route);
 if(boarding)urls.add(boarding);
 const {model,paint,transcoder}=aircraftResources(appearance);
 urls.add(model);urls.add(paint.url);urls.add(aircraftResources(appearance,4096).paint.url);
 urls.add(cockpitFrameAsset(appearance));
 for(const file of ['basis_transcoder.js','basis_transcoder.wasm'])urls.add(transcoder+file);
 return {airports:[route.origin,route.destination],boarding,urls:[...urls]};
}
