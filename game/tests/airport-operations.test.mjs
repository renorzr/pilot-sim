import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {AIRPORTS,airportOf,runwayOptions} from '../src/airports/registry.js';
import data from '../src/airports/data/airport-operations.json' with {type:'json'};
import {operationsPlan,vehicleLengths,dimensions,serviceAt,liveries} from '../src/airports/airport-operations.js';
import {apronPlan} from '../src/history/ural178/operations.js';
import {createAirportOperations} from '../src/airports/airport-operations-world.js';
import {skipTaxi} from '../src/missions/ground.js';
import {advanceFlight,skipPushback,createFlight,restoreCheckpoint} from '../src/flight.js';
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

test('crew and beacon instances survive distance LOD and are independent of stand culling',()=>{
 const a=airportOf('daxing'),s=createFlight('takeoff',{airportId:a.id,operationsSeed:9,timeOfDay:'night'});
 const scene=new THREE.Scene(),layer=createAirportOperations(scene,a);
 const camera=new THREE.PerspectiveCamera(70,1.78,.1,7000);
 for(const y of [70,550,1650]){
  camera.position.set(s.x,y,s.z+10);camera.lookAt(s.x,0,s.z);camera.updateMatrixWorld();
  layer.update(s,camera,true);
  assert(layer.stats().playerVehicles>=2);
  assert(scene.getObjectByName('lights').count>0);
  if(y===1650)assert(scene.children[0].children.filter(m=>m.name.endsWith('-far')).reduce((n,m)=>n+m.count,0)>=2);
  for(const mesh of scene.children[0].children)assert(mesh.count<=mesh.instanceMatrix.count);
 }
 layer.dispose();
});

import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import networks from '../src/airports/data/operations-network.json' with {type:'json'};
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {serviceBounds} from '../../ops/lib/service-roads.mjs';
import {serviceTrack} from '../src/traffic/service-tracks.js';
import {guideSUV} from '../src/traffic/guide-suv.js';
import {serviceVehicle,airliner,followPanel} from '../src/airports/operations-models.js';

