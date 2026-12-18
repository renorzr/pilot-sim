import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {gunzipSync} from 'node:zlib';import * as THREE from 'three';
import {expandHongkong,hashBytes,jsonBytes} from '../../ops/compile-hongkong-layouts.mjs';
import {AIRPORTS,HONGKONG,HONGKONG_2010,airportOf,airportRunwayId,runwayOptions,runwayOf,seaAt} from '../src/airports/registry.js';
import {runwayDisplayLength} from '../src/airports/runway-selection.js';
import {layoutIdentity} from '../src/airports/hongkong-layouts.js';
import {decodeHongkongTerrain} from '../src/airports/hongkong-terrain.js';
import {runwayStrips,runwaySurfaceAt} from '../src/terrain/runway-surface.js';
import {GROUND_LAYERS} from '../src/airports/ground-layers.js';
import {surfaceHeight,terrainHeight,vertexHeight,sweptContact} from '../src/terrain/heightfield.js';
import {cityRay} from '../src/terrain/city-obstacles.js';import {hongkongBuildings} from '../src/airports/hongkong-buildings.js';
import {loadCityManifest} from '../src/airports/city-cached-assets.js';import {cityCacheNamespaces} from '../src/airports/city-persistent-cache.js';
import {loadHongkongCity,validateHongkongManifest,verifiedHongkongResource} from '../src/airports/hongkong-city-world.js';
import {createFlight,restoreCheckpoint} from '../src/flight.js';import {FlightRecording} from '../src/replay/flight-recording.js';import {createDestinationPreview} from '../src/views/destination-preparation.js';
const source=async path=>JSON.parse(await readFile(new URL('../../ops/assets/hongkong/'+path,import.meta.url),'utf8'));
const manifest=async a=>JSON.parse(await readFile(new URL('../../public/'+a.data.manifestPath,import.meta.url),'utf8'));
test('the immutable 2010 baseline expands without a patch; modern expansion is deterministic and fail-closed',async()=>{
 const base=await source('layouts/base-2010-v1.json'),patch=await source('layouts/modern-v1.patch.json');
 const old=expandHongkong(base,null),modern=expandHongkong(base,patch);assert.equal(old.layoutId,'vhhh/2010-v1');assert.equal(old.runways.length,2);assert.equal(modern.runways.length,3);assert.deepEqual(expandHongkong(base,patch),modern);assert.equal(hashBytes(jsonBytes(base)),patch.baseHash);
 assert.throws(()=>expandHongkong(base,{...patch,baseHash:'bad'}),/baseHash/);
 for(const operation of [{op:'replace',id:'absent',sourceId:'cad-aip-modern',value:{id:'absent'}},{op:'add',id:'south',sourceId:'cad-aip-modern',value:{id:'south'}},{op:'remove',id:'old-north',sourceId:'cad-aip-modern'}])assert.throws(()=>expandHongkong(base,{...patch,operations:[operation]}),/target|navigation/);
 assert.throws(()=>expandHongkong(base,{...patch,operations:[patch.operations[0],patch.operations[0]]}),/Duplicate/);
 assert.equal(base.entities['old-north'].ends[0].id,'07L');assert(!old.osm.features.some(f=>f.sourceId==='osm-modern'||f.sourceId==='landsat-modern-v1'));
});
test('HKG is appended once; old 07L and modern 07C share physical identity but have independent thresholds and navigation',()=>{
 assert.equal(AIRPORTS.at(-1),HONGKONG);assert.equal(AIRPORTS.filter(a=>a.iata==='HKG').length,1);assert(!AIRPORTS.includes(HONGKONG_2010));
 const historic=airportOf('hongkong-2010-v1'),center=airportOf('hongkong@07C'),north=airportOf('hongkong@07L');assert.equal(historic.runway.physicalId,center.runway.physicalId);assert.notEqual(north.runway.physicalId,historic.runway.physicalId);
 const oldThreshold=historic.unproject(0,0),newThreshold=north.unproject(0,0);assert(Math.abs(oldThreshold.longitude-(113+53/60+52.68/3600))<1e-10);assert(Math.abs(oldThreshold.latitude-(22+18/60+39.3/3600))<1e-10);assert(Math.hypot(...Object.values(historic.project(newThreshold.longitude,newThreshold.latitude)))>1500);
 assert.equal(historic.runway.length,3627);assert.equal(historic.runway.pavementLengthM,3800);assert.equal(historic.runway.declaredDistances.tora,3800);assert.equal(historic.runway.navigation.frequencyMHz,111.1);assert.equal(center.runway.navigation.frequencyMHz,109.3);assert.equal(north.runway.navigation.frequencyMHz,111.55);
 assert.equal(historic.runway.magneticVariationDeg,-2);assert.equal(north.runway.magneticVariationDeg,-3);
 assert.throws(()=>airportOf('hongkong-2015-v1'),/Unknown/);assert.throws(()=>airportOf({airportId:'hongkong',airportLayout:layoutIdentity(historic)}),/version mismatch/);
});
test('old and new reclamation have matching visual sea classification and contact, in repeated alternating queries',()=>{
 const historical=createFlight(null,{levelId:'history-cx780'});
 assert.equal(historical.airportLayout.layoutId,'vhhh/2010-v2');assert.equal(runwayOf(historical).id,'07L');
 for(const a of [HONGKONG,HONGKONG_2010,HONGKONG,HONGKONG_2010])for(const[longitude,latitude]of [[113.897,22.327],[113.943,22.313]]){
  const p=a.project(longitude,latitude),water=a===HONGKONG_2010;assert.equal(seaAt(a,p.x,p.z),water);if(water){assert(Math.abs(surfaceHeight(p.x,p.z,a)+a.elevationM)<1e-9);const pose={...historical,...p,y:0,pitch:0,roll:0,yaw:0};assert.equal(sweptContact({...pose,y:20},{...pose,y:-10}).type,'water');}
 }
 for(const a of [HONGKONG,HONGKONG_2010]){const p=a.project(113.92,22.252);assert(!seaAt(a,p.x,p.z));assert(terrainHeight(p.x,p.z,a)>600);for(const r of a.data.runways){const first=a.project(r.ends[0].longitude,r.ends[0].latitude),last=a.project(r.ends[1].longitude,r.ends[1].latitude);for(let t=0;t<=1;t+=.025)assert(!seaAt(a,first.x+(last.x-first.x)*t,first.z+(last.z-first.z)*t));}}
});
test('all physical pavements support contact in either selected runway frame, including displaced thresholds',()=>{
 for(const base of [HONGKONG,HONGKONG_2010])for(const option of runwayOptions(base.id)){
  const airport=airportOf(airportRunwayId(base.id,option.id)),strips=runwayStrips(airport);
  assert.equal(strips.length,base.historicalLayout?2:3);
  for(const [i,strip]of strips.entries()){
   const published=airport.data.runways[i];
   assert(Math.abs(strip.length-published.lengthM)<2,strip.id);
   for(const fraction of [.001,.05,.5,.95,.999])for(const cross of [-strip.width/2+1,0,strip.width/2-1]){
    const x=strip.a.x+strip.dx*strip.length*fraction-strip.dz*cross,z=strip.a.z+strip.dz*strip.length*fraction+strip.dx*cross;
    assert.equal(runwaySurfaceAt(x,z,airport)?.id,strip.id);
    assert.equal(surfaceHeight(x,z,airport),GROUND_LAYERS.runway);
   }
  }
 }
});
for(const airport of [HONGKONG,HONGKONG_2010])test(`${airport.data.layoutId}: clipped rendered land agrees with shared collision triangles, and every rendered obstacle has a contact footprint`,async()=>{
 const m=await manifest(airport),r=m.files.find(f=>f.kind==='terrain'),raw=gunzipSync(await readFile(new URL('../../public/'+r.path,import.meta.url))),g=new THREE.BufferGeometry(),decoded=decodeHongkongTerrain(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),r);g.setAttribute('position',new THREE.BufferAttribute(decoded.positions,3));if(decoded.index)g.setIndex(new THREE.BufferAttribute(decoded.index,1));const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.updateMatrixWorld();
 try{for(const[lon,lat]of [[113.897,22.327],[113.943,22.313],[113.92,22.252],[113.90,22.281],[113.88,22.23],[113.95,22.36]]){const p=airport.project(lon,lat),hit=new THREE.Raycaster(new THREE.Vector3(p.x,5000,p.z),new THREE.Vector3(0,-1,0)).intersectObject(mesh)[0];assert.equal(!!hit,!seaAt(airport,p.x,p.z),`${lon},${lat}`);if(hit)assert(Math.abs(hit.point.y-terrainHeight(p.x,p.z,airport))<.03);}}finally{g.dispose();mesh.material.dispose();}
 const buildings=hongkongBuildings(airport);assert(buildings.length>=6);for(const b of buildings){if(b.parts){const part=b.parts[0],p=part.vertices.reduce((v,p)=>({x:v.x+p[0]/part.vertices.length,z:v.z+p[2]/part.vertices.length}),{x:0,z:0});assert(cityRay({...p,y:b.topY+5},{...p,y:b.baseY-1},airport),b.id);continue;}const ring=b.points.slice(0,-1),tri=THREE.ShapeUtils.triangulateShape(ring.map(p=>new THREE.Vector2(p.x,p.z)),[])[0];assert(tri,b.id);const inside={x:tri.reduce((n,i)=>n+ring[i].x/3,0),z:tri.reduce((n,i)=>n+ring[i].z/3,0)};const hit=cityRay({...inside,y:b.topY+5},{...inside,y:b.baseY-1},airport);assert(hit,b.id);}
});
test('cache restores only the requested full manifest; corrupt bytes are rejected and storage denial cannot select another era',async()=>{
 const modern=await manifest(HONGKONG),old=await manifest(HONGKONG_2010),saved=new Map(),cache={get:async(ns,k)=>saved.get(ns+'|'+k)||null,put(ns,k,v){saved.set(ns+'|'+k,v);}};assert(await validateHongkongManifest(modern));assert(await validateHongkongManifest(old));assert(!await validateHongkongManifest({...old,revision:old.revision+1}));assert.notEqual(cityCacheNamespaces('hongkong',modern).source,cityCacheNamespaces('hongkong',old).source);
 const original=globalThis.fetch;try{
  const expected={layoutId:old.layoutId,revision:old.revision,sha256:old.sha256,validate:validateHongkongManifest};globalThis.fetch=async()=>new Response(JSON.stringify(old));assert.deepEqual(await loadCityManifest('history',cache,'old',expected),old);
  globalThis.fetch=async()=>{throw Error('offline');};assert.deepEqual(await loadCityManifest('history',cache,'old',expected),old);
  for(const key of saved.keys())saved.set(key,modern);await assert.rejects(loadCityManifest('history',cache,'old',expected),/offline/);
  const bytes=new Uint8Array([1,2,3]),record={path:'test.bin',bytes:3,sha256:hashBytes(bytes)};globalThis.fetch=async()=>new Response(new Uint8Array([9,9,9]));await assert.rejects(verifiedHongkongResource(record,{get:async()=>new Blob([new Uint8Array([0,0,0])]),put(){}},'old'),/checksum/);
  globalThis.fetch=async()=>new Response(bytes);const result=await verifiedHongkongResource(record,{get:async()=>null,put(){}},'denied');assert.equal(result.size,3);
 }finally{globalThis.fetch=original;}
});
test('checkpoint, destination preparation and replay preserve the exact historical frame and manifest identity',()=>{
 const airport=airportOf(airportRunwayId(HONGKONG_2010.id,'25R')),identity=layoutIdentity(airport);
 const state=createFlight('landing',{airportId:HONGKONG_2010.id,runwayId:airport.runway.id,scenario:'full'});
 assert.equal(state.airportLayout.layoutId,'vhhh/2010-v2');assert.equal(runwayOf(state).id,'25R');assert.deepEqual(state.airportLayout,identity);assert.deepEqual(restoreCheckpoint(state).airportLayout,identity);
 const r=new FlightRecording();r.observe(state);assert.deepEqual(r.sample(0,state.time).airportLayout,identity);assert.equal(airportOf(r.sample(0,state.time)).id,state.airportId);
 const preview=createDestinationPreview(state.airportId,state);assert.equal(preview.airportId,state.airportId);assert.deepEqual(preview.airportLayout,identity);
 for(const a of [HONGKONG,HONGKONG_2010]){const image=a.data.resources.find(r=>r.kind==='imagery');assert(image.observedAt.startsWith(a.historicalLayout?'2010-03-26':'2026-02-02'));assert(a.data.resources.some(r=>r.kind==='dem'));}
});
test('a cancelled image decode closes its bitmap and cannot replace the accepted terrain',async()=>{
 const previousFetch=globalThis.fetch,previousBitmap=globalThis.createImageBitmap,geometry=new THREE.PlaneGeometry(1,1),material=new THREE.MeshStandardMaterial(),terrain=new THREE.Mesh(geometry,material);let current=true,closed=0;
 try{
  globalThis.fetch=async path=>new Response(await readFile(new URL('../../public/'+String(path).replace(/^\//,''),import.meta.url)));
  globalThis.createImageBitmap=async()=>{current=false;return{close(){closed++;}};};
  await assert.rejects(loadHongkongCity({scene:new THREE.Scene(),terrain,airport:HONGKONG,camera:new THREE.PerspectiveCamera(),isCurrent:()=>current}),{name:'AbortError'});
  assert.equal(closed,1);assert.equal(terrain.geometry,geometry);assert.equal(material.map,null);
 }finally{globalThis.fetch=previousFetch;globalThis.createImageBitmap=previousBitmap;geometry.dispose();material.dispose();}
});

test('published modern tower tops are AMSL, use the same rendered/contact roof and never enter 2010',()=>{
 const buildings=hongkongBuildings(HONGKONG),historic=hongkongBuildings(HONGKONG_2010);
 for(const[id,feet]of [['way/393439479',282.9],['way/280219259',200.6],['way/1340966757',335.1]]){
  const f=HONGKONG.data.osm.features.find(f=>f.id===id),b=buildings.find(b=>b.id===id);assert.equal(f.sourceId,'cad-aip-modern');assert.equal(f.geometrySourceId,'osm-modern');assert.equal(b.heightSource,'cad-aip-top-amsl');assert(Math.abs(b.topY+HONGKONG.elevationM-feet*.3048)<1e-9);
  const p=HONGKONG.project(...f.obstaclePosition),hit=cityRay({...p,y:b.topY+10},{...p,y:b.topY-1},HONGKONG);assert(hit,id);assert(Math.abs(hit.top-b.topY)<.001,id);assert(!historic.some(b=>b.id===id));
 }
});

test('runway practice menus show published 3800 m lengths while preserving the longer centre pavement union',()=>{
 for(const airport of [HONGKONG,HONGKONG_2010])for(const option of runwayOptions(airport.id))assert.equal(runwayDisplayLength(airport,option),3800);
 assert(runwayStrips(HONGKONG).find(r=>r.id==='07C/25C').length>4200);
 const airport=AIRPORTS.find(a=>a.id==='kansai');for(const option of runwayOptions(airport.id))assert.equal(runwayDisplayLength(airport,option),option.length);
});

test('airport and Tung Chung inventories are independent, grounded and date bounded',()=>{
 const current=hongkongBuildings(HONGKONG),old=hongkongBuildings(HONGKONG_2010);
 for(const [airport,rows,count] of [[HONGKONG,current,193],[HONGKONG_2010,old,50]]){
  const blocks=rows.filter(b=>b.district);
  assert.equal(blocks.length,count);
  assert.equal(new Set(rows.map(b=>b.id)).size,rows.length);
  const station=blocks.find(b=>b.name==='Tung Chung Station');
  const anchor=airport.project(113.94128,22.28919);
  assert(Math.hypot(station.cx-anchor.x,station.cz-anchor.z)<50);
  for(const estate of ['Seaview Crescent','Coastal Skyline','Caribbean Coast']){
   const group=blocks.filter(b=>b.style==='tower'&&b.name.startsWith(estate));
   assert(group.length>=4&&group.every(b=>b.height>120&&b.height<200),estate);
  }
  for(const b of blocks){
   for(const p of b.points){
    assert(!seaAt(airport,p.x,p.z),b.name);
    const y=terrainHeight(p.x,p.z,airport.id);
    assert(b.baseY<=y&&b.topY>y,b.id);
   }
  }
 }
 assert(old.filter(b=>b.district).every(b=>b.id.startsWith('hkbcf/')));
 assert(!old.some(b=>/Phase 2|Ying Tung|Cainiao|Silveri|Cathay Pacific Cargo Terminal/.test(b.name)));
 assert(old.find(b=>b.style==='works').height<3);
 assert.equal(current.filter(b=>b.name.includes('Freight Forwarding Centre')).length,2);
 assert(current.find(b=>b.id==='way/390166187').height>35);
 assert(current.find(b=>b.name==='One Citygate').height>current.find(b=>b.id==='way/171780357').height);
 assert(!hongkongBuildings(airportOf('hongkong@07C')).some(b=>b.id.startsWith('hkbcf/')));
});

test('old Hong Kong replay and retry agree on runway, missing weather fields and sparse fault evidence',()=>{
 const legacy=airportOf('hongkong-legacy-v2@25R'),s=createFlight(null,{levelId:'sin-hkg'});
 const recording=new FlightRecording();
 recording.observe(s);s.time=.5;recording.observe(s);
 Object.assign(s,{time:1,airportId:'hongkong@25R',airportLayout:{...layoutIdentity(legacy),runwayFrame:'hongkong@25R'},
  weather:{wind:{speedKt:0,directionDeg:42},gust:{seed:0},rain:.4,runwayFriction:.6}});
 s.flightEnvelope.damage.gear=.23;
 recording.observe(s);
 s.time=1.25;s.mission.events.push({type:'fault',time:s.time});s.engines[0].status='failed';recording.observe(s);
 s.checkpoint=structuredClone({...s,checkpoint:undefined});
 s.time=1.5;recording.observe(s);
 const seg=recording.segments[1];
 delete seg.audio;
 for(const chunk of seg.chunks)for(const key of ['route','safety','runwayContact','extraEngines'])delete chunk[key];
 const sample=recording.sample(1,1.25),restored=restoreCheckpoint(s);
 for(const state of [sample,restored]){
  assert.equal(state.airportId,legacy.id);assert.equal(state.runwayId,'25R');
  assert.equal(state.weather.referenceHeading,legacy.runway.heading);
  assert.deepEqual(state.weather.wind,{speedKt:0,directionDeg:42,vertical:0});
  assert.deepEqual(state.weather.gust,{seed:0,period:8,amplitude:0});
  assert.equal(state.weather.runwayFriction,.6);
  assert.equal(state.flightEnvelope.damage.gear,.23);
  assert.equal(state.engines[0].status,'failed');
 }
 assert.equal(seg.base.weather.referenceHeading,undefined);
 recording.retry(restored);restored.time+=.25;recording.observe(restored);
 assert.deepEqual(recording.replaySegments().map(seg=>seg.end),[.5,1.25,1.5]);
 assert.deepEqual(recording.replaySegments().map(seg=>seg.airportId),['changi',legacy.id,legacy.id]);
 assert(recording.events.some(e=>e.segment===1&&e.type==='fault'&&e.time===1.25));
 assert(recording.timeline.some(e=>e.segment===1&&e.type==='mission'&&e.data[0].type==='fault'));
});

import {mappedCacheNamespaces} from '../src/airports/city-persistent-cache.js';
import {airportLights} from '../src/airports/city-night-lighting.js';
import {loadMappedCity} from '../src/airports/mapped-city-world.js';

const editions=['hongkong','hongkong-2010-v1','hongkong-legacy-v1','hongkong-legacy-v2','hongkong-2010-legacy-v1'];
test('five VHHH sources share bytes only within an edition and keep all runway models separate',async()=>{
 const models=new Set(),sources=new Set(),images=new Set();
 for(const id of editions){
  const base=airportOf(id),source=base.scenery.citySource,m=await manifest(base);
  assert.equal(await base.scenery.cityLoader(),loadMappedCity);
  assert.equal(source.sourceAirportId,id);
  assert.equal(source.regionalDetail,m.layoutId==='vhhh/modern-v3');
  assert.equal(base.scenery.fixedNight,id==='hongkong');
  const shared=mappedCacheNamespaces(base,m,source.id);
  sources.add(shared.sourceNamespace);images.add(shared.namespaces.images);
  for(const {id:end} of runwayOptions(id)){
   const a=airportOf(airportRunwayId(id,end)),keys=mappedCacheNamespaces(a,m,source.id);
   assert.equal(keys.sourceNamespace,shared.sourceNamespace);
   assert.equal(keys.namespaces.images,shared.namespaces.images);
   models.add(keys.namespaces.models);
   const recorded=a.recordedFrameId||a.id;
   assert.equal(airportOf({airportId:recorded,airportLayout:{...layoutIdentity(a),runwayFrame:recorded}}).id,a.id);
  }
  for(const field of ['layoutId','revision','semanticHash','sha256'])
   assert.throws(()=>mappedCacheNamespaces(base,{...m,[field]:'wrong'},source.id),/mismatch/);
 }
 assert.equal(sources.size,5);assert.equal(images.size,5);assert.equal(models.size,26);
 await assert.rejects(loadMappedCity({airport:{...HONGKONG,scenery:HONGKONG_2010.scenery}}),/mismatch/);
});

test('VHHH threshold, approach, pavement edges and water lighting use the selected runway and edition',()=>{
 for(const base of [HONGKONG,HONGKONG_2010])for(const option of runwayOptions(base.id)){
  const airport=airportOf(airportRunwayId(base.id,option.id)),{runway,data}=airport;
  const end=data.runways.flatMap(r=>r.ends).find(e=>e.id===runway.id);
  const threshold=end.threshold??end,p=airport.project(threshold.longitude,threshold.latitude);
  assert(Math.hypot(p.x,p.z)<.001);
  assert(Math.abs(runway.heading-end.trueHeadingDeg)<.2);
  assert.equal(runway.navigation,data.navigation.find(n=>n.runwayEndId===end.id));
  assert.equal(runway.navigation.runwayPhysicalId,runway.physicalId);
  const group=new THREE.Group(),water=new THREE.MeshStandardMaterial(),white=new THREE.MeshBasicMaterial(),yellow=white.clone();
  const update=airportLights({group,airport,features:[],water,white,yellow,papi:[]});
  const root=group.children[0],positions=root.children[0].geometry.attributes.position;
  const lamp=(x,y,z)=>{
   for(let i=0;i<positions.count;i++)if(Math.hypot(positions.getX(i)-x,positions.getY(i)-y,positions.getZ(i)-z)<.002)return true;
   return false;
  };
  assert(!root.visible);
  update({night:true});assert(root.visible);assert.equal(water.color.r,airport.scenery.nightLights.water.scale);
  assert(lamp(-runway.width/2,.45,3)&&lamp(-runway.width/2,.45,-runway.length)&&lamp(0,1.4,900));
  for(const r of data.runways){
   const [a,b]=r.ends.map(e=>airport.project(e.longitude,e.latitude));
   const d=(r.widthM/2+3)/Math.hypot(b.x-a.x,b.z-a.z);
   for(const side of [-1,1])assert(lamp(a.x-side*d*(b.z-a.z),.75,a.z+side*d*(b.x-a.x)));
  }
  update({night:false});assert(!root.visible);assert.equal(water.color.r,1);
  root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
  for(const m of [water,white,yellow])m.dispose();
 }
});

test('a superseded runway preparation cannot publish over a new edition, including late model results',async()=>{
 const originalFetch=globalThis.fetch,originalBitmap=globalThis.createImageBitmap;
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),terrain=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshStandardMaterial());
 const initial=terrain.geometry;
 let closed=0,stale=false;
 globalThis.fetch=async path=>new Response(await readFile(new URL('../../public/'+String(path).replace(/^\//,''),import.meta.url)));
 globalThis.createImageBitmap=async()=>({close(){closed++;}});
 try{
  const options={scene,terrain,camera};
  const controller=new AbortController();
  const pending=loadMappedCity({...options,airport:airportOf('hongkong@07C'),signal:controller.signal,onProgress(p){
   if(p.completed&&!stale){stale=true;controller.abort();}
  }});
  await assert.rejects(pending,{name:'AbortError'});
  assert(stale);assert.equal(closed,1);assert.equal(scene.children.length,0);
  assert(terrain.geometry===initial&&terrain.material.map===null);
  for(const id of ['hongkong-2010-v1@25R','hongkong-legacy-v2@07C','hongkong@07L']){
   const airport=airportOf(id);
   const city=await loadMappedCity({...options,airport});
   try{
    assert.equal(city.stats().airportId,id);
    assert.equal(city.stats().sourceFrame,airport.terrainFrameId);
    assert.equal(city.stats().layoutId,airport.data.layoutId);
    assert.equal(!!city.stats().region,id==='hongkong@07L');
    assert(!city.stats().active);
    city.activate();city.activate();assert(city.stats().active);
    const p=airport.project(113.92,22.252);
    const ray=new THREE.Raycaster(new THREE.Vector3(p.x,5000,p.z),new THREE.Vector3(0,-1,0));
    const hit=ray.intersectObject(terrain)[0];
    assert(hit&&Math.abs(hit.point.y-terrainHeight(p.x,p.z,id))<.03,id);
    city.update(camera,{night:true});await city.settled();
    const groups=city.root.getObjectsByProperty('name','District windows');
    assert(groups.length>0,id);
    for(const lights of groups){
     const p=lights.geometry.attributes.position;
     assert(lights.parent.visible&&p.count>0&&p.array.every(Number.isFinite));
     for(let i=0;i<p.count;i++)assert(!seaAt(id,p.getX(i),p.getZ(i)),id);
    }
    const link=city.root.getObjectByName('Hong Kong Link Road lamps');
    assert.equal(!!link,id==='hongkong@07L');
    if(link){
     const p=link.geometry.attributes.position;
     assert(p.count>100&&p.array.every(Number.isFinite));
     assert(Array.from({length:p.count},(_,i)=>seaAt(id,p.getX(i),p.getZ(i))).some(Boolean));
    }
    const streets=city.root.getObjectsByProperty('name','Street lamps');
    if(id==='hongkong@07L'){
     assert(streets.length>=2);
     for(const lights of streets)assert(lights.visible&&lights.geometry.attributes.position.array.every(Number.isFinite));
    }else assert.equal(streets.length,0);
    city.update(camera,{night:false});assert(streets.every(l=>!l.visible));assert(groups.every(l=>!l.parent.visible));
    city.deactivate();assert(!city.stats().active);
   }finally{city.dispose();city.dispose();}
   city.activate();assert(!city.stats().active);
   assert(terrain.geometry===initial&&terrain.material.map===null);
   assert.equal(scene.children.length,0);
  }
  assert.equal(closed,4);
 }finally{
  globalThis.fetch=originalFetch;globalThis.createImageBitmap=originalBitmap;
  initial.dispose();terrain.material.dispose();
 }
});
