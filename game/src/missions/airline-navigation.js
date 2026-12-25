// Charted initial departures; terrain-checked synthetic arrival routing.
import {airportBaseId,airportOf,runwayOf} from '../airports/registry.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {FT,RAD,KT,clamp,wrap} from '../sim/constants.js';
import {initialDeparture} from './departure-procedures.js';
import {continuousTarget} from './continuous-route.js';
import {altitudeMSLFt} from '../sim/altitude.js';
import {lateralPerformance} from '../sim/lateral-guidance.js';
import {navigationTurn} from './navigation-turns.js';
import {syntheticArrivalPath} from './navigation-arrival.js';
import {pathSolution,activateLeg,observePath,navigationEvent,sweptGate,legOrigin} from './navigation-path.js';

export function cityBearing(from,to){
 const a=airportOf(from).data.airport,b=airportOf(to).data.airport,p=a.latitude*RAD,q=b.latitude*RAD,d=(b.longitude-a.longitude)*RAD;
 return (Math.atan2(Math.sin(d)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(d))/RAD+360)%360;
}
const polar=(angle,r)=>({x:Math.sin(angle)*r,z:Math.cos(angle)*r});
export const CROSSING_TOLERANCE_FT=100;
function terrainFloor(id,a,b){
 let peak=0;const steps=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/400));
 for(let i=0;i<=steps;i++)for(const side of [-900,0,900]){
  const t=i/steps,dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1;
  peak=Math.max(peak,terrainHeight(a.x+dx*t+side*dz/len,a.z+dz*t-side*dx/len,id));
 }
 return Math.ceil((peak*FT+1500)/500)*500;
}
export {terrainFloor as navigationTerrainFloor};
export function departureNavigation(origin,destination){
 const airport=airportOf(origin),cityCourse=cityBearing(origin,destination),procedure=initialDeparture(airport,cityCourse),elevationFt=airport.elevationM*FT;
 let start={x:0,z:0};
 const points=procedure.legs.map(leg=>{
  let position;
  if(leg.kind==='fix')position=airport.project(leg.longitude,leg.latitude);
  else{
   const track=(leg.headingTrue-airport.runway.heading)*RAD;
   // An altitude terminator has no published geographical position. This is
   // only its map preview; the observed aircraft position replaces it at capture.
   const distance=leg.kind==='altitude'?Math.max(airport.runway.length+300,1500+Math.max(0,leg.altitudeMSL-elevationFt)/FT/.073):leg.distance;
   position={x:start.x+Math.sin(track)*distance,z:start.z-Math.cos(track)*distance};
  }
  let segment=leg;
  if(leg.handoffDistance){
   const dx=position.x-start.x,dz=position.z-start.z,t=Math.min(1,leg.handoffDistance/Math.hypot(dx,dz));
   segment={kind:'handoff',name:`飞向 ${leg.id}`,turn:leg.turn,targetFix:leg,simulated:true};position={x:start.x+dx*t,z:start.z+dz*t};
  }
  const floor=terrainFloor(origin,start,position),ceiling=segment.maxMSL===undefined?Infinity:segment.maxMSL-elevationFt;
  if(floor>ceiling)throw new Error(`${airport.id}: departure terrain conflicts with ${leg.id||leg.kind}`);
  const alt=Math.min(ceiling,Math.max(procedure.clearanceMSL-elevationFt,floor,segment.minMSL===undefined?0:segment.minMSL-elevationFt));
  const point={...segment,...position,alt};start=point;return point;
 });
 // A radar heading is never silently treated as a fixed ground track.
 // Publish an explicit, synthetic return-to-route leg after the final vector.
 const vector=points.at(-1);
 if(vector.kind==='vector'){
  const angle=(vector.headingTrue-airport.runway.heading)*RAD;
  const end={x:vector.x+Math.sin(angle)*30000,z:vector.z-Math.cos(angle)*30000};
  points.push({kind:'track',pathMode:'TRACK',simulated:true,name:'截获航路后沿航路飞行',...end,alt:Math.max(vector.alt,terrainFloor(origin,vector,end))});
 }
 const last=points.at(-1),previous=points.at(-2)||{x:0,z:0};
 return{kind:'departure',index:0,origin:{x:0,z:0},cityCourse,course:(airport.runway.heading+Math.atan2(last.x-previous.x,previous.z-last.z)/RAD+360)%360,
  procedure:{id:procedure.id,name:procedure.name,source:procedure.source},speedLimit:procedure.speedLimit,elevationFt,altitude:last.alt,
  complete:false,crossTrack:0,visited:[],captures:[],endPassed:false,points};
}

