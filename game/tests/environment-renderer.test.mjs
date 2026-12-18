import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {kansaiApproachLights} from '../src/airports/kansai-approach-lights.js';
import {AIRPORTS,airportRunwayId,runwayOptions,airportOf} from '../src/airports/registry.js';
import {createEnvironmentRenderer,environmentInputs} from '../src/views/environment-renderer.js';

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
  return {scene,renderer,runway,env,ambient,lines:camera.children[0],update,loaded,changes:()=>changes};
}

test('day and wet training match the original camera rain, fog and light curves',()=>{
  const {scene,runway,env,ambient,lines,update,loaded,changes}=fixture();
  update({overcast:.2});
  assert.equal(scene.background.getHexString(),'a4c6e0');
  const sky=new THREE.Texture();
  loaded(sky);update({});
  assert.equal(changes(),1);
  assert.equal(scene.background,sky);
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
  assert.equal(scene.background,sky);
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
