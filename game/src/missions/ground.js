import {standProgress,standInstruction} from './stand-guidance.js';
import {gearMotion} from '../traffic/tractors.js';
import {pushPose} from '../traffic/routes.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';
import {crewClear,playerPush,pushTractor,playerTug} from '../traffic/service.js';
export const recordedDepartures={};
import {contactTelemetry,initializeRunwayContact} from '../sim/runway-contact.js';
import runwayGround from '../airports/data/runway-ground.json' with {type:'json'};
import pudong from '../airports/data/pudong-departure.json' with {type:'json'};
import hongqiao from '../airports/data/hongqiao-departure.json' with {type:'json'};
import {stepConfiguration} from '../sim/configuration.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {aircraftDeparture} from './aircraft-ground.js';
import shuangliuDeparture from '../airports/data/shuangliu-departure.json' with {type:'json'};
import lgaDeparture from '../airports/data/lga-departure.json' with {type:'json'};
import kansaiDeparture from '../airports/data/kansai-departure.json' with {type:'json'};
import jfkDeparture from '../airports/data/jfk-departure.json' with {type:'json'};
import laxDeparture from '../airports/data/lax-departure.json' with {type:'json'};
import departure from '../airports/data/daxing-departure.json' with {type:'json'};
import xiaoshanDeparture from '../airports/data/xiaoshan-departure.json' with {type:'json'};
import changiDeparture from '../airports/data/changi-departure.json' with {type:'json'};
import {airportOf,runwayOf} from '../airports/registry.js';
import {clamp,KT,RAD,wrap} from '../sim/constants.js';
import {centerControls} from '../sim/controls.js';
import {queueRadio,repeatRadio,clearRadioEvents} from '../comms/radio.js';
import {taxiRange,taxiSpeedHigh,updateTaxiSpeed} from './taxi-speed.js';

