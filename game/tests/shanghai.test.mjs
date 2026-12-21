import '../../ops/lib/recorded-airports.mjs';
import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import{createHash}from'node:crypto';import{gunzipSync}from'node:zlib';
import * as THREE from'three';import{buildShanghaiScenery}from'../src/airports/shanghai-scene.js';import{shanghaiTerminals}from'../src/airports/shanghai-buildings.js';import{cityRay}from'../src/terrain/city-obstacles.js';
import{AIRPORTS,PUDONG,HONGQIAO,airportOf,seaAt}from'../src/airports/registry.js';import{AIRLINE_ROUTES,AIRPORT_MISSIONS,HISTORICAL_MISSIONS}from'../src/missions/catalog.js';import{groupAirports}from'../src/airports/airline-planner.js';import{createFlight}from'../src/flight.js';import{flySelectedAircraft}from'./helpers/selected-aircraft-pilot.mjs';import{terrainHeight}from'../src/terrain/heightfield.js';import{sceneryFrame}from'../src/regions/scenery-frame.js';import{AIRPORT_RADIO}from'../src/comms/radio-packs.js';import{radioPhrasePlan}from'../src/comms/phrases.js';import{decodeDenseCity}from'../src/airports/dense-city-data.js';
const sha=b=>createHash('sha256').update(b).digest('hex');
for(const airport of[HONGQIAO,PUDONG])test(`${airport.id}: terminal windows and skylights switch independently of the glass base`,()=>{
 const built=buildShanghaiScenery({THREE,group:new THREE.Group(),airport,project:airport.project,terrainHeight:()=>0,features:airport.data.osm.features});
 const meshes=built.group.children;
 const facade=meshes.find(m=>m.name.startsWith('terminal-'));
 const glass=facade.material,sky=meshes.find(m=>m.scale.equals(new THREE.Vector3(8,.7,15))).material;
 assert.notEqual(glass,sky);
 const shader={uniforms:{},fragmentShader:THREE.ShaderLib.standard.fragmentShader};
 glass.onBeforeCompile(shader);
 assert.match(shader.fragmentShader,/windowLight\*pane/);
 const light=shader.uniforms.windowLight.value;
 const uv=facade.geometry.attributes.uv;
 assert.notEqual(glass.defines.USE_UV,undefined);
 assert(uv.getY(0)<0);
 assert(Array.from({length:uv.count},(_,i)=>uv.getY(i)).includes(1));
 for(const night of [false,true,false]){
  built.setNight(night);
  for(const m of [glass,sky]){
   assert.equal(m.color.getHex(),0x395762);
   assert.equal(m.metalness,.4);
   assert.equal(m.roughness,.32);
  }
  assert.equal(glass.emissive.getHex()!==0,night);
  if(night)assert(glass.emissive.r<glass.emissive.b&&glass.emissive.b<sky.emissive.b);
  assert.equal(light.getHex()!==0,night);
  assert.equal(sky.emissive.getHex()!==0,night);
  if(night)assert(sky.emissive.b>sky.emissive.r&&sky.emissive.b<light.b);
 }
});
test('Shanghai has two distinct operational airports in one source region, 90 flights and 20 practices',()=>{
 assert.equal(AIRPORTS.length,11);assert.equal(AIRLINE_ROUTES.length,110);assert.equal(AIRPORT_MISSIONS.length,22);assert.deepEqual(groupAirports(AIRPORTS).find(g=>g.id==='shanghai').airports.map(a=>a.iata),['SHA','PVG']);assert.equal(PUDONG.region,HONGQIAO.region);assert.equal(PUDONG.data.osm,HONGQIAO.data.osm);assert.equal(HONGQIAO.runway.id,'18R');assert.equal(PUDONG.runway.id,'17R');assert(PUDONG.runway.length>3300&&HONGQIAO.runway.length>3200);assert.equal(PUDONG.data.sceneRunways.length,7);for(const ap of[PUDONG,HONGQIAO])for(const[lon,lat,water]of[[121.33,31.2,false],[121.8,31.15,false],[121.5,31.23,false],[122.3,31.15,true]]){const q=ap.project(lon,lat);assert.equal(seaAt(ap.id,q.x,q.z),water,ap.id+' source marine classification');}
 const q=HONGQIAO.project(121.5,31.2),p=sceneryFrame(HONGQIAO,PUDONG).point(q),g=PUDONG.unproject(p.x,p.z);assert(Math.abs(g.longitude-121.5)<1e-8&&Math.abs(g.latitude-31.2)<1e-8);assert(Math.abs(terrainHeight(q.x,q.z,'hongqiao')+HONGQIAO.elevationM-terrainHeight(p.x,p.z,'pudong')-PUDONG.elevationM)<.02);
});
test('shared building binary and native-source imagery have complete, verifiable local assets',async()=>{
 const dir=new URL('../../public/assets/cities/pudong/',import.meta.url),m=JSON.parse(await readFile(new URL('buildings-v1.json',dir))),bytes=await readFile(new URL('buildings-v1.bin.gz',dir)),raw=gunzipSync(bytes),data=decodeDenseCity(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),m);assert.equal(sha(bytes),m.sha256);assert(data.count>100000);assert.equal(m.sourceCounts.osm,data.count);assert(!m.sourceSnapshot.includes('East Asian'));const image=JSON.parse(await readFile(new URL('imagery-v1.json',dir)));assert.equal(image.sourceNativeGsdM,10);assert.equal(image.derivativeGsdM,36);for(const r of[image.overview,image.regional])assert.equal(sha(await readFile(new URL('../../public/'+r.path,import.meta.url))),r.sha256);
});
test('all approved Shanghai radio recipes match complete measured bilingual captions',()=>{
 for(const id of['hongqiao','pudong'])for(const lang of['zh','en'])for(const[event,lines]of Object.entries(AIRPORT_RADIO[id][lang]))for(const[index,[role,text]]of lines.entries())for(const actor of lang==='zh'?['e','g','h','j','xiaoxiao']:[role==='pilot'?'guy':'aria']){const plan=radioPhrasePlan(`${id}-${event}-${index}`,lang,actor);assert(plan,text);assert.equal(plan.text,text);assert(plan.budget>0);assert.equal(plan.actor,actor);}
});
for(const airport of[HONGQIAO,PUDONG])test(`${airport.id}: rendered terminal roofs and lights share physical contact geometry`,()=>{
 const scene=new THREE.Group(),built=buildShanghaiScenery({THREE,group:scene,airport,project:airport.project,terrainHeight:(x,z)=>terrainHeight(x,z,airport.id),features:airport.data.osm.features});scene.updateMatrixWorld(true);
 try{assert(built.terminalCount>=6);const record=shanghaiTerminals(airport.id).find(b=>b.roofLights.length),p=record.roofLights[0],origin={x:p.x,y:1000,z:p.z},end={...origin,y:-10},visual=new THREE.Raycaster(new THREE.Vector3(origin.x,origin.y,origin.z),new THREE.Vector3(0,-1,0)).intersectObject(scene,true)[0],physical=cityRay(origin,end,airport.id);
  assert(visual&&physical);assert(Math.abs(visual.distance-physical.distance)<.02);assert.equal(physical.obstacle.kind,'airport-rooflight');
 }finally{const geometry=new Set(),materials=new Set();scene.traverse(o=>{if(o.geometry)geometry.add(o.geometry);if(o.material)materials.add(o.material);});for(const g of geometry)g.dispose();for(const m of materials)m.dispose();}
});
for(const airport of['hongqiao','pudong'])test(`${airport}: A380 manual taxi clears the actual terminal index`,()=>{const s=flySelectedAircraft(createFlight(null,{levelId:airport+'-takeoff',aircraft:{model:'a380'}}),{taxiSkip:false});assert(s.result?.levelCleared,JSON.stringify(s.result));assert(!s.ground.skipped&&s.ground.distance>400);});
for(const model of['a319','a320','a380'])for(const airport of['hongqiao','pudong'])for(const mode of['takeoff','landing'])test(`${model} ${airport} ${mode}: actual controls complete`,()=>{const s=flySelectedAircraft(createFlight(null,{levelId:airport+'-'+mode,aircraft:{model}}));assert(s.result?.levelCleared,JSON.stringify({result:s.result,phase:s.phase,ground:s.ground}));assert.deepEqual(s.flightEnvelope.damage,{structure:0,flaps:0,gear:0});if(mode==='landing')assert(s.gates.length===2&&s.gates.every(g=>g.passed&&!g.preset));});
for(const model of['a319','a320','a380'])for(const id of['sha-pvg','pvg-sha','hgh-pvg','sha-pkx'])test(`${model} ${id}: gate to gate preserves selected aircraft`,()=>{const s=flySelectedAircraft(createFlight(null,{randomEvents:false,levelId:id,aircraft:{model}}));assert(s.result?.levelCleared,JSON.stringify({result:s.result,phase:s.airline.phase,nav:s.airline.navigation,ground:s.ground}));assert.equal(s.aircraft.model,model);assert.equal(s.ground.stage,'parked');});
for(const id of['sha-pvg','pvg-sha'])test(`${id}: real continuous low-altitude transfer`,()=>{const s=flySelectedAircraft(createFlight(null,{randomEvents:false,levelId:id}),{skip:false,max:2800});assert(s.result?.levelCleared,JSON.stringify({result:s.result,nav:s.airline.navigation}));assert(s.airline.profile.short);assert(s.airline.enrouteEvidence&&s.airline.arrivalMode==='continuous');assert(!s.airline.cruiseSkipped);assert(s.airline.profile.cruiseMSL<10000);});

