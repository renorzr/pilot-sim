import {encounter,established} from './encounter.js';
import {departureOf} from '../../missions/ground.js';
import {stepScrape,firePenalty} from '../../sim/ground-scrape-heat.js';
import {RIVER_OFFSET} from './floodplain.js';
import {stepWaterDynamics,waterEntryQuality} from '../../sim/water-contact.js';
import {sweptCityContact} from '../../terrain/city-obstacles.js';
import {interpolatePose} from '../../sim/body-transform.js';
import {appendContact} from './contact-trail.js';
import {stepEngines} from '../../sim/engines.js';
import {airportOf,runwayOf} from '../../airports/registry.js';
import {clamp,KT} from '../../sim/constants.js';
import {historicalClip,assignHistoricalCast} from '../media.js';
import {updateRadio} from '../../comms/radio.js';

export const URAL='history-ural178';
export function initUral(s,options={}){
 const layout=airportOf(s).scenery.landing;
 if(!layout||layout.id!==s.airportLayout?.layoutId)throw Error('UUBW layout mismatch');
 s.mission.layoutId=layout.id;
 const departure=departureOf(s);
 s.ural178={id:URAL,revision:1,mode:options.mode==='challenge'?'challenge':'guided',
  stage:departure?'ground':'takeoff',track:[],seed:178,alternate:false};
 s.weather.ambientTurbulence=0;
 s.flightDirector=false;
 s.systems.autoThrustAvailable=false;
 s.checkpointLabel='12 · 起飞';
 assignHistoricalCast(s.radio,{towerVoice:'e'});
 s.radio.towerVoices[s.airportId]=s.radio.towerVoice;
}
function say(s,event){
 const r=s.radio,clip='us1549-'+event+'-0',line=historicalClip(clip,r.language);
 if(r.fired[clip])return;
 r.fired[clip]=true;
 r.pending.push({clip,event,role:line.role,channel:line.channel,text:line.text,expires:s.time+15});
}
export const height=s=>s.y-airportOf(s).scenery.heightAt(s.x,s.z)-2.8;
export function updateUralDamage(s){
 const u=s.ural178;
 if(!u.strikeAt||s.landed)return;
 const t=s.time-u.strikeAt;
 s.engines[1].health=t<22?.8:.745+.075*Math.sin(t*2.7+u.seed);
 if(!s.gear&&(height(s)>45||u.stage!=='final'))u.alternate=true;
}
export function failDeparture(s,title,detail=title){
 s.ural178.stage='departure-failed';
 s.result={success:false,physicalSuccess:false,levelCleared:false,alternate:true,score:0,
  scores:{safety:0,site:0,contact:0},outcome:'departure',title,detail};
}

export function checkDeparturePavement(s,dt){
 const g=s.ground,r=runwayOf(s);
 // A single tyre can briefly lose a surface sample at a pavement joint.
 // Never grant the same grace to a complete loss of pavement.
 const wheels=s.runwayContact.wheels;
 let missing=0;
 for(const wheel of wheels)if(wheel.surface==null)missing++;
 g.pavementGap=missing? (g.pavementGap??0)+dt:0;
 if(-s.z>=r.length)return failDeparture(s,'冲出跑道');
 if(missing===wheels.length||g.pavementGap>=.1)return failDeparture(s,'滑出铺面');
 if(s.airborne)return failDeparture(s,'未经许可起飞');
}

