import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {LAX,seaAt} from '../src/airports/registry.js';
import {surfaceHeight} from '../src/terrain/heightfield.js';
import {cityRay} from '../src/terrain/city-obstacles.js';
import {batchCityGeometry} from '../src/airports/lax-city-world.js';
import {pierLayout} from '../src/airports/lax-pier-layout.js';
import {buildSantaMonicaPier,pierCityData} from '../src/airports/lax-santa-monica-pier.js';

const heightAt=(x,z)=>surfaceHeight(x,z,LAX);
const args={airport:LAX,project:LAX.project,elevationM:LAX.elevationM,heightAt};
const {point,level,panels,sea,deck,wheel,buildings,track}=pierLayout(args);
const grade=(u,v)=>{const {x,z}=point(u,v);return heightAt(x,z);};

test('Ocean Avenue joins the raised approach and the pier spans the actual Santa Monica shoreline',()=>{
 const [bridge]=panels;
 assert.ok(Math.abs(level(bridge.a)-grade(bridge.a,26)-2.97)<.2);
 assert.equal(bridge.b,panels[1].a);
 assert.equal(panels[4].b,panels[6].a);
 assert.equal(panels[6].r-panels[6].l,11);
 assert.ok(deck>sea+7&&deck<sea+9);
 let wet=0,dry=0;
 for(const {a,b,l,r,rows} of panels){
  for(const x of [a,b])for(const z of [l,r])assert.ok(level(x)>grade(x,z)+.6);
  for(const {u,top,piles} of rows)for(const {v,bottom} of piles){
   const {x,z}=point(u,v);
   assert.ok(bottom<grade(u,v)&&top>grade(u,v)&&top<level(u));
   if(seaAt('lax',x,z)){
    assert.ok(bottom<sea-1&&top>sea+6&&u>200);
    wet++;
   }else dry++;
  }
 }
 assert.ok(wet>350&&dry>800);
 for(const {u,v,w,d} of buildings)for(const x of [u-w/2,u+w/2])for(const z of [v-d/2,v+d/2]){
  assert.ok(panels.some(({a,b,l,r})=>x>=a&&x<=b&&z>=l&&z<=r));
 }
});

test('wheel, two helices, arcade and pier head agree with projected contact independently of render distance',()=>{
 assert.equal(wheel.radius*2,85*.3048);
 assert.ok(wheel.hub>wheel.radius+2);
 assert.equal(Math.max(...track.map(p=>p[1])),55*.3048);
 for(const center of [171,269])assert.ok(track.filter(([x])=>Math.abs(x-center)<=14).length>=21);
 const {x,z}=point(wheel.u,wheel.v),geo=LAX.unproject(x,z);
 assert.ok(Math.abs(geo.latitude-34.00823)<.00005&&Math.abs(geo.longitude+118.49782)<.00005);
 const ray=(u,v)=>cityRay({...point(u,v),y:deck+60},{...point(u,v),y:sea});
 assert.equal(ray(wheel.u,wheel.v).obstacle.name,'Pacific Wheel');
 assert.equal(ray(172,0).obstacle.name,'Playland Arcade');
 assert.equal(ray(414,40).obstacle.name,'Mariasol');
 assert.equal(ray(320,-12),null);
 assert.equal(grade(wheel.u,wheel.v),sea);
});

test('batched pier retains one depth-tested body and independent lighting through both LOD boundaries',()=>{
 const group=new THREE.Group(),pier=buildSantaMonicaPier({...args,THREE,group});
 batchCityGeometry(group,new Set());
 const [body,detail,lights,points]=pier.root.children;
 for(const mesh of pier.root.children){
  assert.ok(mesh.material.depthTest);
  for(const a of Object.values(mesh.geometry.attributes))assert.ok(a.array.every(Number.isFinite));
 }
 assert.ok(body.material.depthWrite&&!lights.visible&&!points.visible);
 const {x,z}=point(218,-12);
 for(const [distance,near] of [[950,false],[670,false],[625,true],[665,true],[700,false]]){
  pier.update({position:{x:x+distance,y:deck,z}});
  assert.equal(detail.visible,near);
  assert.ok(body.visible&&body.parent===pier.root);
  for(const enabled of [true,false]){
   pier.setNight(enabled);
   assert.equal(lights.visible,enabled);
   assert.equal(points.visible,enabled);
  }
 }
 for(const m of pier.root.children){m.geometry.dispose();m.material.dispose();}
});

test('pier replacements preserve source arrays and unrelated district cache identities',()=>{
 const source=[{id:'way/336889636',height:18},{id:'way/336889647',height:6}];
 const data=pierCityData({building:i=>source[i],candidates:()=>source});
 assert.equal(data.building(0).height,0);
 assert.equal(source[0].height,18);
 assert.equal(data.building(1),source[1]);
 assert.deepEqual([...data.candidates()],[source[1]]);
 assert.ok(data.modelVariant({members:[{id:'5:-7'}]}));
 assert.equal(data.modelVariant({id:'4:-7'}),'');
});
