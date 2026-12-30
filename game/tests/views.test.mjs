import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createFlight}from '../src/flight.js';
import {FlightViews,createViewState,setViewMode,orbitView,zoomView,resetView,resetCameraTransition}from '../src/views/view-state.js';
import {FlightCameraRig}from '../src/views/camera-rig.js';
import {cameraObstacles}from '../src/views/camera-obstacles.js';
import {placeAircraft,COCKPIT_EYE}from '../src/views/aircraft-pose.js';
const create=()=>createFlight(null,{levelId:'ils-approach'}),camera=()=>new THREE.PerspectiveCamera(36,1.6,.7,30000),anchors={main:[{x:-2.6,y:-2.8,z:2.5},{x:2.6,y:-2.8,z:2.5}]};
test('camera switching, orbit and zoom leave aircraft physics and automation untouched',()=>{const s=create(),before=structuredClone(s),view=createViewState(),rig=new FlightCameraRig(camera(),{heightAt:()=>0});for(const mode of['exterior','cockpit']){assert(setViewMode(view,mode));orbitView(view,240,-30);zoomView(view,100);rig.update(s,view,.016);assert.deepEqual(s,before);}assert(!setViewMode(view,'invalid'));assert.equal(view.mode,'cockpit');for(const legacy of['chase','orbit'])assert.equal(createViewState(legacy).mode,'exterior');assert.equal(createViewState('invalid').mode,'cockpit');});
test('default exterior camera follows position and heading, and keeps the horizon level while aircraft banks',()=>{const s=create(),view=createViewState('exterior'),cam=camera(),rig=new FlightCameraRig(cam,{heightAt:()=>0});s.roll=.6;rig.update(s,view,.016);assert(cam.position.z>s.z+70);assert(cam.position.y>s.y+10);s.x+=120;s.z-=90;rig.update(s,view,.016);assert(Math.abs(cam.position.distanceTo(new THREE.Vector3(s.x,s.y+1.1,s.z))-85)<1e-5);const right=new THREE.Vector3(1,0,0).applyQuaternion(cam.quaternion);assert(Math.abs(right.y)<1e-8);s.yaw=Math.PI/2;resetCameraTransition(view);rig.update(s,view,.016);assert(cam.position.x<s.x-70);assert(Math.abs(cam.position.z-s.z)<1e-6);});
test('orbit works while paused and remains outside the aircraft at bounded zoom',()=>{const s=create(),view=createViewState('exterior'),cam=camera(),rig=new FlightCameraRig(cam,{heightAt:()=>0});rig.update(s,view,.016);const p=cam.position.clone();orbitView(view,180,100);for(let i=0;i<100;i++)rig.update(s,view,.016);assert(cam.position.distanceTo(p)>20);view.azimuth+=Math.PI;for(let i=0;i<100;i++){rig.update(s,view,.016);assert(cam.position.distanceTo(new THREE.Vector3(s.x,s.y+1.1,s.z))>=41.999);}for(let i=0;i<100;i++)zoomView(view,-150);assert.equal(view.distance,45);for(let i=0;i<100;i++)zoomView(view,150);assert.equal(view.distance,220);resetView(view);assert.equal(view.distance,85);assert.equal(view.azimuth,0);assert.equal(view.elevation,.23);rig.update(s,view,.016);orbitView(view,80,0);for(let i=0;i<100;i++)rig.update(s,view,.016);const heldAzimuth=view.azimuth;s.yaw=.7;for(let i=0;i<100;i++)rig.update(s,view,.016);assert.equal(view.azimuth,heldAzimuth);assert(Math.abs(Math.atan2(cam.position.x-s.x,cam.position.z-s.z)-(-s.yaw+heldAzimuth))<1e-5);});
test('terrain avoidance keeps the camera and sight line above the shared surface',()=>{const s=create();Object.assign(s,{x:0,y:2.8,z:0,yaw:0});const view=createViewState('exterior'),cam=camera(),heightAt=(x,z)=>z>35?30:0,rig=new FlightCameraRig(cam,{heightAt});view.azimuth=0;view.elevation=-.3;rig.update(s,view,.016);assert(cam.position.y>32.4);const target=new THREE.Vector3(...rig.stats().target);for(let i=1;i<=16;i++){const p=target.clone().lerp(cam.position,i/16);assert(p.y>=heightAt(p.x,p.z)+2.4);}});
test('static building collision uses actual retained geometry after render batching',()=>{const scene=new THREE.Scene(),wall=new THREE.Mesh(new THREE.BoxGeometry(80,35,12),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));wall.position.set(0,17.5,55);scene.add(wall);const obstruction=cameraObstacles(scene);wall.removeFromParent();const origin=new THREE.Vector3(0,4,0),destination=new THREE.Vector3(0,20,85),hit=obstruction(origin,destination);assert(hit&&hit.distance<60&&hit.top===35);const s=create();Object.assign(s,{x:0,y:2.8,z:0,yaw:0});const cam=camera(),view=createViewState('exterior'),rig=new FlightCameraRig(cam,{heightAt:()=>0,obstruction});rig.update(s,view,.016);assert(cam.position.z<49||cam.position.y>35);assert(cam.position.distanceTo(new THREE.Vector3(0,3.9,0))>=42);wall.geometry.dispose();wall.material.dispose();});
test('retry and airport jumps reset camera smoothing rather than flying across the old scene',()=>{const s=create(),view=createViewState('exterior'),cam=camera(),rig=new FlightCameraRig(cam,{heightAt:()=>0});s.yaw=0;rig.update(s,view,.016);s.x+=20000;s.z-=18000;s.time=0;rig.update(s,view,.016);assert(Math.abs(cam.position.x-s.x)<1);assert(cam.position.z-s.z<100);resetCameraTransition(view);view.distance=60;rig.update(s,view,.016);assert(cam.position.distanceTo(new THREE.Vector3(s.x,s.y+1.1,s.z))<61);});
test('aircraft placement uses the physical attitude and keeps main wheels on the surface during rotation',()=>{const s=create();Object.assign(s,{x:0,y:2.8,z:-100,airborne:false,gearPosition:1,pitch:.2,roll:0,yaw:0});const before=structuredClone(s),group=new THREE.Group(),offset=placeAircraft(group,s,anchors,()=>0);group.updateMatrixWorld();assert.equal(offset,0);assert.equal(group.position.y,s.y);assert.equal(group.rotation.x,s.pitch);assert.deepEqual(s,before);s.airborne=true;s.y=200;assert.equal(placeAircraft(group,s,anchors,()=>0),0);assert.equal(group.position.y,200);});
test('cockpit follows the model eye through floating, banked and grounded poses without changing physics',()=>{
 const s=create(),cam=camera(),rig=new FlightCameraRig(cam,{heightAt:()=>0}),view=createViewState('cockpit'),group=new THREE.Group();
 for(const pose of[{y:-.37,pitch:.025,roll:.04,yaw:.8,airborne:true,gearPosition:0},{y:0,pitch:.2,roll:0,yaw:-.7,airborne:false,gearPosition:1},{y:200,pitch:-.1,roll:-.3,yaw:1.8,airborne:true,gearPosition:0}]){
  Object.assign(s,{x:125,z:300,...pose});const before=structuredClone(s),visualOffset=placeAircraft(group,s,anchors,()=>0);group.updateMatrixWorld();
  const expected=new THREE.Vector3(COCKPIT_EYE.x,COCKPIT_EYE.y,COCKPIT_EYE.z).applyMatrix4(group.matrixWorld);
  rig.update(s,view,.016,{visualOffset});assert(cam.position.distanceTo(expected)<1e-8);assert(cam.position.y>0);assert.deepEqual(s,before);
 }
 // The observer remains inside the actual cockpit if the whole hull sinks.
 Object.assign(s,{y:-5,pitch:0,roll:0});rig.update(s,view,.016);assert(cam.position.y<0);
});

