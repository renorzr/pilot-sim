import {stepScrape,firePenalty} from '../../sim/ground-scrape-heat.js';
import {stepEngines} from '../../sim/engines.js';
import {airportOf} from '../../airports/registry.js';
import {trimAlpha} from '../../sim/aerodynamics.js';
import {clamp,KT,RAD} from '../../sim/constants.js';
import {historicalClip,assignHistoricalCast} from '../media.js';
import {queueCx780} from '../cx780/media.js';
import {updateRadio} from '../../comms/radio.js';

export const URAL='history-ural178';
export function initUral(s,options={}){
 const layout=airportOf(s).scenery.landing;
 if(!layout||layout.id!==s.airportLayout?.layoutId)throw Error('UUBW layout mismatch');
 s.mission.layoutId=layout.id;
 s.ural178={id:URAL,revision:1,mode:options.mode==='challenge'?'challenge':'guided',
  stage:'takeoff',track:[],evacuated:0,seed:178,assist:false,alternate:false};
 s.weather.ambientTurbulence=0;
 s.flightDirector=false;
 s.systems.autoThrustAvailable=false;
 s.checkpointLabel='12 · 起飞';
 assignHistoricalCast(s.radio);
}
function say(s,event){
 const r=s.radio,clip='us1549-'+event+'-0',line=historicalClip(clip,r.language);
 if(r.fired[clip])return;
 r.fired[clip]=true;
 r.pending.push({clip,event,role:line.role,channel:line.channel,text:line.text,expires:s.time+15});
}
export function commandUral(s,command){
 const u=s.ural178;
 if(s.result||s.landed)return;
 if(command==='rotate'&&!u.strikeAt)u.assist=true;
 if(u.strikeAt&&['corn','straight'].includes(command)){
  u.assist=true;u.choice=command;
  if(command==='straight')u.alternate=true;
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
 const targetX=u.choice==='corn'?-800:0;
 const course=Math.atan2(targetX-s.x,Math.max(800,10100+s.z));
 const bank=clamp((course-s.airData.groundTrack)*1.6,-.19,.19);
 const distance=Math.max(250,9370+s.z);
 const descent=u.choice?-clamp(h*s.airData.groundSpeed/distance,1.5,4):0;
 const vs=u.strikeAt&&h>0&&s.time-u.strikeAt<16?clamp((90-h)*.22,0,7):descent;
 const pitch=u.strikeAt?trimAlpha(s)+Math.atan2(vs,s.speed)+.005*(vs-s.verticalSpeed):12*RAD;
 return {...input,stick:{pitch:clamp((pitch-s.pitch)*21,-1,1),roll:s.airborne?clamp((bank-s.roll)*4,-1,1):0}};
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
export function afterUral(s,checkpoint){
 const u=s.ural178,h=height(s),f=s.offField;
 if(s.result?.scores||u.stopAt!=null)return;
 if(!u.strikeAt&&s.airborne&&h>=1){
  s.aerodynamics={inducedDrag:.064,cleanDrag:.033,liftMax:[1.45,2.12,2.22,2.33,2.5]};
  u.strikeZ=s.z;u.strikeAt=s.time;u.stage='strike';s.phase='climb';
  s.mission.triggered=true;s.mission.triggerTime=s.time;s.mission.events.push({type:'birds',time:s.time});
  s.engines.forEach((e,i)=>{
   e.health=i?.8:.026;e.damageCause='bird-strike';
  });
  stepEngines(s,168/KT,0);
  say(s,'bird');checkpoint(s,'双发鸟击');
 }
 if(u.stage==='strike'&&(-s.z>7100||s.time-u.strikeAt>18&&h<50)){
  u.stage='final';s.phase='final';say(s,'brace');checkpoint(s,'场外迫降');
 }
 if(f?.touchdown){
  u.stage='slide';s.phase='rollout';
  const prev=u.track.at(-1);
  if(airportOf(s).scenery.plain){
   if(!prev||f.supported&&Math.hypot(prev.x-s.x,prev.z-s.z)>1.5){
    u.track.push({x:s.x,z:s.z,time:s.time,yaw:s.yaw,speed:f.speed??s.speed,
     hits:f.contacts,seed:u.seed+u.track.length*137,break:!!u.detached});
    u.detached=false;
   }
   if(!f.supported)u.detached=true;
  }else if(!prev||f.supported&&Math.hypot(prev.x-s.x,prev.z-s.z)>3)u.track.push({x:s.x,z:s.z});
  if(!u.shutdown){
   u.shutdown=true;s.throttle=0;
   for(const e of s.engines){e.status='off';e.irrecoverable=true;}
  }
 }
 updateRadio(s);
 if(f?.outcome==='stopped'){
  s.result=null;u.stage='stopped';u.stopAt=s.time;
 }else if(s.result)settleUral(s,false,f?.outcome??s.result.reason??'runway');
 else if((!u.strikeAt&&(-s.z>=4600||Math.abs(s.x)>35))||(s.runwayContact?.touchdown&&u.strikeAt))settleUral(s,false,'runway');
 else if(-s.z>14000||Math.abs(s.x)>9000||s.time>300)settleUral(s,false,'outside');
}
export function evacuation(s,dt){
 const u=s.ural178;
 if(!['stopped','evacuation'].includes(u.stage))return false;
 stepScrape(s,dt,s.time);
 if(u.evacuated<233&&s.offField.heat?.unsafe){
  settleUral(s,false,'fire');
  return true;
 }
 const t=s.time-u.stopAt;
 if(t>=2&&u.stage==='stopped'){
  u.stage='evacuation';queueCx780(s,'evacuate');queueCx780(s,'leave-bags');
 }
 u.evacuated=clamp(Math.floor((t-2)*233/14),0,233);
 updateRadio(s);
 if(u.evacuated===233&&!s.radio.active&&!s.radio.pending.length)settleUral(s,true,'evacuated');
 return true;
}
