import {playableLevel} from './catalog.js';
import {AIRLINE_AIRCRAFT,dispatchAvailability} from './aircraft-selection.js';
import {airlineRetryOptions} from './airline.js';

const key='pilot-sim.pending-dispatch.v1';

// A pending dispatch is a selection, never a resumable simulation. Clear it
// on explicit start or exit. A restart must not loop back into heavy loading.
export function rememberDispatch(s,settings){
 try{
  if(!s?.airline){sessionStorage.removeItem(key);return;}
  const {levelId,aircraft,runways,timeOfDay,operationsSeed,landingConfig}=s;
  sessionStorage.setItem(key,JSON.stringify({settings,levelId,aircraft,runways,timeOfDay,operationsSeed,landingConfig,
   ...airlineRetryOptions(s.airline)}));
 }catch{/* Storage is optional. */}
}

export function recoverDispatch(createFlight,draft){
 try{
  const saved=JSON.parse(sessionStorage.getItem(key));
  if(!saved)return null;
  const {levelId,aircraft,runways,timeOfDay,operationsSeed,landingConfig,randomEvents,eventSeed,timePlan}=saved;
  const level=playableLevel(levelId);
  if(level?.kind!=='airline'||!AIRLINE_AIRCRAFT.some(a=>a.model===aircraft?.model))return null;
  const ends={[level.origin]:runways[level.origin],[level.destination]:runways[level.destination]};
  if(!dispatchAvailability(level,aircraft.model,{runways:ends}).available)return null;
  const lighting=value=>value==='day'||value==='night';
  const flight=createFlight(null,{levelId,aircraft,runways:ends,landingConfig,timeOfDay,
   operationsSeed:Number.isInteger(operationsSeed)?operationsSeed:undefined,
   randomEvents:randomEvents===true,eventSeed:Number.isInteger(eventSeed)?eventSeed:undefined,
   timePlan:lighting(timePlan?.arrival)&&lighting(timePlan?.departure)?{arrival:timePlan.arrival,departure:timePlan.departure}:undefined});
  if(draft){
   const {origin,destination}=level;
   const settings={origin:saved.settings?.origin===ends[origin]?ends[origin]:'random',
    destination:saved.settings?.destination===ends[destination]?ends[destination]:'random',
    time:saved.settings?.time===flight.timeOfDay?flight.timeOfDay:'random',events:randomEvents?'random':'off'};
   draft.current={step:3,planner:{origin,destination,focused:origin},appearance:flight.aircraft,
    dispatch:{origin,destination,settings,runways:ends,...airlineRetryOptions(flight.airline)}};
  }
  return flight;
 }catch{return null;}
}
