import {strut,wheelImpulse,strutCompression} from './suspension.js';
import {geometryGroundContact,wheelSupportHeight} from '../aircraft/ground-contact.js';
import {gearSteering} from '../aircraft/contact-anchors.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {airportOf} from '../airports/registry.js';
import {surfaceHeight,waterAt} from '../terrain/heightfield.js';
import {runwayStrips,runwaySurfaceAt,runwayMayIntersect} from '../terrain/runway-surface.js';
import {bodyPoint,bodyTransform,normalJacobian,interpolatePose} from './body-transform.js';
import {G,clamp,massOf} from './constants.js';

export function bodyProbes(s){const d=aircraftDefinition(s),variant=s.aircraft?.variant??s.variant??d.visual.defaultVariant;return d.geometry.runwayContact.bodyByVariant?.[variant]??d.geometry.runwayContact.body;}

export function bearingSurface(x,z,s){
 const runway=runwaySurfaceAt(x,z,s,true);if(runway)return runway;
 const a=airportOf(s);
 if(a.scenery.apronAt?.(x,z)||s.ural178&&s.ground&&!s.ground.takeoffCleared&&a.scenery.departurePavement?.(x,z)){
  return {type:'ground',id:'apron',height:a.scenery.heightAt(x,z),normal:runwayStrips(s)[0].normal};
 }
 if(s.ci605?.story&&s.landed&&!a.scenery.waterAt(x,z))
  return {type:'ground',id:'shoulder',height:a.scenery.heightAt(x,z),normal:runwayStrips(s)[0].normal};
 if(a.event||a.oceanic)return null;
 const height=surfaceHeight(x,z,s);if(waterAt(x,z,s,height))return null;
 return{type:'ground',id:'ground',height,normal:{x:0,y:1,z:0}};
}
export function gearAxle(s,g,p,compression=0){
 if(g.id==='NoseGear'&&s.ground?.coupling){
  const {angle,lift}=s.ground.coupling;
  return {x:p.x*Math.cos(angle),y:p.y+compression+lift,z:p.z+p.x*Math.sin(angle)};
 }
 const a=(1-s.gearPosition)*g.retractionAngle,c=Math.cos(a),sn=Math.sin(a),sx=p.x-g.pivot.x,y=p.y-g.pivot.y,sz=p.z-g.pivot.z,steer=(g.steeringAngle||0)*gearSteering(s),x=sx*Math.cos(steer)+sz*Math.sin(steer),z=-sx*Math.sin(steer)+sz*Math.cos(steer);
 return{x:g.pivot.x+(g.retractionAxis==='z'?x*c-y*sn:x),y:g.pivot.y+(g.retractionAxis==='z'?x*sn+y*c:y*c-z*sn)+compression,z:g.pivot.z+(g.retractionAxis==='x'?y*sn+z*c:z)};
}
export function wheelGeometry(s,g,p,compression=0){
 const local=gearAxle(s,g,p,compression),q=bodyPoint(s,local),j=normalJacobian(s,local);
 // Cylinder support, not a rotating preselected point on the tyre tread.
 const a=(1-s.gearPosition)*g.retractionAngle,steer=(g.steeringAngle||0)*gearSteering(s),sx=Math.cos(steer),sz=-Math.sin(steer),ax=g.retractionAxis==='z'?sx*Math.cos(a):sx,ay=g.retractionAxis==='z'?sx*Math.sin(a):-sz*Math.sin(a),az=g.retractionAxis==='x'?sz*Math.cos(a):sz;
 const axisY=(-ax*Math.sin(s.roll)+ay*Math.cos(s.roll))*Math.cos(s.pitch)-az*Math.sin(s.pitch);
 const radial=Math.sqrt(Math.max(1e-12,1-axisY*axisY)),profile=g.tyreProfile||[{halfWidth:0,radiusScale:1}];
 let radius=-Infinity,derivative=0;for(const p of profile){const value=g.radius*p.radiusScale*radial+p.halfWidth*Math.abs(axisY);if(value>radius){radius=value;derivative=-g.radius*p.radiusScale*axisY/radial+p.halfWidth*Math.sign(axisY);}}
 j.pitch-=derivative*((-ax*Math.sin(s.roll)+ay*Math.cos(s.roll))*(-Math.sin(s.pitch))-az*Math.cos(s.pitch));
 j.roll-=derivative*(-ax*Math.cos(s.roll)-ay*Math.sin(s.roll))*Math.cos(s.pitch);
 return{...q,y:q.y-radius,local,j};
}
export function contactTelemetry(s){
 const spec=aircraftDefinition(s).geometry.runwayContact,compression=s.runwayContact?.compression||{},wheels=[];
 for(const g of spec.groups)for(let i=0;i<g.axles.length;i++){
  const q=wheelGeometry(s,g,g.axles[i],compression[g.id]||0),surface=bearingSurface(q.x,q.z,s);
  wheels.push({id:g.id+'-'+i,group:g.id,kind:g.kind,position:{x:q.x,y:q.y,z:q.z},gap:surface?q.y-surface.height:null,surface:surface?.id??null,compression:compression[g.id]||0,normalN:s.runwayContact?.loads?.[g.id+'-'+i]||0});
 }
 const transform=bodyTransform(s),near=runwayMayIntersect(s,s,s,contactRadius(spec)),body=bodyProbes(s).map(p=>{const q=bodyPoint(s,p,transform),surface=near?runwaySurfaceAt(q.x,q.z,s,true):null;return{id:p.id,position:q,gap:surface?q.y-surface.height:null};});
 return{wheels,body};
}
const contactRadii=new WeakMap();
function contactRadius(spec){let radius=contactRadii.get(spec);if(radius===undefined){radius=Math.max(...[spec.body,...Object.values(spec.bodyByVariant||{})].flat().map(p=>Math.hypot(p.x,p.y,p.z)));contactRadii.set(spec,radius);}return radius;}
export function usesGroundAttitude(s){
 const a=airportOf(s);if(geometryGroundContact(s)||s.water||a.oceanic)return false;
 const spec=aircraftDefinition(s).geometry.runwayContact;
 // A long, rotated hull can touch while its reference is many metres above
 // the nominal wheel height. Never use airborne/referenceHeight as a cull.
 const radius=contactRadius(spec)+2;
 const floor=surfaceHeight(s.x,s.z,s);if(s.airborne&&s.y-floor>radius)return false;
 const transform=bodyTransform(s);
 if(a.event){
  if(s.ci605?.story&&s.landed)return true;
  if(a.scenery.apronAt?.(s.x,s.z)||s.ural178&&s.ground&&!s.ground.takeoffCleared)return true;
  if(!runwayMayIntersect(s,s,s,radius))return false;
  for(const p of bodyProbes(s)){const q=bodyPoint(s,p,transform),r=runwaySurfaceAt(q.x,q.z,s,true);if(r&&q.y-r.height<2)return true;}
  for(const g of spec.groups)for(const p of g.axles){const q=wheelGeometry(s,g,p),r=runwaySurfaceAt(q.x,q.z,s,true);if(r&&q.y-r.height<2)return true;}
  return false;
 }
 if(!s.airborne||s.runwayContact?.supported||s.runwayContact?.bodySupported)return true;
 for(const p of bodyProbes(s))if(bodyPoint(s,p,transform).y-floor<2)return true;
 for(const g of spec.groups)for(const p of g.axles)if(wheelGeometry(s,g,p).y-floor<2)return true;
 return false;
}

