import {chooseTractor,tractors,noseRadius,coupling} from './tractors.js';
import {apronChecks,approachLine} from './tow-apron.js';
import {standProgress,widebodyTransfer,towBrakeMargin} from '../missions/stand-guidance.js';
export {atTowEntry} from '../missions/stand-guidance.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';
import {clamp,massOf,wrap} from '../sim/constants.js';
import {ease,offset,rollingCoupler,coupledBody,taxiPose,trackSegment} from './routes.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const tracks=new WeakMap();
export const TOW_APPROACH=9,TOW_EXIT=8.5;

// Parameterize both legs in the stand frame, with the real heading at
// pickup. The optional bow changes curvature without moving either end.
function correction(job,end,bow=0,skew=0){
 const {start,stop,nose}=job,c=Math.cos(stop.yaw),t=Math.sin(stop.yaw);
 const x=start.x-stop.x,z=start.z-stop.z,depth=z*c-x*t,side=x*c+z*t;
 const span=depth-end,slope=-Math.tan(wrap(start.yaw-stop.yaw))*span;
 const line=[],count=Math.max(1,Math.ceil(Math.abs(span)/.08));
 const roll=rollingCoupler(tractors[job.tractor]);
 let length=0;
 for(let i=0;i<=count;i++){
  const u=i/count,v=1-u,bend=bow+skew*u;
  const lateral=u*u*((3-2*u)*side-v*slope+bend*v*v);
  const derivative=u*(6*v*side+(3*u-2)*slope+2*bend*v*(1-2*u)+skew*u*v*v);
  const p=offset(stop,lateral,end+span*u,span?-Math.atan(derivative/span):0);
  if(i)length+=distance(p,line[i-1]);
  line.push({...p,d:length});
 }
 // The free axle solution is stable in the push direction.
 for(let i=0;i<=count;i++){
  const p=line[span<0?count-i:i],wheel=roll(offset(p,0,nose));
  Object.assign(p,{tugYaw:wheel.yaw,barYaw:wheel.barYaw,steer:wheel.steer});
 }
 return {line,length,reverse:span<0};
}

// With insufficient room for a direct pull, push back onto the lead,
// stop, then pull straight in. Solve for a parallel tractor at reversal
// so neither the aircraft nor the coupling pivots in place.
function pushOntoLead(job,end){
 let bow=0,skew=0;
 for(let i=0;i<8;i++){
  const track=correction(job,end,bow,skew),p=track.line[0];
  const delta=wrap(p.tugYaw-p.yaw-Math.PI);
  if(Math.abs(delta)<1e-6&&Math.abs(wrap(p.barYaw-p.tugYaw))<.001){
   const straight=[],count=Math.ceil(end/.08);
   for(let j=0;j<count;j++){
    const d=j*end/count,yaw=job.stop.yaw+Math.PI;
    straight.push({...offset(job.stop,0,d),d,tugYaw:yaw,barYaw:yaw,steer:0});
   }
   for(const q of track.line)q.d+=end;
   return {line:straight.concat(track.line),length:track.length+end,reverse:true,turn:end};
  }
  // Estimate how each free coefficient turns the two axles. A rigid
  // coupler only needs one angle; the hinged drawbar must line up too.
  const q=correction(job,end,bow+1,skew).line[0];
  const a=wrap(q.tugYaw-p.tugYaw);
  if(tractors[job.tractor].bar){
   const r=correction(job,end,bow,skew+1).line[0];
   const b=wrap(r.tugYaw-p.tugYaw),c=wrap(q.barYaw-p.barYaw),d=wrap(r.barYaw-p.barYaw);
   const det=a*d-b*c,bar=wrap(p.barYaw-p.yaw-Math.PI);
   bow+=(b*bar-d*delta)/det;
   skew+=(c*delta-a*bar)/det;
  }else bow-=delta/a;
  if(!(Math.abs(bow)<200&&Math.abs(skew)<400))break;
 }
 return null;
}

