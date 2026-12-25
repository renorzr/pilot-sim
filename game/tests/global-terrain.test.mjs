import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import * as THREE from 'three';
import {airportOf,AIRPORTS,runwayOptions,airportRunwayId} from '../src/airports/registry.js';
import {globalAtlas as atlas,globalNodes,globalSample,terrainGeo,GLOBAL_RADIUS} from '../src/terrain/global-terrain.js';
import {regionTerrain} from '../src/terrain/region-terrain.js';
import {tileGeometry} from '../src/terrain/region-world.js';
import {globalGeometry,createEnrouteGround} from '../src/views/enroute-ground.js';
import {createTileLoader} from '../src/terrain/global-tiles.js';
import {surfaceHeight,sweptContact,waterAt,terrainRadioAltitude} from '../src/terrain/heightfield.js';
import {predictTerrain} from '../src/terrain/awareness.js';
import {geoMove} from '../src/missions/route-geography.js';
const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
const tilePath=key=>new URL('../../public/assets/terrain/v1/'+key+'.bin',import.meta.url);

test('all global tiles, including omitted sea, agree with the pinned atlas at every node',async()=>{
 const nodes=globalNodes();
 assert.equal(sha(nodes),atlas.sha256);
 for(let j=0;j<18;j++)for(let i=0;i<36;i++){
  const key=i+'-'+j,hash=atlas.tiles[key];
  let data=null;
  if(hash){
   assert.equal((await stat(tilePath(key))).size,20402);
   const bytes=await readFile(tilePath(key));
   assert.equal(sha(bytes),hash,key);
   data=new Uint16Array(bytes.buffer,bytes.byteOffset,10201);
  }
  for(let y=0;y<=100;y++)for(let x=0;x<=100;x++){
   const word=nodes[(100*j+y)*3600+(100*i+x)%3600];
   if(word!==(data?data[y*101+x]:1)||(word&3)===3||(word&3)===1&&word!==1)
    assert.fail(key+' invalid node '+x+','+y);
  }
 }
 for(const latitude of [-90,-85,-30,0,40,85,90]){
  const at=longitude=>globalSample({longitude,latitude});
  assert.equal(at(-180).msl,at(180).msl);
  assert.equal(at(179.5).water,at(-180.5).water);
  if(Math.abs(latitude)===90)assert.equal(at(0).msl,at(110).msl);
 }
});

test('live cruise geography drives terrain, radio altitude, collision and GPWS including elevated water',()=>{
 for(const [longitude,latitude,wet,min] of [[0,0,true,0],[100,36.9,true,3000],[-155.5,19.5,false,2000],[86,28,false,3000]]){
  const geo={longitude,latitude},s={airportId:'lga@22',airline:{continuous:true,destination:'lax',navigation:{kind:'enroute',geo}},
   x:1520000,z:800000,pitch:0,roll:0,yaw:0,yawRate:0,velocity:{y:-6},airData:{groundSpeed:0,groundTrack:0}};
  const ap=airportOf(s),h=surfaceHeight(s.x,s.z,s),q=globalSample(geo);
  assert.equal(h+ap.elevationM,q.msl);assert(q.msl>=min);
  assert.equal(waterAt(s.x,s.z,s,h),wet);
  s.y=h+25+ap.runway.ground;
  assert(Math.abs(terrainRadioAltitude(s)-25)<.001);
  assert.equal(predictTerrain(s).level,2);
  assert.equal(sweptContact(s,{...s,y:h-10})?.type,wet?'water':'terrain');
  const probe=geoMove(geo,ap.runway.heading,3000);
  assert.equal(terrainGeo(s,s.x,s.z-3000).latitude,probe.latitude);
  assert(Math.abs(surfaceHeight(s.x,s.z-3000,s)+ap.elevationM-globalSample(probe).msl)<.01);
 }
});

