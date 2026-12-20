import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {AIRPORTS,airportOf,runwayOptions} from '../src/airports/registry.js';
import data from '../src/airports/data/airport-operations.json' with {type:'json'};
import {operationsPlan,vehicleLengths,dimensions,serviceAt,liveries} from '../src/airports/airport-operations.js';
import {createAirportOperations} from '../src/airports/airport-operations-world.js';
import {createFlight,restoreCheckpoint} from '../src/flight.js';
import {createDestinationPreview} from '../src/views/destination-preparation.js';
import {FlightRecording} from '../src/replay/flight-recording.js';

for(const airport of AIRPORTS)test(airport.id+' – reserved stands, projection, wing and service clearance',()=>{
 const {stands,reserved}=data[airport.id];
 assert.ok(reserved.length&&stands.length>=4);
 assert.equal(new Set(stands.map(s=>s.id)).size,stands.length);
 for(const [i,s] of stands.entries()){
  assert.ok(Math.hypot(s.x-airport.viewCenter.x,s.z-airport.viewCenter.z)<6000);
  for(const b of stands.slice(i+1))assert.ok(Math.hypot(s.x-b.x,s.z-b.z)>s.radius+b.radius+1);
  if(s.bridge){
   const bridge=airport.data.structures.bridges[s.bridge];
   const q=airport.project(...bridge.posts.at(-1)),x=q.x-s.x,z=q.z-s.z;
   assert.ok(Math.abs(x*Math.sin(s.yaw)-z*Math.cos(s.yaw)-13)<.02);
   assert.ok(Math.abs(x*Math.cos(s.yaw)+z*Math.sin(s.yaw)+27)<.02);
  }else if(airport.id!=='hongkong'){
   const f=airport.data.osm.features.find(f=>f.id===s.id);
   const endpoints=[f.geometry[0],f.geometry.at(-1)].map(p=>airport.project(...p));
   const ahead=endpoints.map(p=>(p.x-s.x)*Math.sin(s.yaw)-(p.z-s.z)*Math.cos(s.yaw));
   assert.ok(Math.max(...ahead)>14&&Math.min(...ahead)<-5,s.id);
  }
 }
 for(const night of [false,true])for(let seed=0;seed<40;seed++){
  const plan=operationsPlan(airport,seed,night);
  assert.ok(plan.occupancy>=.55&&plan.occupancy<=.75);
  assert.equal(plan.eligible+plan.reserved,plan.total);
  for(const s of plan.stands)assert.ok(s.span<=s.maxSpan&&liveries[s.carrier]);
 }
 const first=operationsPlan(airport,5),ids=p=>p.stands.map(s=>s.id).join(',');
 assert.equal(ids(first),ids(operationsPlan(airport,5)));
 assert.notEqual(ids(first),ids(operationsPlan(airport,6)));
 for(const r of runwayOptions(airport)){
  const variant=airportOf(airport.id+'@'+r.id),plan=operationsPlan(variant,5);
  assert.equal(ids(plan),ids(first));
  for(const [i,s] of plan.stands.entries()){
   const q=variant.unproject(s.x,s.z),p=airport.project(q.longitude,q.latitude);
   assert.ok(Math.hypot(p.x-first.stands[i].x,p.z-first.stands[i].z)<.03);
  }
 }
 const scene=new THREE.Scene(),layer=createAirportOperations(scene,airport);
 const camera=new THREE.PerspectiveCamera(65,1,.1,10000),s=first.stands[0];
 camera.position.set(s.x,70,s.z+50);camera.lookAt(s.x,0,s.z);camera.updateMatrixWorld();
 layer.update({time:12,operationsSeed:5},camera,false);
 assert.ok(layer.stats().calls>=2&&layer.stats().calls<=50);
 camera.position.y+=10000;layer.update({time:32,operationsSeed:5},camera,false);
 assert.equal(layer.stats().calls,0);
 layer.dispose();assert.equal(scene.children.length,0);
});

