import * as THREE from'three';
import {aircraftDefinition}from'../../aircraft/registry.js';
import {createEngineSmoke}from'../engine-smoke.js';
export function createQf32Effects(scene){
 const root=new THREE.Group();root.name='qf32-observation-effects';scene.add(root);const smoke=createEngineSmoke(root),rotation=new THREE.Euler(0,0,0,'YXZ'),point=new THREE.Vector3();
 const material=new THREE.MeshStandardMaterial({color:'#262323',roughness:1}),scar=new THREE.Mesh(new THREE.CircleGeometry(1.8,12),material);scar.rotation.x=-Math.PI/2;root.add(scar);
 const pieces=Array.from({length:5},(_,i)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(.35+i*.12,.12,.7),material);root.add(m);return m;});
 return{update(s){const q=s.qf32,age=q?.triggered?s.time-q.triggeredAt:Infinity;root.visible=!!q?.triggered;if(!root.visible)return;smoke.update(s,age);const anchor=aircraftDefinition(s).geometry.engineEffects[1];rotation.set(s.pitch,-s.yaw,-s.roll,'YXZ');point.set(anchor.x,anchor.y+4,anchor.z+1).applyEuler(rotation);scar.position.set(s.x+point.x,s.y+point.y,s.z+point.z);scar.quaternion.setFromEuler(rotation);scar.rotateX(-Math.PI/2);
  pieces.forEach((m,i)=>{m.visible=age>=0&&age<2.4;if(!m.visible)return;point.set(anchor.x-(i+1)*age*5,anchor.y+age*(5-i)-4.9*age*age,anchor.z+age*12).applyEuler(rotation);m.position.set(s.x+point.x,s.y+point.y,s.z+point.z);m.rotation.set(age*(i+2),age*2,i);});},dispose(){smoke.dispose();root.traverse(o=>o.geometry?.dispose());material.dispose();root.removeFromParent();}};
}
