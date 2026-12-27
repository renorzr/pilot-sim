import * as THREE from 'three';
import {activeGate} from './missions/basic-air.js';

// Only the next opening is drawn. Keep the entire frame outside the
// assessed aperture so a near-edge pass agrees with the visible boundary.
export function createTrainingGate(scene){
 const frame=new THREE.Group();
 frame.name='training-gate';
 // Transparent sky and rain render at 20 and 21. Keep depth testing against
 // opaque scenery, but draw the training overlay after those sky layers.
 frame.renderOrder=22;
 frame.visible=false;
 const blue=new THREE.MeshBasicMaterial({color:0x168aff,opacity:.68,transparent:true,depthWrite:false,fog:false});
 const geometry=new THREE.BoxGeometry();
 const bars=Array.from({length:4},()=>new THREE.Mesh(geometry,blue));
 const film=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial({
  color:0x47baff,opacity:.16,transparent:true,side:THREE.DoubleSide,depthWrite:false,fog:false
 }));
 frame.add(...bars,film);
 for(const mesh of frame.children)mesh.renderOrder=frame.renderOrder;
 scene.add(frame);
 let current;
 return s=>{
  const gate=activeGate(s);
  frame.visible=!!gate;
  if(!gate||gate===current)return;
  current=gate;
  const {x,y,z,nx,nz,halfWidth:w,halfHeight:h}=gate;
  frame.position.set(x,y,z);
  frame.rotation.y=Math.atan2(nx,nz);
  film.scale.set(2*w,2*h,1);
  for(const [i,sign] of [-1,1].entries()){
   bars[i].scale.set(2*w+32,16,2);
   bars[i].position.y=sign*(h+8);
   bars[i+2].scale.set(16,2*h,2);
   bars[i+2].position.x=sign*(w+8);
  }
 };
}
