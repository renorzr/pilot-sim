import * as T from 'three';
import {ramp} from './rescue.js';

// All props live in the accepted airport scene and follow its disposal.
export function rescueWorld(scene,airport){
 const root=new T.Group(),slides=new T.Group(),boat=new T.Group(),truck=new T.Group();
 root.name='CAL 605 · Harbour rescue';
 scene.add(root);root.add(slides,boat,truck);root.visible=false;
 const sea=-airport.elevationM;
 const materials=new Map(),cube=new T.BoxGeometry(),tyre=new T.CylinderGeometry(.62,.62,.42,14);
 const white=0xf9f8ed,red=0xd73219,dark=0x182735,orange=0xff8031,glass=0x255268;
 function part(parent,color,x,y,z,w,h,d,geometry=cube){
  if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.6}));
  const m=new T.Mesh(geometry,materials.get(color));
  m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);
  return m;
 }
 // Rescue tender, hose bed, cab glazing and alternating beacons.
 part(truck,red,0,1.7,0,3,2.2,10);
 part(truck,white,0,1.22,0,3.08,.32,10.05);
 part(truck,glass,0,2.45,-3.8,3.03,1,2.55);
 part(truck,red,0,3,-3.8,3.1,.22,2.7);
 part(truck,white,0,3.12,.25,.37,.33,6);
 for(const sign of [-1,1]){
  part(truck,0xb5bcb9,sign*1.51,2,1.4,.06,1.06,5.9);
  for(const z of [-3,1.7,3.3])part(truck,dark,sign*1.46,.62,z,1,1,1,tyre).rotation.z=Math.PI/2;
 }
 const lamps=[-1,1].map(x=>part(truck,red,x,3.32,-3.6,.68,.36,.6));
 // Flared bow, rubbing strake, wheelhouse and mast.
 const hull=new T.Shape();
 hull.moveTo(-2,-6);hull.lineTo(2,-6);hull.lineTo(2,3);hull.lineTo(0,7);hull.lineTo(-2,3);hull.closePath();
 const shape=new T.ExtrudeGeometry(hull,{depth:1.9,bevelSize:.15,bevelThickness:.13});
 part(boat,orange,0,-.63,0,1,1,1,shape).rotation.x=-Math.PI/2;
 part(boat,dark,0,.85,1,4.42,.37,10);
 part(boat,white,0,1.7,-.5,3,1.3,5);
 part(boat,glass,0,2.72,-.5,2.96,.94,4.7);
 part(boat,white,0,3.3,-.5,3.34,.24,5.1);
 part(boat,white,0,4.65,0,.14,2.8,.14);
 part(boat,red,0,6,0,.48,.38,.42);
 const wake=part(boat,white,0,.09,10,3,.08,12);
 for(const side of [-1,1]){
  for(const z of [-23,19]){
   const slide=new T.Group();slides.add(slide);slide.position.set(side*3,1.1,z);
   slide.rotation.z=-side*.26;
   part(slide,0xffbc36,side*5,0,0,10,.34,2.55);
   for(const dz of [-1.2,1.2]){
    part(slide,orange,side*5,.34,dz,10,.66,.51);
    part(slide,white,side*7,.68,dz,1,.06,.54);
   }
  }
 }
 const foam=new T.MeshBasicMaterial({color:0xc1f3ff,transparent:true,opacity:.7,depthWrite:false});
 const ring=new T.Mesh(new T.RingGeometry(.91,1,64),foam);
 ring.rotation.x=-Math.PI/2;root.add(ring);
 const spray=new T.InstancedMesh(new T.SphereGeometry(1,6,5),foam,320);
 const m=new T.Object3D();spray.frustumCulled=false;root.add(spray);
 root.traverse(o=>o.userData.eventAnimated=true);
 return s=>{
  const t=s.rescueTime;
  root.visible=Number.isFinite(t);
  if(!root.visible)return;
  const {point}=s.ci605.entry;
  foam.opacity=.88-.85*ramp(t,1.6,4);
  spray.visible=t<4;
  if(spray.visible){
   spray.position.set(point.x,sea,point.z);
   for(let i=0;i<spray.count;i++){
    const u=Math.max(0,t-(i%17)*.052),angle=i*2.4,r=(5+i%13)*u;
    m.position.set(Math.sin(angle)*r,(8+i%12)*u-4.91*u*u,Math.cos(angle)*r-8*u);
    m.scale.setScalar(.24+i%8*.14);m.scale.y*=1.8;
    m.updateMatrix();spray.setMatrixAt(i,m.matrix);
   }
   spray.instanceMatrix.needsUpdate=true;
  }
  ring.position.set(point.x,sea+.13,point.z-5*t);
  ring.scale.set(4+10*t,5+7*t,1);ring.visible=t<5;
  slides.visible=t>7;
  slides.position.set(s.x,s.y,s.z);slides.rotation.set(s.pitch,-s.yaw,-s.roll,'YXZ');
  slides.children.forEach((child,i)=>child.scale.x=ramp(t,7+i,3.2));
  truck.position.set(48,0,-airport.runway.length+10+202*(1-ramp(t,3,14))**2);
  lamps.forEach((lamp,i)=>lamp.material=materials.get(Math.floor(t*5)%2===i?white:red));
  const gap=1-ramp(t,4,25);
  boat.position.set(s.x+17+116*gap,sea+.19*Math.sin(t*2),s.z-22-84*gap*gap);
  boat.rotation.set(.035*Math.sin(t*1.4),Math.PI/2+Math.atan(1.45*gap),.055*Math.cos(t*2));
  wake.visible=gap>.01;
 };
}