export const airlineLegStart=legOrigin;
export const airportAltitude=altitudeMSLFt;
export function departureTurnLead(s,n=s.airline.navigation){
 return navigationTurn(s,n)?.lead??0;
}

export function departureConstraintText(point){
 if(point.kind==='altitude')return `达到海拔 ${Math.round(point.altitudeMSL)} ft 后继续`;
 if(point.minMSL!==undefined&&point.maxMSL!==undefined)return `过点海拔 ${Math.round(point.minMSL)}–${Math.round(point.maxMSL)} ft`;
 if(point.minMSL!==undefined)return `过点不低于海拔 ${Math.round(point.minMSL)} ft`;
 if(point.maxMSL!==undefined)return `过点不高于海拔 ${Math.round(point.maxMSL)} ft`;
 return point.kind==='handoff'?'初始离场交接段':point.simulated?'管制引导段':'按航点飞行';
}

export function crossingRestrictionDetail(evidence,translate){
 const {point,targetMSL,altitudeMSL,speedKt,speedLimit}=evidence;
 const name=translate(point),constraint=translate(departureConstraintText({...evidence,altitudeMSL:targetMSL}));
 return speedLimit
  ?translate(`${name} · ${constraint} · 实际海拔 ${Math.round(altitudeMSL)} ft · ${Math.round(speedKt)} kt / ${speedLimit} kt`)
  :translate(`${name} · ${constraint} · 实际海拔 ${Math.round(altitudeMSL)} ft`);
}

export function departureInstruction(s){
 const n=s.airline?.navigation;if(n?.kind!=='departure'||!n.procedure)return null;
 const b=n.points[n.index],heading=b.headingMag===undefined?'':`航向 ${Math.round(b.headingMag)}°M · `;
 return `${b.name} · ${heading}${departureConstraintText(b)}`;
}
export function arrivalNavigation(origin,destination,{entry=null,arrivalRadial,aircraft=null,joinDistance=18500,performance={}}={}){
 // Model-aware tangent arcs also avoid the widebody near-coincident-fix
 // dogleg without deleting fixes from a separate legacy arrival polygon.
 const radial=entry?(runwayOf(destination).heading+180-Math.atan2(entry.x,entry.z)/RAD+360)%360:arrivalRadial??cityBearing(destination,origin),angle=entry?Math.atan2(entry.x,entry.z):wrap((180-(radial-runwayOf(destination).heading))*RAD);
 const start=entry?{x:entry.x,z:entry.z}:{...polar(angle,28000)},entryHeading=entry?.yaw??wrap((radial+180-runwayOf(destination).heading)*RAD),planned=syntheticArrivalPath(start,{x:0,z:joinDistance},{heading:entryHeading,endHeading:0,aircraft,altitude:entry?.altitude??5000,...performance}),points=planned.points;
 // Work backwards: retain room to descend at a modest 3-degree game slope.
 const lastPoint=points.at(-1),lastFloor=lastPoint.arc?Math.max(...lastPoint.arc.path.slice(1).map((q,j)=>terrainFloor(destination,lastPoint.arc.path[j],q))):terrainFloor(destination,points.at(-2)||start,lastPoint);
 let next={...lastPoint,alt:Math.max(3000,lastFloor)};lastPoint.alt=next.alt;
 for(let i=points.length-2;i>=0;i--){const p=points[i],required=Math.max(3000,terrainFloor(destination,p,next),...(p.arc?p.arc.path.slice(1).map((q,j)=>terrainFloor(destination,p.arc.path[j],q)):[0]));p.alt=Math.max(required,next.alt);next=p;}
 const altitude=Math.max(points[0].alt,terrainFloor(destination,start,points[0]));
 // Keep terrain clearance until the next leg; later legs descend gradually.
 points.forEach((p,i)=>{if(i<points.length-1)p.alt=Math.max(p.alt,terrainFloor(destination,p,points[i+1]));});
 return{kind:'arrival',joinDistance,pathPerformance:planned.performance,index:0,origin:{...start,...(entry?{alt:entry.altitude}:{})},course:(radial+180)%360,radial,altitude,elevationFt:airportOf(destination).elevationM*FT,complete:false,crossTrack:0,points,
  entry:{...start,yaw:entry?.yaw??wrap((radial+180-runwayOf(destination).heading)*RAD),altitude:entry?.altitude??altitude}};
}
function arrivalOffer(s){
 const {origin,destination}=s.airline,airport=airportOf(destination),end=runwayOf(s).id;
 if(airport.id!==airportOf(s).id)return;
 return airport.approachOffers?.[end]?.find(rule=>rule.origin===airportBaseId(origin));
}

