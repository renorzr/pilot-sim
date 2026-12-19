import '../../ops/lib/recorded-airports.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DEFAULT_AIRCRAFT,resolveAircraft,aircraftIdentity,aircraftResources,aircraftTextureSize} from '../src/aircraft/catalog.js';
import {createAircraftVisual} from '../src/aircraft/visual.js';
import {createFlight,restoreCheckpoint} from '../src/flight.js';
import {US1549_PROFILE} from '../src/history/us1549-profile.js';
import {createHistoricalIntro,createHistoricalRescue} from '../src/history/presentation.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import manifest from '../src/aircraft/livery-manifest.json' with {type:'json'};
const bytes=await readFile(new URL('../../public/assets/aircraft/skyline-320-uv1.glb',import.meta.url));
const model=()=>new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');

test('authored paint surfaces have finite UVs; left/right titles are not mirrored and the rudder matches the fin',async()=>{
 const {scene}=await model();scene.updateMatrixWorld(true);
 const sides={left:[],right:[]};let surfaces=0;
 scene.traverse(o=>{
  if(!o.isMesh||o.material.name!=='Livery paint a320-uv1')return;
  const p=o.geometry.attributes.position,uv=o.geometry.attributes.uv;assert(uv,o.name);assert.equal(p.count,uv.count);surfaces++;
  for(let i=0;i<uv.count;i++)assert(Number.isFinite(uv.getX(i))&&Number.isFinite(uv.getY(i))&&uv.getX(i)>=0&&uv.getX(i)<=1&&uv.getY(i)>=0&&uv.getY(i)<=1,o.name);
  if(o.name!=='Fuselage_shaped_pressure_shell')return;
  for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i))>1.8&&Math.abs(p.getY(i)-1.05)<.2&&p.getZ(i)>-11&&p.getZ(i)<10)sides[p.getX(i)<0?'left':'right'].push({z:p.getZ(i),u:uv.getX(i),v:uv.getY(i)});
 });
 assert(surfaces>15);
 for(const [side,points] of Object.entries(sides)){
  points.sort((a,b)=>a.z-b.z);assert(points.length>20);
  assert(side==='left'?points.at(-1).u>points[0].u:points.at(-1).u<points[0].u,side+' text direction');
  assert(points.every(p=>side==='left'?p.v<.24:p.v>.24&&p.v<.48),side+' independent island');
 }
 const paint=new THREE.Texture(),v=createAircraftVisual({THREE,scene,paint});
 try{const maps=new Set();v.group.traverse(o=>{if(o.material?.name==='Livery paint a320-uv1'){assert.equal(o.material.map,paint);assert(o.geometry.attributes.uv);maps.add(o.material.map);}});assert.equal(maps.size,1);}finally{v.dispose();}
});

test('wingtip variants keep animations and shared contacts while selecting only their own geometry',async()=>{
 const oldBytes=await readFile(new URL('../../public/assets/aircraft/skyline-320.glb',import.meta.url)),old=await new GLTFLoader().parseAsync(oldBytes.buffer.slice(oldBytes.byteOffset,oldBytes.byteOffset+oldBytes.byteLength),'');const baseline=createAircraftVisual({THREE,scene:old.scene}),budget=baseline.stats();baseline.dispose();
 for(const appearance of [DEFAULT_AIRCRAFT,US1549_PROFILE.aircraft]){
  const {scene}=await model(),paint=new THREE.Texture(),v=createAircraftVisual({THREE,scene,appearance,paint});let released=0;paint.addEventListener('dispose',()=>released++);
  try{
   const before=v.stats();assert(before.draws<=budget.draws);assert(before.triangles<budget.triangles);assert(before.materials<=budget.materials);
   const fence=appearance.variant==='wingtip-fence';assert(Math.abs(before.bounds.max[0]-(fence?17.05:17.905))<.05);
   assert.equal(v.group.getObjectByName('Wingtip_fence_L').visible,fence);assert.equal(v.group.getObjectByName('Wingtip_sharklet_L').visible,!fence);assert.equal(v.anchors.wing[0].x,fence?-17.05:-17.9);
   const s=createFlight(null,{levelId:fence?'history-us1549':'takeoff'}),snapshot=structuredClone(s);v.update(s,0);assert.deepEqual(s,snapshot);
   s.flapPosition=4;s.controls.rudderApplied=.5;v.update(s,0);assert(v.group.getObjectByName('Flap_L_0').rotation.x>.6);assert(v.group.getObjectByName('Rudder').rotation.y>0);
  }finally{v.dispose();v.dispose();assert.equal(released,1,'one shared atlas released exactly once');}
 }
});

