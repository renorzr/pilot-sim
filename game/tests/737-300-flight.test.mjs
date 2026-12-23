import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,restoreCheckpoint,saveCheckpoint,setEngineStatus,KT} from '../src/flight.js';
import {stepEngines,availableThrust} from '../src/sim/engines.js';
import {startApu,startEngine} from '../src/sim/restart.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {flySelectedAircraft} from './helpers/selected-aircraft-pilot.mjs';
import {sweptRunwayBody} from '../src/sim/runway-contact.js';
import {aircraftResources} from '../src/aircraft/catalog.js';
const aircraft={model:'737-300'};
const flight=levelId=>createFlight(null,{levelId,aircraft,randomEvents:false,operationsSeed:733});
const close=(x,y)=>assert(Math.abs(x-y)<.001, x+' vs '+y);

test('clean dual flameout, battery, APU, starter, thrust and seeks',()=>{
 const s=flight('pudong-landing'),r=new FlightRecording();
 assert.equal(s.aircraft.livery,'taca-n75356');
 assert.match(aircraftResources(s.aircraft,2048).paint.path,/taca-n75356/);
 assert(availableThrust(s)>150000);
 r.observe(s);const healthy=s.totalThrustN;
 advanceFlight(s,{},.02);
 for(const i of [0,1])setEngineStatus(s,i,'off');
 r.observe(s);
 const loss=s.time;
 assert.equal(s.systems.power.source,'BAT');assert(!startEngine(s,0));
 assert(startApu(s));
 const height=s.y;
 for(let i=0;i<610;i++){advanceFlight(s,{},.02);r.observe(s);}
 assert(s.y<height);assert(s.engines.every(e=>e.n1>0&&e.thrustN===0));
 assert.equal(s.systems.power.source,'APU');assert.equal(availableThrust(s),0);
 const ready=s.time;
 assert(startEngine(s,0));setEngineStatus(s,1,'failed');
 assert(!startEngine(s,1));
 for(let i=0;i<460;i++){
  advanceFlight(s,{},.02);r.observe(s);
  if(i===220)saveCheckpoint(s,'starter');
 }
 const retry=restoreCheckpoint(s);
 assert.equal(retry.engines[0].start,'cranking');assert.equal(retry.systems.power.source,'APU');
 assert.equal(s.systems.power.source,'GEN');assert(s.engines[0].thrustN>0);
 assert.equal(s.engines[1].thrustN,0);
 assert.equal(s.result,null);
 r.write(s);
 const at=t=>r.sample(0,t);
 close(at(s.time).totalThrustN,s.totalThrustN);
 assert.equal(at(ready+4).engines[0].start,'cranking');
 assert.equal(at(ready+4).totalThrustN,0);
 assert.equal(at(ready).systems.power.source,'APU');
 assert.equal(at(loss).systems.power.source,'BAT');
 close(at(loss-.001).totalThrustN,healthy);
 assert.equal(at(loss).totalThrustN,0);
 assert.equal(at(ready+4).engines[1].restartable,false);
});
test('a permanent airline failure cannot be repaired by the APU',()=>{
 const s=flight('pudong-landing');
 for(const i of [0,1])setEngineStatus(s,i,'failed');
 startApu(s);stepEngines(s,190/KT,13);
 assert.equal(s.systems.power.source,'APU');
 assert(!startEngine(s,0));assert(!startEngine(s,1));assert.equal(availableThrust(s),0);
});
test('runway support, slung nacelles and tail clearance',()=>{
 const s=createFlight('takeoff',{aircraft});
 assert(s.runwayContact.supported);assert(!sweptRunwayBody(s,s));
 for(const [pitch,roll,part] of [[0,0,'engine'],[.23,0,'tail'],[0,.14,'engine']]){
  const f={...s,y:5,pitch,roll};
  assert.equal(sweptRunwayBody(f,{...f,y:1}).part.split('-')[0],part);
 }
});
for(const id of ['pudong-takeoff','pudong-landing','pkx-hgh'])test(id+' integrated controls and recording',()=>{
 const s=flight(id),r=new FlightRecording();
 let touch=null;
 if(id==='pkx-hgh')startApu(s);
 flySelectedAircraft(s,{onStep(f){
  r.observe(f);
  if(f.landed&&!touch)touch=[r.current.id,f.time];
 }});
 assert(s.result?.levelCleared,JSON.stringify(s.result)?.slice(0,450)??s.phase);
 assert.equal(s.aircraft.livery,'taca-n75356');
 if(id==='pkx-hgh'){assert(s.airline.cruiseSkipped);assert.equal(s.systems.power.source,'APU');assert.equal(s.totalThrustN,0);}
 if(id!=='pudong-takeoff'){
  assert(touch);const f=r.sample(...touch);
  assert(f.landed);assert.equal(f.aircraft.model,aircraft.model);assert(f.runwayContact);
 }
});

