import {gearMotion} from '../traffic/tractors.js';
import {towOccupied,yieldForTow,holdBlockedGuide} from '../traffic/dispatch.js';
import {stageTug,atTowEntry,beginDock,stepTow,arrivalTug,canBrakeForDock,adjustmentPlan,adjustmentClear} from '../traffic/arrival-tow.js';
import {refreshAirData} from '../sim/aerodynamics.js';
import {exitClear} from './dispatch-clearance.js';
import {arrivalGeometry} from './arrival-geometry.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';

import {initializeRunwayContact} from '../sim/runway-contact.js';
import runwayGround from '../airports/data/runway-ground.json' with {type:'json'};
import pudong from '../airports/data/pudong-arrival.json' with {type:'json'};
import hongqiao from '../airports/data/hongqiao-arrival.json' with {type:'json'};
import shuangliu from '../airports/data/shuangliu-arrival.json' with {type:'json'};
import lga from '../airports/data/lga-arrival.json' with {type:'json'};
import daxing from '../airports/data/daxing-arrival.json' with {type:'json'};
import xiaoshan from '../airports/data/xiaoshan-arrival.json' with {type:'json'};
import changi from '../airports/data/changi-arrival.json' with {type:'json'};
import kansai from '../airports/data/kansai-arrival.json' with {type:'json'};
import jfk from '../airports/data/jfk-arrival.json' with {type:'json'};
import lax from '../airports/data/lax-arrival.json' with {type:'json'};
import {airportOf,runwayOf} from '../airports/registry.js';
import {aircraftArrival} from './aircraft-ground.js';
import {KT,RAD,wrap} from '../sim/constants.js';
import {centerControls} from '../sim/controls.js';
import {queueRadio,clearRadioEvents,repeatRadio} from '../comms/radio.js';
import {preparedAtTouchdown} from './arrival.js';
import {updateTaxiSpeed} from './taxi-speed.js';
export const ARRIVAL_TAXI={pudong,hongqiao,shuangliu,lga,daxing,xiaoshan,changi,kansai,jfk,lax,...Object.fromEntries(Object.entries(runwayGround.airports).filter(([,p])=>p.arrival).map(([id,p])=>[id,p.arrival]))};
// Give the pilot time to take over wheel braking after landing cleanup and
// after runway exit. Brief speed excursions are not sustained taxi speeding.
export const TAXI_IN_SPEED=Object.freeze({grace:8,reminderDelay:3});
export const taxiInActive=s=>!!s.ground?.arrival&&!s.airborne;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function cancelUnsentSpeedReminder(s){
 // A transmission/readback already in progress can finish. Remove the whole
 // pending exchange only while its initial tower warning is still unsent.
 if(s.radio.pending.some(line=>line.event==='ground-speed'&&line.role==='tower'))s.radio.pending=s.radio.pending.filter(line=>line.event!=='ground-speed');
}
// The taxi response in dynamics.js limits yaw rate to .35 rad/s and
// steering to .65 rad on a 12 m base. Reserve rollout distance to slow
// before the turn and to recover the actual centreline intercept.
export function selectArrivalExit(s,pack=aircraftArrival(ARRIVAL_TAXI[s.airportId],s)){
 const gear=aircraftContacts(s),nose=-gear.nose[0].z;
 const speed=s.airData.groundSpeed,heading=wrap(s.yaw);
 const radius=Math.max(12/Math.tan(.65),speed/.35,nose);
 const runway=runwayOf(s);
 if(Math.abs(heading)>Math.PI/3||Math.abs(s.x)>runway.width/2)return null;
 let best=null,cost=Infinity;
 for(const e of pack.exits){
  const ahead=s.z-e.z,ps=e.points;
  const intercept=Math.atan2(-s.x,ahead);
  if(ahead<radius+speed*2+Math.max(0,speed**2-25)/2+radius*Math.abs(heading-intercept)+2*Math.abs(s.x))continue;
  const geometry=arrivalGeometry(ps,runway,pack.stand);
  if(!geometry||!exitClear(airportOf(s),pack,s,e))continue;
  const {distance,turns,exitAngle}=geometry;
  const score=ahead+exitAngle**2*radius*3+turns*8+distance*.08;
  if(score<cost){best=e;cost=score;}
 }
 return best;
}
const routeFrom=(s,exit)=>[{x:s.x,z:s.z,name:'着陆滑跑'},...structuredClone(exit.points)];
export function initializeTaxiIn(s,score){
 if(!(s.airline?.arrivalReached||s.airline?.cruiseSkipped)||!s.landed||s.goAround||s.result||s.ground?.arrival||s.airData.groundSpeed*KT>18||s.throttle>.025)return false;
 const pack=aircraftArrival(ARRIVAL_TAXI[s.airportId],s),exit=selectArrivalExit(s,pack);
 if(!exit)return false; // Missed every exit: ordinary runway-overrun rules remain.
 const points=routeFrom(s,exit);
 s.airline.landingEvidence={score,valid:preparedAtTouchdown(s)&&s.gates.length===2&&s.gates.every(g=>g.passed&&!g.preset),touchdown:structuredClone(s.touchdown),gates:structuredClone(s.gates)};
 s.ground={arrival:true,stage:'runway-exit',since:s.time,stand:pack.stand.ref,stop:structuredClone(pack.stand),exit:exit.ref,points,routeIndex:1,distance:0,steering:0,takeoffCleared:false,entryCleared:false,runwayVacated:false,skipped:false,skippedSeconds:0,offRouteSeconds:0,overspeedSeconds:0,speedReminderSeconds:0,lastReminder:-100,alignedSeconds:0};
 stageTug(s);
 s.airline.phase='taxi-in';s.phase='runway-exit';s.autoPilot=s.autoThrust=false;s.reverse=false;s.spoilersArmed=s.spoilersDeployed=s.autoBrakeActive=false;s.autoBrake='OFF';
 if(!s.systems.flapsJammed)s.flaps=0;
 clearRadioEvents(s,'atc-');queueRadio(s,'runway-exit');return true;
}
const inLandingRunway=s=>{const r=runwayOf(s);return Math.abs(s.x)<r.width/2+25&&s.z<=5&&s.z>=-r.length;};
export function canSkipTaxiIn(s){return taxiInActive(s)&&s.ground.stage==='taxi-in'&&s.ground.runwayVacated&&!inLandingRunway(s)&&!s.result;}
export function canSkipTow(s){
 return taxiInActive(s)&&!s.result&&s.ground.stage.startsWith('tow-');
}
function park(s){
 const g=s.ground;
 if(s.result||['parking','parked'].includes(g.stage)||distance(s,g.stop)>.01||
    Math.abs(wrap(s.yaw-g.stop.yaw))>.001||Math.hypot(s.velocity.x,s.velocity.z)>.001)return false;
 if(g.skipped||g.towSkipped)delete g.tow;
 delete g.towFailed;
 delete g.towRetry;
 delete g.adjustSince;
 delete g.adjustBraking;
 delete g.checkAfter;
 delete g.towIssue;
 delete g.blockedSince;
 delete g.coupling;
 g.routeIndex=g.points.length-1;
 g.steering=s.yawRate=0;
 delete s.traffic?.guide;
 delete s.traffic?.withdrawn;
 if(g.skipped||g.towSkipped)delete s.traffic?.parkedGuides;
 g.stage='parking';g.since=s.time;s.phase='parking';s.throttle=0;s.reverse=false;s.brake=true;s.velocity.x=s.velocity.z=0;centerControls(s);
 if(s.systems.power){s.systems.power.source=s.systems.power.apu==='ready'?'APU':'EXT';s.thrust=s.totalThrustN=s.propulsion.availableThrustN=0;}
 s.engines.forEach(e=>{if(e.status==='running'){e.status='off';if(s.systems.power){e.start='off';e.maxThrustN=e.thrustN=e.command=0;}}});
 clearRadioEvents(s,'arrival-taxi');clearRadioEvents(s,'ground-speed');queueRadio(s,'parked');
 return true;
}
function cutToStand(s){
 const {stop}=s.ground;
 Object.assign(s,{x:stop.x,z:stop.z,yaw:stop.yaw,pitch:0,roll:0,yawRate:0});
 s.velocity={x:0,y:0,z:0};
 initializeRunwayContact(s);refreshAirData(s);
 return park(s);
}
export function skipTow(s){
 if(!canSkipTow(s))return false;
 s.ground.towSkipped=true;
 return cutToStand(s);
}
export function skipTaxiIn(s){
 if(!canSkipTaxiIn(s))return false;
 const g=s.ground;let remaining=distance(s,g.points[g.routeIndex]);for(let i=g.routeIndex;i<g.points.length-1;i++)remaining+=distance(g.points[i],g.points[i+1]);
 g.skipped=true;g.skippedSeconds=remaining/(12/KT);s.time+=g.skippedSeconds;
 // Explicit labelled user-requested cut; normal surface motion stays physical.
 return cutToStand(s);
}
// Dispatch runs at 10 Hz. Reserve and check the remaining sweep at the
// same rate, including after the first grant. Stop the motion clock on a
// conflict; a cleared lane resumes from exactly the held coupling pose.
function towClear(s){
 const g=s.ground;
 if(g.checkAfter>s.time)return !g.towIssue;
 g.checkAfter=s.time+.1;
 if(s.traffic?.guide&&s.time-g.blockedSince>=3)holdBlockedGuide(s);
 const guide=s.traffic?.guide;
 if(!guide&&!g.tow?.start&&!beginDock(s)){
  delete g.towFailed;
  g.towRetry=adjustmentPlan(s)?'adjust':'retry';
  g.towIssue=g.towRetry==='adjust'?'轮位不适合对接 · 可低速前移后重试':'无安全对接路径 · 已刹停，可重新规划或重试本阶段';
  g.checkAfter=s.time+3;
  return false;
 }
 delete g.towRetry;
 if(guide||towOccupied(s)){
  g.blockedSince??=s.time;
  const wait=s.time-g.blockedSince;
  if(!guide)yieldForTow(s);
  if(wait>=3&&!g.replanned&&!guide&&(g.stage==='tow-stop'||g.stage==='tow-dock')){
   g.replanned=true;
   // Only an uncoupled tug can change its approach. Never move a
   // coupled aircraft to a new start or bypass an occupied exit.
   const v=arrivalTug(s,false);
   if(!v.clamp&&beginDock(s,job=>!towOccupied(s,job),v))return true;
  }
  if(wait>=20){
   g.towIssue=guide?'引导车通道受阻 · 已安全刹停':'牵引通道持续被占用 · 无安全绕行路径，已刹停';
   g.checkAfter=s.time+1;
  }else g.towIssue=guide?'已停稳 · 等待引导车让行':'牵引通道被占用 · 已刹停，正在协调让行';
  return false;
 }
 return true;
}

