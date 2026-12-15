import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {HONGKONG,HONGKONG_V2,HONGKONG_2010,HONGKONG_LEGACY,HONGKONG_2010_LEGACY,airportOf,runwayOptions,runwayOf,airportRunwayId,seaAt,migrateHongkongFrame} from '../src/airports/registry.js';
import {hongkongBuildings} from '../src/airports/hongkong-buildings.js';
import {apronPaint} from '../src/airports/hongkong-apron.js';
import {hongkongLayout,layoutIdentity} from '../src/airports/hongkong-layouts.js';
import {decodeHongkongTerrain,withHongkongCoastSkirts} from '../src/airports/hongkong-terrain.js';
import {cityRay,sweptCityContact} from '../src/terrain/city-obstacles.js';
import {terrainHeight,surfaceHeight} from '../src/terrain/heightfield.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {createFlight,restoreCheckpoint} from '../src/flight.js';

test('Current layout is selected for new flights, stable achievement IDs survive and old manifests resolve to retained worlds',()=>{
 for(const[active,legacy]of [[HONGKONG,HONGKONG_LEGACY],[HONGKONG_2010,HONGKONG_2010_LEGACY]]){
  assert(active.data.layoutId===(active===HONGKONG?'vhhh/modern-v3':'vhhh/2010-v2'));assert(legacy.data.layoutId.endsWith('-v1'));
  const pinned=layoutIdentity(legacy);pinned.runwayFrame=legacy.recordedFrameId;
  const old={airportId:legacy.recordedFrameId,airportLayout:pinned};assert.equal(airportOf(old),legacy);
  assert.equal(migrateHongkongFrame(structuredClone(old)).airportId,legacy.id);
  const state=createFlight(null,{levelId:active===HONGKONG?'hongkong-landing':'history-cx780'});
  assert.equal(state.airportLayout.layoutId,active.data.layoutId);assert.equal(runwayOf(state).id,active.runway.id);assert.equal(state.airportLayout.revision,active===HONGKONG?3:2);
  state.airportId=old.airportId;state.airportLayout=old.airportLayout;state.checkpoint=structuredClone({...state,checkpoint:undefined});
  assert.equal(restoreCheckpoint(state).airportId,legacy.id);
  const recording=new FlightRecording();recording.observe(state);const sample=recording.sample(0,state.time);assert.equal(sample.airportId,legacy.id);assert.equal(sample.airportLayout.manifestHash,legacy.data.manifestHash);
  assert.throws(()=>airportOf({...old,airportLayout:{...pinned,manifestHash:'bad'}}),/version mismatch/);
  assert.throws(()=>airportOf({...old,airportId:'jfk'}),/version mismatch/);
 }
 assert.equal(hongkongLayout('vhhh/2010-v1').manifestHash,'51c28629e096a17542e705d120126099dc78a4ca5ba9339ea6572b0ea9b0ec30');
 assert.equal(hongkongLayout('vhhh/modern-v1').manifestHash,'14f40a6bb61981bcba1b2ad6e3347f12f3e658896a75eabdc046f69fef911b60');
});

for(const airport of [HONGKONG,HONGKONG_2010])test(`${airport.data.layoutId}: roof parts are finite closed convex solids; exact roof ray agrees with rendered faces`,()=>{
 const buildings=hongkongBuildings(airport),terminal=buildings.find(b=>b.id===(airport===HONGKONG?'way/772085062':'terminal-1-main'));
 assert(terminal.parts.length>100);const tops=terminal.parts.filter(p=>p.name.includes('/roof/')).map(p=>Math.max(...p.vertices.map(v=>v[1])));assert(Math.max(...tops)-Math.min(...tops)>3);
 for(const building of buildings)for(const part of building.parts||[]){
  assert(part.vertices.every(p=>p.every(Number.isFinite)),part.name);assert(part.planes.length>=4,part.name);
  for(const v of part.vertices)for(const[nx,ny,nz,d]of part.planes)assert(nx*v[0]+ny*v[1]+nz*v[2]<=d+.0001,part.name);
 }
 const roof=terminal.obstacles.filter(o=>o.id.includes('/roof/'));
 const visible=new THREE.BufferGeometry();visible.setAttribute('position',new THREE.Float32BufferAttribute(terminal.parts.flatMap(p=>(p.renderTriangles||p.triangles).flatMap(i=>p.vertices[i])),3));const completeMesh=new THREE.Mesh(visible,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));completeMesh.updateMatrixWorld();
 for(const object of roof.filter((_,i)=>i%31===0)){
  const p=object.part.vertices.slice(3,6).reduce((a,p)=>({x:a.x+p[0]/3,z:a.z+p[2]/3}),{x:0,z:0});
  const hit=new THREE.Raycaster(new THREE.Vector3(p.x,terminal.topY+10,p.z),new THREE.Vector3(0,-1,0)).intersectObject(completeMesh)[0],physical=cityRay({...p,y:terminal.topY+10},{...p,y:terminal.baseY-2},airport);
  assert(hit&&physical);if(physical.obstacle.parentId!==terminal.id){assert.equal(physical.obstacle.parentId,'way/765431137','Only the documented elevated Sky Bridge may cover the T1 roof');continue;}assert(Math.abs(hit.point.y-(terminal.topY+10-physical.distance))<.04,object.id);
 }
 visible.dispose();completeMesh.material.dispose();
});

