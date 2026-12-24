import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {airportOf} from '../src/airports/registry.js';
import {surfaceHeight} from '../src/terrain/heightfield.js';
import {createRegionalFlow} from '../src/airports/regional-traffic-flow.js';
import {loadRegionalManifest,prepareRegionalRoute,regionalSurfaceGraph,selectRegionalTiles,regionalTileId} from '../src/airports/regional-traffic-data.js';
import {loadRegionalTraffic} from '../src/airports/regional-traffic-world.js';
import {createVehicleRenderer} from '../src/airports/road-vehicles.js';
const airport=airportOf('lax'),manifest={schema:1,airportId:'lax',identity:'a'.repeat(64),bounds:[-30000,-30000,30000,30000],tileSize:4000,innerRadiusM:6000,center:[airport.viewCenter.x,airport.viewCenter.z],frame:{threshold:Object.values(airport.unproject(0,0)),heading:airport.runway.heading},drivingSide:'right',bridgeDeckReference:'terrain',tiles:[]};
function route(id='way/123',kind='primary',z=500){return{id,kind,oneway:0,forward:1,backward:1,width:7,speed:15,bridge:false,tunnel:false,points:[11000,14000,17000].map(x=>{const p=airport.unproject(x,z);return[p.longitude,p.latitude,0];})};}
function prepared(r=route(),m=manifest){return prepareRegionalRoute(r,airport,m,()=>0);}
function cache(){const map=new Map();return{map,get:async(n,k)=>map.get(n+'|'+k)??null,getArrays:async(n,k)=>map.get(n+'|'+k)??null,put:async(n,k,v)=>{map.set(n+'|'+k,v);return true;},putArrays:async(n,k,v)=>{map.set(n+'|'+k,v);return true;},remove:async(n,k)=>map.delete(n+'|'+k)};}
async function fixture(fn){
 const tile={schema:1,airportId:'lax',id:'3:0',bounds:[12000,0,16000,4000],routes:[route()],pieces:[[0,1000,5000]]},raw=Buffer.from(JSON.stringify(tile)),packed=gzipSync(raw),record={id:tile.id,bounds:tile.bounds,path:'assets/cities/lax/traffic-region-v1/3_0-fixture.json.gz',bytes:packed.length,decodedBytes:raw.length,sha256:createHash('sha256').update(packed).digest('hex'),decodedSha256:createHash('sha256').update(raw).digest('hex'),routes:1,pieces:1},m={...manifest,tiles:[record]},original=globalThis.fetch,calls=[];
 globalThis.fetch=async url=>{calls.push(url);return String(url).includes('.json.gz')?new Response(packed):Response.json(m);};
 try{return await fn({calls,tile,manifest:m,packed});}finally{globalThis.fetch=original;}
}