export const DEPARTURE=departure;
const departures={pudong,hongqiao,shuangliu:shuangliuDeparture,lga:lgaDeparture,daxing:departure,xiaoshan:xiaoshanDeparture,changi:changiDeparture,kansai:kansaiDeparture,jfk:jfkDeparture,lax:laxDeparture};
export function departureOf(s){
 const id=typeof s==='string'?s:s?.airportId;
 const base=recordedDepartures[id]??runwayGround.airports[id]?.departure??departures[id];
 if(base?.historyLevel)return s?.levelId===base.historyLevel?base:undefined;
 return base&&s?.aircraft?aircraftDeparture(base,s):base;
}
export const groundActive=s=>!!s.ground&&!s.ground.takeoffCleared&&!s.airborne;
export const groundFlapsLocked=s=>groundActive(s)&&!!s.ground.arrival;
export const groundFrozen=s=>groundActive(s)&&(s.ground.stage.startsWith('tow-')||['gate','leaving','skip','parking','parked'].includes(s.ground.stage));
export const airportIntro=s=>s.ground?.stage==='gate'&&!s.ground.introSkipped&&s.time-s.ground.since<5||s.airline?.phase==='arrival-preview'&&!s.airline.introSkipped;
const cleaned=points=>points.filter((p,i)=>!i||Math.hypot(p.x-points[i-1].x,p.z-points[i-1].z)>2);
const pointSets=new WeakMap();
const pointSet=s=>{const d=departureOf(s);if(!pointSets.has(d))pointSets.set(d,{taxi:cleaned(d.taxiPoints),entry:cleaned(d.entryPoints)});return pointSets.get(d);};
export const TAXI_POINTS=pointSet('daxing').taxi,ENTRY_POINTS=pointSet('daxing').entry;
export const taxiPoints=s=>pointSet(s).taxi;
export const entryPoints=s=>pointSet(s).entry;
const distance=(s,p)=>Math.hypot(s.x-p.x,s.z-p.z);
export const FOLLOW_ME_EXEMPT_DISTANCE_M=200;
// Use the same vertices as manual taxi. The adjusted departure is stable
// for a runway and aircraft, unlike the player's position or route index.
const taxiLengths=new WeakMap();
export function departureTaxiDistance(s){
 const d=departureOf(s);
 if(!d)return 0;
 if(!taxiLengths.has(d)){
  let previous=d.handoff,total=0;
  for(const p of taxiPoints(s)){
   total+=distance(previous,p);
   previous=p;
  }
  // Shared endpoints contribute zero. Cleaning can omit a close final stop.
  taxiLengths.set(d,total+distance(previous,d.hold));
 }
 return taxiLengths.get(d);
}
const lineDone=(s,event,role)=>s.radio.history.some(line=>line.event===event&&(!role||line.role===role));
const eventDone=(s,event)=>!!s.radio.fired[event]&&!s.radio.pending.some(l=>l.event===event)&&s.radio.active?.event!==event;
const stop=s=>{s.velocity={x:0,y:0,z:0};s.speed=0;s.verticalSpeed=0;s.yawRate=0;s.throttle=0;s.reverse=false;s.brake=true;centerControls(s);};
const transition=(s,stage)=>{s.ground.stage=stage;s.ground.since=s.time;s.phase=stage==='ready'?'ready':stage;};
export function initializeDeparture(s){
 const departure=departureOf(s);if(!departure||s.mode!=='takeoff')return;
 Object.assign(s,{x:departure.stand.x,z:departure.stand.z,y:runwayOf(s).ground,yaw:departure.stand.yaw,pitch:0,roll:0,gear:true,gearPosition:1});
 if(s.systems.power){s.systems.power.source='EXT';s.propulsion.availableThrustN=0;}
 stop(s);s.engines.forEach(e=>{e.status='off';if(s.systems.power){e.start='off';e.maxThrustN=0;}e.spool=e.command=e.thrustN=e.n1=0;});
 s.ground={tractor:pushTractor(s).id,stage:'gate',since:0,stand:departure.stand.ref,introSkipped:false,routeIndex:1,entryIndex:1,distance:0,manualEntryDistance:0,heldShort:false,entryCleared:false,lineupComplete:false,takeoffCleared:false,skipped:false,skippedSeconds:0,offRouteSeconds:0,overspeedSeconds:0,incursionSeconds:0,lastReminder:-100,lastHoldReminder:-100,alignedSeconds:0,steering:0};
 if(s.levelId==='taxi'){
  positionAt(s,departure.handoff);
  for(const e of s.engines)e.status='running';
  s.ground.standReleased=true;
  transition(s,'taxi');
  queueRadio(s,'taxi');
  s.checkpointLabel='离位完成 · 手动滑行';
  s.mission.following=0;
  return;
 }
 s.phase='gate';s.checkpointLabel=`${departure.stand.ref} 机位 · 自动离位准备`;queueRadio(s,'preparation');
}
export function skipAirportIntro(s){if(s.airline?.phase==='arrival-preview'){s.airline.introSkipped=true;centerControls(s);return true;}if(s.ground?.stage!=='gate')return false;s.ground.introSkipped=true;centerControls(s);return true;}
const taxiCutDelay=.9,cutSpeed=12/KT;
function skipDistance(s){
 const points=taxiPoints(s),stations=routeStations(points),i=s.ground.routeIndex;
 return distance(s,points[i])+stations.at(-1)-stations[i];
}
// The presentation and the charged travel both advance simulation time.
export function taxiCutSeconds(s){
 const g=s.ground;
 if(g.stage==='skip')return Math.max(0,taxiCutDelay-(s.time-g.since))+g.remainingAtSkip/cutSpeed;
 return taxiCutDelay+skipDistance(s)/cutSpeed;
}
export function skipTaxi(s){
 const g=s.ground;if(s.levelId==='taxi'||!g||g.stage!=='taxi'||s.airborne||s.result)return false;
 delete s.traffic?.guide;
 delete s.traffic?.withdrawn;
 delete s.traffic?.parkedGuides;
 // Charge the direct leg to the next waypoint plus the taxi legs to HOLD.
 g.remainingAtSkip=skipDistance(s);
 g.skipped=true;transition(s,'skip');stop(s);clearRadioEvents(s,'taxi');return true;
}
function positionAt(s,p){
 Object.assign(s,{x:p.x,z:p.z,y:runwayOf(s).ground,yaw:p.yaw,pitch:0,roll:0});
 stop(s);
 initializeRunwayContact(s);
}
function placePush(s,elapsed){
 const old=s.ural178?airportOf(s).scenery.heightAt(s.x,s.z):0;
 Object.assign(s,pushPose(departureOf(s),elapsed,aircraftContacts(s).nose[0].z< -18));
 s.ground.coupling=gearMotion(playerTug(s,false));
 if(s.ural178){
  s.y+=airportOf(s).scenery.heightAt(s.x,s.z)-old;
  Object.assign(s.runwayContact,contactTelemetry(s));
 }
}
export function positionForTakeoff(s){
 const g=s.ground;
 if(!s.ural178||g?.stage!=='gate'||s.result||s.airborne)return false;
 clearRadioEvents(s,'preparation');
 Object.assign(g,{standReleased:true,skipped:true,heldShort:true,entryCleared:true,lineupComplete:true,
  routeIndex:taxiPoints(s).length-1,entryIndex:entryPoints(s).length-1});
 delete g.coupling;
 positionAt(s,departureOf(s).lineup);
 for(const e of s.engines)e.status='running';
 transition(s,'takeoff-clearance');
 queueRadio(s,'takeoff');
 return true;
}
export function skipPushback(s){
 const g=s.ground;
 if(g?.stage!=='leaving'||g.arrival||s.airborne||s.result||g.pushSkipped)return false;
 g.pushSkipped=true;
 const seek=playerPush(s).stop-1;
 if(s.time-g.since<seek){
  g.since=s.time-seek;
  placePush(s,seek);
 }
 return true;
}
function finishPushback(s,checkpoint){
 const g=s.ground;
 if(g?.stage!=='leaving'||g.arrival||s.airborne||s.result)return false;
 delete g.coupling;
 positionAt(s,departureOf(s).handoff);
 delete g.pushSkipped;
 g.standReleased=true;
 transition(s,'taxi');
 queueRadio(s,'taxi');
 checkpoint(s,'离位完成 · 手动滑行');
 return true;
}
export function beforeGroundPhysics(s,dt,{checkpoint}){
 if(!groundActive(s)||s.ground.arrival)return false;
 const g=s.ground,elapsed=s.time-g.since,departure=departureOf(s),TAXI_POINTS=taxiPoints(s),rw=runwayOf(s).id;
 // Frozen departures return before the normal actuator step. Advance only
 // this tick, before any handoff checkpoint, never the skipped travel time.
 if(groundFrozen(s))stepConfiguration(s,dt);
 if(g.stage==='gate'){
  stop(s);
  if(lineDone(s,'preparation','tower'))s.engines.forEach(e=>{if(e.status==='off'){e.status='running';if(s.systems.power)e.start='running';}});
  g.coupling=gearMotion(playerTug(s,false));
  if(eventDone(s,'preparation')&&elapsed>=8&&crewClear(s)&&!s.traffic?.guideWaiting)transition(s,'leaving');
  return true;
 }
 if(g.stage==='leaving'){
  stop(s);
  if(elapsed>=playerPush(s).end&&!s.traffic?.guideWaiting)finishPushback(s,checkpoint);
  else placePush(s,elapsed);
  return true;
 }
 if(g.stage==='skip'){
  stop(s);
  if(elapsed>=taxiCutDelay){
   positionAt(s,departure.hold);
   const seconds=g.remainingAtSkip/cutSpeed;
   g.skippedSeconds+=seconds;s.time+=seconds;
   g.routeIndex=TAXI_POINTS.length-1;g.heldShort=true;
   transition(s,'holding');queueRadio(s,'lineup');
   checkpoint(s,`${rw} 外等待点 · 手动进入跑道`);
  }
  return true;
 }
 if(g.stage==='holding'&&lineDone(s,'lineup','tower')){g.entryCleared=true;transition(s,'lineup');checkpoint(s,`已获进入许可 · 手动对正 ${rw}`);}
 if(g.stage==='takeoff-clearance'&&lineDone(s,'takeoff','tower')){
  g.takeoffCleared=true;
  if(s.ural178)s.ural178.stage='takeoff';
  transition(s,'ready');checkpoint(s,`${rw} 对正 · 已获起飞许可`);
 }
 return false;
}
function projectToSegment(s,a,b){
 const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),u=length?clamp(((s.x-a.x)*dx+(s.z-a.z)*dz)/(length*length),0,1):0;
 return{distance:Math.hypot(s.x-a.x-dx*u,s.z-a.z-dz*u),u,length};
}
export function groundRoute(s){return s.ground?.arrival?s.ground.points:s.ground?.stage==='lineup'||s.ground?.stage==='takeoff-clearance'?entryPoints(s):taxiPoints(s);}
// Distances use the same cleaned vertices as the map and the guide track.
const stationCache=new WeakMap();
function routeStations(points){
 if(!stationCache.has(points)){
  const d=[0];
  for(let i=1;i<points.length;i++)d.push(d[i-1]+distance(points[i-1],points[i]));
  stationCache.set(points,d);
 }
 return stationCache.get(points);
}
const capture=14,routeTolerance=34;
const rejoinLookahead=180,rejoinWidth=6,confirmationDistance=2;
export function departureProgress(s,points=groundRoute(s)){
 const g=s.ground,index=Math.min(points===entryPoints(s)?g.entryIndex:g.routeIndex,points.length-1);
 const stations=routeStations(points);
 const p=projectToSegment(s,points[index-1],points[index]);
 let d=stations[index-1]+p.u*p.length,error=p.distance;
 // The target can advance before the wheels reach a turn. Count the
 // approach once, without jumping the escort ahead by the capture radius.
 for(let j=index-1;j>0&&stations[index-1]-stations[j]<capture;j--){
  const prior=projectToSegment(s,points[j-1],points[j]);
  const along=stations[j-1]+prior.u*prior.length;
  if(prior.distance<error&&stations[index-1]-along<=20){
   d=along;error=prior.distance;
  }
 }
 return {index,d,error,remaining:stations.at(-1)-d,along:Math.max(0,d-stations[index-1]),length:p.length};
}