test('flight, cover, checkpoint, final practice, rescue and recording pin the same historical appearance',()=>{
 const s=createFlight(null,{levelId:'history-us1549'}),identity=aircraftIdentity(s.aircraft);assert.equal(identity,aircraftIdentity(US1549_PROFILE.aircraft));
 assert.equal(aircraftIdentity(createHistoricalIntro(s).visual.aircraft),identity);assert.equal(aircraftIdentity(restoreCheckpoint(s).aircraft),identity);
 const practice=createFlight(null,{levelId:'history-us1549',historical:{finalApproach:true}});assert.equal(aircraftIdentity(practice.aircraft),identity);
 const r=new FlightRecording();r.observe(s);s.aircraft.livery='yunji';assert.equal(aircraftIdentity(r.sample(0,0).aircraft),identity,'recording owns a copy');
 s.aircraft={...US1549_PROFILE.aircraft};s.result={physicalSuccess:true};s.water={fatal:null};const rescue=createHistoricalRescue(s);assert(rescue);assert.equal(aircraftIdentity(rescue.visual.aircraft),identity);
 assert.equal(createFlight(null,{levelId:'takeoff'}).aircraft.livery,'yunji');
});

test('runtime atlas bindings match manifests; sizing and unknown versions fail explicitly',()=>{
 assert.throws(()=>resolveAircraft({livery:'missing'}));assert.throws(()=>resolveAircraft({assetVersion:2}));assert.throws(()=>resolveAircraft({uvLayout:'repacked'}));assert.throws(()=>aircraftResources(undefined,1024));
 for(const [livery,entry] of Object.entries(manifest.liveries))for(const version of Object.values(entry.versions??[entry]))for(const [size,t] of Object.entries(version.textures)){
  if(version.revision===entry.revision)assert.equal(aircraftResources({livery},+size).paint.path,t.path);
  // Published bytes/magic/dimensions/mips are owned by check-aircraft-liveries.
  assert.equal(aircraftResources({livery,liveryVersion:version.revision},+size).paint.path,t.path);
 }
 const renderer={capabilities:{maxTextureSize:8192}};
 assert.equal(aircraftTextureSize(renderer,{width:1000,height:600,pixelRatio:3}),2048);
 assert.equal(aircraftTextureSize(renderer,{width:1600,height:1000,pixelRatio:2}),4096);
 assert.equal(aircraftTextureSize({capabilities:{maxTextureSize:2048}},{width:3840,height:2160,pixelRatio:1}),2048);
});

test('QF32 pins its own Qantas A380 paint through opening, practice, checkpoint and recording',()=>{
 const s=createFlight(null,{levelId:'history-qf32'}),identity=aircraftIdentity(s.aircraft);
 assert.equal(s.aircraft.livery,'qantas-vh-oqa-2010');assert.equal(s.aircraft.uvLayout,'a380-uv1');
 assert.equal(aircraftIdentity(restoreCheckpoint(s).aircraft),identity);
 for(const qf32 of [{damageMode:'random',seed:17},{finalApproach:true}])assert.equal(aircraftIdentity(createFlight(null,{levelId:'history-qf32',qf32}).aircraft),identity);
 const r=new FlightRecording();r.observe(s);s.aircraft.livery='yunji-a380';assert.equal(aircraftIdentity(r.sample(0,0).aircraft),identity);
 assert.equal(createFlight(null,{levelId:'a380-takeoff'}).aircraft.livery,'yunji-a380');
 for(const size of [2048,4096])assert(aircraftResources(r.sample(0,0).aircraft,size).paint.path.includes('/qantas-vh-oqa-2010/'));
});

test('A319 ordinary flights use Yunji v2, history pins Sichuan, and v1 replays resolve unchanged',()=>{
 const normal=createFlight(null,{levelId:'pkx-hgh',aircraft:{model:'a319'}});
 assert.equal(normal.aircraft.livery,'yunji-a319');assert.equal(normal.aircraft.assetVersion,2);
 assert.match(aircraftResources(normal.aircraft).model,/skyline-319-uv1-v2.glb/);
 assert.equal(aircraftIdentity(restoreCheckpoint(normal).aircraft),aircraftIdentity(normal.aircraft));
 const history=createFlight(null,{levelId:'history-sichuan8633'});
 assert.equal(history.aircraft.livery,'sichuan-b6419-2018');assert.equal(history.aircraft.assetVersion,2);
 const old=resolveAircraft({model:'a319',assetVersion:1,livery:'sichuan-b6419-2018'});
 assert.match(aircraftResources(old).model,/skyline-319-uv1.glb/);
 const recording=new FlightRecording();recording.observe(normal);
 assert.equal(aircraftIdentity(recording.sample(0,0).aircraft),aircraftIdentity(normal.aircraft));
});