import {restoreCheckpoint} from '../src/flight.js';
import {createDestinationPreview} from '../src/views/destination-preparation.js';
import {FlightRecording} from '../src/replay/flight-recording.js';

test('night is opt-in for supported practices and routes with two enabled endpoints',()=>{
 assert.equal(AIRPORT_MISSIONS.length,22);
 assert.equal(AIRLINE_ROUTES.length,110);
 for(const {id:levelId} of [...AIRPORT_MISSIONS,...AIRLINE_ROUTES]){
  assert.equal(createFlight(null,{randomEvents:false,levelId}).timeOfDay,'day');
  const flight=createFlight(null,{randomEvents:false,levelId,timeOfDay:'night'});
  assert.equal(flight.timeOfDay,'night',levelId);
  if(flight.airline)assert.equal(createDestinationPreview(flight.airline.destination,flight).timeOfDay,'night',levelId);
  assert.equal(restoreCheckpoint(flight).timeOfDay,'night');
 }
 for(const levelId of ['takeoff',...HISTORICAL_MISSIONS.map(m=>m.id)])
  assert.equal(createFlight(null,{randomEvents:false,levelId,timeOfDay:'night'}).timeOfDay,'day');
});

for(const [levelId,skip] of [['sha-pvg',false],['pvg-sha',false],['sha-pvg',true],['sha-lax',true],['jfk-lga',false],['hkg-sin',true]]){
 test(`${levelId} night ${skip?'skip':'continuous'} carries lighting through handoff, checkpoint and recording`,()=>{
  const flight=createFlight(null,{randomEvents:false,levelId,timeOfDay:'night'}),recording=new FlightRecording();
  const destination=flight.airline.destination;
  assert.equal(createDestinationPreview(destination,flight).timeOfDay,'night');
  recording.observe(flight);
  let arrived=false;
  const result=flySelectedAircraft(flight,{skip,max:2800,onStep:s=>{
   if(!arrived&&s.airportId===destination){
    arrived=true;
    assert.equal(s.timeOfDay,'night');
    assert.equal(s.airline.arrivalMode,skip?'skipped':'continuous');
   }
   // Record adjacent ticks on each side. A gap >1s starts a skip segment.
   if(recording.current.airportId!==s.airportId||s.time-recording.current.start<.5)recording.observe(s);
  }});
  assert(arrived&&result.result?.levelCleared,JSON.stringify(result.result));
  assert.equal(restoreCheckpoint(result).timeOfDay,'night');
  assert.equal(recording.segments.length,2);
  for(const segment of recording.segments){
   assert(segment.end>segment.start);
   for(const time of [segment.end,segment.start,(segment.start+segment.end)/2])
    assert.equal(recording.sample(segment.id,time).timeOfDay,'night');
   delete segment.base.timeOfDay;
   assert.equal(recording.sample(segment.id,segment.start).timeOfDay,'day');
  }
 });
}

