import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createFlight,advanceFlight,toggleAP,toggleApproach,setMotion,setEngineStatus,KT} from '../src/flight.js';
import {advanceAtRate} from '../src/sim/time-acceleration.js';
import {selectedAircraftPilot} from './helpers/selected-aircraft-pilot.mjs';
import {pilotInput} from './pilot.mjs';
import {airportOf} from '../src/airports/registry.js';
import {decodeDenseCity} from '../src/airports/dense-city-data.js';
import {shanghaiCityData} from '../src/airports/shanghai-landmarks.js';
import {sceneryFrame,bridgeObstacleIndex} from '../src/regions/scenery-frame.js';
import {installDenseCity,cityRay} from '../src/terrain/city-obstacles.js';
import {predictTerrain,updateTerrainAwareness} from '../src/terrain/awareness.js';
import {updateATC} from '../src/comms/atc.js';

const dir=new URL('../../public/assets/cities/pudong/',import.meta.url),manifest=JSON.parse(await readFile(new URL('buildings-v1.json',dir))),raw=gunzipSync(await readFile(new URL('buildings-v1.bin.gz',dir)));
const source=airportOf('pudong'),actual=airportOf('hongqiao'),data=shanghaiCityData(decodeDenseCity(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),manifest),source);
function installed(airportId){return installDenseCity(airportId==='pudong'?data:bridgeObstacleIndex(data,sceneryFrame(actual,source),sceneryFrame(source,actual)),airportId);}

for(const model of ['a319','a320','a380'])test(`Pudong ${model}: real integrated departure with the complete city index has no rotation nuisance warning`,()=>{
 const remove=installed('pudong'),s=createFlight(null,{levelId:'pudong-takeoff',aircraft:{model}});
 try{
  for(let i=0;i<40000&&!s.result;i++)advanceFlight(s,selectedAircraftPilot(s),.02);
  assert(s.result?.levelCleared,JSON.stringify(s.result));assert.deepEqual(s.terrain.events,[]);assert.equal(s.atc.terrainFloorFt,0);
 }finally{remove();}
});
for(const rate of [1,8])test(`Hongqiao AP/APPR ${rate}x: full city buildings cannot turn a stable final into an escape climb`,()=>{
 const remove=installed('hongqiao'),s=createFlight(null,{levelId:'hongqiao-landing'});toggleApproach(s);toggleAP(s);let coupledFinal=false;
 try{
  for(let i=0;i<30000&&!s.result;i++){
   const input=pilotInput(s);if(s.autoPilot&&s.gsCaptured&&s.z<4000)coupledFinal=true;
   // Public configuration/braking controls, with AP retaining its own pitch
   // and roll commands. Every accelerated batch still runs at 100 Hz.
   advanceAtRate(s,{brake:input.brake},.2,rate);
  }
  assert(coupledFinal);assert(s.result?.levelCleared,JSON.stringify(s.result));assert(s.landed&&!s.goAround);assert.deepEqual(s.terrain.events,[]);assert.equal(s.atc.terrainFloorFt,0);
 }finally{remove();}
});

// Isolated prediction fixtures below exercise threats without assigning poses
// or successful results to any integrated flight evidence above.
function departureFixture(){
 const s=createFlight(null,{levelId:'pudong-takeoff',aircraft:{model:'a380'}});
 Object.assign(s,{airborne:true,landed:false,x:0,y:6.05,z:-1000,pitch:.12,time:1});setMotion(s,{speed:156/KT,verticalSpeed:.15,yaw:0});setEngineStatus(s,0,'running');s.terrain.airborneSince=0;return s;
}
const obstacle=(id,x,z,top=50)=>({id,kind:'building',angle:0,cx:x,cz:z,width:20,depth:20,baseY:0,topY:top});
test('rotation confirmation never suppresses imminent obstacles, sinking/off-axis flight, persistent threats or raised terrain',()=>{
 let building=obstacle('ahead',0,-2200);const remove=installDenseCity({candidates:()=>[building]},'pudong');
 try{
  const s=departureFixture();assert.equal(predictTerrain(s).level,0);
  building=obstacle('near',0,-1200);assert.equal(predictTerrain(s).level,2);
  building=obstacle('ahead',0,-2200);s.time=2.1;assert(predictTerrain(s).level>0);
  s.time=1;setMotion(s,{speed:156/KT,verticalSpeed:-.2,yaw:0});assert(predictTerrain(s).level>0);
  setMotion(s,{speed:156/KT,verticalSpeed:.15,yaw:.3});building=obstacle('off-axis',Math.sin(.3)*1200,s.z-Math.cos(.3)*1200);assert(predictTerrain(s).level>0);
  const normal=departureFixture();assert.equal(predictTerrain(normal,()=>100).level,2);
 }finally{remove();}
});
test('a building on the actual final approach still produces an immediate warning and unchanged physical contact',()=>{
 const s=createFlight(null,{levelId:'hongqiao-landing'});Object.assign(s,{x:0,z:1000,y:75,gearPosition:1,roll:0});setMotion(s,{speed:145/KT,verticalSpeed:-3.8,yaw:0});
 const building=obstacle('on-track',0,600,100),remove=installDenseCity({candidates:()=>[building]},'hongqiao');
 try{
  const p=predictTerrain(s);assert(p.landingCorridor);assert.equal(p.level,2);assert.equal(p.obstacleId,'on-track');assert(p.timeToImpact<8);
  assert(cityRay({x:0,y:50,z:800},{x:0,y:50,z:400},s));updateTerrainAwareness(s,.1,()=>{});updateATC(s,.1);assert(s.atc.terrainFloorFt>0);
 }finally{remove();}
});
test('terrain advisories remain audible without replacing the AP altitude/glideslope; urgent warnings retain escape guidance',()=>{
 const s=createFlight(null,{levelId:'hongqiao-landing'}),selected=s.selectedAltitude;
 Object.assign(s.terrain,{level:1,escapeAltitudeFt:4500});updateATC(s,.1);assert.equal(s.atc.terrainFloorFt,0);assert.equal(s.selectedAltitude,selected);assert.equal(s.atc.terrainPriority,false);assert(!s.radio.pending.some(l=>l.event==='atc-terrain'));
 s.terrain.level=2;updateATC(s,.1);assert.equal(s.atc.terrainFloorFt,4500);assert.equal(s.selectedAltitude,selected);
});