test('tile selection follows the plane across the city independently of camera and retains a bounded prefetch footprint',()=>{
 const tiles=[];for(let x=-8;x<8;x++)for(let z=-8;z<8;z++)tiles.push({id:x+':'+z,bounds:[x*4000,z*4000,(x+1)*4000,(z+1)*4000]});
 const near=selectRegionalTiles({...manifest,tiles},{x:0,z:0}),away=selectRegionalTiles({...manifest,tiles},{x:18000,z:500},{x:100,z:0});assert(near.length<=28&&away.length<=28);assert(away.some(t=>t.id===regionalTileId(18000,500)));assert(!away.some(t=>t.id==='0:0'));assert(away.some(t=>t.bounds[0]>18000));assert(!near.some(t=>t.id==='5:0'));
});
test('regional cars beyond the old airport radius preserve their identities and trajectories through tile eviction and revisits',()=>{
 let time=0;const flow=createRegionalFlow({clock:()=>time,manifest}),r=prepared();flow.add(r);flow.update({x:13000,z:500},true);assert(flow.vehicles.length>10);const v=flow.vehicles[3],id=v.id,shape=[v.type,v.color],before=flow.pose(v);
 assert(Math.hypot(before.x-manifest.center[0],before.z-manifest.center[1])>6000);flow.update({x:-15000,z:0},true);assert.equal(flow.vehicles.length,0);time=7;flow.update({x:13000,z:500},true);assert(flow.vehicles.includes(v));const progressed=flow.pose(v);assert(Math.hypot(progressed.x-before.x,progressed.z-before.z)>10);
 const frozen=flow.pose(v);flow.update({x:13000,z:500},true);assert.deepEqual(flow.pose(v),frozen);flow.remove(r.id);flow.add(prepared());flow.update({x:13000,z:500},true);const recovered=flow.vehicles.find(c=>c.id===id);assert(recovered);assert.deepEqual([recovered.type,recovered.color],shape);assert.deepEqual(flow.pose(recovered),progressed);
});
test('minor roads thin at distance while arterials remain populated and fleet selection stays bounded',()=>{
 let time=11;const flow=createRegionalFlow({clock:()=>time,manifest,maxVehicles:60});for(let i=0;i<20;i++)flow.add(prepared(route('way/'+(1000+i),i%2?'residential':'primary',500+i*80)));flow.update({x:13000,z:500},true);assert.equal(flow.vehicles.length,60);
 for(const v of flow.vehicles){const p=flow.pose(v);assert(p.fade>=0&&p.fade<=1);assert(Math.hypot(p.x-13000,p.z-500)<(v.major?6500:2500));}
});
test('lane handedness and clipped road intervals remain registered across neighboring tiles',()=>{
 const r=prepared(route()),l=prepared(route(),{...manifest,drivingSide:'left'});assert(r.lanes[0].positions[2]>500);assert(l.lanes[0].positions[2]<500);
 const tile={id:'3:0',routes:[route()],pieces:[[0,1000,5000]]},graph=regionalSurfaceGraph(tile,new Map([[r.id,r]]),airport,manifest),p=graph.roads[0].path.positions;assert(Math.abs(p[0]-12000)<.02);assert(Math.abs(p.at(-3)-16000)<.02);assert(graph.source.ground.length>0);
});
test('a retained instanced vehicle pool accepts a changing local fleet without rebuilding shared models',()=>{
 let time=0;const flow=createRegionalFlow({clock:()=>time,manifest,maxVehicles:80}),root=new THREE.Group(),camera=new THREE.PerspectiveCamera(50,1.5,1,10000);camera.position.set(13000,500,1200);camera.lookAt(13000,0,500);const renderer=createVehicleRenderer(root,flow,{capacity:80,maxDistance:8500}),identities=root.children.map(m=>m.geometry);flow.add(prepared());flow.update({x:13000,z:500},true);renderer.update(camera);assert(renderer.stats().visible>0);assert(renderer.stats().drawCalls<=10);flow.update({x:-10000,z:0},true);renderer.update(camera);assert.equal(renderer.stats().visible,0);flow.update({x:13000,z:500},true);renderer.update(camera);assert(renderer.stats().visible>0);root.children.forEach((m,i)=>assert.equal(m.geometry,identities[i]));renderer.dispose();assert.equal(root.children.length,0);
});
test('regional geometry caches survive reload, storage denial and cancellation without installing partial scenery',async()=>fixture(async({calls})=>{
 const stored=cache(),root=new THREE.Group(),camera=new THREE.PerspectiveCamera(45,1.5,1,60000);camera.position.set(13000,500,500);camera.lookAt(13000,0,100);let time=0;const options={root,airport,camera,cache:stored,clock:()=>time};let world=await loadRegionalTraffic(options);assert(world.stats().loadedTiles===1);assert(world.stats().vehicles>0);assert(world.stats().surfaceTriangles>0);assert.equal(world.stats().cacheHits,0);const pose=world.flow.pose(world.flow.vehicles[0]);assert([...world.index.candidates({x:pose.x-10,y:pose.y+.8,z:pose.z},{x:pose.x+10,y:pose.y+.8,z:pose.z},20,20)].some(o=>o.kind==='vehicle'));world.dispose();assert.equal(root.children.length,0);const sourceCalls=calls.filter(u=>u.includes('.json.gz')).length;
 world=await loadRegionalTraffic(options);assert.equal(world.stats().cacheHits,1);assert.equal(calls.filter(u=>u.includes('.json.gz')).length,sourceCalls);world.dispose();
 const denied={get:async()=>null,getArrays:async()=>null,put:async()=>false,putArrays:async()=>false,remove:async()=>false};world=await loadRegionalTraffic({...options,cache:denied});assert(world.stats().vehicles>0);world.dispose();
 await assert.rejects(loadRegionalTraffic({...options,isCurrent:()=>false}),{name:'AbortError'});assert.equal(root.children.length,0);
}));

