import {precedingPose} from '../history/ci605/preceding.js';
import * as THREE from 'three';
import {aircraftDefinition} from '../aircraft/registry.js';
import {is747} from '../aircraft/b747-controls.js';
import {surfaceHeight}from '../terrain/heightfield.js';
import {aircraftSelfBlocked} from '../replay/shot-geometry.js';
import {settingVisible} from '../replay/setting-shots.js';
import {replayCameraPose} from '../replay/replay-camera.js';
import {sampleCruiseCamera}from './cruise-camera-track.js';
import {historicalCamera} from '../history/presentation.js';
import {placeCockpitCamera} from './aircraft-pose.js';
import {rotateFlightVector} from '../missions/route-geography.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

// The 747 glare shield starts about two thirds down the scenery canvas.
// Look down from the actual eye and keep enough horizontal field on narrow screens.
function frameTaxiGuide(camera,s,car,lastPose){
 const {degToRad,radToDeg,damp}=THREE.MathUtils;
 const minHalfWidth=Math.tan(degToRad(40));
 camera.fov=clamp(2*radToDeg(Math.atan(minHalfWidth/camera.aspect)),36,54);
 let tilt=.20;

 // Leave the nose straight ahead until the guide approaches a windshield post.
 // Ease back to the centreline when the driver turns off towards the parking bay.
 let target=0;
 if(car){
  const dx=car.x-camera.position.x,dz=car.z-camera.position.z;
  const right=dx*Math.cos(s.yaw)+dz*Math.sin(s.yaw);
  const ahead=dx*Math.sin(s.yaw)-dz*Math.cos(s.yaw);
  const angle=Math.atan2(right,ahead);
  // Centre pane, with room for the width of the turning car and head motion.
  const margin=Math.atan(.28*camera.aspect*Math.tan(degToRad(camera.fov/2)));
  if(ahead>0){
   // The 747 eye is about 8.7 m above pavement. At pushback release
   // the front bumper can be just 28 m away. Raise the gaze as it recedes.
   if(!s.ground.arrival)tilt=clamp(Math.atan2(8.7,Math.hypot(dx,dz)),tilt,.36);
   // On tight departures the guide can be over 65° off the nose.
   const limit=s.ground.arrival ? .56 : degToRad(60);
   target=clamp(angle-clamp(angle,-margin,margin),-limit,limit);
  }
 }
 const elapsed=s.time-lastPose?.time;
 const continuous=lastPose?.taxiYaw!=null&&lastPose.airportId===s.airportId&&elapsed>=0;
 const look=continuous?damp(lastPose.taxiYaw,target,target?5:1,elapsed):target;
 camera.rotation.x-=tilt;
 camera.rotation.y-=look;
 return look;
}

