import {departureLimit} from '../aircraft/flaps.js';
import {configurationPosition} from '../sim/configuration.js';
import {planAirlineEvents} from './airline-events.js';
import {installAirlineApproachWeather} from './approach-weather.js';
import {airportOf,runwayOf,airportRunwayId} from '../airports/registry.js';
import {airlineSpeedRange} from './aircraft-selection.js';
import {FT,KT,RAD,wrap} from '../sim/constants.js';
import {bindFlightLine} from '../comms/flight-radio.js';
import {queueRadio,clearRadioEvents} from '../comms/radio.js';
import {preparedAtTouchdown} from './arrival.js';
import {departureNavigation,arrivalNavigation,airlineTarget,advanceAirlineNavigation,departureInstruction,offerArrivalClearance} from './airline-navigation.js';
import {routeProfile,startContinuousRoute,continuousArrivalDue,rebaseContinuousArrival,updateContinuousNavigation} from './continuous-route.js';
export function routeDistance(origin,destination){
 const a=airportOf(origin).data.airport,b=airportOf(destination).data.airport,r=Math.PI/180,dlat=(b.latitude-a.latitude)*r,dlon=(b.longitude-a.longitude)*r;
 const h=Math.sin(dlat/2)**2+Math.cos(a.latitude*r)*Math.cos(b.latitude*r)*Math.sin(dlon/2)**2;
 return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}
// Keep lighting independent of both the event seed and the seeded event draws.
const lightingRandom=()=>crypto.getRandomValues(new Uint32Array(1))[0]/2**32;
export function drawTimePlan(estimatedMinutes,random=lightingRandom){
 const draw=()=>random()<.5?'day':'night';
 const departure=draw();
 return {departure,arrival:estimatedMinutes>180?draw():departure};
}
export function airlineRetryOptions(airline){
 if(!airline)return {};
 return {randomEvents:airline.eventPlan.enabled,eventSeed:airline.eventPlan.seed,timePlan:airline.timePlan};
}
export function initializeAirline(s,level,options){
 if(level.kind!=='airline')return;
 const origin=s.airportId,destination=airportRunwayId(level.destination,s.runways?.[level.destination]);
 s.airline={flight:{...level.flight},eventPlan:planAirlineEvents(s,options),origin,destination,phase:'departure',distanceKm:routeDistance(origin,destination),stableSeconds:0,departureStableSeconds:0,departureEvidence:null,cruiseSkipped:false,previewStarted:null,introSkipped:false};
 // Departure setup has already queued the initial gate request.
 s.radio.pending=s.radio.pending.map(line=>bindFlightLine(s,line));
 if(options.timePlan||(!options.timeOfDay&&s.airline.eventPlan.enabled)){
  s.airline.timePlan=options.timePlan??drawTimePlan(level.estimatedMinutes,options.lightingRandom);
  s.timeOfDay=s.airline.timePlan.departure;
 }
 s.airline.navigation=departureNavigation(origin,destination);
 s.airline.profile=routeProfile(origin,destination,s.airline.distanceKm,s.airline.navigation);
 s.selectedAltitude=s.airline.navigation.altitude;
}
export const arrivalPreview=s=>s.airline?.phase==='arrival-preview';
const radioDone=(s,event)=>s.radio.fired[event]&&!s.radio.pending.some(l=>l.event===event)&&s.radio.active?.event!==event;
const enginesReady=s=>s.engines.every(e=>e.status==='running'&&e.health>.5);
export function cruiseConditions(s,{allowFaults=false}={}){
 const h=(s.y-runwayOf(s).ground)*FT,n=s.airline?.navigation,t=airlineTarget(s),[minimum,maximum]=airlineSpeedRange(s,n?.kind==='enroute');
 if(n?.kind==='enroute')return !!s.airline.departureEvidence&&s.airborne&&!s.landed&&!s.result&&!s.goAround&&h>1500&&!!t&&Math.abs(t.cross)<2500&&Math.abs(s.roll)<20*RAD&&s.speed*KT>=minimum&&s.speed*KT<=maximum&&s.gearPosition<.02&&s.flapPosition<=departureLimit(s)+.05&&!s.terrain.level&&!s.stallWarning.active&&(allowFaults||enginesReady(s));
 const last=n?.points.length-1,ordered=n?.visited?.length>=last&&n.visited.slice(0,last).every((value,i)=>value===i);
 const onRoute=n?.kind==='departure'&&n.index===last&&ordered&&t?.mode==='NAV'&&!n.transition&&n.runtime?.captureSeconds>=2&&Math.abs(wrap(s.airData.groundTrack-t.tangent))<15*RAD&&Math.abs(t?.cross??Infinity)<300;
 return !!s.airline&&!s.result&&!n?.restrictionMissed&&s.airborne&&!s.landed&&!s.goAround&&s.ground?.heldShort&&s.ground.lineupComplete&&s.ground.takeoffCleared&&onRoute&&h>=n.altitude-30&&h<=n.altitude+300&&Math.abs(s.verticalSpeed)<=1.5&&Math.abs(s.roll)<10*RAD&&s.speed*KT>=minimum&&s.speed*KT<=maximum&&s.gearPosition<.02&&s.flapPosition<=departureLimit(s)+.05&&!s.terrain.level&&!s.stallWarning.active&&(allowFaults||enginesReady(s));
}
const skipAvailable=s=>!s.airDataSensors&&!s.airline.arrivalReached&&!s.airline.cruiseSkipped;
export const canSkipCruise=s=>!!s.airline&&['cruise-ready','enroute','enroute-descent'].includes(s.airline.phase)&&
 skipAvailable(s)&&s.airline.stableSeconds>=3&&cruiseConditions(s);