test('GLB matches plan dimensions, steering, partial retraction and suspension travel',async()=>{
 const THREE=await import('three');
 const {readFile}=await import('node:fs/promises');
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const {createAircraftVisual}=await import('../src/aircraft/visual.js');
 const {aircraftDefinition}=await import('../src/aircraft/registry.js');
 const {gearAxle}=await import('../src/sim/runway-contact.js');
 const d=aircraftDefinition(aircraft);
 const file=await readFile(new URL('../../public/'+d.visual.assetVersions[d.defaultAppearance.assetVersion].path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
 const view=createAircraftVisual({THREE,scene,appearance:aircraft});
 try{
  const s=createFlight('takeoff',{aircraft});
  view.update(s,0);
  const box=new THREE.Box3().setFromObject(view.group,true);
  close(box.max.x-box.min.x,28.88);close(box.max.z-box.min.z,33.4);
  close(-10.65-box.min.z,4.01);
  assert(box.max.y-box.min.y>=11.07&&box.max.y-box.min.y<=11.15);
  for(const extension of [1,.55,.05]){
   s.gearPosition=extension;s.controls.rudderApplied=.7;
   for(const g of d.geometry.runwayContact.groups)s.runwayContact.compression[g.id]=.09;
   view.update(s,0);
   for(const g of d.geometry.runwayContact.groups){
    const center=view.group.getObjectByName(g.wheelNode).getWorldPosition(new THREE.Vector3());
    const axles=g.axles.map(p=>gearAxle(s,g,p,.09));
    for(const k of ['x','y','z'])close(center[k],(axles[0][k]+axles[1][k])/2);
    if(g.kind==='nose')close(view.group.getObjectByName('Steering').rotation.y,.7*g.steeringAngle);
   }
  }
 }finally{view.dispose();}
});

test('seek across liftoff with the runway fixture and no discontinuity',async()=>{
 const {runwayFixture}=await import('./helpers/runway-fixture.mjs');
 const {selectedAircraftPilot}=await import('./helpers/selected-aircraft-pilot.mjs');
 const s=runwayFixture({model:aircraft.model,airportId:'pudong',mode:'takeoff'});
 const r=new FlightRecording();
 r.observe(s);
 for(let i=0;i<3500&&!s.airborne&&!s.result;i++){
  const input=selectedAircraftPilot(s);
  advanceFlight(s,input,.01);r.observe(s,input);
 }
 assert(s.airborne);
 const after=r.sample(0,s.time),before=r.sample(0,s.time-.01);
 assert(after.airborne&&!before.airborne);
 assert.equal(before.aircraft.livery,after.aircraft.livery);
 assert.equal(after.systems.power.source,'GEN');
 assert(Math.abs(before.y-after.y)<.1);
});

test('737-300 keeps model and window paint paired across missions, checkpoints and replay',()=>{
 for(const levelId of ['pvg-pkx','history-taca110']){
  const s=flight(levelId);
  assert.equal(s.aircraft.assetVersion,2);
  assert.equal(s.aircraft.liveryVersion,2);
 }
 for(const version of [1,2]){
  const spec={...aircraft,assetVersion:version,livery:'taca-n75356'};
  assert.throws(()=>aircraftResources({...spec,liveryVersion:3-version}),/Incompatible/);
  const s=createFlight(null,{levelId:'pvg-pkx',aircraft:spec,operationsSeed:733,randomEvents:false});
  saveCheckpoint(s,'appearance');
  const recording=new FlightRecording();
  recording.observe(s);
  for(const state of [s,restoreCheckpoint(s),recording.sample(0,s.time)]){
   assert.equal(state.aircraft.liveryVersion,version);
   for(const size of [2048,4096]){
    const {asset,paint}=aircraftResources(state.aircraft,size);
    assert.equal(asset.path,`assets/aircraft/737-300-v${version}.glb`);
    assert.equal(paint.path,`assets/aircraft/liveries/taca-n75356/v${version}/paint-${size}.ktx2`);
    assert(paint.url.endsWith('?v='+paint.sha256.slice(0,16)));
   }
  }
 }
});