export class FlightCameraRig{
 constructor(camera,{heightAt=surfaceHeight,obstruction=()=>null}={}){this.camera=camera;this.heightAt=heightAt;this.obstruction=obstruction;this.position=new THREE.Vector3();this.target=new THREE.Vector3();this.initialized=false;this.failedReplayShots=new Set();this.replaySession=null;this.lastReset=-1;this.lastPose=null;this.adjusted=false;this.mode='cockpit';this.look=new THREE.Vector3();this.lastOrigin=new THREE.Vector3();}
 relativePose(){if(this.mode!=='exterior'||!this.lastPose)return null;const p=new THREE.Vector3(this.lastPose.x,this.lastPose.y,this.lastPose.z),vector=v=>({x:v.x,y:v.y,z:v.z});return{offset:vector(this.camera.position.clone().sub(p)),target:vector(this.target.clone().sub(p)),fov:this.camera.fov};}
 seedRelative(pose,state,angle,view){if(!pose)return;const offset=rotateFlightVector(pose.offset,angle),target=rotateFlightVector(pose.target,angle);this.position.set(state.x+offset.x,state.y+offset.y,state.z+offset.z);this.target.set(state.x+target.x,state.y+target.y,state.z+target.z);this.camera.position.copy(this.position);this.camera.fov=pose.fov;this.camera.up.set(0,1,0);this.camera.lookAt(this.target);this.lastOrigin.set(state.x,state.y+1.1,state.z);this.lastPose={x:state.x,y:state.y,z:state.z,time:state.time,airportId:state.airportId};this.lastReset=view.resetSerial;this.initialized=true;}
 constrain(origin,desired,s,{clearance=2.5,minSeparation=42,segmented=false}={}){
  const result=desired.clone();
  // Sample the shared physical terrain along the camera sight line. Only the
  // observer moves; no camera correction enters the aircraft state.
  for(let i=2;i<=16;i++){const t=i/16,x=origin.x+(result.x-origin.x)*t,z=origin.z+(result.z-origin.z)*t,h=this.heightAt(x,z,s)+clearance;if(origin.y+(result.y-origin.y)*t<h){result.y=Math.max(result.y,origin.y+(h-origin.y)/t);this.adjusted=true;}}
  const hit=this.obstruction(origin,result,{near:minSeparation<10?.15:4,segmented});
  if(hit){const length=origin.distanceTo(result),safe=hit.distance-3;
   if(safe>=minSeparation)result.lerpVectors(origin,result,safe/length);
   else{const t=Math.max(.08,hit.distance/Math.max(1,length));result.y=Math.max(result.y,origin.y+(hit.top+4-origin.y)/t);}
   this.adjusted=true;
  }
  const ground=this.heightAt(result.x,result.z,s)+clearance;if(result.y<ground){result.y=ground;this.adjusted=true;}return result;
 }
 update(s,view,dt,{motion={},cinematic=false,cinematicTime=null,cruise=null,replay=null,history=null,airport,visualOffset=0}={}){
  this.adjusted=false;this.replayShot=null;const camera=this.camera,previous=camera.position.clone(),oldQuaternion=camera.quaternion.clone();this.mode=replay?'replay-'+replay.kind:cruise?'cruise-'+cruise.phase:cinematic?'intro':view.mode;
  camera.near=.7;if(!replay){camera.up.set(0,1,0);this.failedReplayShots.clear();}else if(this.replaySession!==replay.session){this.failedReplayShots.clear();this.replaySession=replay.session;}
  let taxiYaw;
  if(replay){
   const shot={...replay,visualOffset},key=[replay.selectionKey,replay.index,replay.template,replay.side,replay.terminal?.id,replay.landmark?.id,replay.anchor?.time].join(':');
   let pose=replayCameraPose(s,shot,{heightAt:this.heightAt,aspect:camera.aspect}),desired=new THREE.Vector3(...pose.position),subject=new THREE.Vector3(...pose.subject),close=['wheel','tail','airframe'].includes(pose.part);
   this.position.copy(this.constrain(pose.constraintOrigin?new THREE.Vector3(...pose.constraintOrigin):subject,desired,s,{clearance:pose.cameraClearance??(close?.18:2.5),minSeparation:pose.minSeparation??(close?1.5:42),segmented:true}));
   const transient=replay.template==='maize-slide';
   const fallback=this.failedReplayShots.has(key)||this.position.distanceTo(desired)>((pose.fixed||pose.fixedPosition)?.01:Math.max(close?2:35,desired.distanceTo(subject)*.12))||aircraftSelfBlocked(s,pose.position,pose.subject,pose.part)||pose.setting&&!settingVisible({...pose,position:this.position.toArray()},camera.aspect);
   if(fallback){
    if(!transient)this.failedReplayShots.add(key);
    if(this.failedReplayShots.size>32)this.failedReplayShots.delete(this.failedReplayShots.values().next().value);pose=replayCameraPose(s,{...shot,template:'air-follow',kind:'air'},{heightAt:this.heightAt,aspect:camera.aspect});this.position.copy(this.constrain(new THREE.Vector3(...pose.subject),new THREE.Vector3(...pose.position),s,{segmented:true}));
   }
   camera.clearViewOffset();camera.fov=pose.fov;camera.near=pose.near??.7;this.target.set(...pose.target);camera.position.copy(this.position);
   camera.up.set(...(pose.up||[0,1,0]));camera.lookAt(this.target);
   this.replayShot={template:fallback?'air-follow':replay.template,part:pose.part,phase:pose.phase,rollAttached:pose.attitudeAttached??!!pose.up,fixed:!!pose.fixed,fixedPosition:!!pose.fixedPosition,tracking:!!pose.tracking,establishing:!!pose.establishing,entryTime:pose.entryTime,followTime:pose.followTime,fallback};
   this.initialized=false;
  }
  else if(history&&history.view!=='cockpit'){
   const pose=historicalCamera(s,history),origin=new THREE.Vector3(s.x,s.y+1,s.z);
   camera.clearViewOffset();camera.fov=pose.fov;this.target.set(...pose.target);this.position.copy(this.constrain(origin,new THREE.Vector3(...pose.position),s));camera.position.copy(this.position);camera.up.set(0,1,0);camera.lookAt(this.target);this.mode=history.kind;this.initialized=false;
  }
  else if(cruise){
   const shot=sampleCruiseCamera(cruise.elapsed),origin=new THREE.Vector3(s.x,s.y+visualOffset,s.z);
   const offset=new THREE.Vector3(...shot.offset).applyAxisAngle(new THREE.Vector3(0,1,0),-s.yaw);
   camera.clearViewOffset();camera.fov=shot.fov;this.target.copy(origin);
   this.position.copy(this.constrain(origin,origin.clone().add(offset),s));camera.position.copy(this.position);
   camera.up.set(0,1,0);camera.lookAt(this.target);camera.rotateZ(shot.roll);
   // The opening intentionally cuts overhead; never inherit a stale orbit or
   // smooth from its old world pose. Saved player view settings stay untouched.
   this.initialized=false;
  }
  else if(cinematic&&s.kaiTak&&cinematicTime!=null){
   const p=precedingPose(cinematicTime),exit=cinematicTime>=10;
   camera.clearViewOffset();camera.fov=36;
   const zoom=Math.max(1,1.24/camera.aspect);
   camera.position.set(p.x+(exit?57:80)*zoom,p.y+(exit?48:11)*zoom,p.z+(exit?60:39-cinematicTime*6)*zoom);
   this.target.set(p.x,p.y,p.z);camera.lookAt(this.target);this.initialized=false;
  }
  else if(cinematic&&airport?.data){camera.clearViewOffset();const center=airport.viewCenter,u=clamp((cinematicTime??(s.time-(s.airline?.previewStarted??0)))/10,0,1),angle=.55+u*.45;camera.fov=36;camera.position.set(center.x+Math.sin(angle)*2100,1250-u*350,center.z+Math.cos(angle)*2100);this.target.set(center.x,25,center.z);camera.lookAt(this.target);this.initialized=false;}
  else if(view.mode==='cockpit'){
   camera.clearViewOffset();camera.fov=36;placeCockpitCamera(camera,s,{motion,visualOffset});
   if(is747(s)&&!s.airborne&&s.ground){
    const {arrival,stage,standReleased}=s.ground,guide=s.traffic?.guide;
    const car=guide?.state==='hold'||guide?.state==='lead'?guide:null;
    if(arrival?stage==='taxi-in':stage==='taxi'&&standReleased&&car){
     taxiYaw=frameTaxiGuide(camera,s,car,this.lastPose);
    }
   }
   this.initialized=false;
  }else{
   camera.fov=43;camera.setViewOffset(camera.aspect*1000,1000,camera.aspect*40,70,camera.aspect*1000,1000);const origin=new THREE.Vector3(s.x,s.y+visualOffset+1.1,s.z),angle=-s.yaw+view.azimuth,elevation=view.elevation,radius=view.distance*(aircraftDefinition(s).visual.cameraScale??1);
   const desired=new THREE.Vector3(origin.x+Math.sin(angle)*Math.cos(elevation)*radius,origin.y+Math.sin(elevation)*radius,origin.z+Math.cos(angle)*Math.cos(elevation)*radius),safe=this.constrain(origin,desired,s);
   const teleported=!this.lastPose||Math.hypot(s.x-this.lastPose.x,s.y-this.lastPose.y,s.z-this.lastPose.z)>1000||this.lastPose.airportId!==s.airportId||s.time<this.lastPose.time;
   if(!this.initialized||view.resetSerial!==this.lastReset||teleported){this.position.copy(safe);this.target.copy(origin);this.initialized=true;}
   else{const alpha=1-Math.exp(-clamp(dt,0,.1)/.09);this.position.add(origin.clone().sub(this.lastOrigin));this.position.lerp(safe,alpha);this.target.copy(origin);}
   // Follow translation immediately so high speed/low FPS cannot make the
   // aircraft drift out of frame. Smooth only the observer's relative offset.
   const separation=this.position.clone().sub(origin);if(separation.length()<42){if(separation.lengthSq()<.001)separation.copy(safe).sub(origin);this.position.copy(origin).add(separation.setLength(42));}this.lastOrigin.copy(origin);
   this.position.copy(this.constrain(this.target,this.position,s));camera.position.copy(this.position);camera.up.set(0,1,0);camera.lookAt(this.target);this.lastReset=view.resetSerial;
  }
  camera.updateProjectionMatrix();this.lastPose={x:s.x,y:s.y,z:s.z,time:s.time,airportId:s.airportId,taxiYaw};
  return previous.distanceToSquared(camera.position)>1e-8||1-Math.abs(oldQuaternion.dot(camera.quaternion))>1e-10;
 }
 stats(){return{replayShot:this.replayShot,mode:this.mode,position:this.camera.position.toArray(),target:this.target.toArray(),aircraftDistance:this.mode.startsWith('cruise-')?this.camera.position.distanceTo(this.target):this.lastPose?this.camera.position.distanceTo(new THREE.Vector3(this.lastPose.x,this.lastPose.y+1.1,this.lastPose.z)):0,obstacleAdjusted:this.adjusted,fov:this.camera.fov};}
}