test('elevated bridge has real under-deck clearance and period-specific facilities never enter 2010',()=>{
 const modern=hongkongBuildings(HONGKONG),old=hongkongBuildings(HONGKONG_2010),bridge=modern.find(b=>b.id==='way/765431137');assert(bridge?.obstacles.length);
 const o=bridge.obstacles[0],part=o.part,center=part.vertices.slice(3).reduce((a,p)=>({x:a.x+p[0]/3,z:a.z+p[2]/3}),{x:0,z:0});
 assert(cityRay({...center,y:o.topY+1},{...center,y:o.baseY+.1},HONGKONG));
 const low=cityRay({...center,y:3},{...center,y:3.1},HONGKONG);assert(!low||low.obstacle.parentId!==bridge.id);
 for(const id of ['way/765431137','way/393009711','way/1340966757','way/1204348925'])assert(!old.some(b=>b.id===id),id);
 for(const id of ['north-satellite-2010','skypier-2010','bridge/t1-n24-2010'])assert(old.some(b=>b.id===id),id);
 assert.equal(old.filter(b=>b.id.startsWith('bridge/satellite-2010/')).length,10);
});

test('a retracted N24 airbridge clears the stationary aircraft envelope before any ground-motion exemptions',()=>{
 for(const model of ['a319','a320','a330-342']){
  const state=createFlight(null,{levelId:'hongkong-takeoff',aircraft:{model}});
  assert.equal(sweptCityContact(state,state),null,model);
 }
 const historical=createFlight('takeoff',{airportId:HONGKONG_2010.id,aircraft:{model:'a320'}});
 assert.equal(historical.airportLayout.layoutId,'vhhh/2010-v2');
 assert.equal(runwayOf(historical).id,'07L');
 assert.equal(historical.ground.stand,'N24');
 assert.equal(sweptCityContact(historical,historical),null);
});

for(const airport of [HONGKONG,HONGKONG_2010])test(`${airport.data.layoutId}: architectural parts and roof contacts are geographically invariant across runway frames`,()=>{
 const id=airport===HONGKONG?'way/772085062':'terminal-1-main',building=hongkongBuildings(airport).find(b=>b.id===id),samples=building.parts.filter(p=>p.name.includes('/roof/')).filter((_,i)=>i%337===0);
 for(const option of runwayOptions(airport.id)){
  const target=airportOf(airportRunwayId(airport.id,option.id)),transformed=hongkongBuildings(target).find(b=>b.id===id);assert.equal(transformed.parts.length,building.parts.length);
  for(const part of samples){const other=transformed.parts.find(p=>p.name===part.name),v=part.vertices[3],geo=airport.unproject(v[0],v[2]),q=target.project(geo.longitude,geo.latitude);assert(Math.hypot(q.x-other.vertices[3][0],q.z-other.vertices[3][2])<.002);assert.equal(other.vertices[3][1]+target.elevationM,v[1]+airport.elevationM);
   const p=part.vertices.slice(3,6).reduce((a,p)=>({x:a.x+p[0]/3,z:a.z+p[2]/3}),{x:0,z:0}),g=airport.unproject(p.x,p.z),r=target.project(g.longitude,g.latitude),a=cityRay({...p,y:200},{...p,y:0},airport),b=cityRay({...r,y:200},{...r,y:0},target);assert(a&&b);assert(Math.abs(a.distance-b.distance)<.01,part.name+'/'+option.id);
  }
 }
});

// The three upland transects are geographically fixed controls, independent of
// the accepted scene's water mask. Mesh bins keep dense coverage checks cheap.
const transects=[[[113.865,22.238],[113.995,22.266]],[[113.900,22.228],[113.923,22.280]],[[113.939,22.243],[113.986,22.276]]];
// The v1 rectangular airport override wrongly erased this northern Lantau
// slope. This control is outside the old southern-only sampling transects.
transects.push([[113.9525,22.2885],[113.9615,22.2890]]);
for(const airport of [HONGKONG,HONGKONG_2010])test(`${airport.data.layoutId}: dense natural-land coverage and fixed collision heights in all runway frames`,async()=>{
 const manifest=JSON.parse(await readFile(new URL('../../public/'+airport.data.manifestPath,import.meta.url))),record=manifest.files.find(f=>f.kind==='terrain'),packed=gunzipSync(await readFile(new URL('../../public/'+record.path,import.meta.url))),decoded=decodeHongkongTerrain(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength),record),ps=decoded.positions,indices=decoded.index,bins=new Map(),size=500;
 assert(record.bytes+manifest.files.filter(f=>f.kind!=='terrain').reduce((n,f)=>n+f.bytes,0)<2*1024*1024);
 for(let i=0;i<indices.length;i+=3){const tri=[indices[i],indices[i+1],indices[i+2]].map(k=>({x:ps[k*3],y:ps[k*3+1],z:ps[k*3+2]}));const xs=tri.map(p=>p.x),zs=tri.map(p=>p.z);for(let x=Math.floor(Math.min(...xs)/size);x<=Math.floor(Math.max(...xs)/size);x++)for(let z=Math.floor(Math.min(...zs)/size);z<=Math.floor(Math.max(...zs)/size);z++){const key=x+':'+z;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(tri);}}
 let checked=0;
 for(const[a,b]of transects)for(let i=0;i<=100;i++){
  const lon=a[0]+(b[0]-a[0])*i/100,lat=a[1]+(b[1]-a[1])*i/100,p=airport.project(lon,lat),height=terrainHeight(p.x,p.z,airport);assert(!seaAt(airport,p.x,p.z),`${lon},${lat} independently known upland`);
  const triangles=bins.get(Math.floor(p.x/size)+':'+Math.floor(p.z/size))||[];let rendered=null;
  for(const[a,b,c]of triangles){const den=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z);if(Math.abs(den)<1e-8)continue;const u=((b.z-c.z)*(p.x-c.x)+(c.x-b.x)*(p.z-c.z))/den,v=((c.z-a.z)*(p.x-c.x)+(a.x-c.x)*(p.z-c.z))/den;if(u>=-1e-5&&v>=-1e-5&&u+v<=1+1e-5){rendered=u*a.y+v*b.y+(1-u-v)*c.y;break;}}
  assert(rendered!==null,`${lon},${lat}: missing face`);assert(Math.abs(rendered-height)<.08,`${lon},${lat}: contact/render difference ${rendered-height}`);
  for(const r of runwayOptions(airport.id)){const variant=airportOf(airportRunwayId(airport.id,r.id)),q=variant.project(lon,lat);assert(Math.abs(terrainHeight(q.x,q.z,variant)-height)<.01);assert(!seaAt(variant,q.x,q.z));}checked++;
 }
 assert.equal(checked,404);
 const peak=airport.project(113.9105477,22.2630842);assert(Math.abs(terrainHeight(peak.x,peak.z,airport)+airport.elevationM-751)<90,'Nei Lak Shan, independent Lands Department station 227 / CEDD 751m reference');
});

