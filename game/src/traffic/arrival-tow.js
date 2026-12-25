import {chooseTractor,tractors,noseRadius,coupling} from './tractors.js';
import {apronChecks,approachLine} from './tow-apron.js';
import {standProgress} from '../missions/stand-guidance.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';
import {clamp,KT,massOf,RAD,wrap} from '../sim/constants.js';
import {ease,offset,rollingCoupler,coupledBody,taxiPose,trackSegment} from './routes.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const tracks=new WeakMap();
export const TOW_APPROACH=9,TOW_EXIT=8.5;

// The assigned final leg can include a bend, or be hundreds of metres
// long. Check the current chord and remaining route, not just stand range.
export function atTowEntry(s){
 const g=s.ground,v=s.airData.groundSpeed;
 if(!g.runwayVacated||g.stage!=='taxi-in'||v*KT>12||s.airborne||s.result)return false;
 const {depth,side,heading,route,final}=standProgress(s);
 if(final&&v<=.001&&depth>=-16&&depth<12&&Math.abs(side)<4&&Math.abs(heading)<20*RAD)return true;
 const d=distance(s,g.stop);
 if(d>46||d<12+v*v/2.4)return false;
 const ps=g.points,i=g.routeIndex,a=ps[i-1],b=ps[i];

 const x=b.x-a.x,z=b.z-a.z,u=clamp(((s.x-a.x)*x+(s.z-a.z)*z)/(x*x+z*z||1),0,1);
 // A long nose at LAX 86B must begin the turn before crossing the
 // narrow transfer. Follow the turn under braking on this lead-in.
 const transfer=g.stand==='86B'&&aircraftContacts(s).nose[0].z< -18;
 const bearing=Math.atan2(g.stop.x-s.x,s.z-g.stop.z);
 return route<=50&&Math.hypot(s.x-a.x-u*x,s.z-a.z-u*z)<4&&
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
 const line=[],count=Math.max(1,Math.ceil(Math.abs(depth)/.08));
 const roll=rollingCoupler(tractors[job.tractor]);
 let length=0;
 for(let i=0;i<=count;i++){
  const u=i/count;
  const lateral=u*u*((3-2*u)*side+(u-1)*slope);
  const derivative=u*(6*(1-u)*side+(3*u-2)*slope);
  const p=offset(stop,lateral,depth*u,depth?-Math.atan(derivative/depth):0);

  if(i)length+=distance(p,line[i-1]);
  line.push({...p,d:length});
 }
 // Integrate in the stable rolling direction for either sign of travel.
 for(const p of depth<0?[...line].reverse():line){
  const wheel=roll(offset(p,0,nose));
  Object.assign(p,{tugYaw:wheel.yaw,barYaw:wheel.barYaw,steer:wheel.steer});
 }
 const track={line,length,reverse:depth<0};
 tracks.set(job,track);
 return track;
}

const approaches=new WeakMap();
const releaseTime=4;
const duration=d=>d?Math.max(2,1.5*d/5):0;

function bodyAt(p,job){
 const spec=tractors[job.tractor];
 return {...coupledBody(offset(p,0,job.nose),p.tugYaw,p.barYaw,spec),hinge:p.barYaw-p.tugYaw};
}

export function stageTug(s){
 const g=s.ground;
 if(g.tow)return g.tow;
 const nose=aircraftContacts(s).nose[0].z;
 const spec=chooseTractor(s.aircraft?.model,'arrival');
 const {tug}=apronChecks(s,spec);
 // The parallel bay is beside the forward fuselage, ahead of the wings.
 // 410 has a longer service strip to leave room for a push-back recovery.
 for(const ahead of [g.stand==='410'?23:-nose,-nose-3,-nose-5]){
  for(const side of [8.5,-8.5,7.5,-7.5]){
   const bay=offset(g.stop,side,-ahead,Math.PI);
   if(tug(bay))return g.tow={bay,nose,tractor:spec.id,stop:g.stop};
  }
 }
}

export function approachTrack(job){
 if(!approaches.has(job)){
  const dock=bodyAt(towTrack(job).line.at(-1),job);
  approaches.set(job,approachLine(dock,job.bay,job.backup,tractors[job.tractor]));
 }
 return approaches.get(job);
}

