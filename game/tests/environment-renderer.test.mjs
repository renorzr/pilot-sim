import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {kansaiApproachLights} from '../src/airports/kansai-approach-lights.js';
import {AIRPORTS,airportRunwayId,runwayOptions,airportOf} from '../src/airports/registry.js';
import {atmosphereRange,createEnvironmentRenderer,environmentInputs} from '../src/views/environment-renderer.js';

function fixture(id='training'){
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),renderer={shadowMap:{}};
  const runway=new THREE.MeshStandardMaterial();
  let loaded,changes=0;
  const env=createEnvironmentRenderer({scene,camera,renderer,airport:airportOf(id),shadowResolution:512,
    loader:{load(url,callback){assert(url.endsWith('assets/sky.jpg'));loaded=callback;}},
    onChange(){changes++;}});
  const ambient=scene.children.find(o=>o.isHemisphereLight);
  const update=(weather,time=0)=>{
    const {atmosphere,surface}=environmentInputs(Object.freeze(weather),time);
    env.update(Object.freeze(atmosphere),Object.freeze(surface),runway);
  };
  return {camera,scene,renderer,runway,env,ambient,lines:camera.children[0],update,loaded,changes:()=>changes};
}

test('day and wet training match the original camera rain, fog and light curves',()=>{
  const {scene,runway,env,ambient,lines,update,loaded,changes}=fixture();
  update({overcast:.2});
  assert.equal(scene.background.getHexString(),'a4c6e0');
  const sky=new THREE.Texture();
  loaded(sky);update({});
  assert.equal(changes(),1);
  assert.equal(scene.background.getHexString(),'a4c6e0');
  assert.equal(scene.environment,sky);
  assert.equal(scene.backgroundIntensity,.9);
  assert.equal(scene.fog.density,1.978/42000);
  assert.deepEqual([env.sun.intensity,ambient.intensity,scene.environmentIntensity],[2.9,2.1,.35]);
  assert.equal(runway.roughness,.94);
  assert.equal(lines.visible,false);
  const weather={rain:.55,overcast:.7,visibility:18000,runwayFriction:.1};
  update(weather);
  assert.equal(scene.background.getHexString(),'a4afb6');
  assert.equal(scene.fog.color.getHexString(),'a4afb6');
  assert.equal(scene.fog.density,1.978/18000);
  assert.deepEqual([env.sun.intensity,ambient.intensity,scene.environmentIntensity],[1.3166000000000002,1.5855000000000001,.1785]);
  assert.equal(runway.roughness,.94-.55*.45);
  assert.equal(runway.color.getHexString(),'efefef');
  assert.equal(lines.visible,true);
  assert.equal(lines.material.opacity,.55*.45);
  const positions=lines.geometry.attributes.position.array,initial=positions.slice();
  assert.equal(initial.length,220*6);
  assert.deepEqual([...initial.slice(0,3)],[-4.185725212097168,1.5068626403808594,-6.4944610595703125]);
  update(weather,1);assert.notDeepEqual(positions,initial);
  update(weather,0);assert.deepEqual(positions,initial);
  assert.deepEqual(environmentInputs(weather,0),environmentInputs({...weather,runwayFriction:1},0));
  env.update({visibility:50,rain:0,overcast:0,time:1},{wetness:1},runway);
  assert.equal(scene.fog.density,1.978/150);
  assert.equal(scene.background.getHexString(),'a4c6e0');
  assert.equal(lines.visible,false);
  assert.equal(runway.roughness,.94-.45);
  env.dispose();
});