export function settleUral(s,success,reason){
 if(s.result?.scores)return;
 const u=s.ural178,f=s.offField,t=f?.touchdown;
 const scores={safety:success?Math.round(50-20*f.damage):0,
  site:f?.strip==='corn'?25:['land','meadow','pasture','stubble','cereal'].includes(f?.strip)?10:0,
  contact:t?Math.round(25*clamp(1-f.damage-Math.abs(t.roll)*2-Math.max(0,-t.normalSpeed-2)*.08,0,1)):0};
 u.stage=success?'complete':'impact';
 const penalty=firePenalty(f);
 s.result={penalty,success,levelCleared:success,physicalSuccess:success,scores,score:Math.max(0,scores.safety+scores.site+scores.contact-penalty),
  outcome:reason,alternate:u.alternate||!success||f?.strip!=='corn'||s.gearPosition>.1,
  title:success?'全员撤离':'迫降失败',detail:reason};
}
function shutdown(s){
 if(s.ural178.shutdown)return;
 s.ural178.shutdown=true;s.throttle=0;
 for(const e of s.engines){e.status='off';e.irrecoverable=true;}
}
export function afterUral(s,checkpoint,previous,dt){
 const u=s.ural178,h=height(s),f=s.offField;
 if(s.result?.scores||u.stopAt!=null)return;
 if(u.strikeAt&&s.water)return assessRiver(s);
 const cleared=s.ground?s.ground.takeoffCleared&&s.ground.lineupComplete:!departureOf(s);
 if(!u.strikeAt){
  if(s.result)return;
  const r=runwayOf(s);
  const overrun=-s.z>=r.length;
  const outside=overrun||s.z>0||Math.abs(s.x)>r.width/2;
  if(outside&&!established(s)){
   // Keep the physical outcome here. advanceFlight reports pre-strike failures as departures.
   s.result={success:false,outcome:'runway',title:overrun?'冲出跑道':'滑出跑道'};
   return;
  }
  if(s.runwayContact?.touchdown)return failDeparture(s,'未能安全离场');
 }
 const hit=!u.strikeAt&&cleared&&s.runwayId==='12'&&s.z<0&&encounter(s,h,previous,dt);
 if(hit){
  u.encounter=hit;
  s.aerodynamics={inducedDrag:.064,cleanDrag:.106,liftMax:[1.45,2.12,2.22,2.33,2.5]};
  u.strikeX=s.x;u.strikeZ=s.z;u.strikeAt=s.time;u.stage='strike';s.phase='climb';
  s.mission.triggered=true;s.mission.triggerTime=s.time;s.mission.events.push({type:'birds',time:s.time,...hit});
  s.engines.forEach((e,i)=>{
   e.health=i?.8:.026;e.damageCause='bird-strike';
  });
  stepEngines(s,168/KT,0);
  say(s,'bird');checkpoint(s,'双发鸟击');
 }
 if(!u.strikeAt){updateRadio(s);return;}
 // Respond only to a turn already flown. Neither the call nor the
 // checkpoint selects a surface for the contact solver.
 const dx=s.x-(u.strikeX??0);
 if(u.stage==='strike'&&established(s)&&dx< -60&&s.velocity.x< -5)say(s,'left');
 const distance=Math.hypot(dx,s.z-u.strikeZ);
 if(u.stage==='strike'&&established(s)&&s.verticalSpeed<0&&h<55&&(distance>1000||h<25)){
  u.stage='final';s.phase='final';say(s,'brace');checkpoint(s,'场外迫降');
 }
 if(f?.touchdown){
  u.stage='slide';s.phase='rollout';
  const prev=u.track.at(-1);
  if(airportOf(s).scenery.plain){
   if(f.outcome&&f.contacts?.length){
    if(f.outcome==='stopped')appendContact(u,{x:s.x,z:s.z,time:s.time,yaw:s.yaw,speed:f.speed,hits:f.contacts});
    else if(u.pendingContact)appendContact(u,u.pendingContact);
    u.pendingContact=null;
   }
  }else if(!prev||f.supported&&Math.hypot(prev.x-s.x,prev.z-s.z)>3)u.track.push({x:s.x,z:s.z});
  shutdown(s);
 }
 updateRadio(s);
 if(f?.outcome==='stopped'){
  u.stopAt=s.time;
  if(f.heat?.peak){
   s.result=null;u.stage='stopped';
  }else settleUral(s,true,'evacuated');
 }else if(s.result)settleUral(s,false,f?.outcome??s.result.reason??'runway');
 else if(s.runwayContact?.touchdown)settleUral(s,false,'runway');
 else if(-s.z>14000||Math.abs(s.x)>9000||s.time-u.strikeAt>300)settleUral(s,false,'outside');
}

// Only a fire keeps the simulation running at rest. Preserve the original
// 2 s shutdown + 14 s exit window without animating individual passengers.
export function evacuation(s,dt){
 const u=s.ural178;
 if(u.stage!=='stopped')return false;
 stepScrape(s,dt,s.time);
 updateRadio(s);
 const heat=s.offField.heat;
 if(heat.unsafe)settleUral(s,false,'fire');
 else if(s.time-u.stopAt>=16||!Object.values(heat.zones).some(z=>z.fire)){
  u.evacuated=233;
  settleUral(s,true,'evacuated');
 }
 return true;
}

export function stepRiver(s,dt){
 const before={...s},scenery=airportOf(s).scenery;
 s.water.level=scenery.heightAt(s.x,s.z)+RIVER_OFFSET;
 stepWaterDynamics(s,dt);
 const bank=scenery.landing.sweepBank(before,s),solid=sweptCityContact(before,s);
 const hit=solid&&(!bank||solid.fraction<=bank.fraction)?solid:bank;
 if(hit){
  Object.assign(s,interpolatePose(before,s,hit.fraction));
  s.water.fatal=hit===bank?'bank':'obstacle';
  s.offField.impact=s.impact={type:s.water.fatal,x:s.x,y:s.y,z:s.z,time:s.time-dt*(1-hit.fraction),obstacleId:hit.obstacleId};
 }
 assessRiver(s);
}

function assessRiver(s){
 const u=s.ural178,w=s.water;
 shutdown(s);u.alternate=true;
 u.stage=w.phase;
 updateRadio(s);
 const success=!w.fatal&&w.phase==='evacuation';
 if(!success&&!w.fatal&&w.elapsed<90)return;
 const outcome=success?'river-afloat':w.fatal==='bank'||w.fatal==='obstacle'?w.fatal:w.elapsed===0?'water-impact':'unstable';
 const scores={safety:success?Math.round(w.evacuationAvailable/2):0,site:success?25:0,contact:Math.round(25*waterEntryQuality(w.firstImpact).total)};
 u.stage=success?'complete':'impact';u.stopAt=s.time;
 s.result={success,levelCleared:success,physicalSuccess:success,scores,score:scores.safety+scores.site+scores.contact,
  outcome,alternate:true,title:success?'莫斯科河迫降 · 假设结局':'水上迫降失败',detail:outcome};
}