export function towTrack(job){
 if(!tracks.has(job))tracks.set(job,job.turn?pushOntoLead(job,job.turn):correction(job,0));
 return tracks.get(job);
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

function clearTrack(job,clear){
 const track=towTrack(job),spec=tractors[job.tractor];
 if(!track||!job.turn&&track.length>51)return false;
 const {line}=track;
 let ratio=1;
 for(let i=0;i<line.length;i++){
  const p=line[i];
  if(Math.abs(p.steer)>spec.limit||Math.abs(wrap(p.tugYaw-p.yaw-Math.PI))>1.3)return false;
  if(i){
   const prev=line[i-1],d=p.d-prev.d;
   // Bound yaw rate and joint speed even on short, offset pickups.
   if(d>0)ratio=Math.max(ratio,Math.abs(job.nose*wrap(p.yaw-prev.yaw))/d);
  }
 }
 if(ratio>2.5)return false;
 job.maxSpeed=4.5/ratio;
 for(let i=0;i<line.length;i++){
  if(i%4&&i!==line.length-1)continue;
  if(!clear.aircraft(line[i])||!clear.tug(bodyAt(line[i],job)))return false;
 }
 const exit=bodyAt(line[0],job);
 for(let gap=.25;gap<=TOW_EXIT;gap+=.25)if(!clear.tug(offset(exit,0,gap)))return false;
 return true;
}

function planDock(s,waiting,available=()=>true,vehicle){
 const {depth,side,heading}=standProgress(s);
 if(depth< -16||Math.abs(heading)>Math.PI/3)return false;
 const {nose,tractor,stop}=waiting,spec=tractors[tractor];
 const bay=vehicle?offset(vehicle,0,0):waiting.bay;
 const turns=[0,18,26,34,42,50];
 for(const turn of turns){
  if(turn?turn<depth+6:Math.abs(depth)<.01&&(Math.abs(side)>.001||Math.abs(heading)>.001))continue;
  const job={bay,nose,tractor,stop,turn,initialTravel:vehicle?.travel??0,start:offset(s,0,0),speed:0,elapsed:0};
  const clear=apronChecks(s,spec);
  if(!clearTrack(job,clear))continue;
  const {line,length,reverse}=towTrack(job),dock=bodyAt(line.at(-1),job);
  // Near the 86B line the shortest steerable approach and the apron
  // edge can be less than two metres apart. Keep the half-metre sweep.
  const step=widebodyTransfer(s)?1:2;
  for(let backup=0;backup<=26;backup+=.5){
   if(backup&&!clear.backing(bay,backup))break;
   if(backup%step)continue;
   const path=approachLine(dock,bay,backup,spec);
   if(!path||!clear.approach(path))continue;
   Object.assign(job,{backup,reverse,left:length,startDistance:length,
    approachDistance:path.length-backup,dockTime:duration(backup)+duration(path.length)+1});
   approaches.set(job,path);
   if(!available(job))continue;
   return job;
  }
 }
 return false;
}

export function beginDock(s,available,vehicle){
 if(s.result||s.airData.groundSpeed>.001)return false;
 const waiting=stageTug(s),job=waiting&&planDock(s,waiting,available,vehicle);
 if(!job)return false;
 s.ground.tow=job;
 s.ground.steering=s.yawRate=0;
 return true;
}

// Forecast only. Use the same tiller command as tow-stop and the selected
// wheelbase. The stopped aircraft must still pass a fresh plan and dispatch.
export function towSteering(s){
 const stop=s.ground.stop,error=wrap(Math.atan2(stop.x-s.x,s.z-stop.z)-s.yaw);
 return clamp(error*1.9-(s.yawRate??0)*1.2,-.85,.85);
}
export function canBrakeForDock(s){
 const g=s.ground,v=s.airData.groundSpeed;
 if(v<=.001||!widebodyTransfer(s))return true;
 // Never defer braking past the last safe stopping margin while
 // following the lead. An unsuitable stop must wait for a checked retry.
 const {depth,side}=standProgress(s);
 if(depth<=towBrakeMargin(v)+v*.25)return true;
 if(g.towLead?.nextProbe>s.time)return false;
 const {taxiSteeringRad=.65,steeringWheelbaseM=12}=aircraftDefinition(s).operations;
 const pose={...s};
 // Approximate 1.6 m/s² braking plus rolling resistance in short chords.
 for(let left=v*v/3.4;left>0;left-=.5){
  const d=Math.min(.5,left);
  const turn=d*Math.tan(towSteering(pose)*taxiSteeringRad)/steeringWheelbaseM;
  Object.assign(pose,offset(pose,0,-d,turn));
  pose.yawRate=turn/d*Math.sqrt(3.4*left);
 }
 const waiting=stageTug(s);
 if(waiting&&apronChecks(s,tractors[waiting.tractor]).aircraft(pose)&&planDock(pose,waiting))return true;
 g.towLead={depth,offset:Math.abs(side),nextProbe:s.time+.2};
 return false;
}

function canAdjust(s){
 return !s.splitThrust&&!s.systems?.thrustLocked&&(s.systems?.brakeEffectiveness??1)>=1&&
  s.engines?.every(e=>e.status==='running'&&e.lever==null);
}
export function adjustmentPlan(s){
 const g=s.ground,waiting=g.tow;
 if(!waiting||waiting.start||standProgress(s).depth<5||!canAdjust(s))return;
 const spec=tractors[waiting.tractor];
 // Leave braking margin on both sides of the target. Only the taxi
 // segment is driven here. Never reuse this forecast as a coupled track.
 for(const d of [1,2,3,4]){
  if(!apronChecks(s,spec).adjustment(waiting.bay,d-.2))continue;
  const job=planDock({...s,...offset(s,0,-d)},waiting);
  if(job&&apronChecks(s,spec).adjustment(waiting.bay,d+.2))return job;
 }
}

export function adjustmentClear(s,left){
 const {bay,tractor}=s.ground.tow;
 return canAdjust(s)&&apronChecks(s,tractors[tractor]).adjustment(bay,left+.2);
}

export function arrivalTug(s,night,route=s.ground?.tow){
 const g=s.ground,job=g?.tow;
 if(!job)return null;
 const spec=tractors[job.tractor],r=noseRadius(s.aircraft?.model);
 const vehicle={id:'player/tow',kind:'tug',lights:night,beacon:s.time%1.1<.48,coverage:1};
 if(!job.start||g.stage==='tow-stop'||g.stage==='tow-adjust')return {...vehicle,...job.bay,...coupling(spec,r,0),steer:0,travel:0,state:'standby'};
 const {a,b,t}=trackSegment(towTrack(route),job.left);
 const mix=k=>a[k]+(b[k]-a[k])*t;
 const docking=g.stage==='tow-dock',leaving=g.stage==='tow-release'||g.stage==='parking'||g.stage==='parked';
 const elapsed=job.elapsed??s.time-g.since,dockTime=job.dockTime??3;
 const engagement=docking?ease(elapsed-dockTime+1):leaving?ease(1-elapsed):1;
 const body=bodyAt({...s,tugYaw:mix('tugYaw'),barYaw:mix('barYaw')},job);
 const gap=leaving?TOW_EXIT*ease((elapsed-1)/(releaseTime-1)):0;
 const travel=job.turn&&!job.reverse?2*job.turn-job.startDistance-job.left:
  (job.startDistance-job.left)*(job.reverse?-1:1);
 let pose=offset(body,0,gap),steer=gap?0:mix('steer'),approach=0,hinge=body.hinge,state=gap?'reverse':'work';
 if(docking&&job.bay&&elapsed<dockTime-1){
  const path=approachTrack(route),wait=duration(job.backup);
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
 return {...vehicle,...pose,steer,hinge,travel:(job.initialTravel??0)+approach+gap+travel-(job.approachDistance??0),noseTravel:travel,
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
 const end=job.reverse&&job.turn||0,remaining=job.left-end;
 const target=Math.min(job.maxSpeed??4.5,Math.sqrt(2*a*remaining+(a*dt/2)**2)-a*dt/2);
 const force=mass*clamp((target-job.speed)/dt,-a,a);
 const speed=Math.abs(target-job.speed)<=a*dt?target:job.speed+force/mass*dt;
 const travel=Math.min(remaining,(job.speed+speed)*dt/2);
 job.left=Math.max(end,job.left-travel);job.speed=speed;
 const pose=taxiPose(towTrack(job),job.left);
 s.yawRate=wrap(pose.yaw-s.yaw)/dt;
 g.steering=clamp(Math.atan2(-job.nose*s.yawRate,speed)/.65,-1,1);
 Object.assign(s,pose);
 const signed=job.reverse?-speed:speed;
 s.velocity.x=signed*Math.sin(s.yaw);s.velocity.z=-signed*Math.cos(s.yaw);
 g.distance+=travel;
 if(job.left===end&&speed===0){
  if(end){job.reverse=false;return false;}
  g.steering=s.yawRate=0;
  s.phase=g.stage='tow-release';g.since=s.time;job.elapsed=0;
 }
 return false;
}