test('accepted coastal edges receive skirts while the terrain coverage boundary remains open',()=>{
 const decoded={positions:new Float32Array([0,10,0,0,10,10,10,10,0]),index:new Uint32Array([0,1,2])},m={config:{width:100,depth:100},coastSkirts:{version:1,bottomY:-.05}};
 const closed=withHongkongCoastSkirts(decoded,m);assert.equal(closed.coastSkirtTriangles,6);assert.equal(closed.index.length,21);assert(closed.positions.some(y=>Math.abs(y+.05)<1e-6));
 assert.equal(withHongkongCoastSkirts(decoded,{}),decoded);
 const edge={positions:new Float32Array([-50,10,-50,-50,10,50,50,10,-50]),index:new Uint32Array([0,1,2])};assert.equal(withHongkongCoastSkirts(edge,m).coastSkirtTriangles,2);
});

test('Landsat missing coverage in the southern sea never becomes black collidable land',()=>{
 // Offshore WGS84 controls south of the natural Soko islands, independently
 // outside their OSM outlines. Both source dates have missing RGB here.
 for(const airport of [HONGKONG,HONGKONG_2010])for(const r of runwayOptions(airport.id)){
  const variant=airportOf(airportRunwayId(airport.id,r.id));
  for(const[lon,lat]of [[113.97083357,22.07737202],[113.97,22.07],[113.98,22.07]]){
   const p=variant.project(lon,lat);assert(seaAt(variant,p.x,p.z),`${variant.id}: ${lon},${lat}`);
   assert(Math.abs(surfaceHeight(p.x,p.z,variant)+variant.elevationM)<1e-6);
  }
 }
});

test('the reported T1-to-Lantau low-angle view is covered by accepted land and coastal cliff faces',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../../public/'+HONGKONG.data.manifestPath,import.meta.url))),record=manifest.files.find(f=>f.kind==='terrain'),packed=gunzipSync(await readFile(new URL('../../public/'+record.path,import.meta.url))),decoded=withHongkongCoastSkirts(decodeHongkongTerrain(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength),record),record),g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.BufferAttribute(decoded.positions,3));g.setIndex(new THREE.BufferAttribute(decoded.index,1));const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial());mesh.updateMatrixWorld();
 const camera=new THREE.PerspectiveCamera(42,1265/729.6,.5,90000);camera.position.set(-2108.3970460548608,541.7704,-3194.61201168811);camera.lookAt(-752.2552927628147,7.7704,-3703.8763269795236);camera.updateMatrixWorld();
 try{for(const[x,y]of [[550,150],[550,200],[450,170]]){const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(x/1265*2-1,1-(y-71)/729.6*2),camera);assert(ray.intersectObject(mesh).length,`${x},${y}: reported sky hole`);}}finally{g.dispose();mesh.material.dispose();}
});

import revisions from '../src/airports/data/hongkong-bridge-revisions.json' with {type:'json'};
import {convexEntry} from '../src/airports/convex-obstacle.js';

test('Modern v3 retains the v2 bridge inventory used for replays',()=>{
 const features=a=>new Map(a.data.osm.features.map(f=>[f.id,f]));
 const current=features(HONGKONG),legacy=features(HONGKONG_V2);
 for(const id of Object.keys(revisions[HONGKONG_V2.data.layoutId])){
  assert(legacy.has(id),id);
  assert.deepEqual(current.get(id),legacy.get(id),id);
 }
});

function inside(building,x,y,z){
 const p={x,y,z};
 return building.obstacles.some(o=>convexEntry(p,p,o.planes)!==null);
}

