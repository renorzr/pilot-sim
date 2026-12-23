import {remainingFlapStroke} from '../sim/configuration.js';
import {setEngineStatus} from '../sim/engines.js';
import {failAutoThrust,jamFlaps,loseILS} from '../sim/systems.js';
import {createAirDataSensors,updateAirDataSensors} from '../sim/air-data-sensors.js';
import {updateRouteWeather} from '../sim/weather.js';
import {eventCatalog,eventHint} from './event-catalog.js';
export {eventNames} from './event-catalog.js';

const probabilities=[1,.4,.2];
export const drawLevels=draw=>probabilities.map(p=>draw()<p);
const pools=probabilities.map((_,i)=>Object.keys(eventCatalog).filter(k=>eventCatalog[k].level===i+1));
const finalDistances={gear:18000,flaps:12700,dual:820,shear:3500,rain:4100,storm:5200,fog:4800,mist:4200,cloud:4600,strong:4700,cross:3600};
const finalOnly=new Set(['flaps','brake','gear','ils','dual']);
const conflicts=[
 ['apOff','ap','speed'],['athrOff','thrust','speed'],['light','moderate'],
 ['cross','strong'],['rain','storm'],['mist','fog'],['sink','shear'],
 ['limit','engine','bird','dual'],['athrOff','dual'],['apOff','dual'],['ap','dual'],['thrust','dual'],
];
const idleOrRunning=(engine,planning)=>!engine.irrecoverable&&engine.health>.5&&
 (engine.status==='running'||planning&&engine.status==='off');
function applicable(s,type,planning){
 const sys=s.systems;
 switch(type){
  case 'apOff':return sys.apAvailable&&(planning||s.autoPilot);
  case 'athrOff':return sys.autoThrustAvailable&&!sys.thrustLocked&&(planning||s.autoThrust&&s.autoThrustActive);
  case 'ap':return sys.apAvailable;
  case 'thrust':return sys.autoThrustAvailable&&!sys.thrustLocked;
  case 'flaps':return !sys.flapsJammed&&s.flightEnvelope?.flapJam==null&&(planning||s.flapPosition<s.landingConfig-.05);
  case 'gear':return !sys.gearFailure&&s.flightEnvelope?.gearJam==null&&(planning||s.gearPosition<.98);
  case 'brake':return !sys.autoBrakeUnavailable;
  case 'ils':return sys.ils.localizer&&sys.ils.glideSlope;
  case 'hyd':return !sys.hydraulicFailure;
  case 'speed':return !s.airDataSensors;
  case 'dual':if(s.engines.length!==2)return false;
  // falls through
  case 'engine':case 'bird':case 'limit':return s.engines.length>=2&&!sys.thrustLimit&&s.engines.every(e=>idleOrRunning(e,planning));
  default:return true;
 }
}
export function candidates(s,level,others,phase){
 return pools[level-1].filter(type=>(phase!=='takeoff'||!finalOnly.has(type))&&applicable(s,type,!phase)&&
  !conflicts.some(group=>group.includes(type)&&others.some(e=>group.includes(e.type))));
}
const pick=(list,roll)=>list[Math.floor(roll*list.length)];
export function planAirlineEvents(s,{randomEvents=true,eventSeed}={}){
 const p={version:2,enabled:randomEvents,events:[],revision:0,exhausted:[]};
 if(!randomEvents)return p;
 let state=p.seed=(eventSeed??Math.floor(Math.random()*2**32))>>>0;
 function draw(){
  let z=state=(state+0x6D2B79F5)>>>0;
  z=Math.imul(z^(z>>>15),z|1);
  z^=z+Math.imul(z^(z>>>7),z|61);
  return ((z^(z>>>14))>>>0)/2**32;
 }
 // Reserve all three Bernoulli draws before any conditional selection.
 p.hits=drawLevels(draw);
 p.hits.forEach((hit,i)=>{
  if(!hit)return;
  const level=i+1,type=pick(candidates(s,level,p.events),draw());
  if(!type){p.exhausted.push({level,reason:'no-compatible-event'});return;}
  const phase=finalOnly.has(type)||draw()<.5?'approach':'takeoff';
  const window=phase==='takeoff'?{minFeet:550+Math.floor(draw()*140)}:
   {distanceM:(finalDistances[type]??13500)-Math.floor(draw()*250)};
  const e={id:p.seed+'-'+level,level,phase,type,...window,status:'pending',fallback:draw(),engineRoll:draw()};
  if(type==='engine'||type==='bird')e.engine=Math.floor(e.engineRoll*s.engines.length);
  p.events.push(e);
 });
 return p;
}

