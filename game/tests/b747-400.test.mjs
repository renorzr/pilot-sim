import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {aircraftResources,aircraftIdentity} from '../src/aircraft/catalog.js';
import {createAircraftVisual} from '../src/aircraft/visual.js';
import {autoBrakeIndication,leverPosition,linkLevers} from '../src/aircraft/b747-controls.js';
import {placeCockpitCamera} from '../src/views/aircraft-pose.js';
import {cockpitLayoutFor} from '../src/views/fcu-layout.js';
import {audibleAlert} from '../src/audio/alerts.js';
import {setWeather} from '../src/sim/weather.js';
import {setEngineLever,setLever,toggleAutoThrust,toggleAP,beginGoAround} from '../src/flight.js';
import {gearAxle} from '../src/sim/runway-contact.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {historicalRecordKey,normalizeHistoricalProgress,recordHistoricalResult} from '../src/history/progress.js';
import {advanceFlight,createFlight,radioAltitude,restoreCheckpoint,saveCheckpoint,setDetent,
 setEngineStatus,stepFlaps,toggleGear,toggleReverse,cycleAutoBrake,KT} from '../src/flight.js';

const model='b747-400',d=aircraftDefinition(model);
const flight=()=>createFlight(null,{levelId:'history-ci605',aircraft:{model:'a320'},operationsSeed:5});
const close=(a,b,e=1e-5)=>assert(Math.abs(a-b)<e,a+' != '+b);

test('B-165 pins the 1993 paint, model and independent four-engine panel on restart, seek and retry',()=>{
 const s=flight(),rec=new FlightRecording();
 rec.observe(s);
 for(const f of [s,flight(),restoreCheckpoint(s),rec.sample(0,0)]){
  assert.equal(aircraftIdentity(f.aircraft),'b747-400:1:1:winglets:china-airlines-b165-1993:1:b747-400-uv1');
  assert.equal(f.weight,265);
  assert.equal(f.engines.length,4);
  assert.equal(f.weather.runwayFriction,.29);
 }
 assert.match(cockpitLayoutFor(s).frameAsset,/b747-400-frame[.]svg/);
 for(let i=1;i<4;i++){
  assert(d.cockpit.engineGaugeCenters[i]>d.cockpit.engineGaugeCenters[i-1]);
  assert(d.engines[i].yawArmM<d.engines[i-1].yawArmM);
 }
 assert(d.engines.every(e=>e.reverseAvailable&&e.type==='PW4056'));
 assert(d.airframe.yawInertia>aircraftDefinition('a320').airframe.yawInertia);
 assert(d.controls.rollCommandRate<aircraftDefinition('a320').controls.rollCommandRate);
 for(const size of [2048,4096]){
  const {paint}=aircraftResources(s.aircraft,size);
  assert(paint.url.includes('china-airlines-b165-1993/v1/paint-'+size));
 }
});

