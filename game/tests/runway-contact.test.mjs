import {batchOutput, projectRoot} from '../../ops/qa/run.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {runwayFixture} from './helpers/runway-fixture.mjs';
import {aircraftDefinition,validateAircraftDefinition} from '../src/aircraft/registry.js';
import {advanceFlight,advanceSimulation,createFlight,stepFlaps,beginGoAround,setDetent,setMotion,KT,restoreCheckpoint,saveCheckpoint} from '../src/flight.js';
import {bodyPoint} from '../src/sim/body-transform.js';
import {contactTelemetry,sweptRunwayBody,integrateRunwayMotion,initializeRunwayContact} from '../src/sim/runway-contact.js';
import {runwaySurfaceAt,runwayStrips} from '../src/terrain/runway-surface.js';
import {airportOf,AIRPORTS,runwayOptions,airportRunwayId} from '../src/airports/registry.js';
import {createAircraftVisual} from '../src/aircraft/visual.js';
import {placeAircraft} from '../src/views/aircraft-pose.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {pilotInput} from './pilot.mjs';
import {eventRunwayStrips} from '../src/history/event-world.js';
const models=['a319','a320','a321-211','a330-203','a380','b747-400'],evidence=[];
const finite=s=>[s.y,s.velocity.y,s.pitch,s.pitchRate,s.roll,s.rollRate].every(Number.isFinite);
for(const model of models)test(model+' supports, rotates, unloads and leaves continuously at actual tyre clearance',()=>{
 const s=runwayFixture({model,airportId:model==='a330-203'?'lax@6L':'changi'});assert(stepFlaps(s));setDetent(s,'TOGA');let nose=false,liftoff=null,minGap=0,maxCorrection=0,previous=s.airborne;const samples=[];
 for(let i=0;i<7000&&!s.result&&!liftoff;i++){
  const before={y:s.y,vy:s.velocity.y,pitch:s.pitch};
  advanceFlight(s,{pitch:s.speed*KT>(model==='a321-211'?142:model==='a319'||model==='a320'?125:model==='a330-203'?155:145)&&s.pitch<(model==='a330-203'?.12:.15)?1:0},.01);assert(finite(s));
  const c=s.runwayContact;assert(c.supportN>=0);minGap=Math.min(minGap,...c.wheels.filter(w=>w.gap!==null).map(w=>w.gap));maxCorrection=Math.max(maxCorrection,c.correction||0);
  if(!s.noseWheelDown&&c.supported)nose=true;
  if(i%10===0)samples.push({t:s.time,y:s.y,vy:s.velocity.y,pitch:s.pitch,airborne:s.airborne,normalN:c.supportN,compression:c.compression,wheels:c.wheels.map(w=>({id:w.id,gap:w.gap,normalN:w.normalN})),minBodyGap:Math.min(...c.body.filter(b=>b.gap!==null).map(b=>b.gap)),correction:c.correction});
  if(!previous&&s.airborne){liftoff={t:s.time,...before,yAfter:s.y,vyAfter:s.velocity.y,pitchAfter:s.pitch};assert(Math.abs(s.pitch-before.pitch)<.005);assert(Math.abs(s.y-before.y-s.velocity.y*.01)<.003);assert(Math.abs(s.velocity.y-before.vy)<.1);assert(c.wheels.every(w=>w.gap===null||w.gap>0));}previous=s.airborne;
 }
 assert.equal(s.result,null,JSON.stringify(s.result));assert(nose&&liftoff);assert.equal(s.runwayContact.events.length,0);assert(minGap>=-.01);assert(maxCorrection<.01);evidence.push({model,minGap,maxCorrection,liftoff,samples});
});
for(const model of models)test(model+' stationary support has no input launch; same pitch at different heights has distinct tail contact',()=>{
 const s=runwayFixture({model}),y=s.y;for(let i=0;i<240;i++)advanceFlight(s,{},1/120);assert(!s.airborne);assert(Math.abs(s.y-y)<.01);assert(Math.abs(s.velocity.y)<.01);
 const start={...s,y:s.y,pitch:0},end={...s,y:s.y,pitch:.45},hit=sweptRunwayBody(start,end);assert(hit?.part.startsWith('tail'));assert(hit.fraction>0&&hit.fraction<1);assert(Math.abs(hit.point.y-hit.surface.height)<.001);
 assert.equal(sweptRunwayBody({...start,y:start.y+30},{...end,y:end.y+30}),null);
 const impacted={...s,pitch:.3,pitchRate:.2,velocity:{x:0,y:-8,z:-60},airborne:true,runwayContact:undefined,flightEnvelope:structuredClone(s.flightEnvelope)};integrateRunwayMotion(impacted,{x:0,y:0,z:0},.02,{attitude:true});assert(impacted.runwayContact.events.length);assert(impacted.result?.success===false);assert(impacted.runwayContact.lastBodyContact.impulse>0);
});
for(const model of models)test(model+' detects single-side main-wheel landing and preserves heavy incoming sink before constraints',()=>{
 for(const sink of [-.8,-8]){
  const s=runwayFixture({model,mode:'landing'}),ref=aircraftDefinition(s).airframe.referenceHeight;
  Object.assign(s,{x:0,z:-400,y:ref,pitch:.05,roll:.08,autoThrust:false,throttle:0});
  const initialGap=Math.min(...contactTelemetry(s).wheels.filter(w=>w.gap!==null).map(w=>w.gap));s.y+=.7-initialGap;
  setMotion(s,{speed:75,verticalSpeed:sink});
  for(let i=0;i<400&&!s.touchdown&&!s.result;i++)advanceFlight(s,{},.01);
  assert(s.touchdown,JSON.stringify({model,sink,y:s.y,result:s.result}));
  if(sink===-.8){assert(s.landed&&!s.result);assert(s.touchdown.part.includes('_R'),s.touchdown.part);assert(s.runwayContact.wheels.every(w=>w.gap===null||w.gap>=-.01));}
  else{assert(s.touchdown.descent>6.5);assert.equal(s.result?.success,false);}
 }
});
for(const model of models)test(model+' sustained early rotation keeps body and tyre reactions coupled without launching the aircraft',()=>{
 const s=runwayFixture({model});setDetent(s,'TOGA');let first=null,minWheel=0,minBody=0,maxVy=0;
 for(let i=0;i<6000&&!s.result;i++){
  advanceFlight(s,{pitch:s.speed*KT>90?1:0},.01);const c=s.runwayContact;
  minWheel=Math.min(minWheel,...c.wheels.filter(p=>p.gap!==null).map(p=>p.gap));minBody=Math.min(minBody,...c.body.filter(p=>p.gap!==null).map(p=>p.gap));maxVy=Math.max(maxVy,Math.abs(s.velocity.y));
  if(c.events.length)first??=s.time;if(first&&s.time-first>3)break;
 }
 assert(first,model);assert(minWheel>=-.01,`${model} tyres ${minWheel}`);assert(minBody>=-.01,`${model} body ${minBody}`);assert(maxVy<5,`${model} impact launch ${maxVy}`);assert(s.runwayContact.events.length<=2);
});
test('hidden wingtip variants never create body contact for the visible aircraft',()=>{
 const s=runwayFixture({model:'a320'}),pose={...s,y:3.6,pitch:0,roll:.2};
 const sharklet={...pose,aircraft:{...s.aircraft,variant:'sharklet'}},fence={...pose,aircraft:{...s.aircraft,variant:'wingtip-fence'}};
 assert.equal(sweptRunwayBody(sharklet,sharklet),null);assert(sweptRunwayBody(fence,fence)?.part.startsWith('wing'));
});
test('conservative runway broad phase agrees with brute body probing near strip edges',()=>{
 for(const model of models){const s=runwayFixture({model});for(let i=0;i<100;i++){
  const p={...s,x:Math.sin(i*1.73)*100,z:-100+Math.cos(i*.57)*180,y:1,pitch:Math.sin(i*.23)*.4,roll:Math.sin(i*.43)*.4,yaw:i*.29};
  const brute=aircraftDefinition(s).geometry.runwayContact.body.some(q=>{const v=bodyPoint(p,q),surface=runwaySurfaceAt(v.x,v.z,p);return surface&&v.y<=surface.height;});
  assert.equal(!!sweptRunwayBody(p,p),brute,model+' '+i);
 }}
});
test('all airport runway strips, reverse directions and QF32 20C have the rendered pavement datum',()=>{
 for(const a of AIRPORTS)for(const r of runwayOptions(a.id)){
  const id=airportRunwayId(a.id,r.id),surface=runwaySurfaceAt(0,-100,id);assert(surface,id);assert.equal(surface.height,.06);assert(surface.id.split('/').includes(r.id));
  for(const strip of runwayStrips(id)){const x=(strip.a.x+strip.b.x)/2,z=(strip.a.z+strip.b.z)/2;assert.equal(runwaySurfaceAt(x,z,id).height,.06);}
 }
 assert.equal(runwaySurfaceAt(0,-100,'training').height,.035);assert.equal(runwaySurfaceAt(0,0,'af447'),null);
 const a=airportOf('changi'),end=a.data.runways.flatMap(r=>r.ends).find(e=>e.id==='20C'),p=a.project(end.longitude,end.latitude),strip=runwayStrips('changi').find(r=>r.id.includes('20C'));assert.equal(runwaySurfaceAt((p.x+strip.a.x+strip.b.x)/3,(p.z+strip.a.z+strip.b.z)/3,'changi').height,.06);
});
for(const model of models)test(model+' GLB tyres, including rotating multi-axle carriers, agree with physics within 1 cm',async()=>{
 const s=runwayFixture({model}),d=aircraftDefinition(s),path=new URL('../../public/'+d.visual.assetVersions[1].path,import.meta.url),b=await readFile(path),scene=(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene,v=createAircraftVisual({THREE,scene,appearance:s.aircraft});
 try{for(const pitch of [s.pitch,.08,.15])for(const roll of [0,.08,-.08,.18])for(const steering of [0,.6,-.6]){s.pitch=pitch;s.roll=roll;s.controls.rudderApplied=steering;s.time+=.1;v.update(s,.1);placeAircraft(v.group,s);v.group.updateMatrixWorld(true);const t=contactTelemetry(s);for(const g of d.geometry.runwayContact.groups){let min=Infinity;scene.getObjectByName(g.node).traverse(o=>{if(!o.geometry)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){const q=new THREE.Vector3().fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);min=Math.min(min,q.y);}});const expected=Math.min(...t.wheels.filter(w=>w.group===g.id).map(w=>w.position.y));assert(Math.abs(min-expected)<.01,`${model} ${g.id}: rendered=${min}, physical=${expected}`);}}
 }finally{v.dispose();}
});
test('suspension, contact events and damage survive checkpoints and optional replay without changing old frame layout',()=>{
 const s=runwayFixture(),r=new FlightRecording();r.observe(s);const stride=r.segments[0].chunks[0].values.length;s.time=.1;s.runwayContact.compression.MainGear_L=.04;s.runwayContact.events.push({time:.1,part:'tail-test'});s.runwayContact.damage=.2;r.observe(s);saveCheckpoint(s,'contact');assert.deepEqual(restoreCheckpoint(s).runwayContact,s.runwayContact);const frame=r.sample(0,.1);assert(Math.abs(frame.runwayContact.compression.MainGear_L-.04)<1e-6);assert(Math.abs(frame.runwayContact.damage-.2)<1e-6);assert.equal(frame.runwayContact.events[0].part,'tail-test');assert.equal(r.segments[0].chunks[0].values.length,stride);
 delete r.segments[0].runwayContactChannelVersion;assert.equal(r.sample(0,.1).runwayContact,undefined);
 const d=structuredClone(aircraftDefinition(s));d.geometry.runwayContact.groups[0].radius=0;assert.throws(()=>validateAircraftDefinition(d));
});
test.after(async()=>{if(!process.env.PILOT_QA_RUN_DIR)return;const evidence=await batchOutput(projectRoot,'runway-contact');await mkdir(evidence,{recursive:true});await writeFile(evidence+'/physics.json',JSON.stringify(evidence,null,2));});