export function beginDock(s){
 const g=s.ground,waiting=stageTug(s);
 if(!waiting)return false;
 const {depth,side,heading}=standProgress(s);
 if(depth< -16||Math.abs(depth)<.01&&(Math.abs(side)>.001||Math.abs(heading)>.001))return false;
 const job={...waiting,start:offset(s,0,0),speed:0,elapsed:0};
 const spec=tractors[job.tractor],clear=apronChecks(s,spec);
 const {line,length,reverse}=towTrack(job);
 if(length>51||Math.abs(heading)>Math.PI/3)return false;
 for(let i=0;i<line.length;i++){
  const p=line[i];
  if(Math.abs(p.steer)>spec.limit||Math.abs(wrap(p.tugYaw-p.yaw-Math.PI))>1.3)return false;
  if(i%5&&i!==line.length-1)continue;
  if(!clear.aircraft(p)||!clear.tug(bodyAt(p,job)))return false;
 }
 const exit=bodyAt(line[0],job);
 for(let gap=.25;gap<=TOW_EXIT;gap+=.25)if(!clear.tug(offset(exit,0,gap)))return false;
 const dock=bodyAt(line.at(-1),job);
 for(let backup=0;backup<=26;backup+=2){
  if(backup&&[.5,1,1.5,2].some(d=>!clear.tug(offset(job.bay,0,backup-2+d))))break;
  const path=approachLine(dock,job.bay,backup,spec);
  if(!path||!clear.approach(path))continue;
  Object.assign(job,{backup,reverse,left:length,startDistance:length,
   approachDistance:path.length-backup,dockTime:duration(backup)+duration(path.length)+1});
  approaches.set(job,path);
  g.tow=job;
  g.steering=s.yawRate=0;
  return true;
 }
 return false;
}

export function arrivalTug(s,night){
 const g=s.ground,job=g?.tow;
 if(!job)return null;
 const spec=tractors[job.tractor],r=noseRadius(s.aircraft?.model);
 const vehicle={id:'player/tow',kind:'tug',lights:night,beacon:s.time%1.1<.48,coverage:1};
 if(!job.start||g.stage==='tow-stop')return {...vehicle,...job.bay,...coupling(spec,r,0),steer:0,travel:0,state:'standby'};
 const {a,b,t}=trackSegment(towTrack(job),job.left);
 const mix=k=>a[k]+(b[k]-a[k])*t;
 const docking=g.stage==='tow-dock',leaving=g.stage==='tow-release'||g.stage==='parking'||g.stage==='parked';
 const elapsed=job.elapsed??s.time-g.since,dockTime=job.dockTime??3;
 const engagement=docking?ease(elapsed-dockTime+1):leaving?ease(1-elapsed):1;
 const body=bodyAt({...s,tugYaw:mix('tugYaw'),barYaw:mix('barYaw')},job);
 const gap=leaving?TOW_EXIT*ease((elapsed-1)/(releaseTime-1)):0;
 const travel=(job.startDistance-job.left)*(job.reverse?-1:1);
 let pose=offset(body,0,gap),steer=gap?0:mix('steer'),approach=0,hinge=body.hinge,state=gap?'reverse':'work';
 if(docking&&job.bay&&elapsed<dockTime-1){
  const path=approachTrack(job),wait=duration(job.backup);
  if(elapsed<wait){
   const back=job.backup*ease(elapsed/wait);
   pose=offset(job.bay,0,back);
   approach=path.length+back-job.backup;
   steer=0;state='reverse';
  }else{
   approach=path.length*(1-ease((elapsed-wait)/duration(path.length)));
   pose=taxiPose(path,approach);
   const {a,b,t}=trackSegment(path,approach);
   steer=a.steer+(b.steer-a.steer)*t;
   state='enter';
  }
  hinge*=1-ease(approach/3);
 }else if(docking&&!job.bay){
  // Pre-staging recordings only have a straight approach and a clock.
  approach=TOW_APPROACH*(1-ease(elapsed/2.35));
  pose=offset(body,0,approach);
 }
 return {...vehicle,...pose,steer,hinge,travel:approach+gap+travel-(job.approachDistance??0),noseTravel:travel,
  noseAngle:(g.steering??0)*.56*engagement,...coupling(spec,r,engagement),state:g.stage.startsWith('park')?'standby':state};
}

export function stepTow(s,dt){
 const g=s.ground,job=g.tow;
 job.elapsed+=dt;
 if(g.stage==='tow-release')return job.elapsed>=releaseTime;
 if(g.stage==='tow-dock'){
  if(job.elapsed<job.dockTime+.35)return false;
  s.phase=g.stage='tow-in';g.since=s.time;job.elapsed=0;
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
 const signed=job.reverse?-speed:speed;
 s.velocity.x=signed*Math.sin(s.yaw);s.velocity.z=-signed*Math.cos(s.yaw);
 g.distance+=travel;
 if(job.left===0&&speed===0){
  g.steering=s.yawRate=0;
  s.phase=g.stage='tow-release';g.since=s.time;job.elapsed=0;
 }
 return false;
}
