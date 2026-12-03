import * as THREE from 'three';
import{newYorkBridgeMembers}from'./new-york-bridge.js';
export function buildNewYorkBridge({scene,airport}){
 const root=new THREE.Group();root.name='source-aligned-GWB';const material=new THREE.MeshStandardMaterial({color:'#92999a',roughness:.72});
 for(const o of newYorkBridgeMembers(airport)){const mesh=new THREE.Mesh(new THREE.BoxGeometry(o.width,o.height,o.depth),material);mesh.position.set(o.cx,(o.baseY+o.topY)/2,o.cz);mesh.rotation.y=-o.angle;mesh.name=o.id;mesh.castShadow=mesh.receiveShadow=true;mesh.userData.bridgeMember=o;root.add(mesh);}
 scene.add(root);return root;
}
