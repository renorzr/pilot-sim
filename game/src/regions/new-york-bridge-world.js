import * as THREE from 'three';
import{newYorkBridgeMembers}from'./new-york-bridge.js';
export function buildNewYorkBridge({scene,airport}){
 const root=new THREE.Group();root.name='source-aligned-GWB';const material=new THREE.MeshStandardMaterial({color:'#92999a',roughness:.72});
 for(const o of newYorkBridgeMembers(airport)){const mesh=new THREE.Mesh(new THREE.BoxGeometry(o.width,o.height,o.depth,Math.ceil(o.width/100),1,Math.ceil(o.depth/100)),material);mesh.position.set(o.cx,(o.baseY+o.topY)/2,o.cz);mesh.rotation.y=-o.angle;mesh.name=o.id;mesh.castShadow=mesh.receiveShadow=true;mesh.userData.bridgeMember=o;root.add(mesh);}
 // The roadway already has lamps from the regional traffic layer.
 if(airport.scenery.fixedNight){
  const towers=newYorkBridgeMembers(airport).filter(o=>o.id.startsWith('GWB-tower-'));
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(towers.flatMap(o=>[o.cx,o.topY+.3,o.cz]),3));
  const beacons=new THREE.Points(geometry,new THREE.PointsMaterial({
   color:0xff4433,size:3,sizeAttenuation:false,transparent:true,depthWrite:false,toneMapped:false,
  }));
  beacons.name='GWB tower beacons';
  beacons.visible=false;
  root.add(beacons);
  root.setNight=night=>{beacons.visible=night;};
 }
 scene.add(root);return root;
}
