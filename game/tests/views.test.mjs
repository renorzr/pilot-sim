import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createFlight}from '../src/flight.js';
import {FlightViews,createViewState,setViewMode,orbitView,zoomView,resetView,resetCameraTransition}from '../src/views/view-state.js';
import {FlightCameraRig}from '../src/views/camera-rig.js';
import {cameraObstacles}from '../src/views/camera-obstacles.js';
import {placeAircraft,placeCockpitCamera,COCKPIT_EYE}from '../src/views/aircraft-pose.js';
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

test('747 taxi uses the normal cockpit eye, attitude and field of view throughout guidance',()=>{
 const view=createViewState();
 const motion={x:.002,y:-.003,cameraY:.03,cameraPitch:.006,roll:-.004};
 for(const aspect of [1360/832,4/3])for(const model of ['b747-400','a380']){
  const cam=camera(),rig=new FlightCameraRig(cam),expected=camera();
  cam.aspect=expected.aspect=aspect/.61;
  const s={aircraft:{model},x:10,y:5.65,z:40,pitch:.01,roll:.02,yaw:.2,time:4,traffic:{}};
  const options={motion,visualOffset:.08};
  placeCockpitCamera(expected,s,options);
  expected.updateProjectionMatrix();
  for(const stage of ['gate','leaving','taxi','runway-exit','taxi-in','tow-stop','tow-in',null]){
   s.ground=stage&&{stage,arrival:['runway-exit','taxi-in','tow-stop','tow-in'].includes(stage),standReleased:stage==='taxi'};
   s.airborne=!stage;
   for(const state of ['hold','lead','withdraw',null]){
    s.traffic.guide=state&&{state,x:state==='hold'?10:75,z:-12};
    s.time+=.2;
    rig.update(s,view,.2,options);
    assert(cam.position.equals(expected.position));
    assert(cam.quaternion.equals(expected.quaternion));
    assert.equal(cam.fov,36);
    assert(cam.projectionMatrix.equals(expected.projectionMatrix));
   }
  }
 }
});

test('reading touch AP availability never engages, disconnects or bypasses a lock',async()=>{
 const {apInhibit,toggleAP}=await import('../src/flight.js');
 for(const model of ['a319','a320','a321-211','a330-203','a330-342','a380','737-300','b747-400']){
  const s=createFlight('landing',{aircraft:{model},operationsSeed:32});
  assert.equal(s.aircraft.model,model);
  assert.equal(apInhibit(s),null,model);
  assert.equal(s.autoPilot,false);
  toggleAP(s);
  assert.equal(apInhibit(s),null);
  assert.equal(s.autoPilot,true);
  toggleAP(s);
  assert.equal(s.autoPilot,false);
  for(const change of [
   {airborne:false},{systems:{...s.systems,apAvailable:false}},
   {airline:{phase:'arrival-preview'}},{kaiTak:{visual:true}},
   {mission:{kind:'ils-loss',triggered:true},mode:'landing',goAround:false},
   {systems:{...s.systems,power:{source:'BAT'}}}
  ]){
   const locked={...s,...change};
   assert.ok(apInhibit(locked));
   toggleAP(locked);
   assert.equal(locked.autoPilot,false);
  }
 }
});
