import {createRegionWorld} from '../src/terrain/region-world.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {ural178Scene,prepareUral178Scene} from '../src/history/ural178/index.js';
import {prepareRecordedAirport,prepareRecording} from '../src/replay/recorded-airports.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {createFlight} from '../src/flight.js';
import {AIRPORTS,airportOf,runwayOptions} from '../src/airports/registry.js';
import {operationsPlan} from '../src/airports/airport-operations.js';
import {AIRPORT_MISSIONS,AIRLINE_ROUTES} from '../src/missions/catalog.js';
import {departureOf} from '../src/missions/ground.js';
import {ARRIVAL_TAXI} from '../src/missions/taxi-in.js';
import {surfaceHeight,terrainHeight,waterAt,sweptContact} from '../src/terrain/heightfield.js';
import {runwaySurfaceAt} from '../src/terrain/runway-surface.js';
import {cityRay,sweptCityContact} from '../src/terrain/city-obstacles.js';

const id=ural178Scene.airportId;
const close=(a,b,epsilon=.001)=>assert.ok(Math.abs(a-b)<epsilon,`${a} vs ${b}`);
function ordinary(){
 // Ordered [id, frame, origin, destination, kind] at ba9ae69c.
 for(const [list,n,digest] of [
  [AIRPORTS,11,'59aa4fec3af5d46ae84a15bf2f9eedb1c629acaf83925f5f590426217e3c948e'],
  [AIRPORT_MISSIONS,22,'33333a2b4d6c3ba4251d2a02a40adea66b3e0dc1031fc2cdae3b043362b3eac9'],
  [AIRLINE_ROUTES,110,'4a921b725ea768897b9e97a30be847185777a2fb9d4ff20bbd2aac08a688e1bf']
 ]){
  assert.equal(list.length,n);
  const keys=list.map(m=>[m.id,m.airportId,m.origin,m.destination,m.kind]);
  assert.equal(createHash('sha256').update(JSON.stringify(keys)).digest('hex'),digest);
 }
 for(const a of AIRPORTS){
  assert.equal(prepareRecordedAirport(a.id),null);
  assert.ok(departureOf(a.id));
  assert.ok(operationsPlan(a));
 }
 assert.equal(runwayOptions(id).length,0);
 assert.equal(departureOf(id),undefined);
 assert.equal(ARRIVAL_TAXI[id],undefined);
}
test('2019 event frame, retry, replay and ordinary catalogues',async()=>{
 ordinary();
 assert.throws(()=>prepareRecordedAirport(id),/historical mission/);
 const read=p=>readFile(new URL('../../public/'+p,import.meta.url));
 await assert.rejects(prepareUral178Scene(null,async p=>{const b=await read(p);b[1]^=1;return b;}),/checksum/);
 await assert.rejects(prepareUral178Scene(null,async p=>{
  const bytes=await read(p);
  if(p.endsWith('.bin'))bytes[768]^=1;
  return bytes;
 }),/checksum/);
 let calls=0;
 const load=()=>prepareUral178Scene(null,p=>{calls++;return read(p);});
 const [frame]=await Promise.all([load(),load()]);
 const a=airportOf(frame);
 assert.equal(calls,2);
 assert.ok(a.event);assert.equal(operationsPlan(a),null);
 ordinary();
 const retry=await prepareUral178Scene(frame,()=>assert.fail('cache miss'));
 assert.equal(airportOf(retry),a);
 const recording=new FlightRecording(),state=Object.assign(createFlight(null,{levelId:'takeoff'}),retry,a.project(...a.data.impact));
 recording.observe(state);
 await prepareRecording(recording);
 const sample=recording.sample(0,0);
 assert.equal(airportOf(sample),a);close(sample.x,state.x);close(sample.z,state.z);
 assert.equal(sample.runwayId,'12');
 for(const bad of [{levelId:'daxing-takeoff'},{airportId:'daxing'},{airportLayout:{...frame.airportLayout,revision:1}}])
  await assert.rejects(prepareRecording({segments:[{base:{...frame,...bad}}]}),/historical mission|mismatch/);
});

