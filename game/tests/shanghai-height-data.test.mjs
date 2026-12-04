import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {decodeDenseCity} from '../src/airports/dense-city-data.js';
import {createDenseGeometry} from '../src/airports/dense-city-render.js';
import {shanghaiCityData} from '../src/airports/shanghai-landmarks.js';
import {airportOf} from '../src/airports/registry.js';
import {sceneryFrame,bridgeObstacleIndex} from '../src/regions/scenery-frame.js';
import {installDenseCity,cityRay} from '../src/terrain/city-obstacles.js';
import {surfaceHeight} from '../src/terrain/heightfield.js';
let loaded;
const dataset=()=>loaded??=(async()=>{const dir=new URL('../../public/assets/cities/pudong/',import.meta.url),manifest=JSON.parse(await readFile(new URL('buildings-v1.json',dir))),raw=gunzipSync(await readFile(new URL('buildings-v1.bin.gz',dir))),data=decodeDenseCity(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),manifest);let target;for(let i=0;i<data.count;i++){const b=data.building(i,false);if(b.id==='way/1371593537'){target=b;break;}}assert(target);return{data,manifest,target};})();
test('the malformed Hongqiao A-building floor string produces a bounded estimated building, preserving real tall landmarks',async()=>{
 const{data,manifest,target}=await dataset();assert.equal(target.heightSource,2);assert(Math.abs(target.topY-surfaceHeight(target.cx,target.cz,'pudong')-58.27)<.01);assert.equal(manifest.heightValidation.maximumLevels,200);
 const expected=new Map([['way/165792123',632],['way/10691100',492],['way/376075961',420.5]]);
 for(let i=0;i<data.count;i++){const b=data.building(i,false);assert(b.height<633,'Unvalidated Shanghai super-tall '+b.id);if(expected.has(b.id)){assert(Math.abs(b.height-expected.get(b.id))<.2,b.id);expected.delete(b.id);}}
 assert.equal(expected.size,0);
});
for(const id of ['pudong','hongqiao','hongqiao@36R'])test(`${id}: the corrected roof and collision match, with no remaining column at 200 metres`,async()=>{
 const{data,target}=await dataset(),actual=airportOf(id),source=airportOf('pudong'),toLocal=sceneryFrame(source,actual),toSource=sceneryFrame(actual,source),adapted=shanghaiCityData(data,actual),b=adapted.building(target.index),tile={start:b.index,count:1,minX:b.minX,maxX:b.maxX,minZ:b.minZ,maxZ:b.maxZ},geometry=createDenseGeometry(adapted,tile,1),mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),root=new THREE.Group();
 mesh.position.set(geometry.userData.origin.x,0,geometry.userData.origin.z);root.matrixAutoUpdate=false;root.matrix.fromArray(toLocal.elements);root.add(mesh);root.updateMatrixWorld(true);const p=toLocal.point({x:b.cx,z:b.cz,y:1000}),end={...p,y:b.baseY-10},remove=installDenseCity(bridgeObstacleIndex(adapted,toSource,toLocal),id);
 try{const physical=cityRay(p,end,id),visible=new THREE.Raycaster(new THREE.Vector3(p.x,p.y,p.z),new THREE.Vector3(0,-1,0)).intersectObject(root,true)[0];assert(physical&&visible);assert.equal(physical.obstacle.id,b.id);assert(Math.abs(physical.top-b.topY)<.02);assert(Math.abs(physical.distance-visible.distance)<.02);
 const a=toLocal.point({x:b.minX-30,z:b.cz,y:200}),c=toLocal.point({x:b.maxX+30,z:b.cz,y:200});assert.equal(cityRay(a,c,id),null);
 }finally{remove();geometry.dispose();mesh.material.dispose();}
});