test('A319 v2 glass covers the real shell aperture and disappears independently on damage',async()=>{
 const b=await readFile(new URL('../../public/assets/aircraft/skyline-319-uv1-v2.glb',import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');scene.updateMatrixWorld(true);
 const shell=scene.getObjectByName('Fuselage_shaped_pressure_shell'),glass=scene.getObjectByName('Sichuan_right_windshield');assert(shell);assert(glass);
 const ray=new THREE.Raycaster();ray.far=8;let holes=0;
 for(let z=-13.12;z<-12.24;z+=.02)for(let q=.09;q<1.07;q+=.02){
  const direction=new THREE.Vector3(Math.sin(q),Math.cos(q),0);
  ray.set(new THREE.Vector3(0,.87,z).addScaledVector(direction,8),direction.clone().negate());
  if(!ray.intersectObject(shell).length){holes++;assert(ray.intersectObject(glass).length,`uncovered aperture z=${z} q=${q}`);}
 }
 assert(holes>100,'real aperture remains behind complete glass');
 const visual=createAircraftVisual({THREE,scene,appearance:resolveAircraft({model:'a319'})});
 try{visual.update(createFlight(null,{levelId:'history-sichuan8633'}),0);assert(!visual.stats().damage.rightWindshieldMissing);
 const state=createFlight(null,{levelId:'history-sichuan8633'});state.sichuan.broken=true;visual.update(state,0);assert(visual.stats().damage.rightWindshieldMissing);}finally{visual.dispose();}
});

test('A320 Cloudline changes only new flight paint, retaining both recorded identities',()=>{
 const flight=createFlight(null,{levelId:'pkx-hgh',aircraft:{model:'a320'}});
 assert.equal(flight.aircraft.liveryVersion,2);
 const prior={...flight.aircraft,liveryVersion:1};
 const recording=new FlightRecording();
 recording.observe({...flight,aircraft:prior});
 for(const size of [2048,4096]){
  const old=aircraftResources(recording.sample(0,0).aircraft,size);
  const current=aircraftResources(flight.aircraft,size);
  assert.equal(current.model,old.model);
  assert.match(old.paint.path,/yunji\/v1\//);
  assert.match(current.paint.path,/yunji\/v2\//);
  assert.match(aircraftResources(US1549_PROFILE.aircraft,size).paint.path,/us-airways-n106us-2009\/v1\//);
 }
 assert.throws(()=>resolveAircraft({liveryVersion:3}));
});

for(const [model,levelId,historical] of [
 ['a319','history-sichuan8633','sichuan-b6419-2018'],
 ['a330-342','history-cx780','cathay-bhll-2010'],
 ['a380','history-qf32','qantas-vh-oqa-2010']
])test(model+' Cloudline v2 preserves recorded v1 paint and the historical mission',()=>{
 const current=createFlight(null,{levelId:'pkx-hgh',aircraft:{model}});
 const history=createFlight(null,{levelId});
 const livery='yunji-'+model;
 assert.equal(current.aircraft.livery,livery);
 assert.equal(current.aircraft.liveryVersion,2);
 assert.equal(history.aircraft.livery,historical);
 assert.equal(history.aircraft.liveryVersion,1);
 assert.throws(()=>resolveAircraft({model,livery,liveryVersion:3}));
 const recording=new FlightRecording();
 recording.observe({...current,aircraft:{...current.aircraft,liveryVersion:1}});
 for(const size of [2048,4096]){
  const old=aircraftResources(recording.sample(0,0).aircraft,size);
  const fresh=aircraftResources(current.aircraft,size);
  assert.equal(old.model,fresh.model);
  for(const [resource,id,revision] of [[old,livery,1],[fresh,livery,2],[aircraftResources(history.aircraft,size),historical,1]]){
   assert.equal(resource.paint.path,`assets/aircraft/liveries/${id}/v${revision}/paint-${size}.ktx2`);
  }
 }
});

test('Trent underside samples continuous bands only on Cloudline v2',async()=>{
 for(const assetVersion of [1,2]){
  const model='a330-342',livery='yunji-a330-342';
  const b=await readFile(new URL('../../public'+aircraftResources({model,assetVersion}).model,import.meta.url));
  for(const paint of [{livery,liveryVersion:2},{livery,liveryVersion:1},{livery:'cathay-bhll-2010',liveryVersion:1}]){
   const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
   const barrels=[];
   scene.traverse(o=>{if(o.isMesh&&/^Trent_(700_nacelle|translating_reverser_sleeve)/.test(o.name))barrels.push(o);});
   assert.equal(barrels.length,4);
   const original=barrels.map(o=>o.geometry.attributes.uv.array.slice());
   const visual=createAircraftVisual({THREE,scene,appearance:{model,assetVersion,...paint}});
   try{
    for(const [i,o] of barrels.entries()){
     const {attributes:{uv},index}=o.geometry;
     if(paint.liveryVersion===1){assert.deepEqual(uv.array,original[i]);continue;}
     for(let j=0;j<index.count;j+=3){
      const row=[0,1,2].map(k=>uv.getY(index.getX(j+k))*2048);
      assert(Math.max(...row)-Math.min(...row)<10,o.name);
     }
    }
   }finally{visual.dispose();}
  }
 }
});