test('city shadows and Atlantic night stay local to each world, even on late sky completion',()=>{
  const city=fixture('jfk'),ocean=fixture('af447');
  city.update({});
  assert.equal(city.renderer.shadowMap.enabled,true);
  assert.equal(city.env.sun.shadow.mapSize.x,512);
  assert.deepEqual([city.env.sun.intensity,city.ambient.intensity,city.scene.environmentIntensity],[3,1.35,.45]);
  assert.equal(city.runway.color.getHexString(),'747b7b');
  const oceanSky=new THREE.Texture();
  ocean.loaded(oceanSky);ocean.update({overcast:.9,visibility:18000});
  assert.equal(ocean.scene.background.getHexString(),'030813');
  assert.equal(ocean.scene.fog.color.getHexString(),'080f1e');
  assert.deepEqual([ocean.env.sun.intensity,ocean.ambient.intensity,ocean.scene.environmentIntensity],[.023839999999999997,.19180000000000003,.1295]);
  const late=new THREE.Texture(),disposed=[];
  for(const item of [late,city.lines.geometry,city.lines.material,oceanSky])item.addEventListener('dispose',()=>disposed.push(item));
  city.env.dispose();city.env.dispose();city.loaded(late);
  assert.equal(city.changes(),0);
  assert.equal(city.scene.environment,null);
  assert.equal(city.lines.parent,null);
  assert.equal(ocean.scene.environment,oceanSky);
  ocean.env.dispose();
  assert.equal(disposed.length,4);assert.equal(new Set(disposed).size,4);
});

test('late mountain imagery cannot bind to a released terrain material',async()=>{
  const {configureMountainMaterial}=await import('../src/terrain/mountain-material.js');
  const texture=new THREE.Texture(),shader={uniforms:{},vertexShader:'',fragmentShader:''};
  let finish,disposed=0;
  texture.addEventListener('dispose',()=>disposed++);
  const material=configureMountainMaterial(new THREE.MeshStandardMaterial(),{
    airport:airportOf('shuangliu'),
    textureLoader:{load(url,callback){finish=callback;return texture;}},
  });
  material.onBeforeCompile(shader);
  material.dispose();finish();
  assert.equal(disposed,1);
  assert.equal(shader.uniforms.mountainGroundReady.value,0);
  assert.notEqual(shader.uniforms.mountainGround.value,texture);
});

for(const {id} of AIRPORTS)test(id+' reuses the same world for night and day, even if sky completes at night',()=>{
 const {env,scene,ambient,renderer,runway,loaded}=fixture(id);
 const {atmosphere,surface}=environmentInputs({rain:.4,overcast:.35,visibility:9000},8);
 const read=()=>[scene.fog.color.getHex(),scene.fog.density,env.sun.color.getHex(),env.sun.intensity,ambient.intensity,scene.environmentIntensity,renderer.toneMappingExposure,runway.roughness];
 env.update(atmosphere,surface,runway);
 const day=read();
 env.update({...atmosphere,night:true},surface,runway);
 const sky=new THREE.Texture();
 loaded(sky);
 env.update({...atmosphere,night:true},surface,runway);
 assert.notEqual(scene.background,sky);
 assert(ambient.intensity<day[4]&&renderer.toneMappingExposure<day[6]);
 assert.equal(scene.fog.density,day[1]);
 assert.equal(runway.roughness,day[7]);
 env.update(atmosphere,surface,runway);
 assert.deepEqual(read(),day);
 env.dispose();
});

import {airportLights} from '../src/airports/city-night-lighting.js';
import {departureOf} from '../src/missions/ground.js';