function activate(s,e){
 const sys=s.systems;
 switch(e.type){
  case 'ap':sys.apAvailable=false;s.autoPilot=false;break;
  case 'apOff':s.autoPilot=false;break;
  case 'athrOff':s.autoThrust=s.autoThrustActive=false;break;
  case 'thrust':failAutoThrust(s);break;
  case 'flaps':jamFlaps(s);s.vapp+=Math.ceil(remainingFlapStroke(s)*8);break;
  case 'gear':sys.gearFailure=true;sys.gearFailedAttempt=s.mission.goAroundCount||0;break;
  case 'brake':sys.autoBrakeUnavailable=true;s.autoBrake='OFF';s.autoBrakeActive=false;break;
  case 'ils':loseILS(s);break;
  case 'hyd':sys.hydraulicFailure=true;sys.brakeEffectiveness=.55;sys.spoilerEffectiveness=.55;break;
  case 'limit':sys.thrustLimit=.7;break;
  case 'speed':
   e.ap=sys.apAvailable;e.athr=sys.autoThrustAvailable;
   sys.apAvailable=sys.autoThrustAvailable=s.autoPilot=s.autoThrust=s.autoThrustActive=false;
   s.airDataSensors=createAirDataSensors();break;
  case 'bird':s.engines[e.engine].health=.32;s.engines[e.engine].damageCause='bird';break;
  case 'engine':setEngineStatus(s,e.engine,'failed');break;
  case 'dual':
   s.autoPilot=sys.apAvailable=false;
   s.engines.forEach((_,i)=>setEngineStatus(s,i,'failed'));
   sys.autoThrustAvailable=s.autoThrust=s.autoThrustActive=false;sys.emergencyPower=true;break;
  default:
   (s.weather.routeCells??={})[e.id]={type:e.type,start:s.time,duration:eventCatalog[e.type].duration};
 }
 e.firedAt=s.time;e.status='active';
}

export function advanceAirlineEvents(s,height){
 const a=s.airline,p=a?.eventPlan;
 if(!p?.events.length||p.enabled===false)return;
 for(const e of p.events){
  if(e.status!=='pending'||s.goAround||s.result||s.landed)continue;
  if(e.phase==='takeoff'){
   if(a.phase==='departure')continue;
   if(a.phase!=='climb'||height>(e.type==='shear'?900:3000)){e.status='missed';p.revision++;continue;}
   if(!s.ground?.takeoffCleared||!s.airborne||height<e.minFeet||s.verticalSpeed<=0)continue;
  }else{
   if(a.phase!=='approach'||s.mode!=='landing'||s.route?.active&&!s.route.inFinal)continue;
   if(!s.airborne||s.z>e.distanceM||Math.abs(s.x)>1500||height<100)continue;
   if(e.type==='shear'&&height>900)continue;
   if(e.type==='gear'&&!s.gear&&s.gearPosition<.98)continue;
  }
  if(!applicable(s,e.type,false)){
   const other=p.events.filter(v=>v!==e&&!['missed','conflict'].includes(v.status));
   const replacement=e.level&&pick(candidates(s,e.level,other,e.phase).filter(k=>
    (k!=='gear'||s.gear)&&(k!=='shear'||height<=900)&&(k!=='dual'||s.z<=finalDistances.dual)),e.fallback);
   if(!replacement){e.status='conflict';e.reason='no-compatible-event';p.revision++;continue;}
   e.originalType=e.type;e.type=replacement;delete e.engine;
   if(['engine','bird'].includes(e.type))e.engine=Math.floor(e.engineRoll*s.engines.length);
  }
  activate(s,e);p.revision++;
 }
 updateRouteWeather(s.weather,s.time);
 const speed=p.events.find(e=>e.type==='speed'&&e.status==='active');
 if(speed)updateAirDataSensors(s,s.time-speed.firedAt-s.airDataSensors.age);
}

export function assessAirlineEvents(s){
 const p=s.airline?.eventPlan;
 if(!p?.events.length)return;
 for(const e of p.events){
  if(e.status==='pending'&&(s.result||s.landed)){e.status=s.result?'ended':'missed';p.revision++;}
  if(e.status!=='active')continue;
  const duration=eventCatalog[e.type].duration;
  if(duration&&s.time-e.firedAt>=duration){
   if(e.type==='gust'&&p.version===1)delete s.weather.routeGust;
   updateRouteWeather(s.weather,s.time);e.status='passed';
  }else if(e.type==='thrust'&&!s.systems.thrustLocked)e.status='manual';
  else if(e.type==='apOff'&&s.autoPilot||e.type==='athrOff'&&s.autoThrust||
    e.type==='gear'&&s.systems.alternateGear&&s.gearPosition>.98)e.status='restored';
  else if(e.type==='speed'&&s.airDataSensors?.phase==='recovered'){
   delete s.airDataSensors;s.systems.apAvailable=e.ap;s.systems.autoThrustAvailable=e.athr;e.status='restored';
  }else continue;
  p.revision++;
 }
}

export function eventInstruction(s){
 const events=s.airline?.eventPlan?.events;
 if(!events?.length||s.goAround)return null;
 const active=events.filter(e=>e.status==='active'&&e.acknowledgedAt==null).sort((a,b)=>b.level-a.level);
 if(s.airborne&&s.mode==='landing'&&s.terrain?.clearanceFt<=200&&!s.systems.visualReferences&&
  s.engines.some(e=>e.status==='running')&&events.some(e=>e.status==='active'&&['fog','mist','cloud','storm','rain','ils'].includes(e.type)))
  return 'MINIMUM · 未建立目视参考，T 复飞';
 if(active.length&&!s.landed)return eventHint(active[0].type);
 if(s.airborne&&s.engines.every(e=>e.status!=='running'))return eventHint('dual');
 if(s.systems.gearFailure&&!s.systems.alternateGear&&s.gear)return eventHint('gear');
 if(s.airborne&&s.airDataSensors?.disagree)return eventHint('speed');
 if(s.systems.thrustLocked){
  const held=s.systems.heldCommands;
  return `THR LK · W / S 将推力杆匹配至约 ${Math.round(held.reduce((a,b)=>a+b,0)/held.length*100)}%`;
 }
 return null;
}