test('747 actual GLB: 18 axle centres agree through steering, compression and retraction, swept controls and four independent fans',async()=>{
 const bytes=await readFile(new URL('../../public/'+aircraftResources({model}).asset.path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
 const node=n=>scene.getObjectByName(n);
 const bounds=new THREE.Box3().setFromObject(scene,true).getSize(new THREE.Vector3());
 close(bounds.x,64.44);close(bounds.z,70.67);close(bounds.y,19.41);
 const eye=d.geometry.cockpitEye,pane=new THREE.Box3().setFromObject(node('Windshield_L'),true);
 assert(eye.z>pane.max.z&&eye.x>pane.min.x&&eye.x<pane.max.x&&eye.y>pane.min.y&&eye.y<pane.max.y);
 const camera=new THREE.PerspectiveCamera();
 placeCockpitCamera(camera,{aircraft:{model},x:0,y:5.65,z:0,pitch:0,roll:0,yaw:0});
 close(camera.position.y,8.74);close(camera.position.z,eye.z);close(camera.position.x,eye.x);
 const s=flight(),v=createAircraftVisual({THREE,scene,appearance:s.aircraft});
 try{
  assert.equal(d.visual.rig.wheels.length,18);
  for(const [gear,steer] of [[1,.6],[.48,0],[0,0]]){
   s.gearPosition=gear;s.controls.noseSteering=steer;s.runwayContact={compression:{}};
   let index=0;
   for(const g of d.geometry.runwayContact.groups)s.runwayContact.compression[g.id]=gear===1?.08:0;
   v.update(s,0);
   for(const g of d.geometry.runwayContact.groups){
    assert.equal(node(g.node).visible,gear>0);
    for(const a of g.axles){
     const expected=gearAxle(s,g,a,s.runwayContact.compression[g.id]);
     const center=node('Wheel_'+index++).getWorldPosition(new THREE.Vector3());
     for(const k of ['x','y','z'])close(center[k],expected[k]);
     close(a.y-g.radius,-5.65);
    }
   }
   assert.equal(index,18);
  }
  // The aircraft travels along -Z. At the bottom of each tyre, rotation
  // about -X must oppose that translation, including the nose pair.
  s.gearPosition=1;
  s.wheelRotation=Object.fromEntries(d.visual.rig.wheels.map((w,i)=>[w.contact,.01*(i+1)]));
  v.update(s,0);
  for(let i=0;i<18;i++)close(node('Wheel_'+i).rotation.x,-.01*(i+1));
  s.stickRoll=.7;s.stickPitch=.5;s.controls.rudderApplied=.4;s.spoilersDeployed=true;
  s.engines.forEach((e,i)=>{e.n1=24+i*10;e.reversePosition=i/3;});
  s.time=.1;v.update(s,.1);
  for(const side of ['L','R']){
   close(node('Elevator_'+side).rotation.x,-.175);
   close(node('Aileron_'+side).rotation.x,(side==='L'?1:-1)*.196);
   for(let i=0;i<5;i++)close(node('Spoiler_'+side+'_'+i).rotation.x,-.95);
   for(let i=0;i<2;i++)close(node('Flap_'+side+'_'+i).rotation.x,d.flaps.angles[4]);
   assert(node('Slat_'+side).rotation.x<0);
  }
  close(node('Rudder').rotation.y,.152);
  for(let i=0;i<4;i++){
   const n=String(i+1);
   close(node('Fan_'+n).rotation.z,(24+i*10)*.085);
   close(node('Reverse_'+n).position.z,.55+.58*i/3);
   close(node('Engine_'+n).position.x,-d.engines[i].yawArmM);
  }
 }finally{v.dispose();}
});

test('TOGA builds gradually, retracts gear on command and preserves asymmetric thrust after one failure',()=>{
 const s=flight(),initial=s.engines[0].spool;
 toggleReverse(s);assert.equal(s.reverse,false);
 setDetent(s,'TOGA');assert(s.goAround);
 advanceFlight(s,{pitch:1},.02);
 assert(s.engines.every(e=>e.command===1&&e.spool>initial&&e.spool<initial+.01));
 for(let i=0;i<820;i++){
  if(s.verticalSpeed>0&&s.gear)toggleGear(s);
  if(s.gearPosition<.8&&s.flaps>2)stepFlaps(s,-1);
  advanceFlight(s,{pitch:s.pitch<.155?1:0},.02);
 }
 assert(s.verticalSpeed>1&&s.gearPosition===0&&s.flapPosition===2);
 assert(!s.reverse&&!s.autoBrakeActive&&!s.spoilersDeployed);
 assert(s.engines.every(e=>e.spool>.97&&e.thrustN>200000));
 setEngineStatus(s,0,'failed');advanceFlight(s,{},.05);
 assert.equal(s.engines[0].thrustN,0);assert(s.engines[0].n1<s.engines[3].n1);
 assert(s.propulsion.asymmetricMoment<0);
});

function approach(){
 const s=flight();
 let flare;
 for(let i=0;i<3000&&!s.landed&&!s.result;i++){
  if(radioAltitude(s)<31&&!flare){setDetent(s,'IDLE');flare=s.time;}
  advanceFlight(s,{pitch:flare&&s.time-flare<.94?1:0},.02);
 }
 assert(s.landed&&s.touchdown.manual&&s.touchdown.descent<3);
 assert(s.gates.some(g=>g.height===500&&g.passed&&!g.preset));
 return s;
}

test('matched touchdown: wet vs dry grip, main loads, manual takeover, reverse stow, replay and taxi',()=>{
 const entry=approach();
 function rollout(mu,manual,reverse,taxi=false){
  const s=structuredClone(entry),rec=new FlightRecording();
  s.weather.runwayFriction=mu;
  if(manual)cycleAutoBrake(s);
  if(reverse)toggleReverse(s);
  let sample,turned=false,taxiAt,previous=Infinity;
  for(let i=0;i<3500&&!s.result;i++){
   const gs=s.airData.groundSpeed;
   if(s.reverse&&gs*KT<=70)toggleReverse(s);
   if(taxi&&!taxiAt&&gs*KT<16)taxiAt=s.time;
   const elapsed=s.time-taxiAt;
   advanceFlight(s,{brake:manual||elapsed<.2||elapsed>3,steer:elapsed<.8?.5:0},.02);
   if(!taxiAt&&i>100){
    assert(s.airData.groundSpeed<=previous+.001,'forward surge after reverse');
    assert.equal(s.autoBrakeActive,!manual);
   }
   previous=s.airData.groundSpeed;
   if(taxiAt){
    assert.equal(s.autoBrake,'OFF');
    turned||=s.controls.noseSteering>0&&s.yawRate>0&&!s.brake;
   }
   if(i===150){
    sample={speedKt:gs*KT,decel:(entry.airData.groundSpeed-gs)/3};
    assert(s.spoilersDeployed&&s.wheelBrakeN>0);
    assert(s.engines.every(e=>reverse?e.thrustN<0&&e.reversePosition===1:e.thrustN>=0));
    for(const g of d.geometry.runwayContact.groups){
     const keys=g.axles.map((_,i)=>g.id+'-'+i);
     assert(keys.some(k=>s.runwayContact.loads[k]>0));
     assert.equal(keys.some(k=>s.wheelBrakeForces[k]>0),g.kind==='main');
     assert(keys.every(k=>s.wheelRotation[k]>0));
    }
    saveCheckpoint(s,'rollout');rec.observe(s);
    for(const f of [restoreCheckpoint(s),rec.sample(0,s.time)]){
     assert.equal(f.autoBrakeActive,s.autoBrakeActive);
     close(f.wheelRotation['MainGear_L-0'],s.wheelRotation['MainGear_L-0'],.001);
     f.engines.forEach((e,j)=>{close(e.reversePosition,s.engines[j].reversePosition);close(e.thrustN,s.engines[j].thrustN,.02);});
    }
   }
  }
  assert(s.result?.levelCleared&&s.airData.groundSpeed<.6&&s.z>=-2600);
  if(taxi)assert(turned);
  const key=historicalRecordKey(s);
  assert.equal(key,'history-ci605:challenge:1');
  assert(normalizeHistoricalProgress(recordHistoricalResult({records:{}},s)).records[key]);
  const distance=entry.z-s.z;
  console.log({mu,manual,reverse,taxi,...sample,distance,seconds:s.time-entry.time});
  return distance;
 }
 const dry=rollout(1,false,true),wet=rollout(.29,false,true);
 assert(wet>dry+100);
 assert(rollout(1,true,true)<dry);
 assert(rollout(.29,false,false)>wet);
 rollout(.29,false,true,true);
});

test('B-165 touch and go unloads the reversers before forward spool, cancels drag devices and lifts off',()=>{
 const s=approach();
 toggleReverse(s);
 for(let i=0;i<125;i++)advanceFlight(s,{},.02);
 assert(s.engines.every(e=>e.thrustN<0)&&s.autoBrakeActive&&s.spoilersDeployed);
 setDetent(s,'TOGA');
 for(let i=0;i<20;i++)advanceFlight(s,{},.02);
 assert(s.goAround&&!s.reverse&&!s.autoBrakeActive&&!s.spoilersDeployed&&!s.wheelBrakeN);
 assert(s.engines.every(e=>e.reversePosition>0&&e.reversePosition<1&&e.thrustN===0));
 for(let i=0;i<1800&&!s.result&&!s.airborne;i++){
  if(s.flaps>2)stepFlaps(s,-1);
  advanceFlight(s,{pitch:s.speed*KT>154&&s.pitch<.145?1:0},.02);
 }
 assert(s.airborne&&!s.result&&s.verticalSpeed>0);
 assert(s.engines.every(e=>e.reversePosition===0&&e.thrustN>0));
 assert.equal(s.runwayContact.events.length,0);
});

test('747 MCP, yoke and linked lever handover preserve live A/T demand and independent engine lag',()=>{
 const s=flight(),handles=()=>s.engines.map(e=>leverPosition(s,e));
 toggleAP(s);assert(s.autoPilot);
 advanceFlight(s,{stick:{pitch:0,roll:.6}},.04);
 assert(!s.autoPilot&&s.autoThrustActive);
 assert(handles().every(v=>v===s.engines[0].command&&v!==s.throttle));
 const before=handles()[0];
 toggleAutoThrust(s);close(s.throttle,before);
 setEngineLever(s,1,.35);
 assert(handles().every(v=>v===.35));
 toggleAutoThrust(s);advanceFlight(s,{},.02);
 assert(s.autoThrustActive);
 s.splitThrust=true;
 setEngineLever(s,2,.64);
 const n=s.engines[2].n1;
 advanceFlight(s,{},.05);
 assert(s.engines[2].n1>n&&s.engines[2].spool<.64);
 assert.equal(s.engines[2].command,.64);
 assert(handles().every((v,i)=>v===(i===2?.64:s.engines[0].command)));
 const rec=new FlightRecording();rec.observe(s);
 const demand=handles()[0];
 advanceFlight(s,{throttle:1},.02);
 close(s.throttle,demand+.0044);
 assert(!s.autoThrust&&!s.splitThrust&&s.engines.every(e=>e.lever===null));
 advanceFlight(s,{},.05);rec.observe(s);
 close(rec.sample(0,0).engines[2].lever,.64);
 assert.equal(rec.sample(0,s.time).engines[2].lever,null);
 for(const takeover of [toggleAutoThrust,linkLevers,f=>setLever(f,.4),f=>setDetent(f,'IDLE'),beginGoAround]){
  s.splitThrust=true;setEngineLever(s,0,.15);takeover(s);
  assert(!s.splitThrust&&s.engines.every(e=>e.lever===null));
 }
 assert(s.goAround&&handles().every(v=>v===1));
});

test('747 physical windshear enters once, repeats while active and clears the aural source and display together',()=>{
 const s=flight(),field={x:0,z:s.z,radiusX:2000,radiusZ:1500,base:0,top:520,wind:{x:1,y:-5,z:-20}};
 assert.equal(audibleAlert(s),null);
 setWeather(s,{disturbances:[field]});advanceFlight(s,{},.02);
 const cue=audibleAlert(s);
 assert.equal(cue.item.label,'WINDSHEAR');assert.equal(cue.item.sound,'master');
 advanceFlight(s,{},.04);
 assert.equal(audibleAlert(s).key,cue.key);
 assert.equal(audibleAlert({...s,time:cue.item.started+cue.item.repeat+.01}).key,cue.item.id+':1');
 setWeather(s,{disturbances:[]});advanceFlight(s,{},.02);
 assert(!s.alerts.items.some(v=>v.label==='WINDSHEAR'));assert.equal(audibleAlert(s),null);
 setWeather(s,{shear:{base:s.y-.5,depth:40,delta:{x:0,y:-5,z:-20}}});
 advanceFlight(s,{},.02);assert.equal(audibleAlert(s).item.key,'windshear');
 for(let i=0;i<5;i++)advanceFlight(s,{},.04);
 assert.equal(audibleAlert(s),null);
});

test('747 braking distinguishes deliberate OFF, arm, active and latched manual release, including replay',()=>{
 const s=flight();
 assert.equal(autoBrakeIndication(s),'ARM');
 cycleAutoBrake(s);assert.equal(autoBrakeIndication(s),'OFF');
 const r=approach();
 r.splitThrust=true;setEngineLever(r,1,.2);toggleReverse(r);
 assert(!r.reverse);
 setDetent(r,'IDLE');toggleReverse(r);
 for(let i=0;i<120;i++)advanceFlight(r,{},.02);
 assert.equal(autoBrakeIndication(r),'ACTIVE');
 const speed=r.airData.groundSpeed,rec=new FlightRecording();rec.observe(r);
 advanceFlight(r,{brake:true},.05);advanceFlight(r,{brake:true},.05);
 assert(r.wheelBrakeN>0&&r.airData.groundSpeed<speed);
 assert(!r.autoBrakeActive&&r.autoBrake==='OFF');
 advanceFlight(r,{},.05);rec.observe(r);
 assert.equal(autoBrakeIndication(r),'DISARM');
 assert.equal(autoBrakeIndication(rec.sample(0,r.time)),'DISARM');
 cycleAutoBrake(r);assert.equal(autoBrakeIndication(r),'ARM');
});