for(const airport of [HONGKONG,HONGKONG_2010])test(airport.data.layoutId+' fixed bridges have one shell, a connected portal and grounded posts',()=>{
 const entries=revisions[airport===HONGKONG?HONGKONG_V2.data.layoutId:airport.data.layoutId],buildings=new Map(hongkongBuildings(airport).map(o=>[o.id,o]));
 const bridges=airport.data.osm.features.filter(f=>f.architecture?.profile==='airbridge');
 assert.equal(bridges.length,airport===HONGKONG?133:11);
 assert.equal(bridges.filter(f=>buildings.has(f.id)).length,airport===HONGKONG?77:11);
 for(const f of bridges){
  const spec=entries[f.id],bridge=buildings.get(f.id);
  if(spec.kind==='path'){
   assert(!bridge&&buildings.has(spec.area),f.id);
   continue;
  }
  const terminal=buildings.get(spec.building),portal=bridge.obstacles.find(o=>o.id.endsWith('/portal'));
  const y=portal.baseY+1;
  assert(portal.part.vertices.some(([x,,z])=>inside(terminal,x,y,z)),f.id+' entrance');
  assert(bridge.obstacles.some(o=>o.id.includes('/windows/')),f.id);
  const posts=bridge.obstacles.filter(o=>o.id.includes('/post/'));
  assert.equal(posts.length,spec.posts.length);
  for(const post of posts){
   assert(Math.abs(post.baseY-terrainHeight(post.cx,post.cz,airport.id))<.05,post.id);
   assert(inside(bridge,post.cx,post.topY+.46,post.cz),post.id+' under deck');
   if(airport===HONGKONG_2010)assert(!inside(buildings.get('terminal-1-main'),post.cx,y,post.cz),post.id);
  }
  if(spec.kind==='area'){
   const area=ps=>Math.abs(ps.reduce((sum,a,i)=>{const b=ps[(i+1)%ps.length];return sum+a.x*b.z-a.z*b.x;},0))/2;
   const deck=bridge.parts.filter(p=>p.name.includes('/deck/'));
   const total=deck.reduce((sum,p)=>sum+area(p.vertices.slice(0,3).map(([x,,z])=>({x,z}))),0);
   assert(Math.abs(total-area(bridge.points))<.01,f.id+' plan area');
  }
 }
 for(const f of airport.data.osm.features.filter(f=>f.partOf)){
  assert.equal(entries[f.id].building,f.partOf);
  assert(!buildings.has(f.id)&&buildings.has(f.partOf));
 }
});

for(const airport of [HONGKONG,airportOf(airportRunwayId(HONGKONG.id,'25C'))])test(airport.id+' Sky Bridge spans B7 with open Code F envelope and solid end supports',()=>{
 const buildings=hongkongBuildings(airport),get=id=>buildings.find(o=>o.id===id);
 const sky=get('way/765431137'),spec=revisions[HONGKONG_V2.data.layoutId][sky.id];
 const [south,north]=spec.piers.map(p=>airport.project(...p));
 const length=Math.hypot(north.x-south.x,north.z-south.z);
 assert(Math.abs(length-200)<1);
 const deck=sky.obstacles.find(o=>o.id.includes('/deck/'));
 for(const [i,id] of spec.buildings.entries()){
  const tower=sky.obstacles.find(o=>o.id.endsWith('/tower/'+i));
  const entrance=tower.part.vertices.slice(0,4);
  assert(entrance.some(([x,,z])=>inside(get(id),x,tower.baseY+6,z)),id);
  assert(entrance.some(([x,,z])=>sky.obstacles.some(o=>o.id.includes('/deck/')&&inside({obstacles:[o]},x,deck.baseY+.2,z))),id+' link');
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(sky.parts.flatMap(p=>p.triangles.flatMap(i=>p.vertices[i])),3));
 const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 function compare(from,to){
  const origin=new THREE.Vector3(from.x,from.y,from.z),dir=new THREE.Vector3(to.x,to.y,to.z).sub(origin);
  const rendered=new THREE.Raycaster(origin,dir.clone().normalize(),0,dir.length()).intersectObject(mesh)[0];
  const physical=cityRay(from,to,airport);
  assert(rendered&&physical?.obstacle.parentId===sky.id);
  assert(Math.abs(rendered.distance-physical.distance)<.01);
  return physical;
 }
 const pier=sky.obstacles.find(o=>o.id.endsWith('/pier/1'));
 assert(Math.abs(pier.baseY-terrainHeight(pier.cx,pier.cz,airport.id))<.05);
 const end={x:pier.cx,y:pier.baseY+4,z:pier.cz,pitch:0,yaw:0,roll:0,airportId:airport.id,aircraft:{model:'a320'}};
 const start={...end,x:end.x+20};
 assert.equal(compare(start,end).obstacle.id,pier.id);
 assert(sweptCityContact(start,end).obstacleId.startsWith(sky.id));
 const b7=airport.data.osm.features.find(f=>f.id===spec.taxiway).geometry.map(p=>airport.project(...p));
 const side=p=>(p.x-south.x)*(north.z-south.z)-(p.z-south.z)*(north.x-south.x);
 const i=b7.findIndex((p,i)=>i&&side(p)*side(b7[i-1])<=0),a=b7[i-1],b=b7[i];
 const t=side(a)/(side(a)-side(b)),x=a.x+t*(b.x-a.x),z=a.z+t*(b.z-a.z),y=terrainHeight(x,z,airport.id);
 assert(Math.abs(compare({x,y,z},{x,y:y+40,z}).distance-28)<.05);
 // Sweep a conservative 80 m wide, 25 m high box on the paved crossing.
 const heading=Math.atan2(b.z-a.z,b.x-a.x),c=Math.cos(heading),s=Math.sin(heading);
 for(let offset=-40;offset<=40;offset++){
  const point=d=>({x:x+c*d-s*offset,z:z+s*d+c*offset,y:y+12.5});
  assert.equal(cityRay(point(-48),point(48),airport,{vertical:12.5}),null);
 }
 geometry.dispose();mesh.material.dispose();
});

