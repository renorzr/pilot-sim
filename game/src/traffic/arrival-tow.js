import {aircraftContacts} from '../aircraft/contact-anchors.js';
import {clamp,KT,massOf,RAD,wrap} from '../sim/constants.js';
import {ease,offset,rollTug,taxiPose,trackSegment} from './routes.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const tracks=new WeakMap();
// Keep the bumper clear of the tyre. The hitch remains at the nose axle.
export const TOW_BAR=1.2;
export const TOW_APPROACH=9,TOW_EXIT=8.5;

// The assigned final leg can include a bend, or be hundreds of metres
// long. Check the current chord and remaining route, not just stand range.
export function atTowEntry(s){
 const g=s.ground,v=s.airData.groundSpeed;
 if(!g.runwayVacated||g.stage!=='taxi-in'||v*KT>12||s.airborne||s.result)return false;
 const d=distance(s,g.stop);
 if(d>46||d<12+v*v/2.4)return false;
 const ps=g.points,i=g.routeIndex,a=ps[i-1],b=ps[i];
 let left=distance(s,b);
 for(let j=i+1;j<ps.length&&left<=50;j++)left+=distance(ps[j-1],ps[j]);
 const x=b.x-a.x,z=b.z-a.z,u=clamp(((s.x-a.x)*x+(s.z-a.z)*z)/(x*x+z*z||1),0,1);
 // A long nose at LAX 86B must begin the turn before crossing the
 // narrow transfer. Follow the turn under braking on this lead-in.
 const transfer=g.stand==='86B'&&aircraftContacts(s).nose[0].z< -18;
 const bearing=Math.atan2(g.stop.x-s.x,s.z-g.stop.z);
 return left<=50&&Math.hypot(s.x-a.x-u*x,s.z-a.z-u*z)<4&&
  Math.abs(wrap(Math.atan2(x,-z)-s.yaw))<28*RAD&&
  Math.abs(wrap(bearing-s.yaw))<(transfer?48:20)*RAD&&Math.abs(wrap(bearing-g.stop.yaw))<14*RAD;
}

// Cubic lateral correction in the stand frame with the actual stopped
// tangent at pickup and zero offset and slope at the parking mark.
// Solve the tug axle constraint outward from the mark, then traverse in
// reverse. Only the two endpoints need to survive checkpoint cloning.
export function towTrack(job){
 if(tracks.has(job))return tracks.get(job);
 const {start,stop,nose}=job,c=Math.cos(stop.yaw),t=Math.sin(stop.yaw);
 const x=start.x-stop.x,z=start.z-stop.z,depth=z*c-x*t,side=x*c+z*t;
 const slope=-Math.tan(wrap(start.yaw-stop.yaw))*depth;
 const line=[],count=Math.ceil(depth/.08);
 let length=0,previous,wheel={yaw:stop.yaw+Math.PI,steer:0};
 for(let i=0;i<=count;i++){
  const u=i/count;
  const lateral=u*u*((3-2*u)*side+(u-1)*slope);
  const derivative=u*(6*(1-u)*side+(3*u-2)*slope);
  const p=offset(stop,lateral,depth*u,-Math.atan(derivative/depth));
  const hitch=offset(p,0,nose);
  if(previous){
   length+=distance(p,line[i-1]);
   wheel=rollTug(wheel.yaw,previous,hitch,TOW_BAR);
  }
  line.push({...p,d:length,tugYaw:wheel.yaw,steer:wheel.steer});
  previous=hitch;
 }
 const track={line,length};
 tracks.set(job,track);
 return track;
}

export function beginDock(s){
 const g=s.ground;
 g.tow={start:offset(s,0,0),stop:g.stop,nose:aircraftContacts(s).nose[0].z,speed:0};
 g.tow.left=towTrack(g.tow).length;
 g.steering=0;
 s.yawRate=0;
}

const dockTime=3,releaseTime=3.5;
export function arrivalTug(s,night){
 const g=s.ground,job=g?.tow;
 if(!job)return null;
 const {a,b,t}=trackSegment(towTrack(job),job.left),elapsed=s.time-g.since;
 const hitch={...offset(s,0,job.nose),yaw:a.tugYaw+(b.tugYaw-a.tugYaw)*t};
 const docking=g.stage==='tow-dock',leaving=g.stage==='tow-release';
 const gap=docking?TOW_APPROACH*(1-ease(elapsed/dockTime)):leaving?TOW_EXIT*ease((elapsed-.4)/(releaseTime-.4)):0;
 const body=offset(hitch,0,gap+TOW_BAR);
 const steer=gap?0:a.steer+(b.steer-a.steer)*t;
 return {...body,steer,bar:TOW_BAR,id:'player/tow',kind:'tug',length:4,lights:night,beacon:s.time%1.1<.48,
  coverage:docking?ease(elapsed/.35):leaving?ease((releaseTime-elapsed)/.45):1,
  state:gap?(docking?'enter':'reverse'):'work'};
}

export function stepTow(s,dt){
 const g=s.ground,job=g.tow,elapsed=s.time-g.since;
 if(g.stage==='tow-release')return elapsed>=releaseTime;
 if(g.stage==='tow-dock'){
  if(elapsed<dockTime+.35)return false;
  s.phase=g.stage='tow-in';g.since=s.time;
 }
 // Constrained longitudinal motion. Limit drawbar force and brake for
 // the remaining arc length, integrating displacement at midpoint speed.
 const mass=massOf(s),a=Math.min(1.15,360000/mass);
 const target=Math.min(4.5,Math.sqrt(2*a*job.left+(a*dt/2)**2)-a*dt/2);
 const force=mass*clamp((target-job.speed)/dt,-a,a);
 const speed=Math.abs(target-job.speed)<=a*dt?target:job.speed+force/mass*dt;
 const travel=Math.min(job.left,(job.speed+speed)*dt/2);
 job.left-=travel;job.speed=speed;
 const pose=taxiPose(towTrack(job),job.left);
 s.yawRate=wrap(pose.yaw-s.yaw)/dt;
 g.steering=clamp(Math.atan2(-job.nose*s.yawRate,speed)/.65,-1,1);
 Object.assign(s,pose);
 s.velocity.x=speed*Math.sin(s.yaw);s.velocity.z=-speed*Math.cos(s.yaw);
 g.distance+=travel;
 if(job.left===0&&speed===0){
  g.steering=s.yawRate=0;
  s.phase=g.stage='tow-release';g.since=s.time;
 }
 return false;
}
