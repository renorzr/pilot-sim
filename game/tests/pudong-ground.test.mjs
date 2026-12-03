import{canvasDocument}from'./canvas-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {PUDONG} from '../src/airports/registry.js';
import {createFlight,advanceFlight,KT} from '../src/flight.js';
import {departureOf,entryPoints,skipTaxi} from '../src/missions/ground.js';
import {groundPilot} from './ground-pilot.mjs';
import {runwayTaxiMarkings,TAXI_AXIS_OFFSET} from '../src/airports/runway-taxi-markings.js';

const source=id=>PUDONG.data.osm.features.find(f=>f.id===id).geometry.map(p=>PUDONG.project(...p));
const distance=(p,a,b)=>{
 const dx=b.x-a.x,dz=b.z-a.z,u=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz)));
 return Math.hypot(p.x-a.x-u*dx,p.z-a.z-u*dz);
};
test('Pudong entry inset/assessment follows the rendered D6 source curve until inside 17R',()=>{
 const d=departureOf('pudong'),points=entryPoints('pudong'),native=[...source('way/469923825').slice(-1),...source('way/89371225').slice(1)];
 for(const [i,b] of native.entries()){
  const a=i?native[i-1]:d.hold;
  for(let j=0;j<=10;j++){
   const p={x:a.x+(b.x-a.x)*j/10,z:a.z+(b.z-a.z)*j/10};
   assert(Math.min(...points.slice(1).map((q,k)=>distance(p,points[k],q)))<.002,JSON.stringify(p));
  }
 }
 assert(Math.abs(d.hold.yaw-Math.atan2(points[1].x-d.hold.x,d.hold.z-points[1].z))<1e-8);
 for(const p of points.filter(p=>p.kind==='game-lineup-alignment'))assert(Math.abs(p.x)<PUDONG.runway.width/2&&p.z<0&&p.z>-PUDONG.runway.length);
 assert(d.lineup.remainingRunwayM>2300);
});

for(const model of ['a319','a320','a380'])for(const skip of [true,false])test(`${model} Pudong ${skip?'skip to hold':'full taxi'}: manual source D6 entry retains separate clearances`,()=>{
 const s=createFlight(null,{levelId:'pudong-takeoff',aircraft:{model}}),d=departureOf(s);let stopped=false,cleared=false;
 for(let i=0;i<60000&&!s.result&&!s.ground.takeoffCleared;i++){
  if(skip&&s.ground.stage==='taxi')assert(skipTaxi(s));
  if(s.ground.stage==='holding'){
   stopped=true;assert(!s.ground.entryCleared&&!s.ground.takeoffCleared);
   assert(Math.hypot(s.x-d.hold.x,s.z-d.hold.z)<17);assert(s.airData.groundSpeed*KT<1);
  }
  if(s.ground.stage==='lineup'){cleared=true;assert(s.ground.entryCleared&&!s.ground.takeoffCleared);}
  advanceFlight(s,groundPilot(s)||{},.02);
 }
 assert(!s.result,JSON.stringify(s.result));assert(stopped&&cleared&&s.ground.lineupComplete&&s.ground.takeoffCleared);
 assert(s.ground.manualEntryDistance>400);assert(Math.abs(s.x)<6&&Math.abs(s.yaw)<5*Math.PI/180);
});

test('source D6 and its final alignment have continuous visible yellow paint on the runway',async()=>{
 const {buildRealAirportWorld}=await import('../src/airports/real-airport-world.js');
 const previous=globalThis.document;
 globalThis.document=canvasDocument();
 const scene=new THREE.Scene();
 try{
  buildRealAirportWorld({scene,airport:PUDONG,departurePlan:departureOf('pudong'),mat:(color,extra={})=>new THREE.MeshStandardMaterial({color,...extra})});
  scene.updateMatrixWorld(true);const paint=[];
  scene.traverse(o=>{if(o.isMesh&&o.material?.color?.getHexString()==='d1b35a')paint.push(o);});
  const native=source('way/89371225'),points=runwayTaxiMarkings(PUDONG,departureOf('pudong'))[0].points,samples=[];
  for(const path of [native,points])for(let i=1;i<path.length;i++){
   const a=path[i-1],b=path[i];samples.push({x:(a.x+b.x)/2,z:(a.z+b.z)/2});
  }
  for(const p of samples){
   const hit=new THREE.Raycaster(new THREE.Vector3(p.x,100,p.z),new THREE.Vector3(0,-1,0)).intersectObjects(paint);
   assert(hit.length,`missing visible entry paint at ${JSON.stringify(p)}`);
  }
  assert(paint.some(m=>m.name==='runway-taxi-centrelines'));
  for(const z of [-1010,-1030]){
   const ray=x=>new THREE.Raycaster(new THREE.Vector3(x,100,z),new THREE.Vector3(0,-1,0)).intersectObjects(paint);
   assert(ray(-TAXI_AXIS_OFFSET).length);assert.equal(ray(0).length,0,'yellow does not cover white runway centreline');
  }
 }finally{
  globalThis.document=previous;const geometries=new Set(),materials=new Set();
  scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);});
  for(const g of geometries)g.dispose();for(const m of materials){m.map?.dispose();m.dispose();}
 }
});