test('a fresh flight and retries start in the cockpit with no inherited orbit',()=>{
 const views=new FlightViews();
 assert.equal(views.current.mode,'cockpit');
 setViewMode(views.selected,'exterior');
 orbitView(views.selected,100,80);
 zoomView(views.selected,60);
 assert(!views.holdExterior(false));
 const serial=views.current.resetSerial;
 views.reset();
 assert.equal(views.current.mode,'cockpit');
 assert.equal(views.current.azimuth,0);
 assert.equal(views.current.distance,85);
 assert(views.current.resetSerial>serial);
 assert(views.holdExterior(false));
 views.reset();
 assert(!views.releaseExterior());
 assert.equal(views.current.mode,'cockpit');
});

test('holding Tab orbits only the temporary camera and release restores the same cockpit eye',()=>{
 const views=new FlightViews(),s=create(),cam=camera(),rig=new FlightCameraRig(cam,{heightAt:()=>0});
 setViewMode(views.selected,'exterior');
 orbitView(views.selected,30,10);
 setViewMode(views.selected,'cockpit');
 const selection={...views.selected};
 rig.update(s,views.current,.016);
 const eye=cam.position.clone(),orientation=cam.quaternion.clone();
 assert(views.holdExterior(false));
 const orbit=views.current;
 assert(orbitView(orbit,100,-10)&&zoomView(orbit,20));
 assert(!views.holdExterior(true)&&!views.holdExterior(false));
 assert.equal(views.current,orbit);
 rig.update(s,views.current,.016);
 assert.equal(rig.mode,'exterior');
 assert(views.releaseExterior());
 rig.update(s,views.current,.016);
 assert(cam.position.distanceTo(eye)<1e-8&&cam.quaternion.angleTo(orientation)<1e-6);
 assert.deepEqual(views.selected,selection);
 assert.equal(views.current,views.selected);
 // Focus loss and pause share the release path. Repeats and late keyups are inert.
 assert(!views.holdExterior(true));
 setViewMode(views.selected,'exterior');
 assert(!views.releaseExterior());
 assert.equal(views.current.mode,'exterior');
});