test('handoff at 65 km preserves MSL and water in all 66 destination runway frames',()=>{
 let count=0;
 for(const a of AIRPORTS)for(const option of runwayOptions(a)){
  const destination=airportRunwayId(a,option.id),ap=airportOf(destination);
  for(const bearing of [0,90,180,270]){
   const geo=geoMove(ap.data.airport,bearing,65000),p=ap.project(geo.longitude,geo.latitude);
   const s={airportId:a.id==='lax'?'jfk':'lax',x:1350000,z:-250000,airline:{destination,continuous:true,navigation:{kind:'enroute',geo}}};
   const before=surfaceHeight(s.x,s.z,s),after=surfaceHeight(p.x,p.z,destination);
   assert(Math.abs(before+airportOf(s).elevationM-after-ap.elevationM)<.01,destination);
   assert.equal(waterAt(s.x,s.z,s,before),waterAt(p.x,p.z,destination,after),destination);
  }
  count++;
 }
 assert.equal(count,66);
});

test('coarse block and regional tile share every seam vertex, normal and shoreline vote',()=>{
 for(const id of ['lga@22','hongqiao','lax','shuangliu','kansai']){
  const {grid}=regionTerrain(id),x=grid.halfWidth,elevation=airportOf(id).elevationM;
  const g=globalGeometry({grid,geoAt:grid.source.unproject,sample:grid.extended},Math.floor(x/50000)*50000,0,2500,elevation);
  const r=tileGeometry(grid,x-10000,0,elevation);
  const pos=g.attributes.position;
  for(let j=0;j<=20;j++){
   let i=0;
   while(i<pos.count&&(pos.getX(i)!==x||pos.getZ(i)!==j*500))i++;
   assert(i<pos.count,id+' edge '+j);
   for(const key of ['position','normal','terrainFade','surfaceGeo']){
    const a=g.attributes[key],b=r.attributes[key];
    for(let k=0;k<a.itemSize;k++)assert.equal(a.getComponent(i,k),b.getComponent(j*21+20,k),key);
   }
  }
  g.dispose();r.dispose();
 }
});

test('450 km cover before any tile resolves, through turns and remote cruise, with cancellation',()=>{
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,1,1,GLOBAL_RADIUS),signals=[];
 const world=createEnrouteGround(scene,airportOf('lga@22'),null,undefined,(_,options)=>{
  signals.push(options.signal);return new Promise(()=>{});
 });
 const s={airportId:'lga@22',x:0,z:0};
 function cover(){
  world.update(s,camera);scene.updateMatrixWorld(true);
  for(let angle=0;angle<360;angle+=15){
   const a=angle*Math.PI/180;
   const point=new THREE.Vector3(camera.position.x+449900*Math.sin(a),12000,camera.position.z+449900*Math.cos(a));
   const ray=new THREE.Raycaster(point,new THREE.Vector3(0,-1,0));
   assert(ray.intersectObject(world.root).length,'hole at '+angle);
  }
 }
 try{
  cover();camera.rotateY(Math.PI);cover();assert(signals.length);
  world.occlude(1000);
  assert(world.root.children.some(m=>!m.visible));
  for(const m of world.root.children)assert.equal(m.visible,m.geometry.userData.maxMSL>=1000);
  world.occlude(-Infinity);
  assert(world.root.children.every(m=>m.visible));
  s.airline={continuous:true,destination:'lax',navigation:{kind:'enroute',geo:{longitude:179.99,latitude:64}}};
  s.x=3500000;camera.position.x=s.x;cover();
  s.airline.navigation.geo.longitude=180.01;cover();
 }finally{world.dispose();}
 assert(signals.every(s=>s.aborted));assert.equal(scene.children.length,0);
});

test('rejected and delayed display tiles never change physics, valid tiles reused by version',async()=>{
 const key='28-12',geo={longitude:104,latitude:36},before=globalSample(geo).msl;
 let loads=0,changes=0;
 const bad=createTileLoader(()=>changes++,async()=>new Response(new Uint8Array(20402)));
 bad.load(key);await new Promise(resolve=>setTimeout(resolve,20));bad.dispose();
 assert.equal(changes,0);
 const ready=Promise.withResolvers();
 const loader=createTileLoader(()=>{changes++;ready.resolve();},async()=>{loads++;return new Response(await readFile(tilePath(key)));});
 loader.load(key);loader.load(key);await ready.promise;loader.dispose();
 assert.equal(changes,1);
 const other=createTileLoader(()=>changes++,async()=>{loads++;throw Error('offline');});
 other.load(key);other.dispose();
 assert.equal(loads,1);assert.equal(globalSample(geo).msl,before);
});

