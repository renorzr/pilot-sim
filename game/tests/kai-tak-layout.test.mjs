import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {prepareKaiTakScene,kaiTakScene} from '../src/history/kai-tak/index.js';
import {approachTour} from '../src/history/kai-tak/tour.js';
import {rainCell,stormFor} from '../src/history/kai-tak/weather.js';
import {prepareRecordedAirport,prepareRecording} from '../src/replay/recorded-airports.js';
import {AIRPORTS,HONGKONG,airportOf,runwayOptions,seaAt} from '../src/airports/registry.js';
import {AIRLINE_ROUTES,AIRPORT_MISSIONS} from '../src/missions/catalog.js';
import {runwaySurfaceAt} from '../src/terrain/runway-surface.js';
import {surfaceHeight,terrainHeight,waterAt,sweptContact} from '../src/terrain/heightfield.js';
import {bearingSurface} from '../src/sim/runway-contact.js';
import {cityRay,sweptCityContact} from '../src/terrain/city-obstacles.js';
import {restoreCheckpoint} from '../src/flight.js';

const read=p=>readFile(new URL('../../public/'+p,import.meta.url));
const close=(a,b,eps=.001)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const {airportId:id,id:levelId}=kaiTakScene;
const modern=()=>hash([HONGKONG.data.resources,HONGKONG.data.manifestHash,HONGKONG.data.runways,runwayOptions(HONGKONG)]);
const baseline=modern();
function catalogue(){
 for(const [list,digest] of [
  [AIRPORTS,'59aa4fec3af5d46ae84a15bf2f9eedb1c629acaf83925f5f590426217e3c948e'],
  [AIRPORT_MISSIONS,'33333a2b4d6c3ba4251d2a02a40adea66b3e0dc1031fc2cdae3b043362b3eac9'],
  [AIRLINE_ROUTES,'4a921b725ea768897b9e97a30be847185777a2fb9d4ff20bbd2aac08a688e1bf']
 ])assert.equal(hash(list.map(m=>[m.id,m.airportId,m.origin,m.destination,m.kind])),digest);
 assert.ok(airportOf('hongkong')===HONGKONG);
 assert.equal(HONGKONG.data.layoutId,'vhhh/modern-v4');
 assert.equal(runwayOptions('hongkong').map(r=>r.id).join(','),'07C,07L,07R,25C,25L,25R');
 assert.equal(modern(),baseline);
 assert.equal(prepareRecordedAirport(HONGKONG),null);
 assert.equal(runwayOptions(id).length,0);
}
test('pinned history only, corrupt retry, concurrent loading and modern return',async()=>{
 catalogue();
 assert.throws(()=>prepareRecordedAirport(id),/historical/);
 await assert.rejects(prepareKaiTakScene(null,async path=>{const b=await read(path);b[0]^=1;return b;}),/checksum/);
 let count=0;
 const load=()=>prepareKaiTakScene(null,p=>{count++;return read(p);});
 const [frame]=await Promise.all([load(),load()]);
 assert.equal(count,1);
 assert.equal(frame.airportLayout.layoutId,'kai-tak/1993-v1');
 const a=airportOf(frame);
 assert.ok(a.event&&Object.isFrozen(a.data));
 assert.ok(airportOf(await prepareKaiTakScene(frame,()=>assert.fail('miss')) )===a);
 for(const bad of [{airportId:'hongkong'},{levelId:'hongkong-landing'},{airportLayout:null},
  ...[{revision:3},{layoutId:'vhhh/modern-v4'},{manifestHash:'bad'},{runwayFrame:'hongkong'}].map(x=>({airportLayout:{...frame.airportLayout,...x}}))])
  await assert.rejects(prepareRecording({segments:[{base:{...frame,...bad}}]}),/historical|mismatch|Missing/);
 catalogue();
});

test('1993 displaced threshold, bearing surfaces, land and harbour contact',async()=>{
 const frame=await prepareKaiTakScene(null,read),a=airportOf(frame),{scenery:s}=a;
 close(a.runway.length,2786);close(a.runway.pavementLengthM,3331.5);
 close(a.runway.width,61);close(a.elevationM,4.572);
 for(const [lon,lat,z] of [[114.19644722,22.32176389,0],[114.214864,22.30525833,-2634]]){
  const p=a.project(lon,lat);close(p.x,0);close(p.z,z);
 }
 for(const e of a.data.runways[0].ends){
  const p=a.project(e.longitude,e.latitude);
  close(p.x,0);close(p.z,e.id==='13'?545.5:-2786);
 }
 for(const z of [545.5,0,-2634,-2786]){
  close(runwaySurfaceAt(30.5,z,a).height,0);
  assert.equal(runwaySurfaceAt(30.6,z,a),null);
 }
 for(const z of [545.6,-2786.1])assert.equal(runwaySurfaceAt(0,z,a),null);
 assert.equal(new Set(s.stands.map(p=>p.id)).size,40);
 for(const p of s.stands)for(const q of s.stands)if(p!==q)assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>60);
 for(const {x,z} of s.stands)assert.equal(bearingSurface(x,z,frame)?.id,'apron');
 for(const t of s.taxi)for(let i=0;i<t.length;i+=3){
  const x=t.x+i*t.dx,z=t.z+i*t.dz;
  assert.ok(bearingSurface(x,z,frame));close(surfaceHeight(x,z,a),0);
 }
 for(const [x,z,wet] of [[0,-2797,false],[0,-2799,true],[-150,-1550,false],[-152,-1550,true],
  [91,-1500,false],[92,-1500,true],[-180,-800,true],[-371,-800,false],[1450,-1800,true]]){
  assert.equal(seaAt(a,x,z),wet);assert.equal(waterAt(x,z,a),wet);
  close(terrainHeight(x,z,a),wet?-4.572:0);close(surfaceHeight(x,z,a),wet?-4.572:0);
  if(wet)assert.equal(bearingSurface(x,z,frame),null);
 }
 const p={...frame,x:0,y:10,z:-2850,pitch:0,roll:0,yaw:0};
 assert.equal(sweptContact(p,{...p,y:-8}).type,'water');
});

