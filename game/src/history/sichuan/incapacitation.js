import {aerodynamicPosition} from '../../sim/configuration.js';
import{clamp,RAD,KT}from'../../sim/constants.js';
import{surfaceHeight}from'../../terrain/heightfield.js';
import{refreshAirData,setMotion,trimAlpha,criticalAlpha}from'../../sim/aerodynamics.js';
import{msl}from'./geometry.js';
// Explicit subjective time skip, never ordinary flight integration. The authored
// emergencies are sampled from the old heading/energy, not the return route.
export function beginIncapacitation(s,reason,random=Math.random){const q=s.sichuan;if(q.incapacitation||s.result)return false;
 q.blackouts=(q.blackouts||0)+1;q.incapacitation={reason,at:s.time,phase:'fade',elapsed:0,duration:8.25,awaken:random()<(q.blackouts===1?.76:.45),choice:random(),skippedSeconds:24+random()*48,origin:{x:s.x,y:s.y,z:s.z,yaw:s.yaw,pitch:s.pitch,roll:s.roll,speed:s.speed,throttle:s.throttle,verticalSpeed:s.verticalSpeed,hypoxia:q.hypoxia,coldStress:q.coldStress}};
 q.maskTask=null;q.maskAt=null;q.stabilizing=false;q.gripPointer=null;q.crewFly=q.crewThrust=false;s.autoPilot=false;s.stickPitch=s.stickRoll=0;s.radio.active=null;s.radio.pending=[];
 s.mission.events.push({type:'sichuan-incapacitation',time:s.time,reason});return true;
}
export const wakingWindow=s=>(s.sichuan?.awakeUntil??-Infinity)>s.time;
export function incapacityVisual(s){const t=s.sichuan?.incapacitation;if(!t)return{opacity:0,cockpit:1};const e=t.elapsed;return{opacity:t.phase==='wake'?clamp(1-(e-t.duration)/1.25,0,1):clamp(e/.65,0,1),cockpit:t.awaken?clamp((e-5.5)/2.75,0,1):0};}
function localFloor(x,z,s){let floor=0;for(const dx of[-22,0,22])for(const dz of[-22,0,22])floor=Math.max(floor,surfaceHeight(x+dx,z+dz,s));return floor;}
export function commitAwakening(s){const q=s.sichuan,t=q.incapacitation;if(!t||t.committed)return false;
 const origin=t.origin,choice=t.choice,sign=Math.sign(origin.roll)||q.upsetDirection?.roll||(choice<.5?-1:1);
 const heading=origin.yaw+sign*(.12+choice*.45),distance=Math.min(4000,Math.max(0,origin.speed)*t.skippedSeconds*.32);
 let x=origin.x,z=origin.z,floor=localFloor(x,z,s);
 const margin=Math.min(40,Math.max(1,origin.y-floor-.5));
 // Stop on the near side of terrain that already reaches the old altitude.
 // A low-flight blackout must not appear inside a mountain or skip through it.
 for(let d=Math.min(100,distance);d<=distance;d=Math.min(d+100,distance)){
  const nx=origin.x+Math.sin(heading)*d,nz=origin.z-Math.cos(heading)*d,nf=localFloor(nx,nz,s);
  if(nf+margin>origin.y){t.driftClipped=true;break;}x=nx;z=nz;floor=nf;if(d===distance)break;
 }
 // Ensure only that the aircraft is outside the surface at the instant control
 // returns. No cleared corridor or reserved pull-up space lies in front of it.
 const kind=choice<.45?'ridge':choice<.85?'dive':'stall';
 const configs={ridge:{height:160,vs:-58,ias:245,roll:105*RAD},dive:{height:200,vs:-78,ias:275,roll:70*RAD},stall:{height:500,vs:-16,ias:135,roll:32*RAD}},c=configs[kind];
 const y=Math.min(origin.y,floor+c.height),drop=Math.max(0,origin.y-y);
 // The unseen interval must accommodate the descent; never create a climb or
 // teleport ahead to a navigation point. This remains a labelled authored skip.
 t.skippedSeconds=Math.max(t.skippedSeconds,drop/Math.max(45,origin.speed*.55));
 s.time+=t.skippedSeconds;
 Object.assign(s,{x,z,y,yaw:heading,roll:sign*c.roll,pitch:0,verticalSpeed:c.vs,pitchRate:0,rollRate:0,yawRate:0,airborne:true,landed:false,autoPilot:false,throttle:origin.throttle??.35});
 refreshAirData(s);setMotion(s,{speed:c.ias/KT,verticalSpeed:c.vs,yaw:heading});s.pitch=kind==='stall'?s.airData.gamma+criticalAlpha(aerodynamicPosition(s),s.aerodynamics)*1.06:clamp(trimAlpha(s)+s.airData.gamma,-1.2,.2);refreshAirData(s);
 // Consciousness can briefly return without curing hypoxia or cold. Low cabin
 // altitude/oxygen must subsequently earn physiological recovery in updateOxygen.
 q.cabinAltitude=msl(s);q.hypoxiaRateAt=null;q.coldPitch=q.coldRoll=0;q.handsAway=0;q.recoveryKind=kind;q.discontinuity=(q.discontinuity||0)+1;q.wokeAt=s.time;q.awakeUntil=s.time+12;
 t.committed=true;t.phase='wake';t.fromTime=s.time-t.skippedSeconds;t.toTime=s.time;
 s.mission.events.push({type:'sichuan-incapacitation-time-skip',time:s.time,from:t.fromTime,to:t.toTime,kind,explicit:true});return true;
}
export function advanceIncapacitation(s,dt){const t=s.sichuan?.incapacitation;if(!t)return null;t.elapsed+=dt;if(t.elapsed>=.65&&t.phase==='fade')t.phase='black';
 if(t.elapsed>=(t.awaken?t.duration:9.5)&&!t.committed){if(!t.awaken)return'failure';commitAwakening(s);}
 if(t.phase==='wake'&&t.elapsed>=t.duration+1.25){s.sichuan.incapacitation=null;s.mission.events.push({type:'sichuan-regained-control',time:s.time});return'done';}return'active';}
