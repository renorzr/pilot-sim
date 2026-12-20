import * as THREE from 'three';
import {terrainHeight} from '../terrain/heightfield.js';
import {operationsPlan,liveries} from './airport-operations.js';
import {standTraffic} from '../traffic/dispatch.js';
import {airliner,airbridge,serviceVehicle,registration,footprint,cabinWindows} from './operations-models.js';

export function createAirportOperations(root,airport){
 const group=new THREE.Group();
 group.name='apron-operations';
 root.add(group);
 const solid=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
 const lamp=new THREE.MeshBasicMaterial({toneMapped:false});
 const windows=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,toneMapped:false});
 const shadow=new THREE.MeshBasicMaterial({color:0x111522,opacity:.24,transparent:true,
  depthWrite:false,polygonOffset:true,polygonOffsetUnits:-10,side:THREE.DoubleSide});
 const batches=new Map(),frustum=new THREE.Frustum(),sphere=new THREE.Sphere();
 const local=new THREE.Matrix4(),world=new THREE.Matrix4(),color=new THREE.Color();
 let plan,key;
 function batch(name,geometry,material=solid){
  if(!batches.has(name)){
   const mesh=new THREE.InstancedMesh(geometry(),material,plan.eligible*(name==='lights'?12:2));
   mesh.name=name;
   mesh.frustumCulled=false; // Per stand, before submitting either LOD.
   mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   mesh.count=0;
   group.add(mesh);
   batches.set(name,mesh);
  }
  return batches.get(name);
 }
 function put(mesh,matrix,tint){
  mesh.setMatrixAt(mesh.count,matrix);
  if(tint!==undefined)mesh.setColorAt(mesh.count,color.setHex(tint));
  mesh.count++;
 }
 function place(s,x,y,z,rotation=0,w=1,h=1,l=1){
  local.makeRotationY(rotation).scale(scale.set(w,h,l)).setPosition(x,y,z);
  return world.multiplyMatrices(s.base,local);
 }
 const scale=new THREE.Vector3();
 function prepare(seed,night){
  plan=operationsPlan(airport,seed,night);
  for(const s of plan?.stands??[]){
   s.y=terrainHeight(s.x,s.z,airport.id)+.07;
   s.base=new THREE.Matrix4().makeRotationY(-s.yaw).setPosition(s.x,s.y,s.z);
   s.airframe=place(s,0,0,0,0,s.span/36,s.span>36?1.45:1,s.length/38).clone();
   if(s.bridge){
    const point=airport.project(...airport.data.structures.bridges[s.bridge].posts.at(-1));
    const fixed=airport.data.osm.features.find(f=>f.id===s.bridge).architecture;
    const pier=terrainHeight(point.x,point.z,airport.id)+fixed.baseAboveGroundM+fixed.heightM/2-s.y;
    const end=new THREE.Vector3(point.x,0,point.z).applyMatrix4(s.base.clone().invert());
    const door=-s.length*.346,dx=-s.span/18-end.x,dz=door-end.z;
    // Shear, keeping the two end faces vertical at different sill levels.
    const cabin=s.span>36?5.8:4.32;
    s.link=place(s,end.x+dx/2,(pier+cabin)/2,door-dz/2,-Math.atan2(dz,dx),Math.hypot(dx,dz)).clone();
    s.link.elements[1]=cabin-pier;
   }
  }
 }
 function vehicles(s,v,night,detail){
  if(v.state==='idle')return;
  const mesh=batch(detail?v.kind:v.kind+'-mid',()=>serviceVehicle(v.kind,v.length,detail));
  put(mesh,place(s,v.x,0,v.z,v.side*Math.PI/2));
  if(!v.lights&&!v.beacon)return;
  const bulbs=batch('lights',()=>new THREE.BoxGeometry(.19,.19,.32),lamp);
  function light(along,y,cross,rgb){
   put(bulbs,place(s,v.x+v.side*along,y,v.z+cross),rgb);
  }
  if(v.lights)for(const side of [-1,1]){
   light(-.04,.83,side*.81,0xfff9d0);
   light(v.length,.73,side*.81,v.state==='reverse'?0xffffff:0xff2412);
  }
  if(v.beacon)light(.98,({bus:3.24,baggage:1.64,tug:1.64,patrol:1.8,belt:3.06,stairs:3.46})[v.kind]??2.6,0,0xffa000);
  if(v.work&&night)light(-.08,1.34,0,0xffcf68);
 }
 function update(state,camera,night){
  const seed=state.operationsSeed??0,next=seed+'/'+night;
  if(next!==key){prepare(seed,night);key=next;}
  if(!plan)return;
  for(const mesh of batches.values())mesh.count=0;
  frustum.setFromProjectionMatrix(local.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const s of plan.stands){
   const {plane,job,road}=standTraffic(s,state,night);
   if(road){
    sphere.center.set(road.x,terrainHeight(road.x,road.z,airport.id)+.07,road.z);
    sphere.radius=road.length+2;
    const d=camera.position.distanceToSquared(sphere.center);
    if(d<1150**2&&frustum.intersectsSphere(sphere)){
     // Vehicle geometry has its origin on the front bumper, nose towards -Z.
     const base=new THREE.Matrix4().makeRotationY(-road.yaw-Math.PI/2).setPosition(sphere.center);
     vehicles({base},{...road,x:0,z:0,side:1},night,d<360**2);
    }
   }
   let body=s.airframe;
   const p=plane??s;
   const y=plane?terrainHeight(p.x,p.z,airport.id)+.07:s.y;
   sphere.center.set(p.x,y+5,p.z);
   sphere.radius=s.radius+2;
   const d=camera.position.distanceToSquared(sphere.center);
   if(d>6200**2||!frustum.intersectsSphere(sphere))continue;
   if(plane)body=local.makeRotationY(-p.yaw).scale(scale.set(s.span/36,s.span>36?1.45:1,s.length/38)).setPosition(p.x,y,p.z);
   const near=d<850**2,detail=d<360**2;
   put(batch(near&&!detail?'body-mid':'body'+near,()=>airliner(near,false,detail)),body);
   put(batch('paint'+near,()=>airliner(near,true)),body,liveries[s.carrier]);
   if(detail)put(batch(s.carrier,()=>registration(s.carrier)),body);
   if(d<1900**2)put(batch('contact',footprint,shadow),body);
   if(s.link&&!plane)put(batch('link',airbridge),s.link);
   if(d<1150**2){
    if(night)put(batch('cabin',cabinWindows,windows),body,
     job?.work?0xffdda3:job?.state==='idle'?0x514939:0xb99c7c);
    if(job)vehicles(s,job,night,detail);
   }
  }
  for(const mesh of batches.values()){
   mesh.visible=mesh.count>0;
   if(!mesh.visible)continue;
   mesh.instanceMatrix.needsUpdate=true;
   if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
 }
 return {update,stats(){
  if(!plan)return null;
  const {stands,...counts}=plan;
  return {...counts,calls:group.children.filter(m=>m.visible).length};
 },dispose(){
  group.removeFromParent();
  for(const mesh of batches.values()){mesh.dispose();mesh.geometry.dispose();}
  solid.dispose();lamp.dispose();windows.dispose();shadow.dispose();batches.clear();
 }};
}