// Only a stationary, uncoupled aircraft can request a short forward
// adjustment. Recheck the proposed path on click, never trust a UI sample.
export function retryTow(s){
 const g=s.ground;
 if(!canSkipTow(s)||g.stage!=='tow-stop'||!g.towRetry||g.tow?.start||s.airData.groundSpeed>.001)return false;
 const job=g.towRetry==='adjust'&&adjustmentPlan(s);
 delete g.checkAfter;
 delete g.towRetry;
 delete g.towIssue;
 if(job){
  g.tow=job;
  g.stage=s.phase='tow-adjust';
  g.since=s.time;
  centerControls(s);
 }
 return true;
}

// Drive straight under engine thrust and ordinary wheel brakes. A new
// conflict cuts thrust immediately. Once stopped, discard the forecast.
function adjustPickup(s){
 const g=s.ground,v=s.airData.groundSpeed;
 const target=g.tow.start;
 const left=(target.x-s.x)*Math.sin(s.yaw)-(target.z-s.z)*Math.cos(s.yaw);
 const recheck=!(g.checkAfter>s.time);
 const clear=towClear(s);
 if(clear){
  delete g.towIssue;
  delete g.blockedSince;
  g.adjustSince??=s.time;
  if(left<=.05+v*v/6||s.time-g.adjustSince>=15||recheck&&!adjustmentClear(s,left))g.adjustBraking=true;
  if(!g.adjustBraking){
   s.brake=false;
   s.throttle=Math.min(.12,Math.max(0,(.7-v)*.25));
   return false;
  }
 }
 if(v>.001)return false;
 if(!clear){
  delete g.adjustSince;
  return true;
 }
 const {bay,nose,tractor,stop}=g.tow;
 g.tow={bay,nose,tractor,stop};
 delete g.adjustSince;
 delete g.adjustBraking;
 delete g.checkAfter;
 g.stage=s.phase='tow-stop';
 g.since=s.time;
 return true;
}