test('cancelled asynchronous regional downloads cannot publish late models',async()=>fixture(async({packed})=>{
 const original=globalThis.fetch;let complete;globalThis.fetch=url=>String(url).includes('.json.gz')?new Promise(resolve=>{complete=resolve;}):original(url);
 const root=new THREE.Group(),camera=new THREE.PerspectiveCamera();camera.position.set(13000,500,500);let current=true;
 try{const task=loadRegionalTraffic({root,airport,camera,cache:cache(),clock:()=>0,isCurrent:()=>current});while(!complete)await new Promise(r=>setTimeout(r,1));current=false;await assert.rejects(task,{name:'AbortError'});assert.equal(root.children.length,0);complete(new Response(packed));await new Promise(r=>setTimeout(r,40));assert.equal(root.children.length,0);}finally{globalThis.fetch=original;}
}));
test('streaming upgrades a nearby district without removing its existing cars, and uses plane position instead of the camera',async()=>{
 const road=route(),minor=route('way/987','residential',900),tiles=[{schema:1,airportId:'lax',id:'2:0',bounds:[8000,0,12000,4000],routes:[road,minor],pieces:[[0,0,1000],[1,0,1000]]},{schema:1,airportId:'lax',id:'3:0',bounds:[12000,0,16000,4000],routes:[road,minor],pieces:[[0,1000,5000],[1,1000,5000]]}],blobs=new Map(),records=tiles.map(t=>{const raw=Buffer.from(JSON.stringify(t)),blob=gzipSync(raw),path='assets/cities/lax/traffic-region-v1/'+t.id+'.json.gz';blobs.set('/'+path,blob);return{id:t.id,bounds:t.bounds,path,bytes:blob.length,decodedBytes:raw.length,sha256:createHash('sha256').update(blob).digest('hex'),decodedSha256:createHash('sha256').update(raw).digest('hex'),routes:t.routes.length,pieces:t.pieces.length};}),m={...manifest,tiles:records},original=globalThis.fetch;
 globalThis.fetch=async url=>String(url).includes('.json.gz')?new Response(blobs.get(String(url).split('?')[0])):Response.json(m);
 const root=new THREE.Group(),camera=new THREE.PerspectiveCamera(45,1.5,1,60000);camera.position.set(9000,500,500);camera.lookAt(12000,0,500);let time=0,world;
 try{world=await loadRegionalTraffic({root,airport,camera,cache:cache(),clock:()=>time});assert.equal(world.stats().majorOnlyTiles,1);const v=world.flow.vehicles.find(v=>v.major&&world.flow.pose(v).x>12000);assert(v);const x=world.flow.pose(v).x;time=2;world.update(camera,{position:{x:13000,y:500,z:500},velocity:{x:100,z:0}});assert.equal(world.stats().focus.x,13000);assert.equal(world.stats().loadedTiles,2);await world.settled();assert.equal(world.stats().fullDetailTiles,2);const same=world.flow.vehicles.find(c=>c.id===v.id);assert.equal(same,v);assert(world.flow.pose(v).x!==x);}finally{world?.dispose();globalThis.fetch=original;}
 assert.equal(root.children.length,0);
});
for(const id of ['lax','xiaoshan','changi','jfk','kansai','daxing'])test(id+': genuine road data exists well beyond the former airport radius',async()=>{
 const a=airportOf(id),m=JSON.parse(await readFile(new URL(`../../public/assets/cities/${id}/traffic-region-v1.json`,import.meta.url))),tile=m.tiles.filter(t=>Math.hypot((t.bounds[0]+t.bounds[2])/2-m.center[0],(t.bounds[1]+t.bounds[3])/2-m.center[1])>12000).sort((x,y)=>y.routes-x.routes)[0];assert(tile);const t=JSON.parse(gunzipSync(await readFile(new URL('../../public/'+tile.path,import.meta.url))));assert(t.routes.length>0);assert(m.tiles.length>30);assert.equal(m.drivingSide,['changi','kansai'].includes(id)?'left':'right');
 let found=false;for(const [i,start,end]of t.pieces.slice(0,100)){const r=prepareRegionalRoute(t.routes[i],a,m,()=>0),part=regionalSurfaceGraph({...t,pieces:[[i,start,end]]},new Map([[r.id,r]]),a,m);if(part.roads.length&&r.lanes.some(l=>l.length>30)){found=true;const p=part.roads[0].path.positions;assert(p.every(Number.isFinite));break;}}assert(found);
});

import {roadLamps,regionalLightSections,coreLightSections} from '../src/airports/city-night-lighting.js';
test('Shanghai lamps keep full-route phase across arbitrary tile cuts and separate core from regional coverage',()=>{
 const road=prepared(),routes=new Map([[road.id,road]]),root=new THREE.Group();
 const positions=sections=>Array.from(roadLamps(root,sections).geometry.attributes.position.array);
 const region=(start,end)=>positions(regionalLightSections({routes:[road],pieces:[[0,start,end]]},routes,manifest,()=>true));
 const full=region(0,6000),cut=full[60]-11000;
 assert(full.length>300);
 assert.deepEqual([...region(0,cut),...region(cut,6000)],full);
 const center=[11000,500],radius=3000;
 const core=positions(coreLightSections({roads:[road],source:{center,radius}}));
 const outer=positions(regionalLightSections({routes:[road],pieces:[[0,0,6000]]},routes,{center,innerRadiusM:radius},()=>true));
 assert(core.length&&outer.length&&outer[0]-core.at(-3)>=16);
});

import {buildingLights,lightWaterMask} from '../src/airports/city-district-lights.js';

test('Shanghai lamp masks preserve islands and exclude ground lamps on inland water, including bridge approaches',()=>{
 const ring=r=>[[-r,-r],[r,-r],[r,r],[-r,r],[-r,-r]];
 const water=lightWaterMask({project:(x,z)=>({x,z}),data:{osm:{features:[
  {tags:{natural:'water'},geometry:ring(2000),holes:[ring(50)]}
 ]}}});
 assert(!water(-4,4)&&water(1200,4)&&!water(2300,4));
 const road=prepared();
 const positions=r=>roadLamps(new THREE.Group(),[{road:r}],{water:()=>true,heightAt:x=>x>14000?-5:0}).geometry.attributes.position;
 assert.equal(positions(road).count,0);
 const bridge=positions({...road,raised:true,bridge:true});
 assert(bridge.count>0);
 for(let i=0;i<bridge.count;i++)assert(bridge.getX(i)>14000);
 assert.equal(positions({...road,raised:true,tunnel:true}).count,0);
});