// Check both the straight fallback and the enclosing box of each curved sweep.
function checkSweeps(scene,lanes,label,push=false){
 const boxes=lanes.map(l=>{
  const {side,z,dock,home,kind}=l;
  const geometry=serviceVehicle(kind,vehicleLengths[kind]);
  geometry.computeBoundingBox();
  const bounds=geometry.boundingBox;
  const a=side*(dock+bounds.min.z),b=side*(home+bounds.max.z);
  geometry.dispose();
  const box=new THREE.Box3(new THREE.Vector3(Math.min(a,b),0,z+bounds.min.x-(push?100:0)),
   new THREE.Vector3(Math.max(a,b),bounds.max.y+.1,z+bounds.max.x)).expandByScalar(.05);
  if(l.route){
   const {left,right,top,bottom}=serviceBounds(l,serviceTrack(l,l.route));
   box.expandByPoint(new THREE.Vector3(left,0,top-(push?100:0)));
   box.expandByPoint(new THREE.Vector3(right,0,bottom));
  }
  return box;
 });
 scene.updateMatrixWorld(true);
 scene.traverseVisible(mesh=>{
  if(!mesh.isMesh)return;
  const g=mesh.geometry,tri=new THREE.Triangle();
  if(!g.boundingBox)g.computeBoundingBox();
  const bounds=g.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  const candidates=boxes.filter(b=>b.intersectsBox(bounds));
  if(!candidates.length)return;
  for(let i=0;i<(g.index?.count??g.attributes.position.count);i+=3){
   let j=i;
   for(const point of [tri.a,tri.b,tri.c]){
    point.fromBufferAttribute(g.attributes.position,g.index?.getX(j)??j).applyMatrix4(mesh.matrixWorld);
    j++;
   }
   for(const b of candidates)assert(!b.intersectsTriangle(tri),label+' '+mesh.name+' '+lanes[boxes.indexOf(b)].kind);
  }
 });
}
function uniqueLanes(lanes){
 const byLane=new Map();
 for(const l of lanes){
  const key=[l.kind,l.side,l.z,l.dock,l.route,l.route?l.home:null].join('/');
  if(!(byLane.get(key)?.home>=l.home))byLane.set(key,l);
 }
 return [...byLane.values()];
}
test('vehicle sweeps clear departure meshes and all parked fleet templates',async()=>{
 const players=uniqueLanes(Object.values(networks).flatMap(n=>Object.values(n.players).flat()));
 for(const model of ['a319','a320','a321-211','737-300','a330-342','a380']){
  const d=aircraftDefinition(model),asset=d.visual.assetVersions[d.defaultAppearance.assetVersion];
  const bytes=await readFile(new URL('../../public/'+asset.path,import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  scene.position.y=d.airframe.referenceHeight;
  scene.position.z=d.airportCompatibility?.standSetbackM??Math.max(0,Math.max(...d.geometry.cityEnvelope.longitudinalStations)-15);
  checkSweeps(scene,players,model);
  // In aircraft coordinates every parked train sweeps forward while the
  // aircraft backs away. Extrude past the nose, including the last trailer.
  checkSweeps(scene,players.map(l=>l.route==='exit'?l:{...l,dock:l.home,route:null}),model+' push',true);
 }
 const lanes=uniqueLanes(Object.values(networks).flatMap(n=>Object.values(n.bays).flat()));
 for(const [model,[span,length]] of Object.entries(dimensions)){
  const scene=new THREE.Group();
  for(const paint of [false,true])scene.add(new THREE.Mesh(airliner(true,paint)));
  scene.scale.set(span/36,span>36?1.45:1,length/38);
  const valid=lanes.filter(l=>span<=36||(l.kind==='tug'?l.z===-32:l.dock>=4));
  const eventLanes=apronPlan(178).stands.filter(s=>s.type===model).flatMap(s=>s.bays);
  valid.push(...uniqueLanes(eventLanes));
  checkSweeps(scene,[...valid,...valid.filter(l=>l.kind==='catering').map(l=>({...l,kind:'belt'}))],model);
 }
});

test('night pushback submits a flashing player tug and keeps it parked at handoff',()=>{
 const a=airportOf('daxing'),s=createFlight('takeoff',{airportId:a.id,operationsSeed:9,timeOfDay:'night'});
 const scene=new THREE.Scene(),layer=createAirportOperations(scene,a);
 const camera=new THREE.PerspectiveCamera(70,1.78,.1,7000);
 const colors=new Set();
 for(let i=0;i<1500&&colors.size<2;i++){
  advanceFlight(s,{},.02);
  if(s.ground.stage!=='leaving')continue;
  camera.position.set(s.x,60,s.z+10);camera.lookAt(s.x,0,s.z);camera.updateMatrixWorld();
  layer.update(s,camera,true);
  assert(layer.stats().playerVehicles>=2);
  assert(scene.getObjectByName('tug').count>=1);
  // Player vehicles are submitted first. Four end lamps precede the beacon.
  const color=new THREE.Color();
  scene.getObjectByName('lights').getColorAt(4,color);
  colors.add(color.getHex());
 }
 assert(colors.has(0xffa000)&&colors.has(0x89430b));
 assert(skipPushback(s));
 layer.update(s,camera,true);
 assert.equal(layer.stats().playerTow.id,'player/tow');
 while(s.ground.stage==='leaving'&&s.time<120)advanceFlight(s,{},.02);
 assert.equal(s.ground.stage,'taxi');
 assert.equal(s.ground.standReleased,true);
 camera.position.set(s.x,85,s.z+10);camera.lookAt(s.x,0,s.z);camera.updateMatrixWorld();
 layer.update(s,camera,true);
 assert(layer.stats().playerVehicles>=1);
 assert.equal(layer.stats().playerTow.state,'standby');
 // The parked tug belongs to this departure only.
 layer.update({...s,ground:null},camera,true);
 assert.equal(layer.stats().playerTow,null);
 layer.dispose();
});

import {vehicleLod} from '../src/airports/airport-operations-world.js';
test('vehicle detail levels share anchors, transitions have a dead band and fade past 2400 m',()=>{
 for(const distance of [420,950,2400]){
  const initial=vehicleLod(distance);
  for(const delta of [-9,9])assert.deepEqual(vehicleLod(distance+delta,initial.d),initial);
 }
 let previous=vehicleLod(0);
 for(let i=1;i<5400;i++){
  const next=vehicleLod(2700-Math.abs(2700-i),previous.d);
  for(const key of ['mid','far','visible'])assert(Math.abs(next[key]-previous[key])<.013);
  if(i===2400)assert.equal(next.visible,1);
  if(i===2680)assert.equal(next.visible,0);
  previous=next;
 }
 for(const [kind,length] of Object.entries(vehicleLengths)){
  const bounds=[];
  for(const [detail,far] of [[true,false],[false,false],[false,true]]){
   const geometry=serviceVehicle(kind,length,detail,far);
   geometry.computeBoundingBox();
   bounds.push(geometry.boundingBox);
   geometry.dispose();
  }
  for(const box of bounds.slice(1)){
   assert(Math.abs(box.max.y-bounds[0].max.y)<.15,kind);
   assert(Math.abs(box.min.z-bounds[0].min.z)<.1,kind);
   assert(Math.abs(box.max.z-bounds[0].max.z)<.1,kind);
  }
 }
});

test('FOLLOW ME SUV keeps the hatch, low roof and all four tyre contacts across LOD',()=>{
 const {length,roof,bar,panel,track,tireWidth,front,rear}=guideSUV;
 const near=(value,expected)=>Math.abs(value-expected)<1e-5;
 assert(roof<1.9&&bar.top<2&&panel.top<roof&&panel.width<2*guideSUV.halfWidth);
 for(const [detail,far] of [[true,false],[false,false],[false,true]]){
  const geometry=serviceVehicle('follow',length,detail,far);
  geometry.computeBoundingBox();
  const {min,max}=geometry.boundingBox,points=geometry.attributes.position;
  assert(near(min.y,0)&&near(min.z,0)&&near(max.z,length)&&Math.abs(max.y-bar.top)<.011);
  const tyres=new Set();
  for(let i=0;i<points.count;i++){
   const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
   if(y>roof+.001)assert(Math.abs(x)<=bar.width/2+.001&&z>=bar.front-.001&&z<=bar.rear+.001);
   if(!near(y,0))continue;
   assert(near(Math.abs(Math.abs(x)-track/2),tireWidth/2));
   assert(near(z,front)||near(z,rear));
   tyres.add(Math.sign(x)+'/'+z);
  }
  assert.equal(tyres.size,4);
  geometry.dispose();
 }
 const text=followPanel();
 text.computeBoundingBox();
 const {min,max}=text.boundingBox;
 assert(min.x>-panel.width/2&&max.x<panel.width/2&&min.y>panel.bottom&&max.y<panel.top);
 assert(min.z>panel.rear&&max.z<panel.rear+.01);
 text.dispose();
});

test('one FOLLOW ME board and pulsing amber bar persist across vehicle LOD and clear on skip',()=>{
 const a=airportOf('daxing'),s=createFlight('takeoff',{airportId:a.id,operationsSeed:9,timeOfDay:'night'});
 const scene=new THREE.Scene(),layer=createAirportOperations(scene,a);
 const camera=new THREE.PerspectiveCamera(36,2.6,.7,7000);
 const colors=new Set();
 while((!s.ground.standReleased||!s.traffic?.guide)&&s.time<100)advanceFlight(s,{},.04);
 const v=s.traffic.guide;
 assert(v);
 for(const d of [50,420,600,950,1200,50]){
  camera.position.set(v.x-d*Math.sin(v.yaw),5,v.z+d*Math.cos(v.yaw));
  camera.lookAt(v.x,2,v.z);
  camera.updateMatrixWorld();
  layer.update(s,camera,true);
  assert.equal(scene.getObjectByName('follow-panel').count,1);
  const bar=scene.getObjectByName('follow-bar'),rgb=new THREE.Color();
  assert.equal(bar.count,1);
  bar.getColorAt(0,rgb);
  colors.add(rgb.getHex());
  for(let i=0;i<10;i++)advanceFlight(s,{brake:true},.04);
 }
 assert(colors.has(0xffb800)&&colors.has(0xa55100));
 const parked={...v,state:'standby',lights:false,beacon:false};
 layer.update({...s,traffic:{...s.traffic,guide:null,parkedGuides:[parked]}},camera,true);
 assert.equal(scene.getObjectByName('follow').count,1);
 assert.equal(scene.getObjectByName('follow-stencil').count,1);
 assert.equal(scene.getObjectByName('follow-panel').count,0);
 assert.equal(scene.getObjectByName('follow-bar').count,0);
 assert(skipTaxi(s));
 layer.update(s,camera,true);
 for(const name of ['follow-panel','follow-stencil','follow-bar','follow','follow-mid','follow-far'])
  assert.equal(scene.getObjectByName(name).count,0);
 layer.dispose();
});

test('airline lead uses its main gear pivot, a level ground shadow and the recorded frame after seeking',()=>{
 const airport=airportOf('daxing'),scene=new THREE.Scene(),ops=createAirportOperations(scene,airport);
 const camera=new THREE.PerspectiveCamera(55,1.6,.1,30000);
 const s=createFlight(null,{levelId:'pkx-pvg',operationsSeed:11});
 const m=s.traffic.runways.find(m=>m.primary);
 m.start=0;
 const matrix=name=>{
  const mesh=scene.getObjectByName(name);
  assert.ok(mesh.count>=1,name);
  const transform=new THREE.Matrix4();
  mesh.getMatrixAt(0,transform);
  return transform;
 };
 const draw=(state,x,z)=>{
  camera.position.set(x,12,z);
  camera.lookAt(0,5,-820);
  camera.updateMatrixWorld();
  ops.update(state,camera,false);
  return ops.stats().runways.find(p=>p.id===m.id)??null;
 };
 s.time=20;
 const p=draw(s,-480,-1020);
 assert(p.visible&&p.phase==='rotate');
 const body=matrix('runway-body-true'),shadow=matrix('runway-shadow');
 const main=new THREE.Vector3(0,0,2.3).applyMatrix4(body);
 assert(Math.abs(main.y-.07)<.001);
 assert(matrix('runway-nose').elements[13]>1);
 assert.equal(shadow.elements[6],0);
 assert.equal(shadow.elements[9],0);
 const recording=new FlightRecording();
 recording.observe(s);
 s.time=22;
 assert(draw(s,-480,-1020).height>0);
 const replay=recording.sample(0,20);
 assert.equal(draw(replay,-480,-1020).z,p.z);
 assert(!draw(s,0,19000).visible);
 assert(!scene.getObjectByName('runway-body-true').visible);
 assert.equal(draw({...s,traffic:undefined},-480,-1020),null);
 ops.dispose();
});

test('parallel runway instances and recorded membership follow IDs across backward seeks and airport changes',()=>{
 const s=createFlight(null,{levelId:'kix-hgh',randomEvents:false,operationsSeed:11});
 const scene=new THREE.Scene(),ops=createAirportOperations(scene,airportOf(s));
 const camera=new THREE.PerspectiveCamera(55,1.6,.1,30000);
 camera.position.set(-1100,1700,3000);
 camera.lookAt(-1100,0,-500);
 camera.updateMatrixWorld();
 const [lead,parallel]=s.traffic.runways;
 assert(lead.primary&&!parallel.primary);
 const r=new FlightRecording();
 r.observe(s);
 s.time=1;
 lead.start=s.time;
 r.observe(s);
 s.time=2;
 parallel.start=s.time;
 r.observe(s);
 for(s.time=3;s.time<=22;s.time++)r.observe(s);
 const draw=time=>{
  const frame=r.sample(0,time);
  ops.update(frame,camera,false);
  const poses=ops.stats().runways;
  assert.equal(poses.filter(p=>p.visible).length,2);
  assert.equal(scene.getObjectByName('runway-body-false').count,2);
  assert.equal(scene.getObjectByName('runway-lamps').count,6);
  assert.equal(poses[0].id,lead.id);
  assert.equal(poses[1].id,parallel.id);
  return poses.map(p=>p.phase).join('/');
 };
 assert.equal(draw(22),'rotate/rotate');
 assert.equal(draw(0),'staged/staged');
 assert.equal(draw(1),'roll/staged');
 assert.equal(draw(22),'rotate/rotate');
 const other=createFlight(null,{levelId:'hgh-kix',operationsSeed:11,randomEvents:false});
 ops.update(other,camera,false);
 assert.equal(ops.stats().runways.length,0);
 assert.equal(scene.getObjectByName('runway-lamps').count,0);
 ops.dispose();
});