test('historical crossing runway slabs share the rendered airport platform without a collision step',()=>{
 for(const r of eventRunwayStrips)for(let u=.01;u<1;u+=.01){
  const surface=runwaySurfaceAt(r.a.x+(r.b.x-r.a.x)*u,r.a.z+(r.b.z-r.a.z)*u,'us1549');
  assert(surface,r.airport+' '+r.id);assert.equal(surface.height,r.elevationM);
 }
 const lga=eventRunwayStrips.filter(r=>r.airport==='LGA');assert.equal(lga[0].elevationM,lga[1].elevationM);assert.notEqual(lga[0].sourceElevationM,lga[1].sourceElevationM,'retain surveyed source data');
});


test('labelled ground placement preserves irreversible body damage and contact evidence',()=>{
 const s=runwayFixture(),event={time:s.time,part:'tail-fixture',slideDistance:2};s.runwayContact.events.push(event);s.runwayContact.lastBodyContact=event;s.runwayContact.damage=.2;
 initializeRunwayContact(s);assert.equal(s.runwayContact.damage,.2);assert.deepEqual(s.runwayContact.events,[event]);assert.equal(s.runwayContact.lastBodyContact,event);assert(s.runwayContact.supported);assert(s.runwayContact.wheels.every(w=>w.gap===null||w.gap>=-.01));
});


