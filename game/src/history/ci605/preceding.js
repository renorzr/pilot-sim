import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Presentation only. Cut from the touchdown tracking shot to the 920 m
// exit. The animated traffic is never installed in the live collision world.
export function precedingPose(t){
 if(t<10){
  const u=t-5;
  return {x:0,z:36-69*t+1.5*Math.max(0,u)**2,
   y:3.05+Math.max(0,-u)*2.55,pitch:Math.min(1,Math.max(0,1-u/2))*.063,yaw:0};
 }
 const d=(t-10)*10,r=31,a=Math.min(d/r,Math.PI/2);
 return {x:r*(Math.cos(a)-1)-Math.max(0,d-r*a),z:-920+r*(1-Math.sin(a)),y:3.05,pitch:0,yaw:a};
}

export function createPreceding(scene){
 const jet=new T.Group();
 jet.name='MD-82';jet.userData.eventAnimated=true;jet.visible=false;
 const ivory=0xf2f3ec,blue=0x205371,dark=0x17212a,metal=0x929ca3;
 const materials=new Map();
 function part(g,color,x,y,z){
  if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.54}));
  const m=new T.Mesh(g,materials.get(color));
  m.position.set(x,y,z);jet.add(m);return m;
 }
 function barrel(radius,length,color,x,y,z){
  return part(new T.CylinderGeometry(radius,radius,length,24),color,x,y,z);
 }
 function panel(outline,y,color){
  const shape=new T.Shape(outline.map(([x,z])=>new T.Vector2(x,-z)));
  part(new T.ExtrudeGeometry(shape,{depth:.22,bevelEnabled:false}),color,0,y,0).rotation.x=-Math.PI/2;
 }
 // Narrow single aisle, swept wings, two rear nacelles and a high T-tail.
 const profile=[[-22.4,.05],[-22,.87],[-21.1,1.32],[-19.4,1.65],[-17,1.68],[15,1.68],[19,1.27],[22.4,.24]];
 part(new T.LatheGeometry(profile.map(([z,r])=>new T.Vector2(r,z)),32),ivory,0,0,0).rotation.x=Math.PI/2;
 for(const side of [-1,1]){
  panel([[1,-3],[16.45,6.2],[16.45,7.7],[5,5.4],[1,5.4]].map(([x,z])=>[side*x,z]),-1,ivory);
  panel([[0,18],[6.1,22],[6.1,23.2],[0,21.7]].map(([x,z])=>[side*x,z]),6.35,ivory);
  barrel(.85,4.8,metal,side*2.22,.24,15.2).rotation.x=Math.PI/2;
  barrel(.72,.1,dark,side*2.22,.24,12.78).rotation.x=Math.PI/2;
  part(new T.BoxGeometry(.11,.44,32),blue,side*1.64,.25,-1);
  for(let j=0;j<37;j++)part(new T.BoxGeometry(.14,.31,.38),dark,side*1.67,.25,-16+j*.82);
  part(new T.BoxGeometry(.13,.54,2.4),dark,side*1.2,.59,-20.21).rotation.y=-side*.41;
 }
 const fin=part(new T.BoxGeometry(.32,6,3.15),blue,0,3.65,18.95);
 fin.rotation.x=.42;
 for(const [x,z] of [[0,-16],[-2.8,3.4],[2.8,3.4]]){
  barrel(.105,1.65,metal,x,-1.83,z);
  barrel(.5,.72,dark,x,-2.55,z).rotation.z=Math.PI/2;
 }
 // Batch in aircraft coordinates. The airport batches *individual* static
 // meshes in world coordinates, so mark each resulting mesh as movable.
 for(const material of materials.values()){
  const parts=jet.children.filter(m=>m.material===material);
  const geometries=parts.map(m=>{
   m.updateMatrix();
   return (m.geometry.index?m.geometry.toNonIndexed():m.geometry).applyMatrix4(m.matrix);
  });
  const mesh=new T.Mesh(mergeGeometries(geometries),material);
  mesh.userData.eventAnimated=true;
  jet.remove(...parts);jet.add(mesh);
  for(const m of parts)if(m.geometry.index)m.geometry.dispose();
  for(const g of geometries)g.dispose();
 }
 const shadow=new T.Mesh(new T.CircleGeometry(1,32),new T.MeshBasicMaterial({transparent:true,opacity:.3,color:0x0b1a21,depthWrite:false}));
 shadow.rotation.x=-Math.PI/2;shadow.scale.set(5,20,1);
 shadow.visible=false;shadow.userData.eventAnimated=true;
 scene.add(jet,shadow);
 return t=>{
  jet.visible=shadow.visible=t!=null;
  if(!jet.visible)return;
  const p=precedingPose(t);
  shadow.position.set(p.x,.16,p.z);shadow.rotation.z=p.yaw;
  shadow.material.opacity=.25*Math.min(1,3/p.y);
  jet.position.set(p.x,p.y,p.z);jet.rotation.set(p.pitch,p.yaw,0,'YXZ');
 };
}
