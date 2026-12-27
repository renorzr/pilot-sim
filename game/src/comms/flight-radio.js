import {flightRecipe} from './flight-recipe.js';
import {airportBaseId} from '../airports/registry.js';
import {callsign,slot,slotParts,suffixes,wakeFor,flightScripts} from './flight-script.js';
import {radioPhrasePlan,RADIO_PHRASES} from './phrases.js';
import bank from './flight-voices.json' with {type:'json'};

const special={zh:flightScripts('zh'),en:flightScripts('en')};
const services={
 ground:['preparation','taxi','holding','ground-speed','ground-stop','arrival-taxi','parked'],
 tower:['lineup','takeoff','approach','final','goaround','reapproach','touchdown','runway-exit'],
 departure:['departure-climb','departure-turn'],
 center:['cruise-ready','cruise-climb','enroute-continue'],
 approach:['arrival-brief','destination-established','arrival-final'],
};
const handoffs=new Map(Object.entries(services).flatMap(([service,events])=>events.map(event=>[event,service])));
export function bindFlightLine(s,line){
 const flight=s.airline?.flight;
 if(!flight||!slot.test(line.text))return line;
 const service=handoffs.get(line.event);
 // Descent clearance can precede the coordinate-frame handoff. Both
 // arrival calls address the destination's approach controller.
 const {origin,destination}=s.airline;
 const arrival=airportBaseId(destination);
 const station=service==='center'?airportBaseId(origin)+'-'+arrival:
  service==='approach'?arrival:airportBaseId(s);
 const unit=service?station+':'+service:s.radio.unit??station+':ground';
 const speakerVoice=line.role==='tower'&&unit===arrival+':approach'?
  s.radio.towerVoices[destination]??line.speakerVoice:line.speakerVoice;
 return {...line,speakerVoice,unit,flight,wake:wakeFor(s.aircraft.model)};
}

// A cancelled queue entry never counts as a contact. The frozen line also
// travels with the replay, independently of later language/airport changes.
export function startFlightLine(r,line){
 r.unit=line.unit;
 r.contacts??={};
 if(line.role==='pilot'&&!r.contacts[line.unit]){
  line.suffix=line.wake;
  line.initialContact=true;
 }
 localizeFlightLine(line,r.language);
}
export function recordContact(r,line){
 if(line.initialContact&&!line.audioSource?.failed)r.contacts[line.unit]=true;
}
export function flightPlan(line,language){
 const {clip,role,speakerVoice,flight,suffix}=line;
 const cn=language==='zh',actor=cn?speakerVoice:role==='pilot'?'guy':'aria';
 const id=label=>bank.labels[actor+':'+role+':'+label];
 const original=radioPhrasePlan(clip,language,speakerVoice);
 const text=special[language][clip]?.[1]??original.text;
 const [before,after]=slotParts(text);
 const tone=after||suffix?'continue':'end';
 // The instruction can itself contain several reviewed runway phrases.
 const keys=original?.parts.map(key=>id(key)??key);
 const index=keys?.findIndex(key=>slot.test(RADIO_PHRASES[key].text));
 const prefix=special[language][clip]?(before?[id(clip+':0')]:[]):keys.slice(0,index);
 const tail=special[language][clip]?(after?[id(clip+':1')]:[]):keys.slice(index+1);
 const spoken=callsign(flight.digits,language)+(suffix?(cn?'':' ')+suffixes[suffix][language]:'');
 return flightRecipe({actor,role,language,digits:flight.digits,tone,suffix,before:prefix,after:tail,text:text.replace(slot,spoken)});
}
export function localizeFlightLine(line,language){
 const {key,actor,duration,text}=flightPlan(line,language);
 Object.assign(line,{text,duration,audioSource:{kind:'flight',language,actor,version:key},until:line.started+duration});
}