test('continuous curtain walls close the bridge bays, including historic 25R',()=>{
 for(const airport of [HONGKONG,HONGKONG_2010,airportOf(airportRunwayId(HONGKONG_2010.id,'25R'))]){
  const buildings=hongkongBuildings(airport);
  for(const terminal of buildings.filter(b=>b.parts?.some(p=>p.name.includes('/roof/')))){
   const walls=terminal.obstacles.filter(o=>o.id.includes('/facade/'));
   for(let i=1;i<terminal.points.length;i++){
    const a=terminal.points[i-1],b=terminal.points[i];
    if(Math.hypot(b.x-a.x,b.z-a.z)<.01)continue;
    const wall=walls.find(o=>o.id===terminal.id+'/facade/0/'+(i-1));
    assert(wall&&wall.part.triangles.length===36,terminal.id+' edge '+i);
    assert(inside({obstacles:[wall]},(a.x+b.x)/2,terminal.baseY+6,(a.z+b.z)/2));
   }
  }
  if(airport!==HONGKONG){
   const post=buildings.find(o=>o.id==='bridge/t1-n24-2010').obstacles.find(o=>o.id.includes('/post/'));
   assert.equal(cityRay({x:post.cx,y:post.baseY+2,z:post.cz-2},{x:post.cx,y:post.baseY+2,z:post.cz},airport)?.obstacle.id,post.id);
  }
 }
});

test('representative satellite apron A320 envelopes clear retracted ends on both sides',()=>{
 // Estimated stand approaches, not published stop marks. Cover the whole
 // 38 x 36 m rectangle up to the fin instead of just the wheel points.
 for(const airport of [HONGKONG,HONGKONG_2010]){
  for(const [anchor,target] of [
   [[113.9293845,22.3169914],[113.9297313,22.3171078]],
   [[113.9310242,22.3176565],[113.9306956,22.3175462]]
  ]){
   const p=airport.project(...anchor),q=airport.project(...target);
   const angle=Math.atan2(q.z-p.z,q.x-p.x),c=Math.cos(angle),s=Math.sin(angle);
   const at=(d,w)=>({x:p.x+d*c-w*s,y:terrainHeight(p.x,p.z,airport.id)+6,z:p.z+d*s+w*c});
   const pose={...at(9,0),pitch:0,roll:0,yaw:angle+Math.PI/2,airportId:airport.id,aircraft:{model:'a320'}};
   assert.equal(sweptCityContact(pose,pose),null);
   for(let w=-18;w<=18;w++)assert.equal(cityRay(at(-10,w),at(28,w),airport,{vertical:6}),null);
  }
 }
});

test('HKLR spans, piers, portals and port roofs share solid geometry across frames',()=>{
 const buildings=hongkongBuildings(HONGKONG);
 const road=buildings.find(b=>b.id==='hzmb/way/572611768');
 assert(road.parts.filter(p=>p.name.includes('/pier/')).length>100);
 const pier=road.obstacles.find(o=>o.id.endsWith('/pier/38'));
 const deck=road.obstacles.find(o=>o.id.endsWith('/1/deck'));
 const portal=buildings.find(b=>b.id==='hzmb/way/293134835');
 assert(!portal.parts.some(p=>p.name.includes('/deck')));
 const roof=buildings.find(b=>b.id==='way/536254041');
 const roofHeights=roof.obstacles.filter(o=>o.id.includes('/roof/')).map(o=>o.topY);
 assert(Math.max(...roofHeights)-Math.min(...roofHeights)>4);
 const frame=airportOf('hongkong@25R');
 for(const o of [deck,pier,portal.obstacles.find(o=>o.id.endsWith('/south/lintel')),
                 buildings.find(b=>b.id==='way/555092071').obstacles[0],roof.obstacles[0]]){
  const p=o.part.vertices.reduce((q,[x,y,z],i,v)=>({x:q.x+x/v.length,y:q.y+y/v.length,z:q.z+z/v.length}),{x:0,y:0,z:0});
  const geo=HONGKONG.unproject(p.x,p.z);
  for(const ap of [HONGKONG,frame]){
   const from={...ap.project(geo.longitude,geo.latitude),y:p.y+HONGKONG.elevationM-ap.elevationM,airportId:ap.id,yaw:0,roll:0,pitch:0,aircraft:{model:'a320'}};
   const to={...from,y:from.y+.01};
   assert.equal(cityRay(from,to,ap)?.obstacle.id,o.id);
   assert(sweptCityContact({...from,y:from.y+20},to));
  }
 }
 const a=road.points[0],b=road.points[1],d=Math.hypot(b.x-a.x,b.z-a.z);
 const under=s=>({x:a.x+s*(b.x-a.x)/d,z:a.z+s*(b.z-a.z)/d,y:5-HONGKONG.elevationM});
 assert.equal(cityRay(under(50),under(95),HONGKONG),null);
 assert.equal(cityRay(under(20),under(50),HONGKONG)?.obstacle.id,pier.id);
 assert.equal(cityRay(under(10),{...under(10),y:40},HONGKONG)?.obstacle.id,deck.id);
});

