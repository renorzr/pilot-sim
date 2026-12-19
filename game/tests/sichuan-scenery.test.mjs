import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {SHUANGLIU} from '../src/airports/registry.js';
import {mountainPatch,inMountainPatch,mountainSurfaceHeight,createMountainPatchGeometry,cutMountainPatchHole} from '../src/terrain/mountain-surface.js';
import {terrainHeight,vertexHeight} from '../src/terrain/heightfield.js';

test('250 m mountain surface agrees with rendered triangle rays, including stitched boundaries',()=>{
 const geometry=createMountainPatchGeometry(THREE),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),mesh=new THREE.Mesh(geometry,material);mesh.updateMatrixWorld(true);
 try{for(const[x,z]of[[-102345,4567],[-136000,1000],[-32000,-553],[-84200,16111],[-60037,-40000],[-80000,40000]]){
  assert(inMountainPatch(x,z,'shuangliu'));assert(!inMountainPatch(x,z,'lax'));
  const hit=new THREE.Raycaster(new THREE.Vector3(x,12000,z),new THREE.Vector3(0,-1,0)).intersectObject(mesh)[0];assert(hit);
  assert(Math.abs(hit.point.y-terrainHeight(x,z,'shuangliu'))<.025);assert(Math.abs(mountainSurfaceHeight(x,z)-terrainHeight(x,z,'shuangliu'))<.001);
 }}finally{geometry.dispose();material.dispose();}
});
test('base terrain excludes every detail-patch triangle so mountain surfaces do not overlap or flicker',()=>{
 const geometry=new THREE.PlaneGeometry(320000,260000,640,520);geometry.rotateX(-Math.PI/2);const original=geometry.index.count;cutMountainPatchHole(geometry);assert(geometry.index.count<original);
 const p=geometry.attributes.position,index=geometry.index.array;
 for(let i=0;i<index.length;i+=3){const x=(p.getX(index[i])+p.getX(index[i+1])+p.getX(index[i+2]))/3,z=(p.getZ(index[i])+p.getZ(index[i+1])+p.getZ(index[i+2]))/3;assert(!inMountainPatch(x,z,'shuangliu'));}
 geometry.dispose();
});
test('detail patch stays outside the city overlay and preserves airport and urban surface heights',()=>{
 assert(mountainPatch.bounds[2]< -30500);assert.equal(mountainPatch.stepM,250);assert.equal(mountainPatch.source.sourceZoom,10);assert(mountainPatch.source.tiles.length>10);
 for(const[x,z]of[[0,-1000],[15500,7000],[-22000,16444],[-30000,-1000]]){
  assert(!inMountainPatch(x,z,'shuangliu'));
  const gx=Math.floor((x+160000)/500)*500-160000,gz=Math.floor((z+130000)/500)*500-130000,u=(x-gx)/500,v=(z-gz)/500;
  const a=vertexHeight(gx,gz,'shuangliu'),b=vertexHeight(gx,gz+500,'shuangliu'),c=vertexHeight(gx+500,gz+500,'shuangliu'),d=vertexHeight(gx+500,gz,'shuangliu');
  const expected=u+v<=1?a+(d-a)*u+(b-a)*v:c+(b-c)*(1-u)+(d-c)*(1-v);assert(Math.abs(terrainHeight(x,z,'shuangliu')-expected)<.001);
 }
});
test('regional corridor imagery covers the complete escape route and has a verified local source asset',async()=>{
 const meta=JSON.parse(await readFile(new URL('../src/airports/data/sichuan-ground-v1.json',import.meta.url))),bytes=await readFile(new URL('../../public/'+meta.path,import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),meta.sha256);assert.equal(bytes.length,meta.bytes);assert.equal(meta.sourceNativeGsdM,10);assert(meta.source.items.length>=6);assert(meta.captureDates.every(d=>d==='2026-05-05'));
 for(const[lon,lat]of[[102.90,30.65],[103.12,30.65],[103.4,30.65],[103.68699646,30.64830017],[103.95,30.57]]){const[s,w,n,e]=meta.bounds;assert(lon>w&&lon<e&&lat>s&&lat<n);}
 assert(meta.path.startsWith('assets/cities/shuangliu/'));assert(meta.bounds[3]-meta.bounds[1]>2);
});

test('the source patch boundary rotates with the selected runway frame',async()=>{
 const {airportOf,airportRunwayId,runwayOptions}=await import('../src/airports/registry.js');
 const base=airportOf('shuangliu');
 for(const {id} of runwayOptions(base)){
  const airport=airportOf(airportRunwayId(base,id));
  for(const [x,z,expected] of [[-102345,4567,true],[-32000,-553,true],[0,0,false]]){
   const geo=base.unproject(x,z),point=airport.project(geo.longitude,geo.latitude);
   assert.equal(inMountainPatch(point.x,point.z,airport.id),expected,airport.id);
   if(expected)assert(Math.abs(terrainHeight(point.x,point.z,airport)-mountainSurfaceHeight(x,z))<.001);
  }
 }
});
