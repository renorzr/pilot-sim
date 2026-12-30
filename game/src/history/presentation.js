import {floatAircraft,rescueMix,rescueCamera} from './ci605/rescue.js';
import {advanceUralRescue} from './ural178/rescue.js';
import {clamp,FT,KT,RAD} from '../sim/constants.js';
import {refreshAirData,setMotion,trimAlpha} from '../sim/aerodynamics.js';
import {stepEngines} from '../sim/engines.js';
import {updateStick,stepAttitude} from '../sim/controls.js';
import {stepDynamics} from '../sim/dynamics.js';
import {createRescueMedia,advanceRescueMedia} from './rescue-media.js';
import {advanceFlight} from '../flight.js';
import {updateRadio} from '../comms/radio.js';
import {queueHistoricalOpening,historicalOpeningSeconds} from './media.js';
function visualCopy(s){const{checkpoint,...state}=s;return structuredClone(state);}
export const HISTORICAL_STRIKE_HOLD_SECONDS=2;
export function historicalPresentationView(p){if(!p?.active)return null;return p.kind==='sichuan-intro'&&p.elapsed>=(p.cockpitAt??4)?'cockpit':'exterior';}
function normalStep(v){
 v.time+=.01;refreshAirData(v);
 const pitch=trimAlpha(v)+Math.atan2(10,Math.max(30,v.airData.horizontal))+(10-v.verticalSpeed)*.006;
 updateStick(v,{pitch:clamp((pitch-v.pitch)*3.2-v.pitchRate*2,-1,1),steer:clamp(-v.roll*2-v.rollRate,-1,1)},.01);
 stepEngines(v,219/KT,.01);stepAttitude(v,.01);stepDynamics(v,.01);updateRadio(v);
}
export function createHistoricalIntro(s){
 if(!s.historical||s.mission.practice)return null;
 const strikeAt=historicalOpeningSeconds(s),duration=strikeAt+HISTORICAL_STRIKE_HOLD_SECONDS,v=visualCopy(s);v.presentationKind='intro';v.time=-strikeAt;v.x-=v.velocity.x*strikeAt;v.z-=v.velocity.z*strikeAt;v.y-=v.velocity.y*strikeAt;
 v.systems.autoThrustAvailable=true;v.autoThrust=true;v.autoPilot=false;v.throttle=.78;v.aerodynamics=null;
 for(const e of v.engines)Object.assign(e,{status:'running',health:1,irrecoverable:false,spool:.48,n1:60,damageCause:null});
 v.radio.active=null;v.radio.pending=[];v.radio.history=[];v.historical.crew.birdAt=null;
 setMotion(v,{speed:s.speed,verticalSpeed:s.verticalSpeed,yaw:s.yaw});v.pitch=trimAlpha(v)+v.airData.gamma;
 // Align only the private preview's integrated track with the source-backed
 // bird location. Never move the actual aircraft to fit a presentation.
 const probe=visualCopy(v);for(let i=0;i<Math.round(strikeAt*100);i++)normalStep(probe);
 v.x+=s.x-probe.x;v.y+=s.y-probe.y;v.z+=s.z-probe.z;
 queueHistoricalOpening(v);
 return{kind:'history-intro',active:true,elapsed:0,duration,strikeAt,phase:'normal',struck:false,visual:v,strikeFlight:visualCopy(s),accumulator:0,strikeAccumulator:0};
}
export function skipHistoricalPrelude(p){if(p?.active&&p.kind==='sichuan-intro'){p.visual.sichuan.crackAt=p.visual.time;p.cockpitAt=p.elapsed;p.duration=p.elapsed+.05;return true;}if(p?.active&&p.kind==='qf32-intro'&&!p.struck){p.visual.qf32.triggerAt=p.visual.time;p.strikeAt=p.elapsed;p.duration=p.elapsed+2;return true;}if(p?.active&&p.kind==='history-intro'&&!p.struck){p.elapsed=p.strikeAt;p.skipNormal=true;return true;}return false;}
export function createHistoricalRescue(s){
 if(s.result?.outcome==='ci605-sea'&&s.ci605?.entry){
  const visual=visualCopy(s);
  visual.presentationKind='rescue';
  visual.airborne=true;
  visual.radio.active=null;visual.radio.pending=[];
  floatAircraft(visual,0);
  return {...rescueMix(s.radio.language||'zh'),kind:'history-rescue',id:'ci605:'+s.time,
   active:true,elapsed:0,started:false,preparing:0,visual};
 }
 if(!s.result?.physicalSuccess)return null;
 if(s.ural178?s.ural178.stage!=='complete':!s.historical||!s.water||s.water.fatal)return null;
 const v=visualCopy(s);v.presentationKind='rescue';
 const media=createRescueMedia(s);if(!media)return null;
 v.radio.active=null;v.radio.pending=[];
 return{...media,kind:'history-rescue',active:true,visual:v,baseTime:s.time};
}
export function advanceHistoricalPresentation(p,dt,playing=true,{media,flight,onStep}={}){
 if(!p?.active||!p.kind?.startsWith('history-'))return false;
 if(!playing)return true;const step=Math.max(0,Math.min(p.duration-p.elapsed,.5,Number.isFinite(dt)?dt:0));
 if(p.kind==='history-rescue'&&p.visual.ural178){
  advanceUralRescue(p,Math.min(.5,Math.max(0,dt||0)),media);return true;
 }
 const previous=p.elapsed;if(p.kind==='history-rescue')advanceRescueMedia(p,step,media);else p.elapsed=Math.min(p.duration,p.elapsed+step);
 if(p.kind==='history-intro'){
  const normal=Math.max(0,Math.min(p.elapsed,p.strikeAt)-Math.min(previous,p.strikeAt));p.accumulator+=normal;
  while(p.accumulator>=.01-1e-9){p.accumulator-=.01;normalStep(p.visual);}
  if(p.elapsed>=p.strikeAt){
   if(!p.struck){p.struck=true;p.phase='bird-strike';p.visual=flight||p.strikeFlight;p.strikeFlight=null;onStep?.(p.visual);}
   p.strikeAccumulator+=Math.max(0,p.elapsed-Math.max(previous,p.strikeAt));
   while(p.strikeAccumulator>=.01-1e-9){p.strikeAccumulator-=.01;advanceFlight(p.visual,{},.01);onStep?.(p.visual);}
  }
 }else if(p.visual.ci605)floatAircraft(p.visual,p.elapsed);
 else p.visual.time=p.baseTime+p.elapsed;
 if(p.elapsed>=p.duration-1e-9)p.active=false;return true;
}
export const historicalPresentationVisual=p=>p?.active&&(p.kind?.startsWith('history-')||p.kind==='qf32-intro'||p.kind==='sichuan-intro')?p.visual:null;
export function historicalCamera(s,{kind,elapsed,duration,index}){
 const qf32=kind==='qf32-intro',intro=qf32||kind==='history-intro'||kind==='sichuan-intro';
 // Skipping shortens the presentation, but the port-side orbit stays on its original clock.
 const u=clamp(elapsed/(qf32?17:duration),0,1),ease=u*u*(3-2*u);
 if(kind==='history-rescue'&&s.ci605)return rescueCamera(s,elapsed);
 if(kind==='history-rescue'&&s.ural178){
  // Follow the furrows in from behind, cut to the cabin, then pull up.
  const [bearing,radius,height,behind]=(s.water?[
   [.3+.4*ease,100-26*ease,20-12*ease,5],
   [-1.55-.55*ease,59,6+6*ease,0],
   [2.6+.3*ease,70+38*ease,40+52*ease,0]
  ]:[
   [.42+.22*ease,114-28*ease,43-15*ease,18],
   [1.82+.38*ease,62,9+4*ease,0],
   [-.98+.32*ease,78+46*ease,32+39*ease,8+18*ease]
  ])[index??0];
  const yaw=bearing-s.yaw;
  return {position:[s.x+radius*Math.sin(yaw),s.y+height,s.z+radius*Math.cos(yaw)],
   target:[s.x-behind*Math.sin(s.yaw),s.y+1,s.z+behind*Math.cos(s.yaw)],fov:40};
 }
 const angle=(intro?.9:.65)+ease*(intro?.7:.45),radius=qf32?160:intro?100:95;
 const yaw=-s.yaw+(qf32?-angle:angle),position=[s.x+Math.sin(yaw)*radius,s.y+(intro?32:18)+Math.sin(u*Math.PI)*8,s.z+Math.cos(yaw)*radius];
 return{position,target:[s.x,s.y+(intro?1:2),s.z],fov:intro?42:45};
}