test('lighting batches follow each runway frame and restore day materials',()=>{
 for(const base of AIRPORTS)for(const end of runwayOptions(base.id)){
  const id=airportRunwayId(base.id,end.id);
  const airport=airportOf(id),group=new THREE.Group(),departurePlan=departureOf(id);
  const water=new THREE.MeshStandardMaterial({color:'#728e8c'}),white=new THREE.MeshBasicMaterial(),yellow=new THREE.MeshBasicMaterial();
  const papi=Array.from({length:4},()=>new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial()));
  assert(airport.scenery.fixedNight,id);
  const approachLighting=kansaiApproachLights(airport);
  const update=airportLights({airport,group,departurePlan,approachLighting,features:airport.data.osm.features,
   local:coords=>coords.map(pair=>airport.project(...pair)),water,white,yellow,papi});
  const root=group.children[0],points=root.children.filter(o=>o.isPoints);
  assert.equal(points.length,2);
  const xyz=points[0].geometry.attributes.position;
  assert(xyz.count>500&&xyz.array.every(Number.isFinite));
  if(approachLighting){
   const actual=[];
   for(let i=0;i<xyz.count;i++)if(Math.abs(xyz.getX(i))<=15&&xyz.getZ(i)>=30&&xyz.getZ(i)<=900&&xyz.getY(i)>1)
    actual.push([xyz.getX(i),xyz.getY(i),xyz.getZ(i)]);
   assert.deepEqual(actual,approachLighting.lamps.map(({x,y,z})=>[x,Math.fround(y),z]));
  }
  const flood=root.children.find(o=>o.isPointLight);
  if(departurePlan)assert.deepEqual(flood.position.toArray(),[departurePlan.stand.x,23,departurePlan.stand.z]);
  update({night:false});
  assert(!root.visible);
  papi[0].material.color.set('#ff5544');
  update({night:true});
  assert(root.visible);
  assert.equal(water.emissive.getHex(),id.startsWith('lax')?0x091829:0);
  assert.notEqual(water.color.getHexString(),'728e8c');
  assert.equal(new THREE.Color().fromBufferAttribute(points[1].geometry.attributes.color,0).getHexString(),'ff5544');
  update({night:false});
  assert(!root.visible);
  assert.equal(water.emissive.getHex(),0);
  assert.deepEqual([water,white,yellow].map(m=>m.color.getHexString()),['728e8c','e6e5d9','d1b35a']);
 }
});

import {createCloudQuality,hiddenTerrainBelow,sampleClouds} from '../src/views/dynamic-clouds.js';
import {createFlight,FT} from '../src/flight.js';
import {updateVisualReferences} from '../src/sim/systems.js';

test('airport overview clears both cloud passes without clearing weather or changing the next flight frame',()=>{
 const airport=airportOf('daxing'),s=createFlight(null,{levelId:'pkx-pvg',operationsSeed:170,randomEvents:false});
 const {scene,camera,env,runway,loaded}=fixture(airport.id);
 const sky=new THREE.Texture();
 loaded(sky);
 const mesh=camera.getObjectByName('dynamic-clouds'),u=mesh.material.uniforms;
 const eye={x:airport.viewCenter.x+Math.sin(.55)*2100,y:1250,z:airport.viewCenter.z+Math.cos(.55)*2100};
 const live=sampleClouds(s,eye,airport),overview=sampleClouds(s,eye,airport,true);
 assert.equal(live.inside,1);
 assert(live.mid>0);
 for(const k of ['base','top','level','altitude','coverage','u','v','shear'])assert.equal(overview[k],live[k],k);
 for(const night of [false,true])for(const visibility of [42000,550]){
  const {atmosphere,surface}=environmentInputs({visibility},0,night);
  const range=atmosphereRange(live.altitude,atmosphere,300000);
  const draw=field=>env.update(atmosphere,surface,runway,range,field,+night);
  draw(live);
  const density=scene.fog.density,light=scene.environmentIntensity;
  assert(density>.009);
  draw(overview);
  assert.equal(scene.fog.density,range.density);
  assert.equal(scene.environment,sky);
  assert.equal(scene.environmentIntensity,light);
  assert(mesh.visible&&u.mid.value<0);
  assert.equal(u.inside.value,0);
  assert.equal(u.blanket.value,0);
  draw(sampleClouds(s,eye,airport));
  assert.equal(scene.fog.density,density);
  assert.equal(u.inside.value,1);
  assert.equal(u.mid.value,live.mid);
 }
 const wet={...s,weather:{...s.weather,overcast:1},operationsSeed:42};
 const high={...eye,y:8000};
 assert(Number.isFinite(hiddenTerrainBelow(sampleClouds(wet,high,airport))));
 assert.equal(hiddenTerrainBelow(sampleClouds(wet,high,airport,true)),-Infinity);
 env.dispose();
});