// Called only at legal initial placement, never on a live airborne transition.
export function initializeRunwayContact(s){
 if(s.airborne||s.gearPosition<.98)return;
 if(geometryGroundContact(s)){s.y=wheelSupportHeight(s);return;}
 const spec=aircraftDefinition(s).geometry.runwayContact,surface=bearingSurface(s.x,s.z,s);if(!surface)return;
 const previous=s.runwayContact;
 s.runwayContact={version:1,flightEstablished:false,supported:true,compression:{},loads:{},events:previous?.events??[],damage:previous?.damage??0,clearSeconds:0,...(previous?.lastBodyContact?{lastBodyContact:previous.lastBodyContact,lastBodyAt:previous.lastBodyAt,lastBodyKind:previous.lastBodyKind}:{})};
 s.y=surface.height+aircraftDefinition(s).airframe.referenceHeight-spec.staticCompression;
 // Settle the static, asymmetric nose/main load with the same constraints.
 const saved={...s.velocity};for(let i=0;i<400;i++)integrateRunwayMotion(s,{x:0,y:-massOf(s)*G,z:0},1/240,{attitude:true,initializing:true});
 s.velocity=saved;s.pitchRate=s.rollRate=0;s.runwayContact.touchdown=null;Object.assign(s.runwayContact,contactTelemetry(s));
 if(spec.tyreFlexM)distributeTyreLoads(s.runwayContact,spec);
}

