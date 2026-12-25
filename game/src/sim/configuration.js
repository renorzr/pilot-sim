import {aircraftDefinition} from '../aircraft/registry.js';
import {curve,flapsJammed} from '../aircraft/flaps.js';
import {clamp,KT,moveToward} from './constants.js';
export {flapsJammed};

// Continuous drive distance preserves transit times and speed margins at
// existing detents even when intermediate handle positions are added.
export const flapStroke=(f,p)=>f.stroke?curve(f.stroke,p):p;
export function remainingFlapStroke(s,position=s.flapPosition){
 const f=aircraftDefinition(s).flaps;
 return flapStroke(f,s.landingConfig)-flapStroke(f,position);
}
function moveFlaps(f,p,target,travel){
 if(!f.stroke)return moveToward(p,target,travel);
 const end=flapStroke(f,target),next=moveToward(flapStroke(f,p),end,travel);
 if(next===end)return target;
 const i=f.stroke.findIndex(x=>x>=next);
 if(i<=0)return 0;
 return i-1+(next-f.stroke[i-1])/(f.stroke[i]-f.stroke[i-1]);
}
function degrees(rule,position){
 const i=Math.min(3,Math.floor(position)),a=rule.slatDegrees;
 return a[i]+(a[i+1]-a[i])*(position-i);
}
const slatAuthority=s=>s.qf32?.triggered?s.qf32.damage.slats:1;

// Presets and legacy checkpoints describe coupled surfaces. Never re-infer a
// recorded latch from speed: a 0→1 and a 2→1 can have identical air data.
export function initializeHighLift(s){
 const rule=aircraftDefinition(s).flaps.confOne;
 if(!rule||s.slatAngle!=null)return;
 s.slatAngle=degrees(rule,s.flapPosition)*slatAuthority(s);
 s.highLiftLever=s.flaps;
 s.plusF=s.flaps===1&&(s.flapPosition>0||!s.airborne);
}

// Resolve on selection as well as on ticks, so rapid lever changes between
// ticks preserve direction. The simulator's IAS is its low-speed CAS proxy.
export function updateHighLift(s,rule){
 if(!rule)return;
 if(s.slatAngle==null)initializeHighLift(s);
 const previous=s.highLiftLever,kt=s.speed*KT;
 s.highLiftLever=s.flaps;
 if(s.flaps!==1||kt>=rule.retractKt)s.plusF=false;
 else if(kt<=rule.extendKt||previous>1||previous===0&&!s.airborne)s.plusF=true;
 else if(previous===0)s.plusF=false;
}

function flapDemand(s){
 if(s.flaps===1&&s.plusF===false)return 0;
 if(s.flaps===2&&s.cx780?.flapRelief)return 1;
 return s.qf32?.triggered?Math.min(s.flaps,s.qf32.damage.flapMax):s.flaps;
}
const slatDemand=(s,rule)=>rule.slatDegrees[s.flaps]*slatAuthority(s);
export function highLiftStatus(s){
 const f=aircraftDefinition(s).flaps,r=f.confOne,split=r&&s.slatAngle!=null;
 const jam=flapsJammed(s),relief=s.cx780?.flapRelief&&s.flaps===2;
 const target=flapDemand(s);
 const moving=!jam&&(Math.abs(s.flapPosition-target)>.001||!!split&&Math.abs(s.slatAngle-slatDemand(s,r))>.01);
 const actual=Math.round(s.flapPosition);
 let conf=f.labels[actual];
 if(split&&actual<=1&&s.slatAngle>.01)conf=s.flapPosition>.001?'1+F':'1';
 return {lever:f.labels[s.flaps],conf,moving,jam,relief,limited:!!(s.qf32?.triggered&&s.flaps>0&&slatAuthority(s)<1)};
}

// Keep the calibrated coupled polars at each detent. Attribute 35% of the
// first notch to the leading edge. QF32's polar already includes slat loss.
export function aerodynamicPosition(s,d=aircraftDefinition(s)){
 const r=d.flaps.confOne,p=s.flapPosition;
 if(!r||s.slatAngle==null)return p;
 return clamp(p+.35*(s.slatAngle-degrees(r,p)*slatAuthority(s))/r.slatDegrees[1],0,4);
}

// Mission checks that care about a deployed configuration (including slats
// only), rather than specifically measuring trailing-edge extension.
export function configurationPosition(s){
 if(!s.slatAngle)return s.flapPosition;
 return Math.max(s.flapPosition,Math.min(1,s.slatAngle/aircraftDefinition(s).flaps.confOne.slatDegrees[1]));
}

export function stepConfiguration(s,dt,{flapTarget,flapRate=1,gearEnabled=true,gearRate=1}={}){
 const d=aircraftDefinition(s),damage=s.flightEnvelope,r=d.flaps.confOne;
 updateHighLift(s,r);
 if(s.systems.hydraulicFailure){flapRate*=.35;gearRate*=.4;}
 if(s.systems.gearFailure&&s.gear){gearEnabled=!!s.systems.alternateGear;gearRate*=.55;}
 if(s.cx780)s.cx780.speedBrakePosition=moveToward(s.cx780.speedBrakePosition,s.airborne&&s.cx780.speedBrake?1:0,dt*.8);
 if(!flapsJammed(s)){
  const target=flapTarget??flapDemand(s);
  s.flapPosition=moveFlaps(d.flaps,s.flapPosition,target,dt*d.flaps.rate*flapRate);
  if(r)s.slatAngle=moveToward(s.slatAngle,slatDemand(s,r),dt*r.slatRateDegS*flapRate);
 }
 if(gearEnabled&&damage?.gearJam==null)s.gearPosition=moveToward(s.gearPosition,s.gear?1:0,dt*d.gear.rate*gearRate);
}

// Actual ground-device inputs exposed by the system adapters. Wheel braking,
// ground-spoiler arming and rudder trim are independent of these sensors.
export function groundDevices(s){
 return {
  parkBrake:s.cx780?.parkBrake??s.qf32?.parkBrake??s.sichuan?.parkBrake,
  speedBrake:(s.cx780?.speedBrakePosition??0)>.001||!!s.spoilersDeployed,
 };
}