test('Shanghai far lamps are a stable subset of the same chainage, independent of cuts',()=>{
 const road=prepared(),make=sections=>roadLamps(new THREE.Group(),sections,{regional:true});
 const a=make([{road}]),b=make([{road,end:3100},{road,start:3100}]);
 const w=a.geometry.attributes.lampWeight;
 assert.deepEqual(w.array,b.geometry.attributes.lampWeight.array);
 assert.equal(w.count,a.geometry.attributes.position.count);
 const far=Array.from({length:w.count},(_,i)=>w.getX(i)).filter(Boolean);
 assert(far.length>0&&far.length<w.count/2);
 const shader={uniforms:{},vertexShader:THREE.ShaderLib.points.vertexShader,fragmentShader:THREE.ShaderLib.points.fragmentShader};
 a.material.onBeforeCompile(shader);
 const ready=shader.uniforms.lampReady.value;
 assert.deepEqual(ready.toArray(),[0,0,0]);
 a.userData.advance(true,false);
 assert(ready.x>0&&ready.x<=.1&&ready.y===0);
 a.userData.advance(false,false);
 assert(ready.x<.1&&ready.z>0);
});

test('Shanghai building light sampling is bounded and repeatable and rejects masked water',()=>{
 const data={manifest:{tiles:[{start:0,count:1500}]},building:i=>({id:'way/'+i,height:42,topY:45,rings:[[i,0,i+1,0,i+1,2,i,2]]})};
 const sample=()=>{
  const root=new THREE.Group();
  buildingLights(root,data,x=>x<100);
  return root.children[0].geometry.attributes.position;
 };
 const points=sample();
 assert.equal(points.count,160);
 assert.deepEqual(points.array,sample().array);
 for(let i=0;i<points.count;i++){
  const x=points.getX(i),z=points.getZ(i);
  assert(x>=100);
  // Each ring is one metre wide and two metres deep. Do not project the
  // X coordinate onto the other axis when computing its side midpoint.
  assert(Number.isInteger(x)?z===1:z===0||z===2);
 }
});

import {regionalLights} from '../src/airports/city-district-lights.js';
test('Shanghai cold night uses ready roads immediately, retains a single major batch over upgrades and eviction',()=>{
 const root=new THREE.Group(),major=prepared(),minor=prepared(route('way/14','residential'));
 const entry={sections:[{road:major}],ready:true,tier:'major'};
 const entries=new Map([['3:0',entry]]);
 const layer=regionalLights({root,manifest,airport,entries,current:()=>true});
 const group=root.children[0],position={x:12500,z:0};
 layer.update(position,false);
 assert(!group.visible&&!group.children.length);
 layer.update(position,true);
 assert.equal(group.children.length,1);
 const batch=group.children[0];
 const upgraded={sections:[{road:major},{road:minor}],ready:true,tier:'full'};
 entries.set('3:0',upgraded);
 layer.release(entry);
 layer.update(position,true);
 assert.equal(group.children.length,2);
 assert.equal(group.children[0],batch);
 layer.release(upgraded);
 entries.clear();
 layer.update(position,true);
 assert.deepEqual(group.children,[batch]);
 layer.update(position,false);
 assert(!group.visible);
 layer.dispose();
 assert(!root.children.length);
});

test('Shanghai distant lamps prefetch outside the surface footprint and survive approach and warm revisits',
 {timeout:5000},async()=>fixture(async({manifest,calls,tile})=>{
 const root=new THREE.Group(),entries=new Map(),far={x:0,z:500},near={x:13000,z:500};
 assert.equal(selectRegionalTiles(manifest,far).length,0);
 let mounted;
 const layer=regionalLights({root,manifest,airport,entries,routes:new Map(),sourceCache:cache(),
  heightAt:()=>0,current:()=>true,onChange:()=>mounted()});
 async function prefetch(){
  const ready=new Promise(resolve=>{mounted=resolve;});
  layer.update(far,true);
  await ready;
  assert.equal(layer.stats().failed,0);
  assert.equal(root.children[0].children.length,1);
  return root.children[0].children[0];
 }
 try{
  layer.update(far,false);
  assert.equal(calls.length,0);
  const batch=await prefetch(),{position,lampWeight}=batch.geometry.attributes;
  assert(Array.from(lampWeight.array).some((weight,i)=>i%2===0&&weight>0));
  entries.set(tile.id,{ready:true,tier:'major',sections:[{road:prepared(),start:1000,end:5000}]});
  layer.update(near,true);
  entries.clear();
  layer.update(far,true);
  assert.equal(root.children[0].children.length,1);
  assert.equal(root.children[0].children[0],batch);
  layer.update({x:-12000,z:500},true);
  assert.equal(layer.stats().loaded,0);
  const revisit=await prefetch();
  assert.notEqual(revisit,batch);
  assert.deepEqual(revisit.geometry.attributes.position.array,position.array);
  assert.deepEqual(revisit.geometry.attributes.lampWeight.array,lampWeight.array);
  assert.equal(calls.length,1);
 }finally{layer.dispose();}
}));

