import test from'node:test';import assert from'node:assert/strict';import*as THREE from'three';
import{createFlight}from'../src/flight.js';import{createAirportPresentation,advanceAirportPresentation}from'../src/views/airport-presentation.js';
import{historicalPresentationView,skipHistoricalPrelude}from'../src/history/presentation.js';import{windshieldCrackProgress}from'../src/history/sichuan/windshield-fracture.js';
import{FlightCameraRig}from'../src/views/camera-rig.js';import{placeCockpitCamera}from'../src/views/aircraft-pose.js';import{createViewState}from'../src/views/view-state.js';import{FlightRecording}from'../src/replay/flight-recording.js';
const start=()=>createFlight(null,{levelId:'history-sichuan8633'}),step=(p,t,onStep)=>{while(p.active&&p.elapsed<t-1e-8)advanceAirportPresentation(p,Math.min(.01,t-p.elapsed),true,{onStep});};
test('eight-second opening cuts inside before glass cracks and shows progressive fracture before handover',()=>{const s=start(),p=createAirportPresentation(s);assert.equal(p.duration,8);assert.equal(historicalPresentationView(p),'exterior');step(p,3.99);assert.equal(historicalPresentationView(p),'exterior');step(p,4.1);assert.equal(historicalPresentationView(p),'cockpit');assert(!s.sichuan.cracked);assert.equal(windshieldCrackProgress(s),0);step(p,6.35);const early=windshieldCrackProgress(s);assert(early>0&&early<.3);assert(p.active&&s.sichuan.cracked&&!s.sichuan.broken);step(p,6.9);assert(windshieldCrackProgress(s)>early);step(p,7.7);assert.equal(windshieldCrackProgress(s),1);assert(p.active);step(p,8);assert(!p.active&&!s.sichuan.broken);});
test('the cockpit cut uses the actual aircraft eye without mutating flight or saved exterior settings',()=>{const s=start(),p=createAirportPresentation(s),view=createViewState('exterior'),cam=new THREE.PerspectiveCamera(),expected=new THREE.PerspectiveCamera(),rig=new FlightCameraRig(cam,{heightAt:()=>0}),saved=structuredClone(view);step(p,3);rig.update(s,view,.01,{history:{kind:p.kind,elapsed:p.elapsed,duration:p.duration,view:historicalPresentationView(p)}});assert(cam.position.distanceTo(new THREE.Vector3(s.x,s.y,s.z))>40);step(p,4.5);const before=structuredClone(s);rig.update(s,{...view,mode:historicalPresentationView(p)},.01,{history:{kind:p.kind,elapsed:p.elapsed,duration:p.duration,view:historicalPresentationView(p)}});placeCockpitCamera(expected,s);assert(cam.position.distanceTo(expected.position)<1e-8);assert(Math.abs(cam.quaternion.dot(expected.quaternion))>1-1e-8);assert.equal(rig.stats().mode,'cockpit');assert.deepEqual(s,before);assert.deepEqual(view,saved);});
test('pause freezes growing fractures and skipping cuts to cockpit without fast-forwarding the aircraft',()=>{const s=start(),p=createAirportPresentation(s);step(p,6.6);const before=structuredClone(s),progress=windshieldCrackProgress(s);advanceAirportPresentation(p,.5,false);assert.deepEqual(s,before);assert.equal(windshieldCrackProgress(s),progress);const other=start(),skipped=createAirportPresentation(other);step(skipped,1.25);const time=other.time;assert(skipHistoricalPrelude(skipped));assert.equal(historicalPresentationView(skipped),'cockpit');advanceAirportPresentation(skipped,.05,true);assert(!skipped.active);assert(Math.abs(other.time-time-.05)<1e-7);assert(other.sichuan.cracked&&!other.sichuan.broken);assert(windshieldCrackProgress(other)<.02);});
test('replay seeks use recorded crack timing, including an early player skip',()=>{const s=start(),p=createAirportPresentation(s),r=new FlightRecording();step(p,.75,f=>r.observe(f));skipHistoricalPrelude(p);advanceAirportPresentation(p,.05,true,{onStep:f=>r.observe(f)});r.write(s);const sample=r.sample(0,s.time);assert(sample.sichuan.cracked);assert(Math.abs(sample.sichuan.crackAt-s.sichuan.crackAt)<1e-6);assert(Math.abs(windshieldCrackProgress(sample)-windshieldCrackProgress(s))<1e-6);s.sichuan.broken=true;assert.equal(windshieldCrackProgress(s),0);});

test('a slow opening keeps the tower caption through the end of the actual take',()=>{
 const s=start(),p=createAirportPresentation(s);
 s.radio.language='en';
 step(p,.5);
 const line=s.radio.active;
 assert.equal(line.clip,'sichuan-opening-tower');
 step(p,line.until-.05);
 const radioMedia={clip:line.clip,started:line.started,elapsed:3.17};
 advanceAirportPresentation(p,.5,true,{radioMedia,now:4000});
 assert.equal(s.radio.active?.clip,line.clip);
 advanceAirportPresentation(p,.1,true,{radioMedia:{...radioMedia,ended:true},now:4200});
 assert.equal(s.radio.active,null);
 assert.equal(s.radio.history.length,1);
});