// 300 physics ticks of .01 s can add up to slightly less than 3 s.
const addStableTime=(seconds,dt)=>Math.abs(seconds+dt-3)<1e-10?3:seconds+dt;
// Compatibility export: waypoint capture never elects a flight skip.
export const canAutoSkipCruise=()=>false;
function beginArrival(s,checkpoint){
 const a=s.airline,continuous=a.arrivalMode==='continuous';
 installAirlineApproachWeather(s);
 a.phase='arrival';
 s.selectedAltitude=a.navigation.points[0].alt;
 s.previousRA=(s.y-runwayOf(s).ground)*FT;
 if(continuous)clearRadioEvents(s,'atc-');
 queueRadio(s,'destination-established');
 offerArrivalClearance(s);
 checkpoint(s,continuous?'目的机场 · 连续到港':'目的机场 · 按来向到港');
}

export function beforeAirlinePhysics(s,{checkpoint,dt=.01,canEnterArrival=()=>true}){
 if(!s.airline)return false;
 if(!arrivalPreview(s)){
  updateContinuousNavigation(s);
  const event=advanceAirlineNavigation(s,dt);
  if(event)s.selectedAltitude=s.airline.navigation.points[s.airline.navigation.index].alt;
  if(event==='departure-turn'){queueRadio(s,event);checkpoint(s,'离场转弯 · 继续按程序飞行');}
  if(event==='departure-leg')checkpoint(s,'离场航点已通过 · 继续按程序飞行');
  if(event==='departure-end')checkpoint(s,'离场末点已通过 · 继续飞往目的机场');
  const a=s.airline;
  if(a.navigation.kind==='departure'&&a.navigation.endPassed&&configurationPosition(s)<.02&&a.departureStableSeconds>=3&&cruiseConditions(s,{allowFaults:true})){
   startContinuousRoute(s,arrivalNavigation(a.origin,a.destination,{aircraft:s.aircraft}));
   if(!a.profile.short)queueRadio(s,'cruise-climb');
   checkpoint(s,a.profile.short?'离场完成 · 继续同城转场':'离场完成 · 按航路继续飞行');
  }
  if(a.navigation.kind==='enroute'){
   const target=airlineTarget(s);s.selectedAltitude=target.altitude;
   if(!a.profile.short&&target.altitude+airportOf(s).elevationM*FT<a.profile.cruiseMSL-200&&!a.descentStarted){a.descentStarted=true;a.phase='enroute-descent';queueRadio(s,'arrival-brief');checkpoint(s,'到港下降 · 继续按航路飞行');}
   if(continuousArrivalDue(s)){
    a.waitingForArrival=!canEnterArrival(a.destination);
    if(!a.waitingForArrival){
     const {entry}=rebaseContinuousArrival(s);
     a.navigation=arrivalNavigation(a.origin,a.destination,{entry,aircraft:s.aircraft});
     beginArrival(s,checkpoint);
    }
   }
  }
  if(event==='arrival-final'){if(a.approachClearance?.status==='offered'){a.approachClearance.status='standard';a.approachClearance.reason=null;}s.airline.phase='approach';s.mode='landing';s.selectedAltitude=a.navigation.points.at(-1).alt;s.previousRA=(s.y-runwayOf(s).ground)*FT;queueRadio(s,event);queueRadio(s,'approach');checkpoint(s,'已加入最后进近 · 等待 ILS 截获');}
  return false;
 }
 if(s.time-s.airline.previewStarted>=8&&radioDone(s,'arrival-brief')){
  beginArrival(s,checkpoint);
 }
 return true;
}
export function updateAirline(s,dt,{checkpoint}){
 const a=s.airline;if(!a)return;
 if(a.phase==='departure'&&s.airborne){a.phase='climb';queueRadio(s,'departure-climb');checkpoint(s,'航班离场 · 爬升至许可高度');}
 const departing=['climb','cruise-ready'].includes(a.phase);
 // Continuous departure may progress with a fault. Only fully qualified
 // seconds count towards a manual cut, including while still climbing.
 const stable=(departing||['enroute','enroute-descent'].includes(a.phase))&&cruiseConditions(s,{allowFaults:true});
 a.stableSeconds=stable&&skipAvailable(s)&&enginesReady(s)?addStableTime(a.stableSeconds,dt):0;
 if(departing){
  a.departureStableSeconds=stable?addStableTime(a.departureStableSeconds??0,dt):0;
  if(a.phase==='climb'&&a.departureStableSeconds>=3){a.phase='cruise-ready';queueRadio(s,'cruise-ready');checkpoint(s,'离场稳定 · 可继续飞行或跳过剩余航程');}
 }
 if(s.result?.success&&!s.result.disposition){
  const valid=(a.arrivalReached||a.cruiseSkipped)&&a.departureEvidence?.heldShort&&a.departureEvidence?.lineupComplete&&a.departureEvidence?.takeoffCleared&&s.airportId===a.destination&&s.landed&&preparedAtTouchdown(s)&&s.gates.length===2&&s.gates.every(g=>g.passed&&!g.preset)&&a.landingEvidence?.valid&&s.ground?.arrival&&s.ground.stage==='parked';
  s.result.levelCleared=!!valid&&!s.mission.practice;
  if(valid){a.phase='complete';s.result.title='航班执飞完成';s.result.detail='已完成始发离场、航路转向、目的机场进近与着陆，并停靠分配机位。';}
  else{s.result.levelCleared=false;s.result.title='已停稳 · 航班目标待完成';s.result.detail='完成始发离场、目的机场两个稳定检查点和机位停靠后才能通关。';}
 }
}
export function airlineInstruction(s,taskVisible=false){
 const a=s.airline;if(!a)return null;
 if(arrivalPreview(s))return '目标机场展示 · 自动进近简报';
 if(a.phase==='arrival')return taskVisible?'按 ND / FD 飞行，提前减速和准备构型':`${a.navigation.points[a.navigation.index].name} · 按 ND / FD 飞行，按需提前减速和准备构型`;
 if(['climb','cruise-ready'].includes(a.phase)){
  if(a.navigation.endPassed)return '离场段已完成 · 保持稳定后继续飞往目的机场';
  if(s.gear)return '航班离场 · 正爬升后 G 收轮';
  if(s.aircraft.model==='b747-400'&&!s.autoThrust&&s.systems.autoThrustAvailable)return '航班离场 · 按 U 接通 A/T，监控爬升速度';
  if((s.y-runwayOf(s).ground)*FT>500&&s.throttle>.845)return '航班离场 · L 选择 CL，继续爬升至许可高度';
  if(a.phase==='cruise-ready'&&canSkipCruise(s))return a.profile.short?'离场已稳定 · 继续同城转场，也可跳过剩余航程':'离场已稳定 · 继续飞行，也可跳过剩余航程';
  if(taskVisible){
   const mode=s.atc?.clearance?.mode;
   return mode==='HDG'?'保持许可航向':mode==='INTERCEPT'?'按雷达引导截获航路':'按 ND / FD 继续离场';
  }
  return departureInstruction(s)||`航班离场 · ${a.navigation.index?'转入目的地航路':'保持跑道方向爬升'} · ${a.navigation.altitude} ft`;
 }
 if(['enroute','enroute-descent'].includes(a.phase))return a.waitingForArrival?'保持航路 · 等待进近引导':a.phase==='enroute-descent'?'到港下降 · 按 ND / FD 飞行，也可跳过剩余航程':a.profile.short?'同城转场 · 按许可高度继续飞往目的机场':'航路飞行 · 按 ND / FD 飞行，也可跳过剩余航程';
 return null;
}