export function beforeTaxiInPhysics(s,dt){
 if(!taxiInActive(s)||s.result)return false;
 const g=s.ground;
 if(canSkipTow(s)){
  s.throttle=0;s.reverse=false;s.brake=g.stage!=='tow-in';
  if(g.stage==='tow-adjust')return adjustPickup(s);
  if(g.stage==='tow-stop'&&s.airData.groundSpeed>.001)return false;
  if(!towClear(s)){
   s.brake=true;
   if(g.stage==='tow-in'){
    g.tow.speed=s.velocity.x=s.velocity.z=s.yawRate=0;
   }
   return true;
  }
  delete g.towIssue;
  delete g.towFailed;
  delete g.blockedSince;
  delete g.replanned;
  if(g.stage==='tow-stop'){
   centerControls(s);
   s.phase=g.stage='tow-dock';g.since=s.time;
  }else if(stepTow(s,dt))park(s);
  if(g.tow&&g.stage!=='parking')g.coupling=gearMotion(arrivalTug(s,false));
  return true;
 }
 if(g.stage!=='parking')return false;
 s.brake=true;s.throttle=0;
 const r=s.radio,done=r.fired.parked&&r.active?.event!=='parked'&&!r.pending.some(l=>l.event==='parked');
 if(done&&s.time-s.ground.since>3){s.phase=s.ground.stage='parked';s.result={success:true,title:'航班执飞完成',detail:'已停靠分配机位。',score:s.airline.landingEvidence.score};}
 return true;
}
export function afterTaxiInPhysics(s,previous,dt,{checkpoint}){
 if(!taxiInActive(s)||s.result||s.ground.stage==='parking'||s.ground.stage==='parked')return;
 const g=s.ground,speed=s.airData.groundSpeed*KT;g.distance+=distance(s,previous);
 if(g.runwayVacated&&inLandingRunway(s)){repeatRadio(s,'ground-stop',{priority:2});s.result={success:false,title:'未经许可进入跑道',detail:'沿地面导航低速滑行；脱离跑道后可选择跳过剩余滑行。'};return;}
 if(!g.runwayVacated&&!g.turnStarted){
  const start=g.points[1],half=runwayOf(s).width/2;
  const side=Math.sign(g.points.find(p=>Math.abs(p.x)>half)?.x);
  // A lateral touchdown offset alone is not evidence of steering off.
  const toward=side*wrap(s.yaw);
  if(s.z<start.z+8&&(toward>9*RAD||toward>3*RAD&&side*s.x>5))g.turnStarted=true;
  else if(s.z<start.z-10){
   const next=selectArrivalExit(s);
   if(!next){s.result={success:false,title:'错过跑道出口',detail:'前方没有可用出口，请重试本阶段。'};return;}
   g.points=routeFrom(s,next);g.exit=next.ref;g.routeIndex=1;
  }
 }
 const ps=g.points;
 // Advance monotonically by along-track projection, including short arc
 // chords that may never fall inside a fixed waypoint capture circle.
 while(g.routeIndex<ps.length-1){
  const a=ps[g.routeIndex-1],b=ps[g.routeIndex];
  if((s.x-b.x)*(b.x-a.x)+(s.z-b.z)*(b.z-a.z)<0&&distance(s,b)>1)break;
  g.routeIndex++;
 }
 if(!g.runwayVacated&&Math.abs(s.x)>runwayOf(s).width/2+40){g.runwayVacated=true;g.stage='taxi-in';g.since=s.time;g.overspeedSeconds=g.speedReminderSeconds=0;s.phase='taxi-in';clearRadioEvents(s,'runway-exit');cancelUnsentSpeedReminder(s);queueRadio(s,'arrival-taxi');checkpoint(s,'跑道已脱离 · 滑行至机位或跳过');}
 updateTaxiSpeed(s,dt,TAXI_IN_SPEED);
 const nearest=Math.min(...ps.slice(1).map((b,i)=>{const a=ps[i],dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((s.x-a.x)*dx+(s.z-a.z)*dz)/(dx*dx+dz*dz||1)));return Math.hypot(s.x-a.x-dx*t,s.z-a.z-dz*t);}));
 g.offRouteSeconds=nearest>42?g.offRouteSeconds+dt:0;
 if(g.offRouteSeconds>2){s.result={success:false,title:'偏离滑行道',detail:'沿地面导航低速滑行；脱离跑道后可选择跳过剩余滑行。'};return;}
 if(!atTowEntry(s)){delete g.towLead;return;}
 if(canBrakeForDock(s)){
  delete g.towLead;
  g.stage=s.phase='tow-stop';g.since=s.time;
  s.throttle=0;s.reverse=false;s.brake=true;centerControls(s);
 }
}