test('HKLR grading respects seawater, historical reclamation and modern v2 replay',()=>{
 const pinned={...layoutIdentity(airportOf('hongkong-legacy-v2@25R')),runwayFrame:'hongkong@25R'};
 const prior=migrateHongkongFrame({airportId:'hongkong@25R',airportLayout:pinned});
 assert.equal(prior.airportId,'hongkong-legacy-v2@25R');
 for(const ap of [airportOf(prior),HONGKONG_2010])assert(!hongkongBuildings(ap).some(o=>o.id.startsWith('hzmb/')));
 for(const [lon,lat,h] of [[113.951,22.318,6],[113.955,22.317,6],[113.843,22.2825,5],[113.833,22.2825,0]]){
  for(const ap of [HONGKONG,HONGKONG_2010]){
   const {x,z}=ap.project(lon,lat),expected=ap===HONGKONG?h:0;
   assert.equal(seaAt(ap,x,z),!expected);
   assert(Math.abs(surfaceHeight(x,z,ap)+ap.elevationM-expected)<.02);
   if(!expected)assert.equal(cityRay({x,z,y:80},{x,z,y:-10},ap),null);
  }
 }
});

test('HKLR deck centres clear the clipped terrain through both approaches and all portal joints',async()=>{
 const ap=HONGKONG,manifest=JSON.parse(await readFile(new URL('../../public/'+ap.data.manifestPath,import.meta.url)));
 const record=manifest.files.find(f=>f.kind==='terrain'),packed=gunzipSync(await readFile(new URL('../../public/'+record.path,import.meta.url)));
 const decoded=decodeHongkongTerrain(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength),record);
 const mesh=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 mesh.geometry.setAttribute('position',new THREE.BufferAttribute(decoded.positions,3));mesh.geometry.setIndex(new THREE.BufferAttribute(decoded.index,1));
 try{
  for(const p of [[113.888,22.2848],[113.8905,22.2864],[113.93243,22.29266],[113.942,22.312],[113.951,22.318],[113.843,22.2825]]){
   const {x,z}=ap.project(...p),ray=new THREE.Raycaster(new THREE.Vector3(x,150,z),new THREE.Vector3(0,-1,0));
   const hit=ray.intersectObject(mesh)[0];
   assert.equal(!!hit,!seaAt(ap,x,z));
   if(hit)assert(Math.abs(hit.point.y-surfaceHeight(x,z,ap))<.03);
   if(p[0]<113.90&&p[0]>113.88)assert(!hit,'Open water beneath viaduct');
  }
 }finally{mesh.geometry.dispose();mesh.material.dispose();}
 for(const road of hongkongBuildings(ap).filter(o=>o.id.startsWith('hzmb/'))){
  for(const part of road.parts.filter(p=>p.name.endsWith('/deck'))){
   const [a,b,c,d]=part.vertices.slice(4);
   for(const t of [0,.5,1]){
    const [x,y,z]=a.map((v,i)=>((v+b[i])*(1-t)+(c[i]+d[i])*t)/2);
    assert(y>surfaceHeight(x,z,ap),part.name);
   }
  }
 }
});

test('near/far mesh swaps preserve roof rays, slope foundations and gaps between cargo halls',async()=>{
 const {neighborhoodBlocks}=await import('../src/airports/hongkong-blocks.js');
 for(const a of [HONGKONG,HONGKONG_2010]){
  const rows=hongkongBuildings(a).filter(b=>b.district),root=new THREE.Group();
  const layer=neighborhoodBlocks(rows,root,()=>{});
  for(const name of ['Fu Tung Plaza','One Citygate','Seaview Crescent','AAT T1']){
   const o=rows.find(b=>b.name.startsWith(name)||name==='AAT T1'&&b.id==='way/59048556');
   assert(o,name);
   const p=new THREE.Vector3(o.cx,o.topY+250,o.cz),end={...p,y:o.baseY-1};
   const physical=cityRay(p,end,a);assert(physical,name);
   const flight=createFlight('landing',{airportId:a.id,runwayId:a.runway.id});
   const sweep=()=>sweptCityContact({...flight,x:p.x,y:p.y,z:p.z},{...flight,...end});
   const before=sweep();assert(before&&before.fraction>0&&before.fraction<1,name);
   for(const x of [50000,o.cx,50000]){
    layer.update({x,z:o.cz});await layer.settled();root.updateMatrixWorld(true);
    const count=layer.stats().nearCells;
    assert(x===50000?count===0:count>0&&count<=6);
    const hit=new THREE.Raycaster(p,new THREE.Vector3(0,-1,0)).intersectObjects(root.children.filter(c=>c.visible))[0];
    assert(hit&&Math.abs(hit.distance-physical.distance)<.05,name);
    assert.equal(cityRay(p,end,a).obstacle,physical.obstacle);
    assert.deepEqual(sweep(),before);
   }
  }
  const p=a.project(113.92198,22.29695);
  assert.equal(cityRay({...p,y:70},{...p,y:1},a),null);
  layer.dispose();assert.equal(root.children.length,0);
 }
});

