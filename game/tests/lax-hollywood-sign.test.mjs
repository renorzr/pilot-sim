import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {LAX} from '../src/airports/registry.js';
import {cityLayout} from '../src/airports/city-layout.js';
import {surfaceHeight} from '../src/terrain/heightfield.js';
import {cityRay} from '../src/terrain/city-obstacles.js';
import {buildHollywoodSign} from '../src/airports/lax-hollywood-sign.js';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {selectImageryTiles} from '../src/airports/imagery-stream.js';
import {mountLee,batchCityGeometry} from '../src/airports/lax-city-world.js';

const layout=cityLayout(),letters=layout.sign;
const {x,z}=LAX.project(-118.3216354,34.1340456);
const east=LAX.project(-118.3206354,34.1340456);
const right=new THREE.Vector3(east.x-x,0,east.z-z).normalize();
const south=new THREE.Vector3(-right.z,0,right.x);
const normal=l=>new THREE.Vector3(-Math.sin(l.angle),0,Math.cos(l.angle));
const center=l=>new THREE.Vector3(l.x,l.bottom+6.858,l.z);

test('Mount Lee sign reads west to east from the south, with nine distinct pitches and gaps',()=>{
 assert.equal(letters.map(l=>l.letter).join(''),'HOLLYWOOD');
 assert.ok(Math.abs(Math.hypot(x,z)-22300)<100);
 let end;
 for(const [i,l] of letters.entries()){
  const dot=normal(l).dot(south),u=center(l).dot(right),half=l.width*dot/2;
  assert.ok(dot>.98);
  assert.ok(Math.abs(l.width-[10.21,10.06,9.45,9.45,10.67,12.12,10.06,10.06,10.06][i])<.01);
  if(i)assert.ok(Math.abs(u-half-end-[3.28,2.58,.86,.59,1.03,1.15,2.42,2.79][i-1])<.05);
  end=u+half;
  assert.ok(Math.abs(l.topY-l.bottom-13.716)<1e-6);
  const a=center(l).addScaledVector(normal(l),4),b=center(l).addScaledVector(normal(l),-5);
  assert.equal(cityRay(a,b,LAX.id)?.obstacle.id,l.obstacle.id);
  for(const {foot,anchor} of l.posts){
   for(const p of [foot,anchor]){
    assert.equal(p.y,surfaceHeight(p.x,p.z,LAX));
    assert.ok(p.y<l.bottom && p.y>l.obstacle.baseY);
    assert.ok(normal(l).dot(new THREE.Vector3(p.x-l.x,0,p.z-l.z))<-.2);
   }
   assert.ok(anchor.v<foot.v);
  }
 }
 assert.equal(cityLayout().sign,letters);
});

test('batched panels, cutouts, footings and persistent structure survive both LOD transitions',()=>{
 const group=new THREE.Group(),model=buildHollywoodSign(group,letters),sources=new Set();
 const {root,faces,supports,lod}=model;
 batchCityGeometry(group,sources);
 assert.equal(sources.size,3);
 assert.ok(model.triangles<15000);
 const ray=new THREE.Raycaster(),camera=new THREE.PerspectiveCamera();
 for(const [distance,level] of [[650,1],[375,1],[355,0],[10,0],[395,0],[420,1]]){
  camera.position.copy(root.position).addScaledVector(south,distance);
  camera.updateMatrixWorld();
  lod.update(camera);
  assert.equal(lod.getCurrentLevel(),level);
  assert.equal(lod.levels[0].object.visible,!level);
  assert.ok(faces.visible&&supports.visible&&faces.parent===root&&supports.parent===root);
  for(const l of letters){
   const at=(u,v)=>{
    const start=center(l).addScaledVector(normal(l),5);
    start.x+=u*Math.cos(l.angle);
    start.z+=u*Math.sin(l.angle);
    start.y+=v;
    ray.set(start,normal(l).negate());
    return ray.intersectObject(faces).length>0;
   };
   assert.equal(at(0,0),!['O','D','L'].includes(l.letter));
   if(['O','D','H','L'].includes(l.letter))assert.ok(at(-l.width*.35,0));
   if(l.letter==='L')assert.ok(at(l.width*.4,-5.5));
  }
 }
 const p=faces.geometry.attributes.position,v=new THREE.Vector3();
 for(let i=0;i<p.count;i++){
  v.fromBufferAttribute(p,i).applyMatrix4(faces.matrixWorld);
  assert.ok(v.y-surfaceHeight(v.x,v.z,LAX)>.48);
 }
 for(const l of letters)for(const pair of l.posts)for(const q of [pair.foot,pair.anchor]){
  // Shoot from below at each pad, off the column centreline.
  ray.set(new THREE.Vector3(q.x+.16,q.y-1,q.z),new THREE.Vector3(0,1,0));
  const hit=ray.intersectObject(supports)[0];
  assert.ok(hit&&Math.abs(hit.point.y-q.y+.25)<.002);
 }
 for(const g of sources)g.dispose();
 group.traverse(o=>{o.material?.map?.dispose();o.material?.dispose();});
});

test('Mount Lee detail matches its cache identity and is only selected near the hill',async()=>{
 const file=new URL('../../public/'+mountLee.path,import.meta.url);
 assert.equal((await stat(file)).size,mountLee.bytes);
 const hash=createHash('sha256');
 for await(const part of createReadStream(file))hash.update(part);
 assert.equal(hash.digest('hex'),mountLee.sha256);
 const [s,w,n,e]=mountLee.bounds;
 for(const l of letters){
  const p=LAX.unproject(l.x,l.z);
  assert.ok(w<p.longitude&&p.longitude<e&&s<p.latitude&&p.latitude<n);
 }
 const here={x,z},airport={x:0,z:0};
 assert.equal(selectImageryTiles([mountLee],LAX,here,here)[0],mountLee);
 assert.equal(selectImageryTiles([mountLee],LAX,airport,airport).length,0);
});
