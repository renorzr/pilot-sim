import test from'node:test';
import assert from'node:assert/strict';
import * as THREE from'three';
import{AIRPORTS}from'../src/airports/registry.js';
import{createFlight}from'../src/flight.js';
import{createViewState,orbitView,zoomView,setViewMode}from'../src/views/view-state.js';
import{FlightCameraRig}from'../src/views/camera-rig.js';
import {sampleClouds} from '../src/views/dynamic-clouds.js';
import {skipAirportIntro} from '../src/missions/ground.js';
import{activeView,createAirportPresentation,advanceAirportPresentation,finishAirportPresentation,airportPresentationActive,AIRPORT_PRESENTATION_SECONDS}from'../src/views/airport-presentation.js';
test('all real-airport landing practices get a presentation without mutating flight/configuration/checkpoint state',()=>{
 for(const airport of AIRPORTS){const s=createFlight(null,{levelId:airport.id+'-landing'}),before=structuredClone(s),p=createAirportPresentation(s);assert(p?.active);assert.equal(p.duration,10);assert(airportPresentationActive(s,p));for(let i=0;i<20;i++)assert(advanceAirportPresentation(p,.5));assert.equal(p.elapsed,AIRPORT_PRESENTATION_SECONDS);assert(!p.active);assert(!airportPresentationActive(s,p));assert(!advanceAirportPresentation(p,1));assert.deepEqual(s,before);}
 assert.equal(createAirportPresentation(createFlight(null,{levelId:'ils-approach'})),null);assert.equal(createAirportPresentation(createFlight(null,{levelId:'xiaoshan-takeoff'})),null);
});
test('pause, skip and existing airline/departure previews preserve the physical aircraft and selected view',()=>{
 const s=createFlight(null,{levelId:'xiaoshan-landing'}),p=createAirportPresentation(s),before=structuredClone(s),view=createViewState('exterior');orbitView(view,60,-10);zoomView(view,80);const selected={...view};advanceAirportPresentation(p,.5);const paused={...p};assert(airportPresentationActive(s,p));assert(advanceAirportPresentation(p,30,false));assert.deepEqual(p,paused);assert(finishAirportPresentation(p));assert(!finishAirportPresentation(p));assert(!advanceAirportPresentation(p,5));assert.deepEqual(s,before);assert.deepEqual(view,selected);
 const departure=createFlight(null,{levelId:'xiaoshan-takeoff'});assert(airportPresentationActive(departure,null));const arrival={...s,airline:{phase:'arrival-preview',introSkipped:false,previewStarted:200},time:200};assert.equal(createAirportPresentation(arrival),null);assert(airportPresentationActive(arrival,null));arrival.airline.introSkipped=true;assert(!airportPresentationActive(arrival,null));
});
test('both view modes use the same airport camera while flight time is held, then return to the stored camera without a fly-through',()=>{
 const airport=AIRPORTS.find(a=>a.id==='xiaoshan'),s=createFlight(null,{levelId:'xiaoshan-landing'}),before=structuredClone(s),positions=[];
 for(const mode of['cockpit','exterior']){const camera=new THREE.PerspectiveCamera(43,1.6,.7,30000),rig=new FlightCameraRig(camera,{heightAt:()=>0}),view=createViewState(mode);if(mode==='exterior'){orbitView(view,40,20);zoomView(view,40);}const selected={...view};rig.update(s,view,.016,{cinematic:true,cinematicTime:0,airport});const first=camera.position.clone();rig.update(s,view,.016,{cinematic:true,cinematicTime:4,airport});assert.equal(rig.stats().mode,'intro');assert(camera.position.distanceTo(first)>100);assert.deepEqual(rig.stats().target,[airport.viewCenter.x,25,airport.viewCenter.z]);const paused=camera.position.clone();rig.update(s,view,.5,{cinematic:true,cinematicTime:4,airport});assert(camera.position.distanceTo(paused)<1e-9);positions.push(camera.position.clone());rig.update(s,view,.016,{cinematic:false,airport});assert.equal(rig.stats().mode,mode);assert(camera.position.distanceTo(new THREE.Vector3(s.x,s.y,s.z))<230);assert.deepEqual(view,selected);}
 assert(positions[0].distanceTo(positions[1])<1e-9);assert.deepEqual(s,before);
});