function planArrivalClearance(s,type){
 const offer=arrivalOffer(s);
 if(!offer)return {reason:'当前进近无可用许可'};
 const a=s.airline,n=a.navigation,joinDistance=offer.joinDistances[type],clearanceSpeed=offer.speedLimit;
 const altitude=(s.y-runwayOf(s).ground)*FT,roll=lateralPerformance(s);
 if(roll.bank<8*RAD||Math.abs(s.roll)>25*RAD||s.airData.groundSpeed<45||Math.hypot(s.airData.wind.x,s.airData.wind.z)>30)
  return {reason:'当前风或转弯能力不足'};
 const performance={airspeed:s.airData.horizontal,windSpeed:Math.max(12,Math.hypot(s.airData.wind.x,s.airData.wind.z)),bank:Math.min(18*RAD,roll.bank*.8),rollRate:roll.rollRate};
 const entry={x:s.x,z:s.z,yaw:s.airData.groundTrack,altitude};
 const plan=arrivalNavigation(a.origin,a.destination,{entry,aircraft:s.aircraft,joinDistance,performance});
 const final=plan.points.at(-1),floor=Math.max(plan.altitude,...plan.points.map(p=>p.alt));
 // Require clearance at the initial turn and a feasible profile all the way to
 // the join. The synthetic floor includes the existing corridor margin.
 if(s.atc?.terrainFloorFt||altitude<floor-100||
    terrainFloor(a.destination,final,{x:0,z:Math.min(joinDistance,6500)})>final.alt)
  return {reason:'地形或许可高度余量不足'};
 const distance=plan.pathPerformance.length+joinDistance;
 if(type==='short'){
  const current=pathSolution(s,n);
  const remaining=(1-clamp(current.along,0,1))*current.length+n.points.slice(n.index+1).reduce((sum,p,i)=>{
   const prior=n.points[n.index+i];
   return sum+(p.arc?p.arc.angle*p.arc.radius:Math.hypot(p.x-prior.x,p.z-prior.z));
  },n.joinDistance??offer.joinDistances.standard);
  if(distance+1000>=remaining||
     plan.pathPerformance.length<s.airData.groundSpeed*Math.max(8,(s.speed*KT-clearanceSpeed)/.6)||
     Math.abs(s.roll)>12*RAD||s.speed*KT>clearanceSpeed+30)
   return {reason:'当前速度或转弯空间不足以缩短进近'};
 }else if(type==='extended'&&distance<Math.max(0,s.z)+4000)return {reason:'延长航迹余量不足'};
 if(n.transition||n.runtime?.recovery||n.points.slice(n.visited?.length??0).some(p=>!p.simulated||p.id||p.minMSL!=null||p.maxMSL!=null||p.speedLimit!=null||p.flyOver))
  return {reason:'须先完成当前转弯或强制航点'};
 return {plan,distance};
}

export function offerArrivalClearance(s){
 const a=s.airline,n=a?.navigation;
 if(n?.kind!=='arrival'||a.approachClearance)return;
 const offer=arrivalOffer(s);
 if(!offer)return;
 a.approachClearance={status:'offered',joinDistance:offer.joinDistances.short,altitude:offer.altitude,speedLimit:offer.speedLimit,runway:runwayOf(s).id,revision:0};
}

