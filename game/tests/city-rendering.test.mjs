import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {airportOf} from '../src/airports/registry.js';
import {updateNightClip} from '../src/airports/scenery-config.js';
import {districtPoints,lightRange,roadLamps} from '../src/airports/city-night-lighting.js';
import {configureDenseCityMaterial} from '../src/airports/dense-city-render.js';
import {mappedCacheNamespaces} from '../src/airports/city-persistent-cache.js';
import {loadRunwayCity} from '../src/regions/runway-city.js';
import {loadMappedCity} from '../src/airports/mapped-city-world.js';

test('city clipping and traffic follow independent ranges without named landmarks',()=>{
 const camera=new THREE.PerspectiveCamera(45,1,1,30000);
 const profile={maxRange:36000,clipMargin:700};
 updateNightClip(camera,30000,profile,true);
 assert.equal(camera.far,36700);
 updateNightClip(camera,30000,profile,false);
 assert.equal(camera.far,30000);
 const range={local:[2000,4000],arterial:[5000,8000],stride:4};
 assert.equal(lightRange(true,4,range),8000);
 assert.equal(lightRange(false,0x80000000,range),3000);
 for(const id of ['pudong','hongqiao','lax']){
  const lights=airportOf(id).scenery.nightLights;
  assert.equal(lightRange(true,8,lights.vehicles),16500);
  assert.equal(lights.district[1],id==='lax'?28500:16500);
 }
});

test('shader keys include actual transfer distances, wall densities and roof shader',()=>{
 const airport=airportOf('lax'),base=airport.scenery.nightLights;
 function keys(profile,sampleFunction=''){
  const group=new THREE.Group(),wall=new THREE.MeshStandardMaterial();
  const windows=districtPoints(group,[],[],profile),street=roadLamps(group,[],{profile});
  configureDenseCityMaterial(wall,{airport:{...airport,scenery:{nightLights:profile}},
   bounds:[33,-119,35,-117],uniforms:{cityNight:{value:true}},sampleFunction});
  try{
   const shader={...THREE.ShaderLib.points,uniforms:{}};
   windows.material.onBeforeCompile(shader);
   assert(shader.fragmentShader.includes(profile.district[1]+'.,lightDistance'));
   return [windows.material,street.material,wall].map(m=>m.customProgramCacheKey());
  }finally{
   for(const o of group.children){o.geometry.dispose();o.material.dispose();}
   wall.dispose();
  }
 }
 const a=keys(base),b=keys({...base,handover:[900,3000]});
 assert.notEqual(a[0],b[0]);
 assert.notEqual(a[2],b[2]);
 assert.notEqual(a[1],keys({...base,district:[10000,20000]})[1]);
 assert.notEqual(a[2],keys({...base,facade:[.25,.3,.4]})[2]);
 assert.notEqual(a[2],keys(base,'different roof sample')[2]);
 assert.deepEqual(a,keys({...base}));
});

test('Shanghai shares decoded arrays but keeps model datums and revisions separate',()=>{
 const keys=airport=>mappedCacheNamespaces(airport,{sha256:'fixture'},airport.region.id);
 const east=airportOf('pudong'),west=airportOf(airportOf('hongqiao').sceneryAirportId);
 assert.equal(east.scenery.citySource,west.scenery.citySource);
 assert.equal(keys(east).sourceNamespace,keys(west).sourceNamespace);
 assert.notEqual(keys(east).namespaces.models,keys(west).namespaces.models);
 assert.notEqual(keys(east).namespaces.models,keys({...east,scenery:{citySource:{...east.region,revision:99}}}).namespaces.models);
});

test('late runway-frame load cannot publish a group or replace terrain UVs',async()=>{
 const scene=new THREE.Scene(),geometry=new THREE.PlaneGeometry(),uv=geometry.attributes.uv;
 const options={airport:airportOf('hongqiao'),camera:new THREE.PerspectiveCamera(),scene,terrain:{geometry}};
 let current=true,release,disposed=0;
 options.isCurrent=()=>current;
 const pending=loadRunwayCity(options,async({airport})=>{
  assert.equal(airport.id,'hongqiao-source');
  await new Promise(resolve=>{release=resolve;});
  return {dispose(){disposed++;}};
 });
 assert.equal(scene.children.length,0);
 current=false;
 release();
 await assert.rejects(pending,{name:'AbortError'});
 assert.equal(scene.children.length,0);
 assert.equal(disposed,1);
 assert.equal(geometry.attributes.uv,uv);
 await assert.rejects(loadMappedCity(options),{name:'AbortError'});
 geometry.dispose();
});