test('a 100 Hz departure does not archive a millimetre main-wheel unload as a landing',()=>{
 const s=createFlight(null,{levelId:'jfk-pkx'}),recording=new FlightRecording();recording.observe(s);
 for(let i=0;i<30000&&!s.result&&s.y<10;i++){const input=pilotInput(s);recording.observe(s,input);advanceSimulation(s,input,.02,{onStep:(state,input)=>recording.observe(state,input)});}
 assert(!s.result&&s.y>=10);assert.equal(s.touchdown,null);assert.equal(recording.events.filter(e=>e.type==='takeoff').length,1);assert.equal(recording.events.filter(e=>e.type==='touchdown').length,0);
});


test('landing rebound retains its original touchdown and records incoming recontact',()=>{
 const s=runwayFixture({mode:'landing'});Object.assign(s,{x:0,z:-400,pitch:.08,roll:0,landed:true,autoThrust:false,throttle:0});
 const gap=Math.min(...contactTelemetry(s).wheels.filter(w=>w.gap!==null).map(w=>w.gap));s.y+=.05-gap;setMotion(s,{speed:70,verticalSpeed:-.8});
 const touchdown={time:-1,descent:1,offset:0,z:-380,speed:70,pitch:.08};s.touchdown=touchdown;s.runwayContact={version:1,flightEstablished:false,supported:false,compression:{},loads:{},events:[],damage:0,clearSeconds:0};let contact;const recording=new FlightRecording();recording.observe(s);
 for(let i=0;i<200&&!s.result&&!contact;i++){advanceFlight(s,{},.01);recording.observe(s);contact=s.runwayContact.recontact;}
 assert(!s.result);assert(contact?.descent>0);assert.equal(s.touchdown,touchdown);assert(s.landed);assert.equal(s.runwayContact.touchdown,null);assert(!recording.events.some(e=>e.type==='takeoff'||e.type==='touchdown'));
 assert(beginGoAround(s));for(let i=0;i<2000&&!s.result&&!s.runwayContact.flightEstablished;i++){advanceFlight(s,pilotInput(s),.01);recording.observe(s);}
 assert(!s.result&&s.runwayContact.flightEstablished);assert.equal(recording.events.filter(e=>e.type==='takeoff').length,1);assert.equal(recording.events.filter(e=>e.type==='touchdown').length,0);
});