test('gate, airline arrival and standalone landing use the clear overview only during the airport shot',()=>{
 const airport=AIRPORTS.find(a=>a.id==='daxing');
 for(const kind of ['gate','arrival','practice']){
  // The overview eye sits in a dense cloud for all three clocks at this seed.
  const s=createFlight(null,{levelId:kind==='gate'?'pkx-pvg':'daxing-landing',operationsSeed:2,randomEvents:false});
  if(kind==='arrival'){
   s.time=200;
   s.airline={phase:'arrival-preview',introSkipped:false,previewStarted:s.time};
  }
  const presentation=createAirportPresentation(s),view=createViewState('cockpit');
  const camera=new THREE.PerspectiveCamera(),rig=new FlightCameraRig(camera,{heightAt:()=>0});
  const draw=()=>{
   const cinematic=airportPresentationActive(s,presentation);
   rig.update(s,activeView(s,view),.02,{airport,cinematic,cinematicTime:presentation?.active?presentation.elapsed:null});
   return sampleClouds(s,camera.position,airport,cinematic&&rig.mode==='intro');
  };
  const first=draw();
  assert.equal(rig.mode,'intro');
  assert.equal(sampleClouds(s,camera.position,airport).inside,1);
  assert.equal(first.inside,0);
  assert(first.mid<0);
  if(presentation)advanceAirportPresentation(presentation,1,false);
  assert.deepEqual(draw(),first);
  if(kind==='gate')s.time=5;
  else if(kind==='arrival')assert(skipAirportIntro(s));
  else assert(finishAirportPresentation(presentation));
  const flight=draw();
  assert.equal(rig.mode,kind==='gate'?'exterior':'cockpit');
  assert.deepEqual(flight,sampleClouds(s,camera.position,airport));
 }
});

test('departure opens overhead and keeps a free apron orbit through pushback',()=>{
 for(const airport of AIRPORTS){
  const s=createFlight('takeoff',{airportId:airport.id});
  const view=createViewState('cockpit');
  const camera=new THREE.PerspectiveCamera(42,16/9,.7,30000);
  const rig=new FlightCameraRig(camera,{heightAt:()=>0});
  const render=()=>rig.update(s,activeView(s,view),.02,{cinematic:airportPresentationActive(s,null),airport});
  for(const elapsed of [0,2,4]){
   s.time=s.ground.since+elapsed;
   render();
   assert.equal(camera.fov,36);
   assert(camera.position.y>=900);
   assert.deepEqual(rig.stats().target,[airport.viewCenter.x,25,airport.viewCenter.z]);
  }
  s.time=5;
  render();
  assert.equal(rig.stats().mode,'exterior');
  const orbit=activeView(s,view);
  assert(orbitView(orbit,30,4)&&zoomView(orbit,10));
  render();
  const before=camera.position.clone();
  s.ground.stage='leaving';
  s.ground.since=s.time;
  render();
  assert.equal(activeView(s,view),orbit);
  assert(camera.position.distanceTo(before)<5);
  assert.equal(camera.fov,43);
  camera.updateMatrixWorld();
  const nose=new THREE.Vector3(s.x+22*Math.sin(s.yaw),s.y,s.z-22*Math.cos(s.yaw)).project(camera);
  assert(Math.abs(nose.x)<1&&Math.abs(nose.y)<1&&nose.z<1,airport.id);
  setViewMode(view,'exterior');
  s.ground.stage='taxi';
  render();
  assert.equal(rig.stats().mode,'cockpit');
  assert.equal(view.mode,'cockpit');
  assert.equal(view.azimuth,0);
  assert.equal(view.distance,85);
  assert(setViewMode(view,'exterior'));
  render();
  assert.equal(rig.stats().mode,'exterior');
  assert(orbitView(activeView(s,view),20,5));
  assert.notEqual(view.azimuth,orbit.azimuth);
  assert(setViewMode(view,'cockpit'));
  render();
  assert.equal(rig.stats().mode,'cockpit');
 }
});
