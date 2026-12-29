import {newYorkCityData,NEW_YORK_GROUND_MARGIN} from '../src/regions/new-york-city-data.js';
import test from'node:test';
import assert from'node:assert/strict';
import{readFile}from'node:fs/promises';
import{createHash}from'node:crypto';
import{gunzipSync}from'node:zlib';
import * as THREE from'three';
import{JFK,seaAt}from'../src/airports/registry.js';
import{surfaceHeight}from'../src/terrain/heightfield.js';
import{decodeDenseCity,footprintContains}from'../src/airports/dense-city-data.js';
import{createCityInstances,cityTemplate}from'../src/airports/dense-city-instances.js';
import{createDenseCityRenderer}from'../src/airports/dense-city-render.js';
import{installDenseCity,cityRay}from'../src/terrain/city-obstacles.js';
import{createFlight}from'../src/flight.js';
import{flyLevel}from'./pilot.mjs';
const root=new URL('../../public/assets/cities/jfk/',import.meta.url),manifest=JSON.parse(await readFile(new URL('buildings-v1.json',root))),compressed=await readFile(new URL('../../public/'+manifest.path,import.meta.url)),raw=gunzipSync(compressed),data=decodeDenseCity(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),manifest),imagery=JSON.parse(await readFile(new URL('imagery-v1.json',root))),sha=b=>createHash('sha256').update(b).digest('hex');
test('JFK includes full regional NY/NJ source coverage, actual high-rise heights and courtyard topology',()=>{
 assert.equal(manifest.airportId,'jfk');assert.equal(sha(compressed),manifest.sha256);assert.equal(sha(raw),manifest.geometrySha256);assert.equal(compressed.length,manifest.bytes);assert.equal(raw.length,manifest.uncompressedBytes);assert.equal(manifest.provenance.osm.snapshot,'2026-11-20');assert.equal(manifest.provenance.osm.sources.length,2);assert(data.count>500000);assert.equal(manifest.sourceCounts.osm,data.count);assert.equal(manifest.tiles.reduce((n,t)=>n+t.count,0),data.count);assert(manifest.heightSources.tagged+manifest.heightSources.levels>50000);
 const grounded=newYorkCityData(data,JFK),ids=new Set(),kinds=new Set();let courtyards=0,distant=0,tall=0,maxHeight=0;
 for(let i=0;i<data.count;i++){const b=grounded.building(i,false);assert(data.building(i,false).baseY-b.baseY<=NEW_YORK_GROUND_MARGIN);assert(!ids.has(b.id));ids.add(b.id);assert(/^(way|relation)\//.test(b.id));assert(b.height>0&&b.height<900);assert(!seaAt('jfk',b.cx,b.cz));kinds.add(b.kind);if(b.ringCount>1)courtyards++;if(Math.hypot(b.cx,b.cz)>10000)distant++;if(b.height>50)tall++;maxHeight=Math.max(maxHeight,b.height);
  if(i%101===0){assert(b.frame.width>0&&b.frame.depth>0&&b.frame.fill>0);assert(b.baseY<=surfaceHeight(b.cx,b.cz,'jfk')+.01);for(const r of data.rings(i))assert([...r].every(Number.isFinite));}
 }
 assert.equal(kinds.size,3);assert(courtyards>100&&distant>100000&&tall>1000&&maxHeight>300);
});
test('JFK self-hosted NAIP levels preserve dated 0.6 m source provenance and source marine masks',async()=>{
 assert.equal(imagery.sourceNativeGsdM,.6);assert.equal(imagery.source.collection,'naip');assert.equal(imagery.tiles.length,252);assert(imagery.captureDates.every(d=>d.startsWith('2022')));assert(imagery.source.items.some(i=>i.workingGsdM===1.2));assert(imagery.source.items.some(i=>i.workingGsdM===2.4));assert(imagery.source.items.every(i=>i.gsdM===.6));
 let bytes=0;for(const r of[imagery.regional,imagery.overview,imagery.seaMask,imagery.coastMask,...imagery.tiles]){assert(r.path.startsWith('assets/cities/jfk/'));const b=await readFile(new URL('../../public/'+r.path,import.meta.url));assert.equal(b.length,r.bytes);assert.equal(sha(b),r.sha256);bytes+=b.length;const[s,w,n,e]=r.bounds;assert(s<n&&w<e);}assert(bytes<350*1024*1024);
 for(const[x,z]of[[-30000,-30000],[-30000,30000],[30000,-30000],[30000,30000]]){const p=JFK.unproject(x,z),[s,w,n,e]=imagery.regional.bounds;assert(p.longitude>w&&p.longitude<e&&p.latitude>s&&p.latitude<n);}
});
test('JFK shared roof styles use Queens gables while preserving the source roof height and compact arrays',()=>{
 const b={index:0,id:'way/1',kind:'home',seed:0,cx:0,cz:0,minX:-5,maxX:5,minZ:-4,maxZ:4,width:10,depth:8,baseY:3,height:10,topY:13,roofColor:0x555555,wallColor:0xa88e72,ringCount:1,frame:{x:0,z:0,width:10,depth:8,angle:.3,fill:1}},material=new THREE.MeshStandardMaterial(),parts=createCityInstances({manifest,building:()=>b},{start:0,count:1,minX:-5,maxX:5,minZ:-4,maxZ:4,topY:13},1,material);
 try{assert.equal(parts.instances,1);assert.deepEqual(parts.exceptions,[]);const g=parts.meshes[0].geometry;assert.equal(g.attributes.position.array,cityTemplate('gable').position);assert(Math.abs(g.attributes.cityInstance.getY(0)+g.attributes.cityDimensions.getY(0)+g.attributes.cityDimensions.getW(0)-13)<.001);assert(!g.attributes.instanceMatrix);assert.equal(g.attributes.cityInstance.count,1);}finally{for(const m of parts.meshes)m.geometry.dispose();material.dispose();}
});
test('JFK city contacts agree with source roofs, keep the airport clear and isolate other airport frames',()=>{
 const boundaries=JFK.data.osm.features.filter(f=>f.tags.aeroway==='aerodrome').map(f=>[Float32Array.from(f.geometry.flatMap(p=>{const q=JFK.project(...p);return[q.x,q.z];}))]);assert(boundaries.length>0);let probe;
 for(let i=0;i<data.count;i+=13){const b=data.building(i);for(const rings of boundaries){const r=b.rings[0];assert(!Array.from({length:r.length/2},(_,j)=>footprintContains(r[j*2],r[j*2+1],rings)).every(Boolean),'source airport remains clear');}if(b.height>40&&footprintContains(b.cx,b.cz,b.rings)&&(!probe||b.topY>probe.topY))probe=b;}
 assert(probe);const uninstall=installDenseCity(data,'jfk');try{const p={x:probe.cx,y:probe.topY+30,z:probe.cz},hit=cityRay(p,{...p,y:probe.baseY-5},'jfk');assert(hit&&hit.distance<=30.01&&hit.top>=probe.topY-.01);assert.equal(cityRay(p,{...p,y:-50},'training'),null);}finally{uninstall();}
});
test('JFK takeoff and configured landing still complete with the full real city contact index active',()=>{
 const uninstall=installDenseCity(data,'jfk');try{for(const levelId of['jfk-takeoff','jfk-landing']){const s=flyLevel(createFlight(null,{levelId}),1800);assert(s.result?.levelCleared,JSON.stringify({levelId,result:s.result,impact:s.impact}));assert(!s.terrain.events.some(e=>e.level>0),JSON.stringify(s.terrain.events));}}finally{uninstall();}
});
test('JFK middle/far models prepare before ready and camera reversals/revisits retain their identities',async()=>{
 const root=new THREE.Group(),material=new THREE.MeshStandardMaterial(),renderer=createDenseCityRenderer({root,data,material}),camera=new THREE.PerspectiveCamera(43,1.6,.7,30000),models=new Map();
 try{for(const[lon,lat]of[[-73.7785,40.645],[-73.805,40.696],[-74.008,40.712]]){const p=JFK.project(lon,lat);camera.position.set(p.x,1500,p.z+1500);camera.lookAt(p.x,0,p.z);renderer.update(camera);await renderer.settled();const s=renderer.stats();assert.equal(s.preloadedBuildings,data.count);assert.equal(s.farTiles,manifest.tiles.length);assert.equal(s.districtTiles,s.availableDistrictTiles);assert.equal(s.pendingTiles,0);assert(s.geometryBytes<384*1024*1024);for(const m of root.children){if(models.has(m.name))assert.equal(models.get(m.name),m);models.set(m.name,m);}}
 const built=renderer.stats().generatedTiles;camera.rotateOnWorldAxis(new THREE.Vector3(0,1,0),Math.PI);renderer.update(camera);assert.equal(renderer.stats().pendingTiles,0);assert.equal(renderer.stats().generatedTiles,built);
 }finally{renderer.dispose();assert.equal(root.children.length,0);material.dispose();}
});

test('JFK terminal glazing meets the curved roof trim without duplicate dense buildings',async()=>{
 const {buildJfkScenery}=await import('../src/airports/jfk-scene.js');
 const group=new THREE.Group(),features=JFK.data.osm.features;
 const {terminalSourceIds,excludeFeatureIds}=buildJfkScenery({THREE,group,project:JFK.project,features});
 const ids=new Set(terminalSourceIds);
 const tower=features.find(f=>f.id==='node/5561856349');
 const footprint=features.find(f=>f.id==='way/284907735');
 assert(footprintContains(...tower.geometry[0],[footprint.geometry.flat()]));
 ids.add(footprint.id);
 assert(terminalSourceIds.length>=5);
 for(const id of ids)assert(excludeFeatureIds.includes(id));
 for(let i=0;i<data.count;i++)assert(!ids.has(data.building(i,false).id));
 const roofs=new Set(),walls=new Map(),materials=new Set(),geometries=new Set();
 const point=(p,i)=>[p.getX(i),p.getY(i),p.getZ(i)].join(',');
 group.traverse(m=>{
  if(!m.isMesh)return;
  materials.add(m.material);geometries.add(m.geometry);
  const p=m.geometry.attributes.position;
  if(m.name==='source-JFK-terminal-roof')for(let i=0;i<p.count;i++)roofs.add(point(p,i));
  if(m.name.startsWith('JFK-terminal-')){
   const id=m.userData.sourceId;
   if(!walls.has(id))walls.set(id,{});
   walls.get(id)[m.name.slice('JFK-terminal-'.length)]=m;
  }
 });
 try{
  assert.equal(walls.size,terminalSourceIds.length);
  for(const [id,wall] of walls){
   const f=features.find(f=>f.id===id);
   const footprint=new Set([f.geometry,...(f.holes||[])].flat().map(v=>{
    const {x,z}=JFK.project(...v);return Math.fround(x)+','+Math.fround(z);
   }));
   const pos=name=>wall[name].geometry.attributes.position;
   const levels=wall.glass?3:1;
   for(let i=0;i<pos('fascia').count;i+=6){
    footprint.delete(pos('plinth').getX(i)+','+pos('plinth').getZ(i));
    const strips=[['plinth',i],['sill',i]];
    for(let j=0;j<levels;j++){
     const band=i*levels+j*6;
     strips.push(j<2?['lounge',i*Math.min(levels,2)+j*6]:['glass',i],['reveal',band],['beam',band]);
    }
    strips.push(['crown',i],['soffit',i],['fascia',i]);
    for(const [side,top] of [[0,2],[1,4]]){
     let corner=point(pos('plinth'),i+side);
     for(const [name,index] of strips){
      assert.equal(point(pos(name),index+side),corner,id+' '+name);
      corner=point(pos(name),index+top);
     }
     assert(roofs.has(corner),id+' '+corner);
    }
   }
   assert.equal(footprint.size,0,id);
  }
 }finally{
  for(const g of geometries)g.dispose();
  for(const m of materials){m.map?.dispose();m.emissiveMap?.dispose();m.dispose();}
 }
});

test('JFK apron lights are masked and jet bridge bearings meet the ground',async()=>{
 const {buildJfkScenery}=await import('../src/airports/jfk-scene.js');
 const {terrainHeight}=await import('../src/terrain/heightfield.js');
 const {default:operations}=await import('../src/airports/data/airport-operations.json',{with:{type:'json'}});
 const height=(x,z)=>terrainHeight(x,z,'jfk');
 const features=JFK.data.osm.features;
 const {group,setNight}=buildJfkScenery({THREE,group:new THREE.Group(),project:JFK.project,features,terrainHeight:height});
 const all=[];
 group.traverse(m=>{if(m.isMesh)all.push(m);});
 const feet=all.filter(m=>m.name==='JFK-bridge-foot');
 const boots=all.filter(m=>m.name==='JFK-bridge-boot');
 const signs=all.filter(m=>m.name.startsWith('JFK-gate-'));
 const wheels=all.filter(m=>m.name==='JFK-bridge-wheel');
 assert(feet.length>50&&wheels.length>250);
 assert.equal(wheels.length,2*boots.length);
 const endpoints=new Set();
 for(const boot of boots){
  const f=features.find(f=>f.id===boot.userData.sourceId);
  const tip=boot.localToWorld(new THREE.Vector3(0,0,.5));
  const matches=[f.geometry[0],f.geometry.at(-1)].map(v=>JFK.project(...v))
   .filter(q=>Math.hypot(q.x-tip.x,q.z-tip.z)<.001);
  assert.equal(matches.length,1,f.id);
  const key=matches[0].x+','+matches[0].z;
  assert(!endpoints.has(key),f.id);endpoints.add(key);
 }
 // The connected departure and pushback handoff remain clear of the
 // largest half-diagonal of an A320 plus the width of a bridge end.
 const {departureOf}=await import('../src/missions/ground.js');
 const {stand,handoff}=departureOf('jfk');
 for(const m of [...feet,...boots,...wheels]){
  for(const p of [stand,handoff])assert(Math.hypot(p.x-m.position.x,p.z-m.position.z)>29,m.name);
 }
 for(const wheel of wheels){
  const {x,y,z}=wheel.position;
  assert(Math.abs(y-wheel.geometry.parameters.radiusTop-height(x,z))<.1);
 }
 const occupied=new Set();
 for(const foot of feet){
  const {x,y,z}=foot.position;
  assert(y-foot.scale.y/2<=height(x,z)&&height(x,z)<y+foot.scale.y/2);
  const key=x+','+z;
  assert(!occupied.has(key),foot.userData.sourceId);
  occupied.add(key);
 }
 assert(!operations.jfk.stands.some(s=>s.bridge));
 for(const sign of signs){
  for(const id of [sign.userData.stand,sign.userData.gate]){
   const source=features.find(f=>f.id===id);
   assert.equal(sign.name,'JFK-gate-'+source.tags.ref);
  }
 }
 for(const [gate,stand] of [['4622802223','1011515852'],['4622802222','1011515853'],['4622802224','1011515851'],['3666169494','1011515861']]){
  const matches=signs.filter(m=>m.userData.gate==='node/'+gate);
  assert.equal(matches.length,1);
  assert.equal(matches[0].userData.stand,'way/'+stand);
 }
 const lounge=group.getObjectByName('JFK-terminal-lounge').material;
 const pixels=lounge.emissiveMap.image.data;
 let dark=0,bright=0;
 for(let i=0;i<pixels.length;i+=4){
  if(pixels[i]===0)dark++;
  if(pixels[i]>170)bright++;
 }
 assert(dark>pixels.length/12&&bright>100);
 assert(lounge.emissiveMap.generateMipmaps);
 for(const night of [true,false,true]){
  setNight(night);
  assert.equal(group.getObjectByName('JFK-T8-apron-flood').visible,night);
  for(const m of all){
   const lit=m.material===lounge||m.name.startsWith('JFK-gate-')||['ATC-glazing','ATC-uplight'].includes(m.material.name);
   assert.equal(m.material.emissive.getHex()!==0,night&&lit,m.name);
  }
 }
 for(const g of new Set(all.map(m=>m.geometry)))g.dispose();
 for(const m of new Set(all.map(m=>m.material))){
  m.map?.dispose();m.emissiveMap?.dispose();m.dispose();
 }
});