test('seeded cloud floor, depth and drift stay continuous through both faces in either direction',()=>{
 const s=createFlight(null,{levelId:'takeoff',operationsSeed:44});
 const initial=sampleClouds(s,s);
 for(let operationsSeed=0;operationsSeed<100;operationsSeed++){
  const f=sampleClouds({...s,operationsSeed},s);
  assert(f.base*FT>=2000&&f.base*FT<=6000);
  assert((f.top-f.base)*FT>=1500&&(f.top-f.base)*FT<=4500);
 }
 assert.notEqual(initial.u,sampleClouds({...s,operationsSeed:45},s).u);
 const moved=sampleClouds({...s,time:10},s);
 assert.notEqual(initial.u,moved.u);
 assert.deepEqual(initial,sampleClouds(s,s));
 const {camera,env,scene,runway}=fixture();
 const mesh=camera.getObjectByName('dynamic-clouds'),uniforms=mesh.material.uniforms;
 const {atmosphere,surface}=environmentInputs(s.weather,0);
 const at=level=>{
  const y=initial.base+(initial.top-initial.base)*level;
  const f=sampleClouds(s,{x:s.x,z:s.z,y});
  env.update(atmosphere,surface,runway,null,f,0);
  return scene.fog.density;
 };
 const levels=[-.2,0,.2,.5,.8,1,1.2];
 const samples=levels.map(at);
 assert(samples[0]<samples[1]&&samples[1]<samples[2]&&samples[2]<samples[3]);
 assert(samples[3]>.008&&samples[4]>samples[5]&&samples[5]>samples[6]);
 assert.deepEqual(levels.reverse().map(at),samples.reverse());
 for(let i=-20;i<120;i++)assert(Math.abs(at(i/100)-at((i+1)/100))<.0003);
 assert.equal(uniforms.detail.value,0);
 let freed=0;
 for(const item of [uniforms.clouds.value,mesh.geometry,mesh.material])item.addEventListener('dispose',()=>freed++);
 env.dispose();env.dispose();assert.equal(freed,3);assert.equal(mesh.parent,null);
});

test('foreground FPS, hysteresis, minimum residence, interruptions and user cap',()=>{
 const quality=createCloudQuality();
 let now=0;
 const frames=(n,ms)=>{for(let i=0;i<n;i++)quality.frame(now+=ms);};
 for(let i=0;i<4;i++){frames(25,50);quality.interrupt();now+=30000;}
 assert.equal(quality.detail,1);
 frames(65,50);assert.equal(quality.detail,0);
 frames(500,16);assert.equal(quality.detail,0);
 frames(240,25);assert.equal(quality.detail,0);
 frames(200,16);assert.equal(quality.detail,1);
 frames(300,25);assert.equal(quality.detail,1);
 quality.setLimit('low');frames(1200,16);assert.equal(quality.detail,0);
});

test('holes, unknown cover and approaching descent never suppress terrain',()=>{
 const field={altitude:6000,top:2000,base:950,blanket:1};
 assert.equal(hiddenTerrainBelow(field),850);
 for(const f of [null,{...field,blanket:.99999},{...field,altitude:3499}])assert.equal(hiddenTerrainBelow(f),-Infinity);
 assert.equal(hiddenTerrainBelow({...field,altitude:3800},-15),-Infinity);
});

test('ordinary cloud sampling leaves decision height, visibility and dedicated storm layers alone',()=>{
 const s=createFlight(null,{levelId:'low-visibility'});
 Object.freeze(s.weather);
 for(const [y,z,expected] of [[120,300,false],[80,600,false],[80,300,true]]){
  Object.assign(s,{x:0,y,z});updateVisualReferences(s);
  assert.equal(s.systems.visualReferences,expected);
  Object.freeze(s.systems);
  assert.equal(sampleClouds(s,s).base,110);
  s.systems={...s.systems};
 }
 for(const airportId of ['af447','michoud-1988-v2']){
  const f=fixture(airportId);
  assert.equal(sampleClouds({airportId},s),null);
  assert(!f.camera.getObjectByName('dynamic-clouds'));f.env.dispose();
 }
});