for(const edition of [1,2,3])test('chart, mesh, field and contacts v'+edition,async()=>{
 const frame=await prepareUral178Scene({airportId:'ural178-2019-v'+edition},p=>readFile(new URL('../../public/'+p,import.meta.url)));
 const a=airportOf(frame),{scenery,data,id}=a;
 close(a.runway.heading,131.55806);close(a.runway.width,70);
 for(const [lon,lat,x,s,msl] of [
  [38.127763889,55.563927778,0,0,122.2],[38.182286111,55.536505556,0,4600,114.5],
  [38.247388889,55.511777778,-667.483,9500.928,105],[38.252594444,55.510833333,-806.851,9816.562,105]
 ]){
  const p=a.project(lon,lat);close(p.x,x);close(-p.z,s);
  close(surfaceHeight(x,-s,a)+a.elevationM,msl);
 }
 const scene=new T.Scene(),{terrain,updateEvent}=scenery.buildWorld({scene,airport:a});
 const legacy={x:-710,z:-9200,yaw:0,time:0,landed:true,
  ural178:{stage:'stopped',stopAt:0,track:[{x:-710,z:-9200}]}};
 updateEvent(legacy);
 const flattened=scene.getObjectByName('flattened maize').count;
 assert.ok(flattened>0);
 legacy.time=20;Object.assign(legacy.ural178,{stage:'evacuation',evacuated:233});
 updateEvent(legacy);
 assert.equal(scene.getObjectByName('flattened maize').count,flattened);
 scene.traverse(o=>assert.ok(!o.isInstancedMesh||o.instanceMatrix.count!==233));
 // Historical v1 only saved positions. V2 and original V3 saved
 // timed hits under the coarser body/left/right identifiers.
 const saved=Object.assign(createFlight(null,{levelId:'takeoff'}),frame,{ural178:{track:[]}});
 const replay=new FlightRecording();replay.observe(saved);
 const point={x:-732,z:-9500};
 saved.ural178.track.push(edition===1?point:{...point,time:.015,yaw:0,speed:32,seed:178,hits:[{key:'body',...point}]});
 saved.time=.05;replay.write(saved);
 assert.equal(replay.sample(0,.01).ural178.track.length,0);
 assert.equal(replay.sample(0,.02).ural178.track.length,edition===1?0:1);
 assert.equal(replay.sample(0,.05).ural178.track.length,1);
 updateEvent(replay.sample(0,.05));
 assert.ok(scene.getObjectByName('flattened maize').count>0);
 updateEvent(replay.sample(0,.01));
 assert.equal(scene.getObjectByName('flattened maize').count,0);
 scene.updateMatrixWorld(true);
 const ray=(mesh,x,s)=>new T.Raycaster(new T.Vector3(x,100,-s),new T.Vector3(0,-1,0)).intersectObject(mesh,false)[0]?.point.y;
 for(const s of [0,1200,2300,4599,4600]){
  const r=runwaySurfaceAt(34.99,-s,a);
  assert.ok(r);assert.equal(runwaySurfaceAt(35.01,-s,a),null);
  close(r.height,-s*7.7/4600);close(ray(scene.getObjectByName('12/30'),12,s),r.height);
 }
 // No underlying coplanar grass or taxi surfaces under the strip.
 for(const s of [10,65,2800,4470])for(const mesh of [terrain,scene.getObjectByName('taxiways and roads')])
  assert.equal(ray(mesh,15,s),undefined);
 close(ray(scene.getObjectByName('taxiways and roads'),60,edition===3?2280:2800),terrainHeight(60,edition===3?-2280:-2800,a)+(edition===3?.04:.03));
 for(const [lon,lat,x,s] of [[38.251526,55.526900,-2100,8580],[38.270135,55.517541,-2100,10150],
  [38.232612,55.514797,-300,8580],[38.251221,55.505437,-300,10150]]){
  const q=a.project(lon,lat);
  close(q.x,x,.1);close(q.z,-s,.1);
 }
 const {surfaceAt}=scenery;
 for(const [x,s,dx,ds] of edition>=2?[[-380,9500,1,0],[-800,8700,0,-1],[-800,10104,0,1]]:[[-300,9500,1,0],[-2100,9500,-1,0],[-600,8580,0,-1],[-600,10150,0,1]]){
  const p=a.unproject(x,-s),q=a.project(p.longitude,p.latitude);
  close(q.x,x);close(q.z,-s);
  assert.equal(surfaceAt(x-dx,-s+ds),'corn');assert.equal(surfaceAt(x+dx,-s-ds),'land');
 }
 for(const s of [8330,8431,8434,8440,8446,8450,9500,9644.3,9647.3,9652,9816]){
  close(ray(terrain,-732,s),surfaceHeight(-732,-s,a));
 }
 close(terrainHeight(-732,-8440,a),-16);assert.equal(surfaceAt(-732,-8440),'road');
 assert.equal(waterAt(-732,-9647.3,a),true);close(surfaceHeight(-732,-9647.3,a),-18.7);
 const pose={...frame,x:-732,y:2,z:-9500,pitch:0,yaw:0,roll:0,gearPosition:0};
 assert.equal(sweptContact(pose,{...pose,y:-18}).type,'terrain');
 assert.equal(cityRay({x:0,y:1,z:0},{x:0,y:1,z:-4600},id),null);
 for(const name of ['terminal','tower','radar-south','glide','barrier','tree']){
  const o=scenery.solids.find(b=>b.id===name||b.kind===name);
  const mesh=scene.children.find(m=>m.name===(name==='tree'?'crowns':'structures')&&m.userData.ids.includes(o.id));
  const matrix=new T.Matrix4();mesh.getMatrixAt(mesh.userData.ids.indexOf(o.id),matrix);
  const box=new T.Box3().setFromObject(new T.Mesh(mesh.geometry)).applyMatrix4(matrix);
  close(box.min.x,o.cx-o.width/2);close(box.max.z,o.cz+o.depth/2);close(box.max.y,o.topY);
  const hit=x=>cityRay({x,y:o.topY+.05,z:o.cz},{x,y:o.topY-.05,z:o.cz},id);
  assert.equal(hit(box.min.x+.01)?.obstacle.id,o.id);
  assert.notEqual(hit(box.min.x-.01)?.obstacle.id,o.id);
 }
 if(edition>=2){
  const bank=scenery.plain.crossing({x:0,z:-3000},{x:1600,z:-3000});
  assert.ok(bank>.45&&bank<.65);
  const x=bank*1600;
  assert.equal(surfaceAt(x-1,-3000),'land');
  assert.equal(surfaceAt(x+1,-3000),'water');
  close(ray(scene.getObjectByName('Moskva and drainage'),x+1,3000),scenery.heightAt(x+1,-3000)+.015);
  assert.ok(scenery.landing.strip.sweep({x:-700,z:-8400,y:-16.2},{x:-700,z:-8500,y:-16.2}).fraction<.4);
  assert.equal(surfaceAt(-400,-9700),'corn');
  assert.equal(surfaceAt(-395,-9647.3),'corn');
 }
 if(edition===3){
  const {strip}=scenery.landing;
  assert.equal(strip.ceilingAt({x:-700,z:-9500},30),0);
  assert.ok(strip.ceilingAt({x:650,z:600},30)>=7);
  const region=createRegionWorld(scene,a,null,null,terrain);
  assert.equal(region.root.children.length,47);
  for(const [x,s] of [[-3010,3320],[-4782,9330],[4999,3810],[4500,14050]])
   close(ray(terrain,x,s),surfaceHeight(x,-s,a));
  for(const [x,s] of [[5001,3810],[-5012,9310],[320,15040]]){
   const mesh=region.root.children.find(m=>ray(m,x,s)!==undefined);
   close(ray(mesh,x,s),surfaceHeight(x,-s,a));
  }
  region.dispose();
  close(ray(scene.getObjectByName('local roads'),-732,8440),-16+.03);
  assert.equal(surfaceAt(80,-2280),'concrete');
  assert.equal(surfaceAt(230,-1100),'concrete');
  assert.equal(surfaceAt(650,640),'water');
  assert.equal(cityRay({x:650,y:20,z:640},{x:650,y:1,z:640},id)?.obstacle.id,'bridge-deck');
  assert.equal(cityRay({x:650,y:5,z:654},{x:650,y:0,z:654},id)?.obstacle.kind,'pier');
  assert.ok(scene.getObjectByName('airfield lights').count>500);
 }
 const tower=data.buildings.find(([id])=>id==='tower');
 const over={...pose,x:tower[1],z:-tower[2],y:50};
 assert.equal(sweptCityContact(over,{...over,y:10}).obstacleId,'tower');
 scene.traverse(m=>{m.geometry?.dispose();m.material?.map?.dispose();m.material?.dispose();});
});

test('archived frame stays pinned after current scene activation',async()=>{
 const read=p=>readFile(new URL('../../public/'+p,import.meta.url));
 const old=await prepareUral178Scene({airportId:'ural178-2019-v1'},read);
 const current=await prepareUral178Scene(null,read);
 const previous=await prepareUral178Scene({airportId:'ural178-2019-v2'},read);
 assert.equal(previous.airportLayout.layoutId,'uubw/2019-v2');
 await prepareRecording({segments:[{base:old},{base:previous},{base:current}]},read);
 assert.equal((await prepareUral178Scene(old)).airportLayout.layoutId,'uubw/2019-v1');
 assert.equal(airportOf(old).scenery.surfaceAt(-800,-8610),'corn');
 assert.equal(airportOf(current).scenery.surfaceAt(-800,-8610),'land');
 assert.throws(()=>prepareRecordedAirport({...old,airportLayout:current.airportLayout}),/historical/);
});