test('arrival triangles and streamed mid-range LOD preserve the receiving shoreline and MSL',async()=>{
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,1,1,GLOBAL_RADIUS);
 const airport=airportOf('daxing'),target=airportOf('xiaoshan@06'),geo=geoMove(target.data.airport,345,65000);
 const state={airportId:airport.id,x:700000,z:-920000,airline:{destination:target.id,continuous:true,navigation:{kind:'enroute',geo}}};
 camera.position.set(state.x,6000,state.z);
 const ready=Promise.withResolvers(),gate=Promise.withResolvers();
 const world=createEnrouteGround(scene,airport,null,()=>ready.resolve(),async url=>{
  await gate.promise;
  const key=url.split('/').at(-1).split('.')[0];
  return new Response(await readFile(tilePath(key)));
 });
 const verify=()=>{
  world.update(state,camera);scene.updateMatrixWorld(true);
  const [hit]=new THREE.Raycaster(camera.position,new THREE.Vector3(0,-1,0)).intersectObject(world.root);
  assert(hit);
  const height=surfaceHeight(state.x,state.z,state);
  assert(Math.abs(height-hit.point.y)<.01);
  const mask=hit.object.geometry.attributes.terrainFade,{a,b,c}=hit.face,w=hit.barycoord;
  assert.equal(mask.getW(a)*w.x+mask.getW(b)*w.y+mask.getW(c)*w.z<=0,waterAt(state.x,state.z,state,height));
 };
 try{
  verify();gate.resolve();
  await ready.promise;
  for(let i=0;i<30&&!world.root.children.some(m=>m.userData.step===1000);i++){
   await new Promise(r=>setTimeout(r,10));verify();
  }
  assert(world.root.children.some(m=>m.userData.step===1000));
 }finally{world.dispose();}
});

test('bounded display cache evicts the least recent block without changing a terrain probe',async()=>{
 const keys=Object.keys(atlas.tiles).filter(k=>k.endsWith('-0')||k.endsWith('-1')).slice(0,49);
 assert.equal(keys.length,49);
 const center=key=>{
  const [i,j]=key.split('-').map(Number);
  return {longitude:i*10-175,latitude:j*10-85};
 };
 const point=center(keys[0]),height=globalSample(point).msl;
 let completion;
 const loader=createTileLoader(()=>completion.resolve(),async url=>{
  const key=url.split('/').at(-1).split('.')[0];
  return new Response(await readFile(tilePath(key)));
 });
 try{
  for(const key of keys){
   completion=Promise.withResolvers();
   loader.load(key);await completion.promise;
   assert(loader.ready(center(key)));
  }
  assert(!loader.ready(point));
  assert.equal(globalSample(point).msl,height);
 }finally{loader.dispose();}
});

test('date-line triangles keep local cover coordinates',()=>{
 const anchor={longitude:179.9,latitude:34};
 const g=globalGeometry({anchor,sample:()=>({msl:0,wet:1}),
  geoAt:x=>({longitude:(anchor.longitude+x/90000+540)%360-180,latitude:34})},0,0,2500,0);
 const {surfaceGeo}=g.attributes;
 for(let i=0;i<surfaceGeo.count;i++)assert(Math.abs(surfaceGeo.getX(i)-180)<1);
 g.dispose();
});

test('Kansai open sea stays flat through the full regional fade and the first global cells',()=>{
 const {grid}=regionTerrain('kansai'),x=60000;
 for(const runway of runwayOptions('kansai')){
  const airportId=airportRunwayId('kansai',runway.id),airport=airportOf(airportId);
  for(let z=grid.halfDepth-16000;z<=grid.halfDepth+1500;z+=125){
   const geo=grid.source.unproject(x,z),p=airport.project(geo.longitude,geo.latitude);
   const state={airportId,airline:{continuous:true}},h=surfaceHeight(p.x,p.z,state);
   assert.equal(h+airport.elevationM,0,airportId+' '+z);
   assert(waterAt(p.x,p.z,state,h));
   const route={...state,x:0,z:0,airline:{continuous:true,destination:'changi',navigation:{kind:'enroute',geo}}};
   assert.equal(surfaceHeight(0,0,route)+airport.elevationM,0);
   assert(waterAt(0,0,route,h));
  }
 }
});
