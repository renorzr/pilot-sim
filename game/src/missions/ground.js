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
import {taxiSpeedHigh,updateTaxiSpeed} from './taxi-speed.js';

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
 s.phase='gate';s.checkpointLabel=`${departure.stand.ref} 机位 · 自动离位准备`;queueRadio(s,'preparation');
}
export function skipAirportIntro(s){if(s.airline?.phase==='arrival-preview'){s.airline.introSkipped=true;centerControls(s);return true;}if(s.ground?.stage!=='gate')return false;s.ground.introSkipped=true;centerControls(s);return true;}
export function skipTaxi(s){
 const g=s.ground;if(!g||g.stage!=='taxi'||s.airborne||s.result)return false;
 delete s.traffic?.guide;
 delete s.traffic?.withdrawn;
 delete s.traffic?.parkedGuides;
 g.remainingAtSkip=remainingTaxiDistance(s);g.skipped=true;transition(s,'skip');stop(s);clearRadioEvents(s,'taxi');return true;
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
  if(eventDone(s,'preparation')&&elapsed>=8&&crewClear(s))transition(s,'leaving');
  return true;
 }
 if(g.stage==='leaving'){
  stop(s);
  if(elapsed>=playerPush(s).end)finishPushback(s,checkpoint);
  else placePush(s,elapsed);
  return true;
 }
 if(g.stage==='skip'){
  stop(s);
  if(elapsed>=.9){
   positionAt(s,departure.hold);
   const seconds=g.remainingAtSkip/(12/KT);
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
// At UUBW the final marker is a preferred stopping point on a continuous
// runway. Once past it, measure lateral error, not distance back to the marker.
function pastLineup(s){
 if(!s.ural178||s.ground.stage!=='lineup'||!s.ground.entryCleared)return false;
 const r=runwayOf(s);
 return s.z<departureOf(s).lineup.z&&s.z>=-r.length&&Math.abs(s.x)<=r.width/2;
}
export function groundTarget(s){
 const points=groundRoute(s),g=s.ground,index=!g.arrival&&points===entryPoints(s)?g.entryIndex:g.routeIndex,b=points[Math.min(index,points.length-1)],a=points[Math.max(0,index-1)],p=projectToSegment(s,a,b);
 if(pastLineup(s))return {x:0,z:s.z,name:b.name,distance:Math.abs(s.x),crossTrack:Math.abs(s.x),index};
 if(g.arrival){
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
 const lookahead=clamp(s.airData.groundSpeed*3,8,22),u=clamp(p.u+lookahead/Math.max(p.length,1),0,1);
 return{x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u,name:b.name,distance:distance(s,b),crossTrack:p.distance,index};
}
export function remainingTaxiDistance(s){
 if(s.ground?.arrival){const p=standProgress(s);return p.passed?-p.distance:p.distance;}
 const TAXI_POINTS=s.ground?.arrival?s.ground.points:taxiPoints(s),g=s.ground,index=Math.min(g.routeIndex,TAXI_POINTS.length-1);let remaining=distance(s,TAXI_POINTS[index]);
 for(let i=index;i<TAXI_POINTS.length-1;i++)remaining+=Math.hypot(TAXI_POINTS[i+1].x-TAXI_POINTS[i].x,TAXI_POINTS[i+1].z-TAXI_POINTS[i].z);
 return remaining;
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
 if(g.incursionSeconds>.1){repeatRadio(s,'ground-stop',{priority:2});groundFail(s,'未经许可进入跑道',`在 ${rw} 外等待点停稳，听到进入跑道许可后再继续。`);return;}
 const points=groundRoute(s),entry=points===ENTRY_POINTS,indexKey=entry?'entryIndex':'routeIndex';
 if(['taxi','lineup'].includes(g.stage)){
  let i=Math.min(g[indexKey],points.length-1);
  while(i<points.length-1&&distance(s,points[i])<14){i++;g[indexKey]=i;}
  const nearest=Math.min(...points.slice(1).map((b,j)=>projectToSegment(s,points[j],b).distance));
  g.offRouteSeconds=!pastLineup(s)&&nearest>34?g.offRouteSeconds+dt:0;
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
export function groundInstruction(s,taskVisible=false){
 const g=s.ground;if(!g||s.airborne||g.takeoffCleared)return null;const departure=departureOf(s),rw=runwayOf(s).id;
 if(taxiSpeedHigh(s)&&(!g.arrival||g.speedReminderSeconds>0))return '滑行速度偏高 · S 收小推力，空格刹车';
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
 if(g.stage==='gate')return `${departure.stand.ref} 机位 · 自动离位准备，收听地面通话`;
 if(g.stage==='leaving')return '自动推出 · 牵引车脱离后接管滑行';
 if(g.stage==='skip')return `略过长距离滑行 · 转至 ${rw} 外等待点`;
 if(g.stage==='holding')return `${rw} 外等待 · 听到进入许可后再继续`;
 if(g.stage==='takeoff-clearance')return `${rw} 已对正 · 停稳等待起飞许可`;
 if(g.stage==='lineup')return pastLineup(s)||distance(s,departure.lineup)<30?`对正 ${rw} 中心线 · 收至 IDLE，空格停稳`:`已获进入许可 · 低速转弯，手动对正 ${rw}`;
 if(distance(s,departure.hold)<55)return `前方 ${rw} 等待点 · 收小推力，在线外停稳`;
 return `沿 ${departure.routeReferences.slice(1,3).join(' / ')} 滑行 · 左右转向，W / S 调推力，空格刹车`;
}