// Only a sustained forward track can recover a missed turn. A nearby
// crossing or return lane must not substitute for the intervening route.
function advanceRoute(s,previous,moved,points,key){
 const g=s.ground,last=points.length-1;
 let i=g[key];
 const pending=g.rejoin;
 delete g.rejoin;
 if(i>=last||moved<1e-5)return;
 const vx=(s.x-previous.x)/moved,vz=(s.z-previous.z)/moved;
 const hx=Math.sin(s.yaw),hz=-Math.cos(s.yaw);
 function forward(j,cosine){
  const a=points[j-1],b=points[j],x=b.x-a.x,z=b.z-a.z,min=cosine*Math.hypot(x,z);
  return vx*x+vz*z>min&&hx*x+hz*z>min;
 }
 while(i<last&&distance(s,points[i])<capture&&(forward(i,.1)||forward(i+1,.1)))i++;
 if(i!==g[key]){g[key]=i;return;}
 const stations=routeStations(points),current=projectToSegment(s,points[i-1],points[i]);
 if(current.distance<=rejoinWidth||current.length*(1-current.u)>routeTolerance)return;
 // Bound the search by path length, not the number of survey points.
 const limit=stations[i]+rejoinLookahead;
 // Allow a right-angle shortcut but not a long loop back to a nearby lane.
 const maxDetour=1.6*distance(s,points[i])+8;
 let best;
 for(let j=i+1;j<=last&&stations[j-1]<limit;j++){
  const p=projectToSegment(s,points[j-1],points[j]);
  if(p.distance>rejoinWidth||!forward(j,.8))continue;
  const d=stations[j-1]+p.u*p.length;
  if(d>limit||d-stations[i]>maxDetour)continue;
  if(!best||p.distance<best.error)best={index:j,d,error:p.distance};
 }
 if(!best)return;
 // Adjacent short chords share a projection near a vertex. Distinct
 // stations within the same corridor are ambiguous, even on a parallel.
 for(let j=1;j<=last;j++){
  if(j===best.index)continue;
  const p=projectToSegment(s,points[j-1],points[j]);
  if(p.distance<10&&Math.abs(stations[j-1]+p.u*p.length-best.d)>capture)return;
 }
 const continuous=pending?.key===key&&best.d>pending.d&&best.d-pending.d<=moved+1;
 const travel=continuous?pending.travel+moved:0;
 if(travel>=confirmationDistance)g[key]=best.index;
 else g.rejoin={key,d:best.d,travel};
}
// At UUBW the final marker is a preferred stopping point on a continuous
// runway. Once past it, measure lateral error, not distance back to the marker.
function pastLineup(s){
 if(!s.ural178||s.ground.stage!=='lineup'||!s.ground.entryCleared)return false;
 const r=runwayOf(s);
 return s.z<departureOf(s).lineup.z&&s.z>=-r.length&&Math.abs(s.x)<=r.width/2;
}
export function groundTarget(s){
 const points=groundRoute(s),g=s.ground;
 if(g.arrival){
  const index=g.routeIndex,p=projectToSegment(s,points[index-1],points[index]);
  let left=clamp(s.airData.groundSpeed*3.5,12,23)+p.u*p.length;
  for(let i=index;i<points.length;i++){
   const from=points[i-1],to=points[i],length=distance(from,to);
   if(left<=length||i===points.length-1){
    const t=Math.min(1,left/(length||1));
    return{x:from.x+(to.x-from.x)*t,z:from.z+(to.z-from.z)*t,name:to.name,distance:distance(s,to),crossTrack:p.distance,index:i};
   }
   left-=length;
  }
 }
 const {index,along,length,error}=departureProgress(s,points),a=points[index-1],b=points[index];
 if(pastLineup(s))return {x:0,z:s.z,name:b.name,distance:Math.abs(s.x),crossTrack:Math.abs(s.x),index};
 const lookahead=clamp(s.airData.groundSpeed*3,8,22),u=clamp((along+lookahead)/Math.max(length,1),0,1);
 return{x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u,name:b.name,distance:distance(s,b),crossTrack:error,index};
}
export function remainingTaxiDistance(s){
 if(s.ground?.arrival){const p=standProgress(s);return p.passed?-p.distance:p.distance;}
 if(pastLineup(s))return Math.abs(s.x);
 return departureProgress(s).remaining;
}
function groundFail(s,title,detail){s.result={success:false,title,detail};s.throttle=0;s.autoPilot=false;centerControls(s);}
export function afterGroundPhysics(s,previous,dt,{checkpoint}){
 const g=s.ground;if(!g||s.result||g.arrival)return;const departure=departureOf(s),TAXI_POINTS=taxiPoints(s),ENTRY_POINTS=entryPoints(s),rw=runwayOf(s).id;
 if(s.airborne){if(g.takeoffCleared)g.stage='departure';return;}
 if(!groundActive(s)||groundFrozen(s))return;
 const moved=Math.hypot(s.x-previous.x,s.z-previous.z);g.distance+=moved;if(g.stage==='lineup')g.manualEntryDistance+=moved;
 const speed=s.airData.groundSpeed*KT;
 updateTaxiSpeed(s,dt);
 const geometry=aircraftDefinition(s).geometry,nose=geometry.noseStationM??Math.max(...geometry.cityEnvelope.longitudinalStations);
 const noseX=s.x+Math.sin(s.yaw)*nose,side=Math.sign(departure.hold.x)||-1,protectedX=runwayOf(s).width/2+50,nearEntry=Math.abs(s.z-departure.hold.z)<300;
 if(!g.entryCleared&&side*noseX<protectedX+15&&side*noseX>=protectedX&&nearEntry&&speed>2&&s.time-g.lastHoldReminder>15){g.lastHoldReminder=s.time;repeatRadio(s,'ground-stop',{priority:2});}
 // A route can approach from the opposite side or pass around a threshold.
 // Protect the finite runway strip, rather than the entire holding-point side.
 const noseZ=s.z-Math.cos(s.yaw)*nose,insideStrip=Math.abs(noseX)<protectedX&&noseZ<50&&noseZ>-runwayOf(s).length-50;
 g.incursionSeconds=!g.entryCleared&&insideStrip&&nearEntry?g.incursionSeconds+dt:0;
 if(s.levelId==='taxi'){
  advanceRoute(s,previous,moved,TAXI_POINTS,'routeIndex');
  return assessTaxi(s,previous,dt,moved,speed,departure);
 }
 if(g.incursionSeconds>.1){repeatRadio(s,'ground-stop',{priority:2});groundFail(s,'未经许可进入跑道',`在 ${rw} 外等待点停稳，听到进入跑道许可后再继续。`);return;}
 const points=groundRoute(s),entry=points===ENTRY_POINTS,indexKey=entry?'entryIndex':'routeIndex';
 if(['taxi','lineup'].includes(g.stage)){
  advanceRoute(s,previous,moved,points,indexKey);
  const nearest=Math.min(...points.slice(1).map((b,j)=>projectToSegment(s,points[j],b).distance));
  g.offRouteSeconds=!pastLineup(s)&&nearest>routeTolerance?g.offRouteSeconds+dt:0;
  if(g.offRouteSeconds>1.5){groundFail(s,'偏离滑行道','根据地面导航沿标示路线行驶；可重试本阶段，或跳至跑道外等待点。');return;}
 }
 if(g.stage==='taxi'&&g.routeIndex>=TAXI_POINTS.length-2&&distance(s,departure.hold)<17&&Math.abs(wrap(s.yaw-departure.hold.yaw))<25*RAD&&speed<1){
  g.heldShort=true;transition(s,'holding');queueRadio(s,'lineup');checkpoint(s,`${rw} 外等待点 · 等待进入许可`);
 }
 if(g.stage==='lineup'){
  const aligned=g.entryIndex===ENTRY_POINTS.length-1&&(pastLineup(s)||distance(s,departure.lineup)<24)&&Math.abs(s.x)<6&&Math.abs(wrap(s.yaw))<5*RAD&&speed<1&&g.manualEntryDistance>Math.min(120,departure.entryDistanceM*.65);
  g.alignedSeconds=aligned?g.alignedSeconds+dt:0;
  if(g.alignedSeconds>=.7){g.lineupComplete=true;transition(s,'takeoff-clearance');queueRadio(s,'takeoff');checkpoint(s,`${rw} 已对正 · 等待起飞许可`);}
 }
}
export const escortComplete=s=>s.mission.following>=departureTaxiDistance(s)*.6;
function taxiPosition(s,hold){
 const p=departureProgress(s),gap=s.traffic?.guide?.d-p.d;
 const past=(s.x-hold.x)*Math.sin(hold.yaw)-(s.z-hold.z)*Math.cos(hold.yaw)>0;
 const near=p.remaining<=12&&distance(s,hold)<=12;
 const aligned=Math.abs(wrap(s.yaw-hold.yaw))<25*RAD;
 return {p,gap,past,near,aligned};
}
function assessTaxi(s,previous,dt,moved,speed,departure){
 const g=s.ground,m=s.mission;
 // A missed escort can be picked up again by taxiing back to the start.
 // Keep the aircraft, elapsed time, earned distance and speed assessment.
 if(g.routeIndex>1&&!escortComplete(s)&&distance(s,departure.handoff)<12){
  g.routeIndex=1;
  delete g.rejoin;
  if(s.traffic){
   if(s.traffic.guide&&distance(s,s.traffic.guide)>95)delete s.traffic.guide;
   delete s.traffic.withdrawn;
   if(s.traffic.parkedGuides?.every(car=>distance(s,car)>95))delete s.traffic.parkedGuides;
  }
 }
 const {p,gap,past,near,aligned}=taxiPosition(s,departure.hold);
 if(gap>20&&gap<95&&p.error<15&&moved>0){
  const a=taxiPoints(s)[p.index-1],b=taxiPoints(s)[p.index];
  const forward=(s.x-previous.x)*(b.x-a.x)+(s.z-previous.z)*(b.z-a.z);
  if(forward>0)m.following+=forward/p.length;
 }
 const atStop=!g.skipped&&g.stage==='taxi'&&!g.incursionSeconds&&!past&&near&&aligned&&escortComplete(s);
 m.stableSeconds=atStop&&speed<.5&&s.brake?m.stableSeconds+dt:0;
 if(m.stableSeconds+1e-6>=3)s.result={success:true,levelCleared:!m.practice,title:'滑行训练完成',
  detail:'已完成跟车，在等待点前停稳 3 秒。',score:100};
}
export const taxiAdvice=`直线建议地速 ${taxiRange} · 转弯前减速`;
export function groundInstruction(s,taskVisible=false){
 const g=s.ground;if(!g||s.airborne||g.takeoffCleared)return null;const departure=departureOf(s),rw=runwayOf(s).id;
 if(taxiSpeedHigh(s)&&(!g.arrival||g.speedReminderSeconds>0))return '滑行速度偏高 · S 收小推力，空格刹车';
 if(s.levelId==='taxi'){
  const {p,gap,past,near,aligned}=taxiPosition(s,departure.hold);
  if(g.incursionSeconds>0||past&&p.remaining<30)return '越过等待点 · 减速返回等待点前';
  if(!escortComplete(s)&&p.remaining<65)return '跟车距离不足 · 返回起点继续跟车';
  if(p.error>=15)return '偏离路线 · 减速回到滑行标线';
  if(near)return aligned?'按住空格 · 停稳 3 秒':'沿标线对正机头 · 在等待点前刹停';
  if(p.remaining<65)return s.airData.groundSpeed<1?'W 小幅加推力 · 沿标线接近等待点':'Z 收至慢车 · 等待点前 12 m 内刹停';
  if(gap>=0&&gap<30)return '车距过近 · 空格刹车，拉开间距';
  if(gap<0||gap>=95)return '沿标线回到引导车后方';
  if(g.distance<5)return 'W 小幅加推力 · 跟随 FOLLOW ME 起步';
  return s.traffic?.guide?taxiAdvice:'沿标线滑行，转弯减速';
 }
 if(g.arrival){
  const hint=['parking','parked'].includes(g.stage)?null:standInstruction(s);
  if(hint)return hint;
  if(g.stage==='runway-exit')return taskVisible?'低速脱离跑道，注意让行':`低速脱离跑道 · 出口 ${g.exit} · 按地面导航滑行`;
  if(g.stage==='taxi-in')return taskVisible?'沿导航接近机位 · 12 kt 以下自动接管':`滑行至 ${g.stand} 机位 · 可跳过剩余滑行`;
  return '机位停稳 · 机组自动关车';
 }
 if(taskVisible){
  if(g.stage==='holding'||g.stage==='takeoff-clearance')return '保持刹车，等待塔台指令';
  if(g.stage==='lineup'&&!pastLineup(s)&&distance(s,departure.lineup)>=30)return '低速转弯，手动对正跑道';
 }
 if(s.traffic?.guideWaiting)return '等待地面交通让行 · 引导车就位后继续';
 if(g.stage==='taxi'&&s.traffic?.guide&&g.distance<60){
  const car=s.traffic.guide,eye=aircraftDefinition(s).geometry.cockpitEye;
  const dx=car.x-s.x,dz=car.z-s.z,c=Math.cos(s.yaw),t=Math.sin(s.yaw);
  const bearing=Math.atan2(dx*c+dz*t-eye.x,dx*t-dz*c+eye.z);
  if(Math.abs(bearing)>24*RAD&&Math.abs(bearing)<90*RAD)
   return bearing<0?'引导车在左前方 · 沿标线慢速跟车':'引导车在右前方 · 沿标线慢速跟车';
 }
 if(g.stage==='gate')return `${departure.stand.ref} 机位 · 自动离位准备，收听地面通话`;
 if(g.stage==='leaving')return '自动推出 · 牵引车脱离后接管滑行';
 if(g.stage==='skip')return `略过长距离滑行 · 转至 ${rw} 外等待点`;
 if(g.stage==='holding')return `${rw} 外等待 · 听到进入许可后再继续`;
 if(g.stage==='takeoff-clearance')return `${rw} 已对正 · 停稳等待起飞许可`;
 if(g.stage==='lineup')return pastLineup(s)||distance(s,departure.lineup)<30?`对正 ${rw} 中心线 · 收至 IDLE，空格停稳`:`已获进入许可 · 低速转弯，手动对正 ${rw}`;
 if(distance(s,departure.hold)<55)return `前方 ${rw} 等待点 · 收小推力，在线外停稳`;
 return `沿 ${departure.routeReferences.slice(1,3).join(' / ')} 滑行 · 左右转向，W / S 调推力，空格刹车`;
}
