import {stepScrape,firePenalty} from '../../sim/ground-scrape-heat.js';
import {RIVER_OFFSET} from './floodplain.js';
import {stepWaterDynamics,waterEntryQuality} from '../../sim/water-contact.js';
import {sweptCityContact} from '../../terrain/city-obstacles.js';
import {interpolatePose} from '../../sim/body-transform.js';
import {appendContact} from './contact-trail.js';
import {stepEngines} from '../../sim/engines.js';
import {airportOf,runwayOf} from '../../airports/registry.js';
import {trimAlpha} from '../../sim/aerodynamics.js';
import {clamp,KT,RAD} from '../../sim/constants.js';
import {historicalClip,assignHistoricalCast} from '../media.js';
import {updateRadio} from '../../comms/radio.js';

export const URAL='history-ural178';
export function initUral(s,options={}){
 const layout=airportOf(s).scenery.landing;
 if(!layout||layout.id!==s.airportLayout?.layoutId)throw Error('UUBW layout mismatch');
 s.mission.layoutId=layout.id;
 s.ural178={id:URAL,revision:1,mode:options.mode==='challenge'?'challenge':'guided',
  stage:layout.id==='uubw/2019-v3'?'ground':'takeoff',track:[],seed:178,assist:false,alternate:false};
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
export function commandUral(s,command){
 const u=s.ural178;
 if(s.result||s.landed||s.water)return;
 if(command==='river'&&!airportOf(s).scenery.riverAt)return;
 if(command==='rotate'&&u.stage==='takeoff')u.assist=true;
 if(u.strikeAt&&['corn','straight','river'].includes(command)){
  u.assist=true;u.choice=command;
  if(command!=='corn')u.alternate=true;
  else say(s,'left');
 }
}
export const height=s=>s.y-airportOf(s).scenery.heightAt(s.x,s.z)-2.8;
export function uralInput(s,input){
 const u=s.ural178,h=height(s);
 if(input.pitch||input.steer||input.stick?.pitch||input.stick?.roll)u.assist=false;
 if(u.strikeAt&&!s.landed){
  const t=s.time-u.strikeAt;
  const right=s.engines[1];
  right.health=t<22?.8:.745+.075*Math.sin(t*2.7+u.seed);
  if(!s.gear&&(h>45||u.stage!=='final'))u.alternate=true;
 }
 if(!u.assist||s.landed||!u.strikeAt&&s.speed*KT<166)return input;
 // Crew aid drives the same rate-limited sticks. Insufficient energy,
 // untimely configuration or a late turn can still miss the field.
 if(u.choice==='river')return riverInput(s,input,h);
 const targetX=u.choice==='corn'?-800:0;
 const course=Math.atan2(targetX-s.x,Math.max(800,10100+s.z));
 const bank=clamp((course-s.airData.groundTrack)*1.6,-.19,.19);
 const distance=Math.max(250,9370+s.z);
 const descent=u.choice?-clamp(h*s.airData.groundSpeed/distance,1.5,4):0;
 const vs=u.strikeAt&&h>0&&s.time-u.strikeAt<16?clamp((90-h)*.22,0,7):descent;
 const pitch=u.strikeAt?trimAlpha(s)+Math.atan2(vs,s.speed)+.005*(vs-s.verticalSpeed):12*RAD;
 return {...input,stick:{pitch:clamp((pitch-s.pitch)*21,-1,1),roll:s.airborne?clamp((bank-s.roll)*4,-1,1):0}};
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
  site:f?.strip==='corn'?25:f?.strip==='land'?10:0,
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
export function afterUral(s,checkpoint){
 const u=s.ural178,h=height(s),f=s.offField;
 if(s.result?.scores||u.stopAt!=null)return;
 if(u.strikeAt&&s.water)return assessRiver(s);
 const cleared=s.ground?s.ground.takeoffCleared&&s.ground.lineupComplete:s.mission.layoutId!=='uubw/2019-v3';
 if(!u.strikeAt){
  const r=runwayOf(s);
  if(s.result)return failDeparture(s,s.result.title??'未能安全离场',s.result.detail);
  if(-s.z>=r.length)return failDeparture(s,'冲出跑道');
  if(s.z>0||Math.abs(s.x)>r.width/2)return failDeparture(s,'滑出跑道');
 }
 if(!u.strikeAt&&cleared&&s.runwayId==='12'&&s.z<0&&
    s.airborne&&s.runwayContact?.flightEstablished&&h>=1){
  s.aerodynamics={inducedDrag:.064,cleanDrag:.033,liftMax:[1.45,2.12,2.22,2.33,2.5]};
  u.strikeZ=s.z;u.strikeAt=s.time;u.stage='strike';s.phase='climb';
  s.mission.triggered=true;s.mission.triggerTime=s.time;s.mission.events.push({type:'birds',time:s.time});
  s.engines.forEach((e,i)=>{
   e.health=i?.8:.026;e.damageCause='bird-strike';
  });
  stepEngines(s,168/KT,0);
  say(s,'bird');checkpoint(s,'双发鸟击');
 }
 if(!u.strikeAt){updateRadio(s);return;}
 const finalStation=u.choice==='river'?5400:7100;
 if(u.stage==='strike'&&(-s.z>finalStation||s.time-u.strikeAt>18&&h<50)){
  u.stage='final';s.phase='final';say(s,'brace');checkpoint(s,'场外迫降');
 }
 if(f?.touchdown){
  u.stage='slide';s.phase='rollout';
  const prev=u.track.at(-1);
  if(airportOf(s).scenery.plain){
   if(f.outcome==='stopped'&&f.contacts?.length)
    appendContact(u,{x:s.x,z:s.z,time:s.time,yaw:s.yaw,speed:f.speed,hits:f.contacts});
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

// Turn onto the long reach east of the runway, then roll out upstream of the bend.
function riverInput(s,input,h){
 const course=Math.atan2(2010-s.x,Math.max(450,5500+s.z));
 const bank=clamp(((s.z < -5200 ? .14 : course)-s.airData.groundTrack)*3.6,-.56,.56);
 const vs=s.z > -4000 ? clamp((55-h)*.2,-3,4):-clamp((h-1)*s.airData.groundSpeed/Math.max(300,6650+s.z),1.1,3);
 const pitch=trimAlpha(s)+Math.atan2(vs,s.speed)+.005*(vs-s.verticalSpeed);
 return {...input,stick:{pitch:clamp((pitch-s.pitch)*21,-1,1),roll:clamp((bank-s.roll)*4,-1,1)}};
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