test('Shanghai night retains one moving lane through tile cuts, handover, pause and revisit',()=>{
 let time=0;
 const flow=createRegionalFlow({clock:()=>time,manifest}),night=flow.night,r=prepared();
 const camera=new THREE.Vector3(12000,100,500),frustum=new THREE.Frustum();
 const cars=()=>[...night.candidates(camera,frustum)];
 night.retain('2:0',[r],true);
 const v=cars().filter(v=>!v.lane.reverse&&v.s<995).at(-1);
 assert(v);assert.equal(flow.vehicles.length,0);
 while(time<30&&night.pose(v).x<11999)time+=.025;
 assert(time<30);
 const a=night.pose(v);assert.equal(regionalTileId(a.x,a.z),'2:0');
 night.retain('3:0',[prepared()],true);
 night.retain('3:0',[r],true);
 flow.add(night.lookup(r.id));flow.update(camera,true);
 assert(flow.vehicles.includes(v));assert.deepEqual(flow.pose(v),a);
 night.release('2:0');
 assert.deepEqual(night.pose(v),a);assert.equal(cars().filter(c=>c.id===v.id).length,1);
 time+=.2;
 const b=night.pose(v);assert.equal(regionalTileId(b.x,b.z),'3:0');
 assert(Math.abs(b.x-a.x-v.speed*.2)<.2);assert.equal(a.yaw,b.yaw);
 flow.remove(r.id);
 assert.deepEqual(night.pose(v),b);
 night.release('3:0');assert.equal(cars().length,0);
 night.retain('3:0',[prepared()],true);
 assert.deepEqual(night.pose(cars().find(c=>c.id===v.id)),b);
});

test('lamp prefetch supplies distant moving traffic with no surface or collision fleet',async()=>fixture(async({manifest})=>{
 const root=new THREE.Group(),camera=new THREE.PerspectiveCamera(60,2,.1,30000);
 const flow=createRegionalFlow({clock:()=>0,manifest}),night=flow.night;
 const entries=new Map();
 let done;
 const mounted=new Promise(resolve=>{done=resolve;});
 const layer=regionalLights({root,manifest,airport,entries,routes:new Map(),sourceCache:cache(),
  nightFlow:night,heightAt:()=>0,current:()=>true,onChange:done});
 camera.position.set(0,200,500);camera.lookAt(13000,0,500);camera.updateMatrixWorld();
 layer.update(camera.position,true);await mounted;
 const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 const cars=[...night.candidates(camera.position,frustum)];
 assert(cars.length>0&&cars.every(v=>v.major&&v.seed%8===0));
 assert.equal(entries.size,0);assert.equal(flow.vehicles.length,0);
 assert(!root.getObjectByProperty('isMesh',true));
 layer.dispose();assert.equal([...night.candidates(camera.position,frustum)].length,0);
}));

test('Pudong camera sweep tracks the seeded vehicle and bulbs across both source tiles',async()=>{
 const asset=async path=>readFile(new URL('../../public/'+path,import.meta.url));
 const review=JSON.parse(await readFile(new URL('./fixtures/pudong-traffic-sweep.json',import.meta.url)));
 const m=JSON.parse(await asset('assets/cities/pudong/traffic-region-v1.json')),a=airportOf('pudong');
 let time=0;
 const flow=createRegionalFlow({clock:()=>time,manifest:m});
 for(const id of ['2:-1','2:0']){
  const tile=JSON.parse(gunzipSync(await asset(m.tiles.find(t=>t.id===id).path)));
  const source=tile.routes.find(r=>review.id.startsWith('regional/'+r.id+':'));
  assert(source);
  flow.night.retain(id,[prepareRegionalRoute(source,a,m,(x,z)=>surfaceHeight(x,z,a.id))],true);
 }
 const root=new THREE.Group(),camera=new THREE.PerspectiveCamera(34,16/9,.7,30000);
 const renderer=createVehicleRenderer(root,flow,{capacity:128,viewportHeight:()=>450});
 const visited=new Set();
 let previous;
 try{
  assert.equal(review.trace.length,51);
  for(const frame of review.trace){
   time=frame.time;
   camera.position.fromArray(frame.eye);camera.lookAt(...frame.target);
   flow.night.advance();renderer.update(camera,true);
   const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   const matches=[...flow.night.candidates(camera.position,frustum)].filter(v=>v.id===review.id);
   assert.equal(matches.length,1);
   const pose=flow.night.pose(matches[0]);
   visited.add(regionalTileId(pose.x,pose.z));
   // The archived camera sweep predates independent speeds. Check the new
   // vehicle against its own path and clock, including the paused orbit.
   if(previous){
    const dt=time-previous.time;
    const moved=Math.hypot(pose.x-previous.x,pose.z-previous.z);
    assert(Math.abs(moved-matches[0].speed*dt)<.02);
    assert(Math.abs(pose.yaw-previous.yaw)<.01);
   }else assert(Math.hypot(pose.x-9138.387,pose.z+44.658)<.01);
   previous={...pose,time};
   // Count actual four-bulb groups, including any duplicates from a second tile.
   const {attributes,drawRange}=root.getObjectByName('traffic/headlights-and-tails').geometry;
   let groups=0;
   for(let i=0;i<drawRange.count;i+=4){
    let x=0,z=0;
    for(let j=i;j<i+4;j++){x+=attributes.position.getX(j);z+=attributes.position.getZ(j);}
    if(Math.hypot(x/4-pose.x,z/4-pose.z)<.05)groups++;
   }
   assert.equal(groups,1,'frame '+frame.i);
   if(frame.eye[1]>5600)assert.equal(renderer.stats().visible,0);
   if(frame.distance<100)assert(renderer.stats().near>0);
  }
  assert.deepEqual([...visited],['2:-1','2:0']);
 }finally{renderer.dispose();}
});