test('747 taxi-in keeps the follow-me car above the wipers and inside the centre pane',()=>{
 // At LAX B4 the driver is nearly straight ahead, then about 44° off
 // the captain's nose on the C6 bend. Reflect the bend for a left turn.
 const view=createViewState();
 for(const aspect of [16/9,4/3])for(const side of [-1,1]){
  const cam=camera(),rig=new FlightCameraRig(cam);
  cam.aspect=aspect/.61;
  const s={aircraft:{model:'b747-400'},ground:{arrival:true,stage:'taxi-in'},
   x:0,y:5.65,z:0,yaw:0,pitch:0,roll:0,airborne:false,time:0,traffic:{}};
  for(let i=0;i<=45;i++){
   const angle=side*THREE.MathUtils.degToRad(i),range=i===0?34:44;
   const car=s.traffic.guide={state:i?'lead':'hold',x:range*Math.sin(angle),z:-24.73-range*Math.cos(angle)};
   rig.update(s,view,.2);
   cam.updateMatrixWorld();
   assert(cam.position.distanceTo(new THREE.Vector3(-.68,8.74,-24.73))<1e-8);
   // Cover the light bar and rear bumper, allowing for the five-metre
   // body and the 61% scenery viewport behind the overscanned SVG.
   for(const [height,aft] of [[1.96,2.6],[0,5]]){
    const p=new THREE.Vector3(car.x-aft*Math.sin(angle),height,car.z+aft*Math.cos(angle)).project(cam);
    const x=(1+p.x)/2,y=(1-p.y)*.61/2;
    assert(x>.30&&x<.70&&y>.10&&y<.39,`aspect ${aspect}, angle ${angle}, projected ${x},${y}`);
   }
   s.time+=.2;
  }
  const turn=Math.abs(cam.rotation.y);
  s.traffic.guide.state='withdraw';
  rig.update(s,view,.2);
  assert(Math.abs(cam.rotation.y)>0&&Math.abs(cam.rotation.y)<turn);
  const paused=cam.rotation.y;
  rig.update(s,view,.2);
  assert.equal(cam.rotation.y,paused);
  delete s.traffic.guide;
  s.time+=6;
  rig.update(s,view,.2);
  assert(Math.abs(cam.rotation.y)<.002);
 }
});