export function changeArrivalClearance(s,type){
 const a=s.airline,n=a?.navigation,c=a?.approachClearance;
 if(!c||n.kind!=='arrival'||s.result||s.goAround||s.landed||s.route?.active||!['arrival','approach'].includes(a.phase))return false;
 if(type==='standard'&&c.status==='offered'){c.status='standard';c.reason=null;navigationEvent(s,n,'clearance',{clearance:'standard-arrival-retained'});return true;}
 if(type==='short'?c.status!=='offered'||a.phase!=='arrival':type!=='extended'||c.status==='extended')return false;
 const {plan,distance,reason}=planArrivalClearance(s,type);
 if(reason){c.reason=reason;return false;}
 const index=n.visited?.length??0;
 n.points.splice(index,n.points.length-index,...plan.points);
 n.index=index;n.reclearanceOrigin={index,...plan.origin};n.altitude=plan.altitude;n.joinDistance=plan.joinDistance;n.pathPerformance=plan.pathPerformance;
 n.complete=false;n.crossTrack=0;
 delete n.runtime;delete n.solution;delete n.transition;delete n.unflyable;
 Object.assign(c,{status:type,revision:c.revision+1,reason:null,distance,joinDistance:plan.joinDistance,altitude:plan.points.at(-1).alt});
 navigationEvent(s,n,'clearance',{clearance:'simulated-'+type+'-arrival',joinDistance:c.joinDistance,distance,altitude:c.altitude,speedLimit:c.speedLimit});
 activateLeg(s,n);s.selectedAltitude=plan.altitude;a.phase='arrival';s.mode='enroute';
 return true;
}