test('modern regional tiles preserve contact ownership, courtyards and channel clearance through eviction',async()=>{
 const {loadRegion}=await import('../src/airports/hongkong-region.js');
 const {createHash}=await import('node:crypto');
 const manifest=(await import('../src/airports/data/hongkong-region.json',{with:{type:'json'}})).default;
 const read=async r=>{
  const data=await readFile(new URL('../../public/'+r.path,import.meta.url));
  assert.equal(createHash('sha256').update(data).digest('hex'),r.sha256);
  return new Blob([data]);
 };
 const core=JSON.parse(gunzipSync(Buffer.from(await (await read(manifest.core)).arrayBuffer())));
 assert.equal(core.buildings.length,new Set(core.buildings.map(b=>b[0])).size);
 const old=new Set([...HONGKONG.data.link.roads,...hongkongBuildings(HONGKONG)].map(b=>b.id));
 for(const [id] of [...core.bridges,...core.buildings])assert(!old.has(id.split('/').slice(0,2).join('/')));
 await Promise.all(manifest.cells.map(read));
 await assert.rejects(loadRegion(HONGKONG_2010,read,()=>true,()=>{}),/frame/);
 const r=await loadRegion(HONGKONG,read,()=>true,()=>{});
 try{
  assert(r.blocks.length>550);
  const block=r.blocks.find(o=>Math.floor(o.minX/1500)!==Math.floor(o.maxX/1500)||Math.floor(o.minZ/1500)!==Math.floor(o.maxZ/1500));
  const ray=()=>cityRay({x:block.cx,z:block.cz,y:block.topY+1},{x:block.cx,z:block.cz,y:block.baseY},HONGKONG.id);
  assert(!ray());r.contacts.activate();
  assert.equal(ray()?.obstacle.id,block.id);
  for(const coords of [[113.949,22.316],[113.877,22.288],[113.945,22.288]]){
   r.update(HONGKONG.project(...coords));await r.settled();
   const stats=r.stats();
   assert(stats.resident<=10&&stats.resident>0);
   assert.equal(stats.resident,stats.wanted);
   assert.equal(stats.errors,0);
   assert.equal(ray()?.top,block.topY);
  }
  const p=HONGKONG.project(113.885,22.283);
  assert(seaAt(HONGKONG,p.x,p.z));
  assert.equal(surfaceHeight(p.x,p.z,HONGKONG.id),-HONGKONG.elevationM);
  const deck=hongkongBuildings(HONGKONG).find(b=>b.id==='hzmb/way/572611768').obstacles.find(o=>o.id.endsWith('/1/deck'));
  const {cx:x,cz:z,baseY:y}=deck;
  assert(!cityRay({x,y:y-2,z},{x,y:y-1,z},HONGKONG.id));
  assert(cityRay({x,y:y-1,z},{x,y:deck.topY+1,z},HONGKONG.id));
  r.contacts.deactivate();assert(!ray());
 }finally{r.dispose();}
});

test('approach blocks cancel superseded reads without replacing the accepted contact index',async()=>{
 const {loadRegion}=await import('../src/airports/hongkong-region.js');
 const airport=airportOf('hongkong@25L');
 let live=0,peak=0,aborted=0,hold=true;
 const read=async(record,id,signal)=>{
  if(signal){
   peak=Math.max(peak,++live);
   try{
    if(hold)await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{
     aborted++;reject(signal.reason);
    },{once:true}));
   }finally{live--;}
  }
  return new Blob([await readFile(new URL('../../public/'+record.path,import.meta.url))]);
 };
 const region=await loadRegion(airport,read,()=>true,()=>{});
 try{
  region.contacts.activate();
  region.update(airport.project(113.95,22.316));
  await Promise.resolve();
  hold=false;
  region.update(airport.project(113.878,22.282));
  await region.settled();
  assert.equal(peak,3);assert.equal(aborted,3);
  assert.equal(region.stats().errors,0);
  assert.equal(region.stats().wanted,region.stats().resident);
  assert(region.blocks.some(b=>b.holes.length));
  // A straight final in the reciprocal runway frame must remain clear.
  assert(!cityRay({x:0,y:330,z:6000},{x:0,y:16,z:0},airport.id,{horizontal:18,vertical:3}));
 }finally{region.dispose();}
});
test('modern apron paint stays registered across runway frames and out of retained layouts',()=>{
 function markings(airport){
  const result=[];
  apronPaint(airportOf(airport.terrainFrameId||airport.id),airport,(style,width,points)=>{
   result.push({style,width,points});
  });
  return result;
 }
 for(const old of [HONGKONG_V2,HONGKONG_LEGACY,HONGKONG_2010,HONGKONG_2010_LEGACY]){
  assert.deepEqual(markings(old),[],old.data.layoutId);
 }
 const reference=markings(HONGKONG);
 assert.deepEqual(new Set(reference.map(m=>m.style)),new Set(['joint','white','yellow']));
 assert.equal(reference.filter(m=>m.style==='white'&&m.points.length===4).length,3);
 for(const {id} of runwayOptions(HONGKONG.id)){
  const target=airportOf(airportRunwayId(HONGKONG.id,id)),marks=markings(target);
  assert.equal(marks.length,reference.length,id);
  for(const [i,{style,width,points}] of marks.entries()){
   const expected=reference[i];
   assert.equal(style,expected.style);
   assert.equal(width,expected.width);
   assert.equal(points.length,expected.points.length);
   for(const [j,{x,z}] of points.entries()){
    const geo=target.unproject(x,z),p=HONGKONG.project(geo.longitude,geo.latitude);
    const q=expected.points[j];
    assert(Math.hypot(p.x-q.x,p.z-q.z)<.002,id+' '+style+' '+i+'/'+j);
   }
  }
 }
});