test('747 departure frames the waiting guide and follows it through the Y7 turn',()=>{
 const view=createViewState();
 for(const aspect of [1360/832,4/3])for(const side of [-1,1]){
  const cam=camera(),rig=new FlightCameraRig(cam);
  cam.aspect=aspect/.61;
  const s={aircraft:{model:'b747-400'},ground:{stage:'taxi',standReleased:true},
   x:0,y:5.65,z:0,yaw:0,pitch:0,roll:0,airborne:false,time:0,traffic:{}};
  // Distance from the eye to the front bumper at release, at the
  // second stop on Y7, and through a 66° bend at about 9°/s.
  function check(state,range,degrees){
   const angle=side*THREE.MathUtils.degToRad(degrees);
   const car=s.traffic.guide={state,x:range*Math.sin(angle),z:-24.73-range*Math.cos(angle)};
   rig.update(s,view,.2);
   cam.updateMatrixWorld();
   assert(cam.position.distanceTo(new THREE.Vector3(-.68,8.74,-24.73))<1e-8);
   for(const [height,aft] of [[1.96,2.6],[0,5]]){
    const p=new THREE.Vector3(car.x-aft*Math.sin(angle),height,car.z+aft*Math.cos(angle)).project(cam);
    const x=(1+p.x)/2,y=(1-p.y)*.61/2;
    assert(x>.30&&x<.70&&y>.10&&y<.39,`${state} at ${range} m, ${degrees}°, projected ${x},${y}`);
   }
   s.time+=.2;
  }
  check('hold',27.77,0);
  for(let range=28;range<49;range++)check('lead',range,0);
  check('hold',48.66,0);
  for(let i=0;i<=74;i++)check('lead',47,66-Math.abs(i-37)*66/37);
 }
});

test('747 departure framing ends when guidance stops or the view changes',()=>{
 const cam=camera(),rig=new FlightCameraRig(cam,{heightAt:()=>0}),view=createViewState();
 const guide={state:'lead',x:40,z:-50};
 const s={aircraft:{model:'b747-400'},ground:{stage:'taxi',standReleased:true},traffic:{guide},
  x:0,y:5.65,z:0,yaw:0,pitch:0,roll:0,airborne:false,time:0};
 for(const state of ['withdraw','standby','join',null]){
  s.traffic.guide=guide;
  rig.update(s,view,.016);
  assert(cam.fov>36&&cam.rotation.y<-.5);
  s.traffic.guide=state?{...guide,state}:null;
  rig.update(s,view,.016);
  assert.equal(cam.fov,36);
  assert.equal(cam.rotation.x,-.021);
  assert.equal(cam.rotation.y,-s.yaw);
 }
 s.traffic.guide=guide;
 rig.update(s,view,.016);
 setViewMode(view,'exterior');
 rig.update(s,view,.016);
 assert.equal(cam.fov,43);
 setViewMode(view,'cockpit');
 s.traffic.guide={...guide,x:0};
 rig.update(s,view,.016);
 assert.equal(cam.rotation.y,-s.yaw);
});

test('747 ground framing stays out of pushback, towing, flight and other aircraft',()=>{
 const cam=camera(),rig=new FlightCameraRig(cam),view=createViewState();
 const s={aircraft:{model:'b747-400'},ground:{arrival:true,stage:'taxi-in'},airborne:false,
  x:10,y:5.65,z:40,pitch:.01,roll:0,yaw:.2,time:4,traffic:{guide:{state:'lead',x:50,z:-12}}};
 rig.update(s,view,.016);
 assert(cam.fov>36&&cam.rotation.x<-.15&&cam.rotation.y<-s.yaw);
 for(const [model,stage,airborne,released=true] of [['b747-400','tow-stop',false],['b747-400','tow-in',false],
  ['b747-400','gate',false],['b747-400','leaving',false],['b747-400','taxi',false,false],
  ['b747-400','holding',false],['b747-400','lineup',false],['b747-400','taxi',true],
  ['b747-400',null,true],['a380','taxi-in',false],['a380','taxi',false]]){
  const ground=stage?{stage,arrival:stage==='taxi-in'||stage.startsWith('tow-'),standReleased:released}:null;
  const state={...s,aircraft:{model},ground,airborne};
  rig.update(state,view,.016);
  assert.equal(cam.fov,36);
  assert.equal(cam.rotation.x,s.pitch-.021);
  assert.equal(cam.rotation.y,-s.yaw);
 }
});