test('LAX freeway crosses a tile cut with one continuous set of bulbs through 16.5 km',async()=>{
 const asset=path=>readFile(new URL('../../public/'+path,import.meta.url));
 const m=JSON.parse(await asset('assets/cities/lax/traffic-region-v1.json'));
 const heightAt=(x,z)=>surfaceHeight(x,z,airport.id);
 let time=0;
 const flow=createRegionalFlow({clock:()=>time,manifest:m});
 const root=new THREE.Group(),camera=new THREE.PerspectiveCamera(45,1,.1,30000);
 const renderer=createVehicleRenderer(root,flow,{capacity:128,range:airport.scenery.nightLights.vehicles});
 const id='regional/way/72869196:false:0/1';
 const tiles=new Set();
 let previous;
 try{
  for(let i=0;i<=64;i++){
   if(i===0||i===30){
    const key=i?'2:-2':'2:-3';
    const tile=JSON.parse(gunzipSync(await asset(m.tiles.find(t=>t.id===key).path)));
    const route=tile.routes.find(r=>r.id==='way/72869196');
    flow.night.retain(key,[prepareRegionalRoute(route,airport,m,heightAt)],true);
   }
   if(i===34)flow.night.release('2:-3');
   time=6.7+i*.05;
   flow.night.advance();
   const cars=[...flow.night.candidates(new THREE.Vector3(9952,100,-8000),new THREE.Frustum())].filter(v=>v.id===id);
   assert.equal(cars.length,1);
   const v=cars[0],p=flow.night.pose(v),distance=100+255*i;
   tiles.add(regionalTileId(p.x,p.z));
   if(previous)assert(Math.abs(Math.hypot(p.x-previous.x,p.z-previous.z)-v.speed*.05)<.03);
   previous=p;
   camera.position.set(p.x,p.y+distance,p.z+1);camera.lookAt(p.x,p.y,p.z);
   renderer.update(camera,true,42000);
   if(distance>=5500)assert.equal(renderer.stats().visible,0);
   const {attributes:{position},drawRange}=root.getObjectByName('traffic/headlights-and-tails').geometry;
   let matches=0;
   for(let j=0;j<drawRange.count;j+=4){
    let x=0,z=0;
    for(let k=j;k<j+4;k++){x+=position.getX(k);z+=position.getZ(k);}
    if(Math.hypot(x/4-p.x,z/4-p.z)<.05)matches++;
   }
   assert.equal(matches,1,'distance '+distance);
  }
  assert.deepEqual([...tiles],['2:-3','2:-2']);
 }finally{renderer.dispose();}
});

test('LAX static roads beyond 16.5 km retain one batch as the moving fleet comes into range',async()=>fixture(async({manifest,tile})=>{
 const root=new THREE.Group(),entries=new Map(),nightFlow=createRegionalFlow({manifest,clock:()=>0}).night;
 let notify;
 const layer=regionalLights({root,manifest,airport,entries,routes:new Map(),sourceCache:cache(),
  nightFlow,profile:airport.scenery.nightLights,heightAt:()=>0,current:()=>true,onChange:()=>notify()});
 async function arrive(x){
  const ready=new Promise(resolve=>{notify=resolve;});
  layer.update({x,z:500},true);
  await ready;
 }
 try{
  await arrive(-9000);
  const group=root.children[0],batch=group.children[0];
  assert(batch&&!nightFlow.lookup('way/123'));
  const road=prepared(),split=roadLamps(new THREE.Group(),[{road,start:1000,end:2500},{road,start:2500,end:5000}],
   {profile:airport.scenery.nightLights,regional:true});
  for(const key of ['position','lampWeight'])assert.deepEqual(batch.geometry.attributes[key].array,split.geometry.attributes[key].array);
  const weights=batch.geometry.attributes.lampWeight;
  assert(Array.from({length:weights.count},(_,i)=>weights.getX(i)).filter(Boolean).length>=30);
  split.material.dispose();split.geometry.dispose();
  await arrive(0);
  assert(nightFlow.lookup('way/123'));
  entries.set(tile.id,{ready:true,tier:'major',sections:[{road,start:1000,end:5000}]});
  layer.update({x:13000,z:500},true);
  assert.equal(group.children.length,1);assert.equal(group.children[0],batch);
  entries.clear();
  layer.update({x:-12000,z:500},true);
  assert(!nightFlow.lookup('way/123'));assert.equal(group.children[0],batch);
  let released=false;
  batch.geometry.addEventListener('dispose',()=>{released=true;});
  layer.update({x:-24000,z:500},true);
  assert(released&&!group.children.length);
 }finally{layer.dispose();}
 assert(!root.children.length);
}));

import {signalGreen} from '../src/airports/road-traffic.js';
import {roadPath,trafficRandom} from '../src/airports/road-data.js';

