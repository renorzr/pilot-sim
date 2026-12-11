import {G,clamp,wrap} from '../sim/constants.js';
import {lateralGuidance} from '../sim/lateral-guidance.js';
import {lineSolution} from './navigation-path.js';
// A frozen forecast of the permitted intercept, not simulated flight evidence.
// It is used by ND and monitors; only the real force integration can capture.
export function planIntercept(s,a,b,{turn=null}={}){
 const wind=s.airData?.wind||{x:0,z:0},airspeed=Math.max(s.airData?.horizontal||s.speed||80,30),p={...s,x:s.x,z:s.z,yaw:s.yaw||0,roll:s.roll||0,speed:s.speed||airspeed},path=[{x:p.x,z:p.z}],step=.5;
 let stable=0,seconds=0,maximumCross=0,turnEstablished=false;
 for(;seconds<600;seconds+=step){
  const vx=Math.sin(p.yaw)*airspeed+wind.x,vz=-Math.cos(p.yaw)*airspeed+wind.z,groundSpeed=Math.hypot(vx,vz),groundTrack=Math.atan2(vx,-vz),geometry=lineSolution(p,a,b,{ray:true}),desired=wrap(geometry.tangent+Math.atan2(geometry.cross,clamp(groundSpeed*12,600,4500)));
  p.airData={...s.airData,horizontal:airspeed,groundSpeed,groundTrack,wind};
  if(Math.abs(wrap(groundTrack-desired))<15*Math.PI/180)turnEstablished=true;
  const command=lateralGuidance(p,{...geometry,track:desired,turn,turnEstablished,headingMode:false});
  p.roll+=clamp(command.roll-p.roll,-command.performance.rollRate*step,command.performance.rollRate*step);p.yaw+=G*Math.tan(p.roll)/airspeed*step;
  p.x+=vx*step;p.z+=vz*step;maximumCross=Math.max(maximumCross,Math.abs(geometry.cross));
  if(seconds%2===0)path.push({x:p.x,z:p.z});
  if(Math.abs(geometry.cross)<150&&Math.abs(wrap(groundTrack-geometry.tangent))<3*Math.PI/180&&geometry.along>=0)stable+=step;else stable=0;
  if(stable>=5)break;
 }
 const q=lineSolution(p,a,b,{ray:true}),forward=Math.max(q.along*q.length,q.length);path.push({x:p.x,z:p.z},{x:a.x+Math.sin(q.tangent)*forward,z:a.z-Math.cos(q.tangent)*forward});
 return{path,seconds:seconds+30,feasible:stable>=5,maximumCross,reason:stable>=5?null:'intercept-outside-performance-envelope'};
}
