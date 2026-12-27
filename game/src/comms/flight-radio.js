import {airportBaseId} from '../airports/registry.js';
import {callsign,slot,slotParts,suffixes,wakeFor,flightScripts} from './flight-script.js';
import {radioPhrasePlan,RADIO_PHRASES} from './phrases.js';
import {trainingCall,trainingGaps} from './training-call.js';
import exercise from './training-exercise.json' with {type:'json'};
import training from './training-voices.json' with {type:'json'};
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
 const flight=s.airline?.flight??s.trainingFlight;
 if(!flight||!slot.test(line.text))return line;
 if(flight.training)return {...line,flight,text:line.text.replace(slot,callsign(flight.digits,s.radio.language))};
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
 if(line.flight.training)return localizeFlightLine(line,r.language);
 r.unit=line.unit;
 r.contacts??={};
 if(line.role==='pilot'&&!r.contacts[line.unit]){
  line.suffix=line.wake;
  line.initialContact=true;
 }
 localizeFlightLine(line,r.language);
}
export function recordContact(r,line){
 if(line.initialContact)r.contacts[line.unit]=true;
}
export function flightPlan(line,language){
 const {clip,role,speakerVoice,flight,suffix}=line;
 const cn=language==='zh',actor=cn?speakerVoice:role==='pilot'?'guy':'aria';
 const opening=flight.training&&line.event==='exercise';
 const id=label=>(opening?training:bank).labels[actor+':'+role+':'+label];
 const original=radioPhrasePlan(clip,language,speakerVoice);
 const scripted=opening?exercise[language][role==='tower'?0:1]:special[language][clip];
 const text=scripted?.[1]??original.text;
 const [before,after]=slotParts(text);
 const tone=after||suffix?'continue':'end';
 const call=flight.training?trainingCall(flight,actor,role,tone):[id(flight.digits+':'+tone)];
 if(suffix)call.push(id(suffix));
 const parts=scripted?
  [...(before?[id(clip+':0')]:[]),...call,...(after?[id(clip+':1')]:[])]:
  original.parts.flatMap(key=>slot.test(RADIO_PHRASES[key].text)?call:[id(key)??key]);
 const gapMs=flight.training?trainingGaps(parts,language):cn?90:70;
 const frames=parts.reduce((n,key)=>n+RADIO_PHRASES[key].frames,0);
 const duration=flight.training?(frames+gapMs.reduce((n,ms)=>n+ms*24,0))/24000:
  frames/24000+(parts.length-1)*gapMs/1000;
 const spoken=callsign(flight.digits,language)+(suffix?(cn?'':' ')+suffixes[suffix][language]:'');
 const version=parts.map(k=>RADIO_PHRASES[k].sha256.slice(0,16)).join(':');
 return {flight:true,key:flight.training?version+'@'+gapMs.join(','):version,parts,gapMs,actor,language,duration,text:text.replace(slot,spoken)};
}
export function localizeFlightLine(line,language){
 const {key,actor,duration,text}=flightPlan(line,language);
 Object.assign(line,{text,duration,audioSource:{kind:'flight',language,actor,version:key},until:line.started+duration});
}