test('driver seeds preserve class density, speed limits and clearance through tier changes and wraps',()=>{
 let time=0;
 const flow=createRegionalFlow({manifest,clock:()=>time});
 const road=prepared({...route(),forward:3,speed:10});
 const loop=roadPath([11000,0,500,11500,0,500,11500,0,900,11000,0,900,11000,0,500]);
 const short=roadPath([11000,0,500,11017,0,500]);
 road.lanes.push({...road.lanes[0],...loop,key:'loop'},{...road.lanes[0],...short,key:'short'});
 flow.add(road);
 const tiers=new Set();
 for(let i=0;i<1200;i++){
  time=i*.05;
  const z=[500,3100,5100,3100,500][Math.floor(i/240)];
  flow.update({x:12000,z});
  for(const lane of road.lanes){
   const cars=lane.cars;
   if(lane.key==='short'){assert.equal(cars.length,0);continue;}
   if(!i){
    const n=lane.length*lane.density*.85;
    assert.equal(cars.length,Math.floor(n)+Number(trafficRandom(lane.key,91)<n%1));
    assert.equal(lane.closed,lane.key==='loop');
    assert(cars[0].s>=cars[0].length/2&&cars.at(-1).s+cars.at(-1).length/2<=lane.length);
    for(const field of ['speedFactor','headway','clearance','acceleration','deceleration','reaction'])
     assert.equal(new Set(cars.map(v=>v[field])).size,cars.length);
    const gaps=cars.slice(1).map((v,j)=>v.s-cars[j].s);
    assert(Math.max(...gaps)>3*Math.min(...gaps));
   }
   flow.pose(cars[0]);
   tiers.add(lane.dt);
   const at=v=>(v.s+v.move*(time-lane.start)/lane.dt)%lane.length;
   for(let j=0;j<cars.length;j++){
    const v=cars[j],leader=cars[(j+1)%cars.length];
    assert(v.speed>=0&&v.speed<=lane.speed+1e-6&&lane.speed<=10);
    const gap=(at(leader)-at(v)+lane.length)%lane.length;
    assert(gap+1e-5>=(v.length+leader.length)/2+v.clearance);
    if(i)assert((at(v)-v.last+lane.length+1e-6)%lane.length<.46);
    v.last=at(v);
   }
  }
 }
 assert.equal(tiers.size,3);
});

test('source indices map to approaching lanes only, queue at offset red lights and restart in order',()=>{
 let time=0;
 const flow=createRegionalFlow({manifest,clock:()=>time});
 const r=route();
 const road=prepared(r,{...manifest,signals:{[r.id]:[[1,9,1],[2,2,1],[1,9,-1]]}});
 road.lanes[0].density=.04; // Rush-hour queue even with large seeded gaps.
 flow.add(road);
 const [lane,reverse]=road.lanes;
 assert.equal(reverse.stops.length,1);
 const [a,b]=lane.stops;
 assert(Math.abs(a.line-2996)<.1&&Math.abs(b.line-5996)<.1);
 assert(!signalGreen(a.id,a,0)&&signalGreen(b.id,b,0));
 const focus={x:14000,z:500};
 flow.update(focus);
 const approaching=lane.cars.filter(v=>v.s+v.length/2<a.line);
 let queued,lastStart=36;
 const starts=[];
 for(let i=1;i<460;i++){
  time=i/10;
  flow.update(focus);
  if(time<36)for(const v of approaching)assert(flow.pose(v).x-11000+v.length/2<=a.line+.002);
  if(time===35){
   queued=approaching.filter(v=>v.speed<.1).reverse();
   assert(queued.length>=3);
   assert(Math.abs(queued[0].s+queued[0].length/2-a.line)<.01);
   assert(flow.pose(queued[0]).brake>.99);
  }
  if(queued)for(const v of queued)if(v.speed>.1&&!starts.includes(v)){
   assert(time>lastStart);
   lastStart=time;
   starts.push(v);
  }
 }
 assert(starts.length>=3);
 for(let j=0;j<3;j++)assert.equal(starts[j].id,queued[j].id);
 assert(flow.pose(queued[0]).brake<.01);
});

for(const id of ['pudong','shuangliu','daxing'])test(id+': signal records match pinned whole ways and valid approaches',async()=>{
 const asset=path=>readFile(new URL('../../public/'+path,import.meta.url));
 const airport=airportOf(id),path='assets/cities/'+id+'/traffic-region-v1.json';
 const source=JSON.parse(await asset(path)),original=globalThis.fetch;
 let m;
 try{
  globalThis.fetch=async()=>Response.json(source);
  m=await loadRegionalManifest(airport,path,cache());
  globalThis.fetch=async()=>Response.json({...source,identity:'f'.repeat(64)});
  assert(!(await loadRegionalManifest(airport,path,cache())).signals);
 }finally{globalThis.fetch=original;}
 const remaining=new Set(Object.keys(m.signals));
 assert(remaining.size>0);
 const nodes=new Map();
 for(const record of m.tiles){
  const tile=JSON.parse(gunzipSync(await asset(record.path)));
  for(const r of tile.routes){
   if(!m.signals[r.id])continue;
   assert(!r.bridge&&!r.tunnel&&!r.layer);
   for(const [index,node,direction] of m.signals[r.id]){
    assert([1,-1].includes(direction)&&direction!==-r.oneway);
    assert(Number.isSafeInteger(node)&&node>0&&r.points[index-direction]);
    const [lon,lat,lift]=r.points[index];
    assert.equal(lift,0);
    const key=lon+','+lat;
    if(nodes.has(node))assert.equal(nodes.get(node),key);
    nodes.set(node,key);
   }
   remaining.delete(r.id);
  }
 }
 assert.equal(remaining.size,0);
});