export function sweptRunwayBody(previous,current){
 const spec=aircraftDefinition(current).geometry.runwayContact,probes=bodyProbes(current);
 if(!runwayMayIntersect(previous,current,current,contactRadius(spec)))return null;
 const distance=Math.hypot(current.x-previous.x,current.y-previous.y,current.z-previous.z),angle=Math.abs(current.pitch-previous.pitch)+Math.abs(current.roll-previous.roll)+Math.abs(current.yaw-previous.yaw);
 const radius=contactRadius(spec),steps=Math.max(1,Math.ceil((distance+angle*radius)/.1));let first=null;
 // Visit time intervals in order and share the rigid transform across all
 // probes. Empty-space sweeps do not repeatedly rebuild the same pose/matrix.
 for(let i=0;i<=steps;i++){
  const t=i/steps,pose=interpolatePose(previous,current,t),transform=bodyTransform(pose);
  for(const p of probes){
   const point=bodyPoint(pose,p,transform),surface=runwaySurfaceAt(point.x,point.z,current,true);if(!surface||point.y>surface.height)continue;
   const at=u=>{const pose=interpolatePose(previous,current,u),point=bodyPoint(pose,p),surface=runwaySurfaceAt(point.x,point.z,current,true);return surface&&point.y<=surface.height?{pose,point,surface}:null;};
   let lo=Math.max(0,(i-1)/steps),hi=t;for(let k=0;k<12;k++){const mid=(lo+hi)/2;if(at(mid))hi=mid;else lo=mid;}
   const hit=at(hi);if(!first||hi<first.fraction)first={...hit,fraction:hi,part:p.id,local:p};
  }
  if(first)break;
 }return first;
}
function bodyFeedback(s,hit,dt,spec,incoming){
 const c=s.runwayContact,j=normalJacobian(hit.pose,hit.local),normalSpeed=incoming.vy+j.pitch*incoming.pitchRate+j.roll*incoming.rollRate,m=massOf(s),effective=1/m+j.pitch*j.pitch/spec.pitchInertia+j.roll*j.roll/spec.rollInertia,impulse=Math.max(0,-normalSpeed/effective);
 const epsilon=1e-6,next=bodyPoint({...hit.pose,pitch:hit.pose.pitch+incoming.pitchRate*epsilon,roll:hit.pose.roll+incoming.rollRate*epsilon,yaw:hit.pose.yaw+incoming.yawRate*epsilon},hit.local);
 const tangentSpeed=Math.hypot(incoming.vx+(next.x-hit.point.x)/epsilon,incoming.vz+(next.z-hit.point.z)/epsilon);
 const kind=hit.part.split('-')[0],fresh=c.lastBodyKind!==kind||s.time-(c.lastBodyAt??-1)>.2,tail=kind==='tail',distance=tangentSpeed*dt;
 c.lastBodyKind=kind;c.lastBodyAt=s.time;
 if(fresh){const event={time:hit.time??s.time,part:hit.part,position:hit.point,normal:hit.surface.normal,normalSpeed,tangentSpeed,impulse:hit.impulse>0?hit.impulse:impulse,slideDistance:0};c.events.push(event);if(c.events.length>32)c.events.shift();c.lastBodyContact=event;}
 if(c.lastBodyContact){c.lastBodyContact.slideDistance+=distance;c.lastBodyContact.lastAt=s.time;}
 c.damage=clamp(c.damage+(fresh?Math.max(0,-normalSpeed-.3)*.14:0)+distance*.0003*Math.min(1,(c.bodySupportN||0)/(m*G)),0,1);
 s.warning=tail?'擦尾 · 减小后拉 / TAIL STRIKE':'机体触地 / AIRFRAME CONTACT';
 if(s.flightEnvelope){s.flightEnvelope.damage.structure=Math.max(s.flightEnvelope.damage.structure,c.damage);}
 if(normalSpeed< -3||c.damage>=1||!tail&&normalSpeed< -1){s.impact={type:'runway',part:hit.part,...hit.point,time:s.time,normalSpeed,impulse};s.result={success:false,physicalSuccess:false,levelCleared:false,title:s.gearPosition<.98?'起落架未到位':tail?'机尾撞击跑道 / Tail strike':'机体撞击跑道 / Airframe impact',detail:s.gearPosition<.98?'提前放下起落架，确认三绿灯后再着陆。':'实际机体接触及冲击超过承受范围。',score:0};}
 const contactSpeed=s.velocity.y+j.pitch*s.pitchRate+j.roll*s.rollRate;
 return{j,impulse:Math.max(0,-contactSpeed/effective),normalSpeed};
}

