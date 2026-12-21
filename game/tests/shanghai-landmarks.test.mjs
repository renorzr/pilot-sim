import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {SHANGHAI_LANDMARKS,shanghaiLandmarkModel,shanghaiLandmarkPose,shanghaiLandmarkParts,shanghaiCityData} from '../src/airports/shanghai-landmarks.js';
import {buildShanghaiLandmarks} from '../src/airports/shanghai-landmark-world.js';
import {convexEntry} from '../src/airports/convex-obstacle.js';
import {airportOf} from '../src/airports/registry.js';
import {decodeDenseCity} from '../src/airports/dense-city-data.js';
import {createDenseGeometry} from '../src/airports/dense-city-render.js';
import {createCityInstances} from '../src/airports/dense-city-instances.js';
import {cityRay,sweptCityContact,installDenseCity} from '../src/terrain/city-obstacles.js';
import {sceneryFrame} from '../src/regions/scenery-frame.js';
import {SHANGHAI_REGION} from '../src/regions/shanghai.js';
import {t} from '../src/i18n/index.js';
const record=key=>SHANGHAI_LANDMARKS.find(r=>r.key===key);
function dispose(root){const gs=new Set(),ms=new Set(),ts=new Set();root.traverse(o=>{if(o.geometry)gs.add(o.geometry);for(const m of (Array.isArray(o.material)?o.material:[o.material]).filter(Boolean)){ms.add(m);if(m.map)ts.add(m.map);}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());}
const point=(pose,p)=>{const[x,y,z]=pose.transform(p);return{x,y,z};};
test('four distinct, source-registered landmark silhouettes have finite shared convex geometry and a bounded mesh budget',()=>{
 assert.equal(SHANGHAI_LANDMARKS.length,4);assert(SHANGHAI_REGION.revision>1);let triangles=0;
 for(const r of SHANGHAI_LANDMARKS){assert.equal(t(r.name,'en'),r.english);const {parts}=shanghaiLandmarkModel(r);assert(parts.length>10);assert.equal(Math.max(...parts.flatMap(p=>p.vertices.map(v=>v[1]))),r.height);const p=shanghaiLandmarkPose(r),geo=airportOf('pudong').unproject(p.origin[0],p.origin[2]);assert(Math.abs(geo.longitude-r.longitude)<1e-8);assert(Math.abs(geo.latitude-r.latitude)<1e-8);
  for(const part of parts){triangles+=part.triangles.length/3;assert(part.vertices.flat().every(Number.isFinite));for(const[nx,ny,nz,d]of part.planes){assert(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-8);assert(part.vertices.every(([x,y,z])=>nx*x+ny*y+nz*z<=d+1e-6),part.name);}}
 }assert(triangles<20000);
 assert(shanghaiLandmarkModel(record('shanghai')).parts.filter(p=>p.name.startsWith('shanghai-twist')).length>=80);
 assert(shanghaiLandmarkModel(record('jinmao')).parts.filter(p=>p.name.startsWith('jinmao-tier')).length>=16);
});
for(const id of ['pudong','hongqiao'])test(`${id}: physical and visible landmark surfaces agree, including the SWFC portal and Pearl support gaps`,()=>{
 const airport=airportOf(id),root=new THREE.Group(),result=buildShanghaiLandmarks({THREE,group:root,airport});root.updateMatrixWorld(true);
 try{
  assert(result.stats.triangles<20000);assert(result.stats.meshCount<20);assert.equal(result.records.length,4);assert(shanghaiLandmarkParts(id).length<200);
  for(const[key,origin,end,hit]of[
   ['swfc',[0,458,-100],[0,458,100],false],['swfc',[0,430,-100],[0,430,100],true],['swfc',[0,485,-100],[0,485,100],true],
   ['pearl',[-70,101,0],[70,101,0],true],['pearl',[0,190,-40],[0,190,40],false],['shanghai',[-100,300,0],[100,300,0],true],['jinmao',[-100,200,0],[100,200,0],true],
  ]){
   const r=record(key),pose=shanghaiLandmarkPose(r,id),a=point(pose,origin),b=point(pose,end),v=new THREE.Vector3(a.x,a.y,a.z),direction=new THREE.Vector3(b.x-a.x,b.y-a.y,b.z-a.z),ray=new THREE.Raycaster(v,direction.clone().normalize(),0,direction.length()),visible=ray.intersectObject(root,true)[0],physical=cityRay(a,b,id);
   assert.equal(!!visible,hit,key+' visible');assert.equal(!!physical,hit,key+' physical');if(hit){assert.equal(physical.obstacle.landmarkId,r.id);assert(Math.abs(visible.distance-physical.distance)<.03,key+' shared surface');}
  }
 }finally{dispose(root);}
});
test('canonical source geometry keeps identical collision and rendering after the Hongqiao runway-frame transform',()=>{
 const source=airportOf('hongqiao-source'),actual=airportOf('hongqiao'),root=new THREE.Group();root.matrixAutoUpdate=false;root.matrix.fromArray(sceneryFrame(source,actual).elements);buildShanghaiLandmarks({THREE,group:root,airport:source});root.updateMatrixWorld(true);
 try{for(const r of SHANGHAI_LANDMARKS){const pose=shanghaiLandmarkPose(r,actual),a=point(pose,[-120,100,0]),b=point(pose,[120,100,0]),d=new THREE.Vector3(b.x-a.x,b.y-a.y,b.z-a.z),visible=new THREE.Raycaster(new THREE.Vector3(a.x,a.y,a.z),d.clone().normalize(),0,d.length()).intersectObject(root,true)[0],physical=cityRay(a,b,'hongqiao');assert(visible&&physical,r.key);assert(Math.abs(visible.distance-physical.distance)<.04,r.key);}}finally{dispose(root);}
});
test('actual dense source replacements disappear from every LOD and contact index while other buildings and cached source arrays survive',async()=>{
 const dir=new URL('../../public/assets/cities/pudong/',import.meta.url),m=JSON.parse(await readFile(new URL('buildings-v1.json',dir))),bytes=gunzipSync(await readFile(new URL('buildings-v1.bin.gz',dir))),data=decodeDenseCity(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),m),adapted=shanghaiCityData(data,airportOf('pudong'));let replaced=0;
 for(let i=0;i<data.count;i++){const b=data.building(i,false),next=adapted.building(i,false);if(b.id==='way/633747369'){
   assert.equal(next.height,14);
   assert.equal(next.kind,'industrial');
   continue;
  }
  if(!SHANGHAI_LANDMARKS.some(r=>r.id===b.id)&&!['way/93184730','way/469610770','way/1443258835'].includes(b.id)){assert.equal(next.height,b.height);continue;}replaced++;assert.equal(next.height,0);assert(b.height>0);const tile={start:i,count:1,minX:b.minX,maxX:b.maxX,minZ:b.minZ,maxZ:b.maxZ};for(const lod of [0,1,2]){const g=createDenseGeometry(adapted,tile,lod);assert.equal(g.index.count,0);g.dispose();const instances=createCityInstances(adapted,tile,lod,new THREE.MeshStandardMaterial());assert.equal(instances.instances,0);instances.meshes.forEach(m=>m.geometry.dispose());}}
 assert.equal(replaced,7);const r=record('swfc'),pose=shanghaiLandmarkPose(r),a=point(pose,[0,458,-100]),b=point(pose,[0,458,100]),remove=installDenseCity(adapted,'pudong');try{assert.equal(cityRay(a,b,'pudong'),null);}finally{remove();}
});
test('convex plane clipping expands for swept probes and observes early contact without changing the physical state',()=>{
 const part=shanghaiLandmarkModel(record('swfc')).parts.find(p=>p.name==='swfc-sky-bridge'),a={x:0,y:485,z:-40},b={x:0,y:485,z:40},plain=convexEntry(a,b,part.planes),expanded=convexEntry(a,b,part.planes,2,2);assert(plain>0&&expanded<plain);
 const pose=shanghaiLandmarkPose(record('swfc')),start={...point(pose,[-100,300,0]),yaw:0,pitch:0,roll:0,airportId:'pudong'},end={...point(pose,[100,300,0]),yaw:0,pitch:0,roll:0,airportId:'pudong'},before=structuredClone(end),hit=sweptCityContact(start,end);assert(hit&&hit.fraction>0&&hit.fraction<1);assert(hit.obstacleId.startsWith(record('swfc').id));assert.deepEqual(end,before);
});

test('Shanghai model cache invalidates overlapping terminals without dropping decoded source',async()=>{
 const {mappedCacheNamespaces}=await import('../src/airports/city-persistent-cache.js');
 const manifest={sha256:'same-source'};
 for(const id of ['pudong','hongqiao']){
  const airport=airportOf(id),source=airport.scenery.citySource;
  const previous={...airport,scenery:{...airport.scenery,citySource:{...source,revision:2}}};
  const old=mappedCacheNamespaces(previous,manifest,source.id);
  const current=mappedCacheNamespaces(airport,manifest,source.id);
  assert.equal(current.sourceNamespace,old.sourceNamespace);
  assert.notEqual(current.namespaces.models,old.namespaces.models);
 }
});