test('modern service courts share solid geometry, ground and contact across detail levels',()=>{
 const ids=['way/772085062','way/155502514'];
 for(const airport of [HONGKONG_V2,HONGKONG_2010]){
  assert(!hongkongBuildings(airport).some(b=>b.parts?.some(p=>p.name.includes('/service/'))));
 }
 for(const airport of [HONGKONG,airportOf(airportRunwayId(HONGKONG.id,'25C'))]){
  const buildings=hongkongBuildings(airport);
  for(const [gate,id] of [['24',ids[0]],['61',ids[0]],['18',ids[1]]]){
   const terminal=buildings.find(o=>o.id===id);
   const item=name=>terminal.obstacles.find(o=>o.id===id+'/service/'+gate+'/'+name);
   const power=item('power'),post=item('post/1'),roof=item('canopy');
   assert(Math.abs(post.baseY-terrainHeight(post.cx,post.cz,airport.id))<.02);
   assert.equal(post.topY,roof.baseY);
   for(const obj of [power,roof,item('rib/0')]){
    assert.equal(obj.part.detail,obj!==power&&obj!==roof);
    const corner=obj.part.vertices[0],scale=obj===roof?.1:0;
    const start={x:obj.cx+scale*(corner[0]-obj.cx),y:obj.topY+.035,z:obj.cz+scale*(corner[2]-obj.cz)};
    const hit=cityRay(start,{...start,y:obj.topY-.1},airport);
    // A canopy rib occupies the centre of the canopy, so probe off-centre.
    assert.equal(hit?.obstacle.id,obj.id);
   }
   // Aim the 15 m forward probe at the unit from the open apron.
   // Dropping the CG on it would put a wing through the terminal first.
   const [a,b]=power.part.vertices,w=Math.hypot(b[2]-a[2],b[0]-a[0]);
   const dx=-(b[2]-a[2])/w,dz=(b[0]-a[0])/w;
   const pose=d=>({x:power.cx+dx*d,y:power.topY+.9,z:power.cz+dz*d,
    airportId:airport.id,aircraft:{model:'a320'},pitch:0,roll:0,yaw:Math.atan2(-dx,dz)});
   assert.equal(sweptCityContact(pose(22),pose(18)),null);
   assert.equal(sweptCityContact(pose(18),pose(15))?.obstacleId,power.id);
  }
 }
});

test('flush skylights preserve the area and orientation of each source roof facet',()=>{
 for(const b of hongkongBuildings(HONGKONG).filter(b=>['way/772085062','way/155502514'].includes(b.id))){
  let lights=0;
  for(const p of b.parts.filter(p=>p.name.includes('/roof/'))){
   const area=([i,j,k])=>{
    const [a,b,c]=[i,j,k].map(n=>p.vertices[n]);
    return (b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]);
   };
   let sum=0;
   assert.equal(p.renderTriangles.length,3*p.renderTriangleMaterials.length);
   for(let i=0;i<p.renderTriangles.length;i+=3){
    const a=area(p.renderTriangles.slice(i,i+3));
    assert(a<=1e-8,p.name);sum+=a;
    if(p.renderTriangleMaterials[i/3]==='skylight')lights++;
   }
   assert(Math.abs(sum-area(p.triangles.slice(3,6)))<1e-6,p.name);
  }
  assert(lights>0);
 }
});

test('modern apron clearance through B7 and the turn towards the satellite',()=>{
 const airport=HONGKONG;
 const pose=(x,z,yaw)=>({x,y:terrainHeight(x,z,airport.id)+2.8,z,yaw,
  airportId:airport.id,pitch:0,roll:0,aircraft:{model:'a320'}});
 // Sweep both directions below the bridge, then turn on the apron side.
 // These are test envelopes in the 07R frame, not new ground routes.
 let previous=pose(-948,-3870,Math.PI);
 const step=next=>{
  assert.equal(sweptCityContact(previous,next),null);
  assert.equal(sweptCityContact(next,previous),null);
  previous=next;
 };
 step(pose(-948,-3760,Math.PI));
 for(let i=1;i<=36;i++){
  const t=i*Math.PI/72;
  step(pose(-988+40*Math.cos(t),-3760+40*Math.sin(t),Math.PI+t));
 }
 step(pose(-1011,-3720,Math.PI*1.5));
});

test('service unit contact and visible top agree in resident and detailed meshes',()=>{
 const terminal=hongkongBuildings(HONGKONG).find(o=>o.id==='way/155502514');
 const parts=terminal.parts.filter(p=>p.name.includes('/service/18/'));
 const unit=terminal.obstacles.find(o=>o.id.endsWith('/service/18/power'));
 const origin=new THREE.Vector3(unit.cx,unit.topY+2,unit.cz);
 const end={x:unit.cx,y:unit.baseY,z:unit.cz};
 const physical=cityRay(origin,end,HONGKONG);
 for(const detail of [false,true,false]){
  const g=new THREE.BufferGeometry();
  const coords=parts.filter(p=>detail||!p.detail).flatMap(p=>p.triangles.flatMap(i=>p.vertices[i]));
  g.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
  const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial());
  const hit=new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0)).intersectObject(mesh)[0];
  assert(Math.abs(hit.distance-physical.distance)<.01);
  assert.equal(cityRay(origin,end,HONGKONG).obstacle,unit);
  mesh.material.dispose();g.dispose();
 }
});