export const airlineNavigationActive=s=>!!s.airline?.navigation&&!s.airline.navigation.complete&&!s.goAround&&!s.route?.active&&!s.landed;
export function airlineTarget(s){
 if(!airlineNavigationActive(s))return null;
 if(s.airline.navigation.kind==='enroute')return continuousTarget(s);
 return pathSolution(s,s.airline.navigation);
}
function recordPass(s,n,b,gate,type){
 const previous=n.runtime.previous,ratio=gate?.fraction??1,msl=previous?previous.altitudeMSL+(airportAltitude(s)-previous.altitudeMSL)*ratio:airportAltitude(s),speedKt=previous?previous.speedKt+(s.speed*KT-previous.speedKt)*ratio:s.speed*KT;
 const speedLimit=b.speedLimit??(n.kind==='departure'?n.speedLimit:null),inLimits=(b.minMSL===undefined||msl>=b.minMSL-CROSSING_TOLERANCE_FT)&&(b.maxMSL===undefined||msl<=b.maxMSL+CROSSING_TOLERANCE_FT)&&(!speedLimit||speedKt<=speedLimit+10);
 if(!inLimits){
  n.restrictionMissed={point:b.id||b.name,kind:b.kind,simulated:b.simulated,targetMSL:b.altitudeMSL,altitudeMSL:msl,minMSL:b.minMSL,maxMSL:b.maxMSL,speedKt,speedLimit};
  s.result={success:false,levelCleared:false,title:n.kind==='departure'?'未满足离场过点限制':'未满足到港过点限制',restrictionMissed:n.restrictionMissed};return false;
 }
 if(n.visited.length!==n.index||!n.visited.every((value,i)=>value===i)||n.visited.includes(n.index))return false;
 const capture={index:n.index,id:b.id||b.kind||b.name,time:s.time,x:gate?.x??s.x,z:gate?.z??s.z,altitudeMSL:msl,speedKt,speedLimit,flyBy:type==='fly-by',type,clearanceSource:n.runtime.directToFix?'simulated-direct':n.simulatedGuidance?'simulated-intercept':'procedure'};
 n.captures.push(capture);n.visited.push(n.index);navigationEvent(s,n,'waypoint-passed',capture);return true;
}
function nextLeg(s,n){
 n.index++;delete n.transition;delete n.unflyable;activateLeg(s,n);
 return n.kind==='departure'?'departure-turn':'arrival-leg';
}
function recoverMandatoryLeg(s,n,r,b,heading,reason){
 n.simulatedGuidance=true;
 const performance=lateralPerformance(s),bank=Math.min(18*RAD,performance.bank*.75),speed=s.airData.horizontal+Math.hypot(s.airData.wind.x,s.airData.wind.z),back=Math.max(7000,speed**2/(9.80665*Math.tan(Math.max(bank,1*RAD)))*2),end={x:b.x-Math.sin(heading)*back,z:b.z+Math.cos(heading)*back},planned=syntheticArrivalPath(s,end,{heading:s.airData.groundTrack,endHeading:heading,aircraft:s.aircraft,altitude:(s.y-runwayOf(s).ground)*FT,airspeed:s.airData.horizontal,windSpeed:Math.hypot(s.airData.wind.x,s.airData.wind.z),bank,rollRate:performance.rollRate});
 r.recovery={origin:{x:s.x,z:s.z},index:0,points:planned.points,performance:planned.performance,returnDistance:back};r.mode='INTERCEPT';r.captureSeconds=0;r.turnEstablished=true;
 navigationEvent(s,n,'clearance',{clearance:'simulated-reintercept-mandatory-fix',target:b.id||b.name,reason});
}
export function advanceAirlineNavigation(s,dt=.01){
 if(!airlineNavigationActive(s)||!s.airborne)return null;
 const n=s.airline.navigation;if(n.kind==='enroute')return null;
 return advanceNavigationPath(s,n,dt);
}
export function advanceNavigationPath(s,n,dt=.01){
 if(!s.airborne)return null;
 n.visited??=[];n.captures??=[];activateLeg(s,n);
 let t=pathSolution(s,n);const r=observePath(s,n,t,dt),b=n.points[n.index],last=n.index===n.points.length-1,ordered=n.visited.length===n.index&&n.visited.every((value,i)=>value===i);
 const previous=r.previous,current={x:s.x,z:s.z,altitudeMSL:airportAltitude(s),speedKt:s.speed*KT};
 const save=()=>{r.previous=current;n.previousAlong=t.along;};
 if(n.endPassed||n.restrictionMissed){save();return null;}
 if(r.recovery){
  const recovery=r.recovery,p=recovery.points[recovery.index],heading=p.arc?.outbound??t.tangent,from=p.arc?{x:p.x-Math.sin(heading)*1000,z:p.z+Math.cos(heading)*1000}:t.a;
  const gate=sweptGate(previous,current,from,p,500);
  if(gate){recovery.index++;navigationEvent(s,n,'recovery-segment-completed',{segment:recovery.index-1});if(recovery.index>=recovery.points.length){if(b.arc){const end=recovery.points.at(-1);r.directToFix={origin:{x:end.x,z:end.z}};navigationEvent(s,n,'clearance',{clearance:'simulated-direct-to-mandatory-fix',target:b.id||b.name});}delete r.recovery;r.turnEstablished=true;r.captureSeconds=0;navigationEvent(s,n,'mandatory-leg-reintercepted');}}
  save();return null;
 }
 if(n.transition){
  const transition=n.transition,prior=transition.previousProgress;
  const performance=lateralPerformance(s),requiredBank=Math.abs(Math.atan((t.curvature||0)*s.airData.groundSpeed**2/9.80665)),outside=requiredBank>performance.bank+2*RAD||t.pathDistance>800||(!transition.passed&&t.along>1);
  transition.unflyableSeconds=outside?(transition.unflyableSeconds||0)+dt:0;
  if(transition.unflyableSeconds>=3){
   navigationEvent(s,n,'transition-abandoned',{reason:'changed-performance-or-path-deviation',passed:transition.passed});
   if(transition.passed){navigationEvent(s,n,'clearance',{clearance:'simulated-reintercept-after-turn',target:n.index+1});save();return nextLeg(s,n);}
   delete n.transition;recoverMandatoryLeg(s,n,r,b,transition.plan.inbound,'turn-no-longer-flyable');save();return null;
  }

  if(!transition.passed&&prior<.5&&t.along>=.5&&t.pathDistance<500){
   const ratio=(.5-prior)/(t.along-prior),gate={fraction:ratio,x:previous?previous.x+(s.x-previous.x)*ratio:s.x,z:previous?previous.z+(s.z-previous.z)*ratio:s.z};
   transition.passed=recordPass(s,n,b,gate,'fly-by');
  }
  transition.previousProgress=t.along;
  if(transition.passed&&t.along>=.995&&t.pathDistance<500){navigationEvent(s,n,'transition-completed');save();return nextLeg(s,n);}
  save();return null;
 }
 if(b.arc&&!r.directToFix){
  const performance=lateralPerformance(s),requiredBank=Math.abs(Math.atan(t.curvature*s.airData.groundSpeed**2/9.80665));
  r.arcUnflyableSeconds=requiredBank>performance.bank+2*RAD||t.pathDistance>800?(r.arcUnflyableSeconds||0)+dt:0;
  if(r.arcUnflyableSeconds>=3){n.unflyable={reason:'arc-performance-change'};navigationEvent(s,n,'arc-replanned',n.unflyable);recoverMandatoryLeg(s,n,r,b,b.arc.outbound,'arc-no-longer-flyable');save();return null;}
 }
 const a=t.a,endTangent=b.arc?b.arc.outbound:t.tangent,gateStart=b.arc?{x:b.x-Math.sin(endTangent)*1000,z:b.z+Math.cos(endTangent)*1000}:a,gate=t.headingMode?null:sweptGate(previous,current,gateStart,b,b.flyOver?350:500);
 // The gate is assessed even if capture was never established: restrictions
 // cannot disappear merely because the pilot crossed an uncaptured leg.
 const rejoiningFinal=last&&n.kind==='arrival'&&n.visited.at(-1)===n.index;
 if(gate&&ordered&&!recordPass(s,n,b,gate,b.flyOver?'fly-over':'forward-gate')){save();return null;}
 if(gate&&last&&n.kind==='arrival'&&(ordered||rejoiningFinal)&&(Math.abs(wrap(s.airData.groundTrack))>30*RAD||Math.abs(s.x)>1200)){
  recoverMandatoryLeg(s,n,r,b,endTangent,'final-entry-not-aligned');save();return null;
 }
 let passed=!!gate&&n.visited.includes(n.index);
 if(t.headingMode){
  const terminated=b.kind==='altitude'?airportAltitude(s)>=b.altitudeMSL&&-s.z>=runwayOf(s).length:t.along>=1;
  if(terminated&&ordered&&n.legEstablished){passed=recordPass(s,n,b,null,b.kind==='altitude'?'altitude':'heading-distance');
   if(b.kind==='altitude'&&passed){b.x=s.x;b.z=s.z;b.observed=true;const following=n.points[n.index+1];if(following?.kind==='vector'){const angle=(following.headingTrue-runwayOf(s).heading)*RAD;following.x=s.x+Math.sin(angle)*following.distance;following.z=s.z-Math.cos(angle)*following.distance;}}
  }
 }
 if(!passed&&(ordered||rejoiningFinal)&&!t.headingMode&&t.along>1+Math.max(30,(s.airData.groundSpeed||100)*.2)/Math.max(t.length,1)&&!r.recovery){
  recoverMandatoryLeg(s,n,r,b,b.arc?.outbound??t.tangent,'missed-forward-gate');save();return null;
 }
 if(!passed&&!last&&ordered&&!t.headingMode&&!b.flyOver&&!b.arc&&!n.points[n.index+1]?.arc){
  const speed=s.airData.groundSpeed,wind=s.airData.wind,bankEffect=s.systems?.rollEffectiveness??1,prior=r.turnPlan;
  if(!prior||Math.abs(speed-prior.speed)>5||Math.hypot(wind.x-prior.wind.x,wind.z-prior.wind.z)>3||Math.abs(bankEffect-prior.bankEffect)>.05)r.turnPlan={speed,wind:{...wind},bankEffect,plan:navigationTurn(s,n)};
  const turn=r.turnPlan.plan;
  if(turn?.eligible&&!turn.feasible&&!n.unflyable){n.unflyable={reason:turn.reason,requiredLead:turn.requiredLead,available:Math.min(turn.availableIncoming,turn.outgoing-turn.nextLead)};navigationEvent(s,n,'turn-infeasible',n.unflyable);}
  if(turn?.eligible&&turn.feasible&&t.along<1&&t.distance>=turn.lead-Math.max(20,(s.airData.groundSpeed||0)*.05)&&t.distance<=turn.lead+(s.airData.groundSpeed||0)*dt&&Math.abs(t.cross)<300&&Math.abs(wrap(s.airData.groundTrack-t.tangent))<15*RAD){
   n.transition={index:n.index,targetIndex:n.index+1,startedAt:s.time,plan:turn,previousProgress:0,passed:false};navigationEvent(s,n,'transition-started',{targetIndex:n.index+1,seconds:turn.seconds});
  }
 }
 save();
 if(!passed)return null;
 n.legPassed=true;
 if(last){
  if(n.kind==='departure'){n.endPassed=true;n.endPassedAt=s.time;return 'departure-end';}
  n.complete=true;return 'arrival-final';
 }
 // A fly-over or an infeasible fly-by first passes its real gate, then gets a
 // separately identified simulated intercept. No fix is moved or skipped.
 if(n.unflyable){n.simulatedGuidance=true;}
 if(n.unflyable)navigationEvent(s,n,'clearance',{clearance:'simulated-vector-after-fix',target:n.index+1});
 return nextLeg(s,n);
}