// The rigid contact solve returns one resultant per strut. A very small
// pitch can leave only the aft pair carrying that entire load. For rolling
// and braking, spread the reaction across tyres within the tread compliance
// band on that same bogie. Preserve total reaction and the solved attitude.
function distributeTyreLoads(c,spec){
 for(const group of spec.groups){
  const wheels=c.wheels.filter(w=>w.group===group.id);
  const load=wheels.reduce((total,w)=>total+w.normalN,0);
  if(!load)continue;
  const weight=w=>w.gap===null?0:clamp(1-w.gap/spec.tyreFlexM,0,1);
  const sum=wheels.reduce((total,w)=>total+weight(w),0);
  if(sum>0)for(const w of wheels)c.loads[w.id]=w.normalN=load*weight(w)/sum;
 }
}

// Implicit spring/damper suspension with unilateral sequential impulses. The
// shared compliance term couples all tyres on one strut (including A380 bogies).
// Position correction is split from velocity and bounded to 2 mm per substep.
export function integrateRunwayMotion(s,force,dt,{attitude=false,initializing=false}={}){
 const spec=aircraftDefinition(s).geometry.runwayContact,m=massOf(s),ip=spec.pitchInertia,ir=spec.rollInertia;
 const c=s.runwayContact??={version:1,flightEstablished:s.airborne,supported:false,compression:{},loads:{},events:[],damage:0,clearSeconds:0};
 if(!initializing){c.touchdown=null;c.correction=0;}
 c.flightEstablished??=s.airborne;
 const wasAirborne=s.airborne,n=Math.max(1,Math.ceil(dt/(1/240))),h=dt/n;let support=0,firstTouch=null,wheelTouch=false,bodyParts=[];
 for(let step=0;step<n;step++){
  const previous={x:s.x,y:s.y,z:s.z,pitch:s.pitch,roll:s.roll,yaw:s.yaw};
  for(const k of ['x','y','z'])s.velocity[k]+=force[k]/m*h;
  if(attitude&&!initializing){s.pitchRate+=(s.controls.pitchAcceleration||0)*h;s.rollRate+=(s.controls.rollAcceleration||0)*h;}
  const incoming={vx:s.velocity.x,vy:s.velocity.y,vz:s.velocity.z,pitchRate:s.pitchRate,rollRate:s.rollRate,yawRate:s.yawRate||0};
  const rows=[],groups=new Map();
  for(const g of spec.groups){
   const axisNormal=Math.max(.001,Math.cos(s.pitch)*Math.cos(s.roll)),old=c.compression[g.id]||0;
   groups.set(g.id,strut(g,spec,m,h,old,axisNormal));
   if(s.gearPosition<.005)continue;
   for(let i=0;i<g.axles.length;i++){
    const q=wheelGeometry(s,g,g.axles[i]),surface=bearingSurface(q.x,q.z,s);if(!surface)continue;
    const gap=q.y-surface.height,j=q.j,velocity=s.velocity.y+j.pitch*s.pitchRate+j.roll*s.rollRate;
    if(gap>Math.max(.01,-velocity*h)&&old===0)continue;
    rows.push({g,id:g.id+'-'+i,q,j,gap,surface,impulse:0,velocity,eff:1/m+j.pitch*j.pitch/ip+j.roll*j.roll/ir});
   }
  }
  const bodyRows=[],transform=bodyTransform(s);
  if(!initializing&&runwayMayIntersect(s,s,s,contactRadius(spec)))for(const p of bodyProbes(s)){
   const q=bodyPoint(s,p,transform),surface=runwaySurfaceAt(q.x,q.z,s,true);if(!surface)continue;
   const gap=q.y-surface.height,j=normalJacobian(s,p),v=s.velocity.y+j.pitch*s.pitchRate+j.roll*s.rollRate;
   if(gap>Math.max(.002,-v*h+.0001))continue;
   bodyRows.push({p,j,gap,surface,impulse:0,eff:1/m+j.pitch*j.pitch/ip+j.roll*j.roll/ir});
  }
  for(let iteration=0;iteration<(bodyRows.length?32:20);iteration++){
   for(const r of rows){
   const group=groups.get(r.g.id),v=s.velocity.y+r.j.pitch*s.pitchRate+r.j.roll*s.rollRate;
   const next=wheelImpulse(r,group,v,h),delta=next-r.impulse;r.impulse=next;group.impulse+=delta;
   s.velocity.y+=delta/m;s.pitchRate+=r.j.pitch*delta/ip;s.rollRate+=r.j.roll*delta/ir;
  }
   for(const r of bodyRows){
    const v=s.velocity.y+r.j.pitch*s.pitchRate+r.j.roll*s.rollRate,next=Math.max(0,r.impulse-(v+Math.max(0,r.gap)/h)/r.eff),delta=next-r.impulse;r.impulse=next;
    s.velocity.y+=delta/m;s.pitchRate+=r.j.pitch*delta/ip;s.rollRate+=r.j.roll*delta/ir;
   }
  }
  c.bodySupportN=bodyRows.reduce((n,r)=>n+r.impulse/h,0);c.bodySupported=c.bodySupportN>m*G*.005;
  const horizontal=Math.hypot(s.velocity.x,s.velocity.z),bodyDragImpulse=Math.min(horizontal*m,.25*c.bodySupportN*h);c.bodyFrictionN=bodyDragImpulse/h;
  if(horizontal>0){s.velocity.x-=bodyDragImpulse/m*s.velocity.x/horizontal;s.velocity.z-=bodyDragImpulse/m*s.velocity.z/horizontal;}
  support=0;c.loads={};
  for(const r of rows){
   c.loads[r.id]=r.impulse/h;support+=r.impulse/h;
   if(r.surface.type==='runway'&&r.impulse>m*G*h*.001){
    wheelTouch=true;
    if(wasAirborne&&!firstTouch){
     // Checkpoints retain the sampled contact, not the live runway's height function.
     const {heightAt,...surface}=r.surface;
     firstTouch={time:s.time-dt+(step+1)*h,part:(r.g.kind==='main'?'main-':'nose-')+r.id,
      descent:Math.max(0,-r.velocity),verticalSpeed:Math.min(0,r.velocity),pitch:s.pitch,roll:s.roll,speed:s.speed,
      position:{x:r.q.x,y:surface.height,z:r.q.z},surface,impulse:r.impulse};
    }
   }
  }
  for(const [id,g] of groups)c.compression[id]=strutCompression(g,h);
  for(const axis of ['x','y','z'])s[axis]+=s.velocity[axis]*h;
  if(attitude){s.pitch+=s.pitchRate*h;s.roll+=s.rollRate*h;}
  // Correct only hard bottom-out integration error; ordinary spring compression
  // is visualised by the same strut transform and requires no hull projection.
  let penetration=0;for(const r of rows){const q=wheelGeometry(s,r.g,r.g.axles[Number(r.id.split('-').at(-1))],c.compression[r.g.id]);penetration=Math.max(penetration,r.surface.height-q.y);}
  const correction=clamp(penetration,0,.002);s.y+=correction;c.correction=(c.correction||0)+correction;
  if(!initializing){
   let hit=sweptRunwayBody(previous,s);
   if(!hit)for(const r of bodyRows){const point=bodyPoint(s,r.p);if(r.impulse>0&&point.y-r.surface.height<=.002){hit={pose:{x:s.x,y:s.y,z:s.z,pitch:s.pitch,roll:s.roll,yaw:s.yaw},point,surface:r.surface,fraction:1,part:r.p.id,local:r.p};break;}}
   if(hit){const applied=bodyRows.find(r=>r.p.id===hit.part);hit.impulse=applied?.impulse;}
   if(hit){hit.time=s.time-dt+(step+hit.fraction)*h;bodyParts.push(hit.part);const response=bodyFeedback(s,hit,h,spec,incoming),q=bodyPoint(s,hit.local),depth=Math.max(0,hit.surface.height-q.y),eff=1/m+response.j.pitch**2/ip+response.j.roll**2/ir;
    // Stop inward normal motion through the contact impulse, including torque.
    s.velocity.y+=response.impulse/m;s.pitchRate+=response.j.pitch*response.impulse/ip;s.rollRate+=response.j.roll*response.impulse/ir;
    const split=Math.min(depth,.002)/eff;s.y+=split/m;s.pitch+=response.j.pitch*split/ip;s.roll+=response.j.roll*split/ir;c.correction+=Math.min(depth,.002);
    if(s.result)for(const k of ['x','y','z','pitch','roll','yaw'])s[k]=hit.pose[k];
    c.activeParts=[hit.part];
   }else c.activeParts=[];
  }
  if(s.result)break;
 }
 if(initializing){c.supportN=support;c.supported=true;return c;}
 c.supportN=support;c.supported=support>m*G*.005;c.recontact=firstTouch&&!c.flightEstablished?firstTouch:null;c.touchdown=c.flightEstablished?firstTouch:null;if(c.touchdown)c.flightEstablished=false;
 const telemetry=contactTelemetry(s);c.wheels=telemetry.wheels;c.body=telemetry.body;c.minWheelGap=Math.min(...c.wheels.filter(w=>w.gap!==null).map(w=>w.gap));
 if(spec.tyreFlexM)distributeTyreLoads(c,spec);
 // Millimetre strut unloads during rotation can close again a few ticks later.
 // Confirm a clear tyre envelope before publishing departure; forces and pose
 // continue unchanged while this contact-phase hysteresis is pending.
 c.clearSeconds=!c.supported&&!c.bodySupported&&c.minWheelGap>.02?c.clearSeconds+dt:0;
 s.noseWheelDown=c.wheels.some(w=>w.kind==='nose'&&w.normalN>m*G*.002);
 if(wheelTouch){s.airborne=false;c.clearSeconds=0;}
 else if(c.clearSeconds>=.08&&(s.velocity.y>0||c.clearSeconds>.15)&&!s.water){s.airborne=true;}
 // A few centimetres of rotation unload are not a new landing cycle. A
 // genuinely clear departure arms subsequent touchdown; ballistic landing
 // rebounds retain the original landing until positive-force go-around.
 if(s.airborne&&c.minWheelGap>.3&&(!s.landed||force.y>0)){c.flightEstablished=true;s.landed=false;}
 if(s.airborne&&c.flightEstablished&&s.touchAndGo&&s.touchAndGo.liftOffAt===null&&c.clearSeconds>=.08&&force.y>0){s.touchAndGo.liftOffAt=s.time;s.touchdown=null;s.cabin.noseAt=null;}
 c.activeParts=[...new Set(bodyParts)];return c;
}
