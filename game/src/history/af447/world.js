import * as THREE from 'three';
// Ocean follows the visual camera horizontally; physical sea remains y=0 everywhere.
export function buildAf447World({scene}){
 const runwayMat=new THREE.MeshStandardMaterial({color:'#08121c',roughness:.72,metalness:.2});
 const terrain=new THREE.Mesh(new THREE.PlaneGeometry(600000,600000,300,300),runwayMat);terrain.rotation.x=-Math.PI/2;terrain.position.y=0;scene.add(terrain);
 const group=new THREE.Group();const material=new THREE.MeshStandardMaterial({color:'#17212d',transparent:true,opacity:.28,depthWrite:false});
 for(let i=0;i<30;i++){const cloud=new THREE.Mesh(new THREE.SphereGeometry(1,12,6),material);cloud.scale.set(2200+(i%4)*600,220,1400);cloud.position.set(Math.sin(i*19)*26000,9200+(i%4)*380,Math.cos(i*13)*26000);cloud.raycast=()=>{};group.add(cloud);}scene.add(group);
 return{terrain,runwayMat,papi:[],update(s){terrain.position.x=s.x;terrain.position.z=s.z;},dispose(){terrain.geometry.dispose();runwayMat.dispose();group.traverse(o=>o.geometry?.dispose());material.dispose();group.removeFromParent();}};
}
