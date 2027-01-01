import {airportOf,runwayOptions} from '../airports/registry.js';
import {AIRLINE_AIRCRAFT,readAirlineAppearance,runwayAvailability} from './aircraft-selection.js';
import {drawTimePlan} from './airline.js';

// Dispatch checks are per runway frame. Cache the static geometry checks by
// airport and direction, so a map selection never scans a Cartesian product.
const ends=new Map();
function runwayChoices(id,model,departure){
 const key=[id,model,departure].join('/');
 if(!ends.has(key)){
  const statuses=runwayOptions(id).map(r=>({id:r.id,...runwayAvailability(id,model,r.id,departure,departure)}));
  const choices=statuses.filter(r=>r.available).map(r=>r.id);
  ends.set(key,{choices,failure:choices.length?null:statuses[0]});
 }
 return ends.get(key);
}

export function routeAircraft(route,model){
 if(!route)return {model,available:false,reason:'该航线尚未开放'};
 const from=runwayChoices(route.origin,model,true),to=runwayChoices(route.destination,model,false);
 const failure=from.failure||to.failure;
 return {model,available:!failure,reason:failure?.reason,iata:failure?.iata,origin:from.choices,destination:to.choices};
}
export const routeFleet=route=>AIRLINE_AIRCRAFT.map(({model})=>routeAircraft(route,model));

export function selectModel(current,fleet,requested=current?.model){
 const selected=fleet.find(p=>p.available&&p.model===requested)??fleet.find(p=>p.available&&p.model==='a320')??fleet.find(p=>p.available);
 if(!selected||selected.model===current?.model)return current;
 return readAirlineAppearance(null,selected.model);
}
export function adjacentModel(current,fleet,direction){
 const available=fleet.filter(p=>p.available);
 if(!available.length)return current;
 const i=available.findIndex(p=>p.model===current.model);
 return selectModel(current,fleet,available[(i+direction+available.length)%available.length].model);
}

export const randomSettings=Object.freeze({origin:'random',destination:'random',time:'random',events:'random'});
export const nightAvailable=route=>[route.origin,route.destination].every(id=>airportOf(id).scenery?.fixedNight);

// Reserve the two actual frames for the offline check. Until launch, no
// lighting or event draws are needed. Keep valid results independently.
export function prepareDispatch(route,aircraft,previous={},changes={},random=Math.random){
 if(!aircraft.available)return null;
 const settings={...randomSettings,...previous.settings,...changes};
 const runways={};
 for(const end of ['origin','destination']){
  const id=route[end],choices=aircraft[end];
  const same=previous[end]===id;
  if((!same&&!(end in changes))||!choices.includes(settings[end]))settings[end]='random';
  const prior=same&&previous.settings?.[end]===settings[end]?previous.runways?.[id]:null;
  runways[id]=settings[end]!=='random'?settings[end]:choices.includes(prior)?prior:choices[Math.floor(random()*choices.length)];
 }
 const night=nightAvailable(route);
 if(settings.time!=='day'&&!(night&&settings.time==='night'))settings.time='random';
 if(settings.events!=='off')settings.events='random';
 const plan=previous.timePlan;
 const valid=plan&&[plan.departure,plan.arrival].every(t=>t==='day'||night&&t==='night')&&
  (route.estimatedMinutes>180||plan.departure===plan.arrival);
 const unchanged=['origin','destination'].every(end=>route[end]===previous[end]&&previous.runways?.[route[end]]===runways[route[end]]);
 return {origin:route.origin,destination:route.destination,runways:unchanged?previous.runways:runways,settings,
  timePlan:valid&&settings.time===previous.settings?.time?plan:undefined,
  eventSeed:settings.events===previous.settings?.events?previous.eventSeed:undefined};
}

export function resolveDispatch(route,prepared,random=Math.random){
 const {settings}=prepared;
 const time=settings.time==='random'&&!nightAvailable(route)?'day':settings.time;
 const timePlan=prepared.timePlan??(time==='random'?drawTimePlan(route.estimatedMinutes,random):{departure:time,arrival:time});
 const randomEvents=settings.events==='random';
 const eventSeed=randomEvents?prepared.eventSeed??Math.floor(random()*2**32):undefined;
 return {...prepared,timePlan,randomEvents,eventSeed};
}