test('Hong Kong keeps all seven player leads, remote and contact stands',()=>{
 const hk=data.hongkong;
 assert.equal(hk.reserved.join(','),'N24,N26,N28,N30,N32,N34,N36');
 assert.ok(hk.stands.some(s=>!s.bridge)&&hk.stands.some(s=>s.bridge));
 assert.equal(operationsPlan(airportOf('training')),null);
});

test('every job including both trailers stays in its private disc during ingress, work and reverse',()=>{
 for(const [span,length] of Object.values(dimensions)){
  const kinds=new Set(),s={span,length,phase:0,period:50};
  for(let t=0;t<500;t+=.25){
   const v=serviceAt(s,t,true);
   kinds.add(v.kind);
   assert.equal(v.lights,v.state!=='idle');
   assert.equal(serviceAt(s,t,false).lights,false);
   for(const x of [v.x,v.x+v.side*v.length]){
    assert.ok(Math.hypot(x,Math.abs(v.z)+1.26)<(span>36?37:26),v.kind);
    assert.ok(Math.abs(x)>span/18||Math.abs(v.z)>length/2+1.26,v.kind);
   }
   if(v.kind!=='tug')assert.ok(Math.abs(v.z)-1.26>length*.11);
   assert.ok(!['bus','stairs'].includes(serviceAt({...s,bridge:true},t,true).kind));
  }
  assert.equal(kinds.size,Object.keys(vehicleLengths).length);
 }
});

test('flight seed survives checkpoint, destination warm-up and replay sampling',()=>{
 const s=createFlight('takeoff',{airportId:'daxing'}),r=new FlightRecording();
 assert.notEqual(s.operationsSeed,createFlight('takeoff',{airportId:'daxing'}).operationsSeed);
 r.observe(s);
 for(const result of [restoreCheckpoint(s),createDestinationPreview('jfk',s),r.sample(0,0)])
  assert.equal(result.operationsSeed,s.operationsSeed);
});

test('night lamps, parked transforms and buffers during simultaneous destination warm-up',()=>{
 let bytes=0;
 const active=[];
 for(const id of ['daxing','hongkong']){
  const airport=airportOf(id),scene=new THREE.Scene(),layer=createAirportOperations(scene,airport);
  active.push({scene,layer});
  const camera=new THREE.PerspectiveCamera(135,1.8,.1,7000);
  const s=operationsPlan(airport,9,true).stands[0];
  camera.position.set(s.x,320,s.z+50);camera.lookAt(s.x,0,s.z);camera.updateMatrixWorld();
  const frame=time=>layer.update({time,operationsSeed:9},camera,true);
  frame(0);
  const body=scene.getObjectByName('bodytrue'),matrix=new THREE.Matrix4(),original=matrix.clone();
  body.getMatrixAt(0,original);
  const jobs=new Set();
  for(let time=0;time<650;time+=4){
   frame(time);
   for(const mesh of scene.children[0].children){
    if(mesh.visible)jobs.add(mesh.name.replace(/-mid$/, ''));
    assert.ok(mesh.count<=mesh.instanceMatrix.count);
   }
   assert.ok(layer.stats().calls<=50);
   body.getMatrixAt(0,matrix);
   assert.ok(matrix.equals(original));
  }
  for(const name of ['cabin','lights',...Object.keys(vehicleLengths)]){
   if(s.bridge&&['bus','stairs'].includes(name))continue;
   assert.ok(jobs.has(name),id+' '+name);
  }
  for(const mesh of scene.children[0].children){
   for(const a of [...Object.values(mesh.geometry.attributes),mesh.geometry.index,mesh.instanceMatrix,mesh.instanceColor])
    bytes+=a?.array.byteLength??0;
  }
  layer.update({time:42,operationsSeed:9},camera,false);
  assert.equal(scene.getObjectByName('cabin').visible,false);
 }
 // CPU plus GPU copies of all typed arrays retained by the two layers.
 assert.ok(bytes*2<80e6);
 for(const {scene,layer} of active){layer.dispose();assert.equal(scene.children.length,0);}
});
