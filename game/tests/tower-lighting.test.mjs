import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as models from '../src/airports/airport-models.js';
import {AIRPORTS,airportOf} from '../src/airports/registry.js';
import {terrainHeight} from '../src/terrain/heightfield.js';
import {cityRay} from '../src/terrain/city-obstacles.js';

const inventory={
 daxing:['way/729423812','way/814584229'],xiaoshan:['way/1177045534'],
 changi:['way/173010406'],kansai:['way/405047733'],jfk:['node/5561856349'],
 lax:['way/534332717'],lga:['way/647215656'],shuangliu:['way/588616650','way/1352940138'],
 hongqiao:['way/1576039982'],pudong:['way/469352132','way/958378356'],
 hongkong:['way/1340966757','way/280219259','way/393439479'],
};
function check(airport){
 const id=airport.baseAirportId||airport.id,group=new THREE.Group(),features=airport.data.osm.features;
 const height=(x,z)=>terrainHeight(x,z,airport.id);
 const model=models[airport.scenery.airportModel]({THREE,group,airport,project:airport.project,terrainHeight:height,features});
 if(id==='lga')assert(model.excludeFeatureIds.includes('way/284852152'));
 group.updateMatrixWorld(true);
 const beacons=[],windows=[],panes=[],shafts=[];
 group.traverse(o=>{
  if(o.name==='ATC-obstruction')beacons.push(o);
  if(o.name==='ATC-distant-windows')windows.push(o);
  if(o.material?.name==='ATC-glazing')panes.push(o);
  if(o.material?.name==='ATC-uplight')shafts.push(o);
 });
 const expected=(airport.regionAirports||[id]).flatMap(owner=>inventory[owner].filter(key=>owner===id||features.some(f=>f.id===key)));
 assert.equal(beacons.length,expected.length);
 assert.equal(windows.length,expected.length);
 assert.equal(shafts.length,expected.length);
 assert.equal(panes.length,expected.length+Number(expected.includes('node/5561856349'))+2*Number(id==='changi'));
 const positions=new Map();
 for(const light of beacons){
  const {owner,sourceId}=light.userData;
  assert(inventory[owner].includes(sourceId)&&expected.includes(sourceId)&&!positions.has(sourceId),sourceId);
  const bulbs=light.geometry.attributes.position;
  const flat=['hongkong','shuangliu','pudong','hongqiao','lga'].includes(owner);
  assert(flat?bulbs.count>=4:bulbs.count===1);
  for(let i=0;i<bulbs.count;i++){
   assert.equal(bulbs.getY(i),0);
   const radius=Math.hypot(bulbs.getX(i),bulbs.getZ(i));
   assert(flat?radius>5&&radius<65:radius===0);
  }
  const source=features.find(f=>f.id===sourceId),p=light.getWorldPosition(new THREE.Vector3());
  const points=(source.obstaclePosition?[source.obstaclePosition]:source.geometry).map(v=>airport.project(...v));
  for(const axis of ['x','z']){
   const values=points.map(q=>q[axis]);
   assert(p[axis]>=Math.min(...values)-.1&&p[axis]<=Math.max(...values)+.1,sourceId);
  }
  const cab=windows.find(o=>o.userData.sourceId===sourceId);
  const q=cab.getWorldPosition(new THREE.Vector3());
  assert(Math.hypot(q.x-p.x,q.z-p.z)<.01&&q.y<p.y&&q.y>height(p.x,p.z)+30,sourceId);
  if(flat){
   const hit=cityRay({...p,y:p.y+10},{...p,y:p.y-3},airport);
   assert(hit?.obstacle.id.startsWith(sourceId)&&Math.abs(hit.top+.45-p.y)<.02,sourceId);
  }
  if(source.obstaclePosition)assert(Math.abs(p.y+airport.elevationM-source.obstacleElevationFtAMSL*.3048-.45)<.001);
  const geo=airport.unproject(p.x,p.z);
  positions.set(sourceId,geo);
  if(!airport.baseAirportId&&owner===id)console.log(owner,sourceId,...[geo.longitude,geo.latitude].map(v=>v.toFixed(6)),...[height(p.x,p.z),q.y,p.y].map(v=>(v+airport.elevationM).toFixed(2)));
 }
 for(const night of [false,true,true,false]){
  model.setNight(night);
  for(const p of [...beacons,...windows]){
   assert.equal(p.visible,night);
   assert(p.material.depthTest&&!p.material.depthWrite);
  }
  for(const mesh of [...panes,...shafts]){
   const m=mesh.material;
   assert.notEqual(m,model.glass);
   assert.equal(m.emissive.getHex()!==0,night);
   assert(m.emissiveMap.generateMipmaps&&m.defines.USE_UV!==undefined);
   if(panes.includes(mesh)){
    assert(m.roughness<.5&&m.metalness>0);
    const pixels=m.emissiveMap.image.data;
    let dark=0,lit=0;
    for(let i=0;i<pixels.length;i+=4){if(!pixels[i])dark++;if(pixels[i]>100)lit++;}
    assert(dark>pixels.length/12&&lit>100);
   }else assert(m.emissive.r<.15);
  }
 }
 group.traverse(o=>{o.geometry?.dispose();o.material?.emissiveMap?.dispose();o.material?.dispose();});
 return positions;
}
for(const base of AIRPORTS)test(base.id+' tower source, glazing, height and night cycle',()=>{
 const first=check(base);
 if(base.regionAirports||base.data.structures||base.id==='shuangliu'){
  const runway=base.data.runways.flatMap(r=>r.ends).find(e=>e.id!==base.runway.id);
  const other=check(airportOf({id:base.id,runwayId:runway.id}));
  for(const [id,p] of first){
   const q=other.get(id);
   assert(Math.hypot(q.latitude-p.latitude,q.longitude-p.longitude)<.00002,id);
  }
 }
});