for(const airport of [HONGQIAO,PUDONG])test(airport.id+': Hongqiao walls, roofs and retracted jet bridges match contact in both frames',()=>{
 const group=new THREE.Group(),features=airport.data.osm.features;
 const built=buildShanghaiScenery({THREE,group,airport,features,project:airport.project,terrainHeight:()=>0});
 group.updateMatrixWorld(true);
 const records=shanghaiTerminals(airport);
 const fromSHA=sceneryFrame(HONGQIAO,airport);
 function probe(a,b,id,tolerance=.02){
  const origin=new THREE.Vector3(a.x,a.y,a.z),delta=new THREE.Vector3(b.x,b.y,b.z).sub(origin);
  const visual=new THREE.Raycaster(origin,delta.clone().normalize(),0,delta.length).intersectObject(group,true)[0];
  const hit=cityRay(a,b,airport.id);
  if(!id){assert(!visual&&!hit);return;}
  assert.equal(hit?.obstacle.id,id);
  assert(visual&&Math.abs(visual.distance-hit.distance)<tolerance,id+' visual contact');
 }
 for(const [id,count] of [['way/93184730',13],['relation/21913345',44]]){
  const record=records.find(r=>r.id===id);
  assert(built.excludeFeatureIds.includes(id));
  assert(record.roofLights.length>0);
  assert.equal(record.bridges.length,4*count);
  const wall=built.group.getObjectByName('terminal-'+id);
  assert(wall.material.depthWrite&&!wall.material.transparent);
  const ring=record.rings[0];
  assert.equal(ring[0],ring.at(-2));
  assert.equal(ring[1],ring.at(-1));
  if(id.startsWith('relation'))assert.equal(ring.length,178);
  const p=record.roofLights[0];
  probe({...p,y:100},{...p,y:0},id+'/rooflight/0');
  for(const part of record.bridges.filter(b=>b.key==='tunnel')){
   const q={x:part.cx,z:part.cz};
   probe({...q,y:100},{...q,y:0},part.id);
   probe({...q,y:part.baseY-.1},{...q,y:part.baseY-1},null);
  }
  const cab=record.bridges.find(b=>b.key==='cab');
  const panes=built.group.children.find(m=>m.name===cab.id&&Math.abs(m.scale.y-1.85)<.01);
  for(const night of [true,false]){
   built.setNight(night);
   assert.equal(panes.material.emissive.getHex()!==0,night);
  }
 }
 // Thin trim projects up to 30 cm beyond the structural facade.
 probe(fromSHA.point({x:580,z:-1400,y:12}),fromSHA.point({x:580,z:-1550,y:12}),'relation/21913345',.35);
 probe(fromSHA.point({x:580,z:-1545,y:100}),fromSHA.point({x:580,z:-1545,y:0}),'relation/21913345',.35);
 probe(fromSHA.point({x:440,z:-618,y:7}),fromSHA.point({x:500,z:-618,y:7}),null);
});