import {createRoadObstacleIndex} from '../src/airports/road-obstacles.js';
test('regional contacts match the interpolated lamp fleet across fractional steps and view reversals',()=>{
 let t=0;
 const flow=createRegionalFlow({manifest,clock:()=>t}),road=prepared();
 flow.add(road);
 flow.night.retain('3:0',[road],true);
 const index=createRoadObstacleIndex({airportId:'lax',roads:[road]},flow,[]);
 const focus={x:13000,z:500};
 flow.update(focus);
 const v=flow.vehicles[0];
 const root=new THREE.Group(),camera=new THREE.PerspectiveCamera(50,1,.1,30000);
 const renderer=createVehicleRenderer(root,flow,{capacity:256});
 try{
  for(const distance of [100,2000,-2000,-100]){
   t+=.035;
   flow.update(focus);
   const lamp=flow.night.pose(v);
   camera.position.set(lamp.x,80,lamp.z+distance);
   camera.lookAt(lamp.x,lamp.y,lamp.z);
   renderer.update(camera,true);
   const hit=[...index.candidates(lamp,lamp,1,1,t)].find(o=>o.id==='traffic/car/'+v.seed);
   assert(hit);
   assert.equal(hit.cx,lamp.x);
   assert.equal(hit.cz,lamp.z);
   assert.equal(hit.angle,lamp.yaw);
  }
 }finally{renderer.dispose();}
});

test('late headlight batches cannot flash to full intensity after a slow frame',t=>{
 let elapsed=1000;
 t.mock.method(performance,'now',()=>elapsed);
 const flow=createRegionalFlow({clock:()=>0,manifest}),night=flow.night;
 night.advance();
 night.retain('3:0',[prepared()]);
 const eye=new THREE.Vector3(12000,100,500);
 flow.update(eye,true);
 const v=[...night.candidates(eye,new THREE.Frustum())].find(v=>flow.pose(v).fade===1);
 assert(v);
 const base=flow.pose(v);
 let last=0;
 for(let i=0;i<10;i++){
  elapsed+=1400;
  night.advance();
  const {fade,x,z}=night.pose(v);
  assert.equal(x,base.x);assert.equal(z,base.z);
  assert(fade>=last&&fade-last<.12,'intensity jump '+last+' -> '+fade);
  last=fade;
 }
 assert.equal(last,1);
 assert.equal(flow.pose(v).fade,base.fade);
});

test('staggered headlight batches keep independent fades through a tile handoff and mixed frame times',t=>{
 let ms=0;
 t.mock.method(performance,'now',()=>ms);
 const flow=createRegionalFlow({clock:()=>0,manifest}),{night}=flow;
 flow.update({x:12000,z:500},true);
 const first=prepared(),second=prepared(route('way/456','primary',700));
 const car=road=>road.lanes.flatMap(lane=>lane.cars).find(v=>flow.pose(v).fade===1);
 const advance=dt=>{ms+=dt;night.advance();};
 night.retain('2:0',[first]);
 const a=car(first);
 advance(16);
 advance(1200);
 assert.equal(night.pose(a).fade,116/900);
 night.retain('3:0',[prepared(),second]);
 night.release('2:0');
 assert.equal(night.lookup(first.id)===first,true);
 const b=car(second);
 assert.equal(night.pose(b).fade,0);
 for(const [dt,elapsed] of [[0,0],[33,33],[600,133],[17,150],[950,250]]){
  advance(dt);
  assert.equal(night.pose(a).fade,(116+elapsed)/900);
  assert.equal(night.pose(b).fade,elapsed/900);
 }
 for(let i=0;i<6;i++)advance(100);
 assert.equal(night.pose(a).fade,1);
 assert.equal(night.pose(b).fade,850/900);
 advance(50);
 assert.equal(night.pose(b).fade,1);
});

test('mapped arterial bands retain the same lamp stations across cuts without extending car lights',()=>{
 for(const id of ['daxing','xiaoshan','changi','kansai','jfk','lga','shuangliu','hongqiao','pudong','hongkong']){
  const profile=airportOf(id).scenery.nightLights;
  assert(profile.district[1]>profile.vehicles.arterial[1]);
  const road=prepared(route('way/777','motorway'));
  const build=sections=>roadLamps(new THREE.Group(),sections,{profile,regional:true});
  const a=build([{road}]),b=build([{road,end:2100},{road,start:2100}]);
  for(const attr of ['position','lampWeight']){
   const left=a.geometry.attributes[attr].array,right=b.geometry.attributes[attr].array;
   assert(left.length===right.length&&left.every((v,i)=>v===right[i]));
  }
  const weights=a.geometry.attributes.lampWeight;
  let bright=0;
  for(let i=0;i<weights.count;i++)if(weights.getX(i)>0)bright++;
  assert(Math.abs(bright-weights.count/2)<=.5);
  for(const o of [a,b]){o.geometry.dispose();o.material.dispose();}
 }
});