test('mesh, obstacle index, checkerboard, sequenced arc and double PAPI',async()=>{
 const frame=await prepareKaiTakScene(null,read),a=airportOf(frame),s=a.scenery;
 const scene=new T.Scene(),world=s.buildWorld({scene,airport:a});
 scene.updateMatrixWorld(true);
 const down=(x,z)=>new T.Raycaster(new T.Vector3(x,100,z),new T.Vector3(0,-1,0));
 for(const [x,z] of [[0,-2797],[0,-2799],[91,-1370],[92,-1370],[-180,-800],[-371,-800]]){
  const hits=down(x,z).intersectObject(world.terrain);
  assert.equal(hits.length===0,waterAt(x,z,a));
  if(hits.length)close(hits[0].point.y,surfaceHeight(x,z,a));
 }
 const layers=['shared-DEM-terrain','apron slabs','taxiways','taxi paint and numbered stands','13/31','runway markings'];
 let last=-1;
 for(const name of layers){
  const y=scene.getObjectByName(name).position.y;
  assert.ok(y>last&&y<.08);last=y;
 }
 for(const name of ['terminal','tower','flat','tank','sign']){
  const b=s.solids.find(o=>o.id===name||o.style===name);
  const mesh=scene.children.find(m=>m.userData.ids?.includes(b.id));
  const matrix=new T.Matrix4();mesh.getMatrixAt(mesh.userData.ids.indexOf(b.id),matrix);
  const point=new T.Vector3(0,.5,0).applyMatrix4(matrix);
  close(point.x,b.cx);close(point.y,b.topY);close(point.z,b.cz);
  const p={...frame,x:b.cx,y:b.topY-.1,z:b.cz,pitch:0,roll:0,yaw:0};
  assert.equal(cityRay(p,p,a).obstacle.id,b.id);
  assert.ok(sweptCityContact({...p,y:120},p));
  const above={...p,y:b.topY+20};
  assert.equal(sweptCityContact(above,above),null);
 }
 close(s.board.x,-197.16,.02);close(s.board.z,1911.36,.02);
 close(s.heightAt(s.center.x,s.center.z)+a.elevationM,98);
 assert.equal(scene.getObjectByName('checkerboard').geometry.index.count,132*6);
 const lights=scene.getObjectByName('curved lead-in lights').geometry;
 assert.equal(lights.attributes.position.count,5*17+20*3);
 const seq=scene.getObjectByName('lead-in sequencer').geometry;
 const pos=seq.getAttribute('position');
 assert.equal(pos.count,25);assert.equal(s.lights.filter(p=>p.bar).length,5);
 close(pos.getX(24),637,.7);close(pos.getZ(24),2453,.7);
 for(const [i,p] of s.lights.entries()){
  close(pos.getX(i),p.x);close(pos.getY(i),p.y);close(pos.getZ(i),p.z);
  assert.ok(p.y>s.heightAt(p.x,p.z));
  if(i)assert.ok(p.x>=s.lights[i-1].x&&p.z>s.lights[i-1].z);
 }
 world.updateEvent({time:0});assert.equal(seq.drawRange.start,24);
 world.updateEvent({time:.1});assert.equal(seq.drawRange.start,21);
 const curtain=scene.getObjectByName('Victoria Harbour showers');
 assert.equal(curtain.visible,false);
 const storm=stormFor(1993,2,500);
 for(const time of [500,600,650]){
  world.updateEvent({time,weather:{storm}});
  const cell=rainCell(storm,time);
  assert.ok(curtain.visible);
  close(curtain.position.x,cell.x);close(curtain.position.z,cell.z);
  close(curtain.scale.x,cell.rx);close(curtain.scale.z,cell.rz);
  for(const sheet of curtain.children)close(sheet.material.opacity,cell.peak);
 }
 const papi=scene.children.filter(m=>m.name==='PAPI');
 assert.equal(papi.length,8);
 for(const p of papi)close(p.position.z,-315);
});
test('integrated turn, final clearance, wheel touchdown, checkpoint and replay',async()=>{
 const frame=await prepareKaiTakScene(null,read);
 const {recording,end}=await approachTour(frame);
 assert.ok(end.landed&&!end.result&&!end.impact&&end.touchdown.z<0&&end.touchdown.z>-500);
 assert.ok(end.runwayContact.supported);
 const retry=restoreCheckpoint(end);
 assert.equal(retry.airportId,id);assert.equal(retry.levelId,levelId);
 await prepareRecording(recording);
 for(const t of [0,27,40,55,60]){
  const s=recording.sample(0,t);
  assert.ok(airportOf(s)===airportOf(frame));
  assert.equal(s.runwayId,'13');assert.ok(!s.impact);
  if(!t)close(s.yaw,-47*Math.PI/180);
  if(t===27)assert.ok(s.roll>.25);
  if(t===55)assert.ok(Math.abs(s.x)<2&&Math.abs(s.yaw)<.01);
 }
 catalogue();
});
