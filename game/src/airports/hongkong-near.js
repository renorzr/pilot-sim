// Detailed, flat-shaded walls use local metres so the floor pattern follows
// the facade even in a different runway frame. One shared mipmapped atlas.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function facadeMaterial(){
 const pixels=new Uint8Array(32*32*4);
 for(let y=0;y<32;y++)for(let x=0;x<32;x++){
  const glass=y>8&&y<27&&x>2&&x<29&&x!==16;
  pixels.set(glass?[84+y,123+y,148+y,255]:y<3?[180,183,185,255]:[255,255,255,255],4*(y*32+x));
 }
 const map=new THREE.DataTexture(pixels,32,32);
 map.wrapS=map.wrapT=THREE.RepeatWrapping;
 map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.needsUpdate=true;
 return new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:.8});
}

export function closeGeometry(objects,palette){
 const parts=objects.map(o=>{
  const path=ring=>ring.map(p=>new THREE.Vector2(p.x,-p.z));
  const shape=new THREE.Shape(path(o.points));
  shape.holes=o.holes.map(r=>new THREE.Path(path(r)));
  const g=new THREE.ExtrudeGeometry(shape,{depth:o.height,bevelEnabled:false});
  g.rotateX(-Math.PI/2);g.translate(0,o.baseY,0);
  const {position:p,normal:n,uv}=g.attributes,colors=[],[roof,wall]=palette(o);
  const pitch=o.style==='cargo'?6:o.style==='tower'?3:4;
  for(let i=0;i<p.count;i++){
   const horizontal=Math.abs(n.getY(i))>.5;
   colors.push(...(horizontal?roof:wall));
   if(horizontal||o.style==='works')uv.setXY(i,.03,.15);
   else uv.setXY(i,(p.getX(i)*n.getZ(i)-p.getZ(i)*n.getX(i))/(pitch*.8),(p.getY(i)-o.topY)/pitch);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return g;
 });
 const result=mergeGeometries(parts);parts.forEach(p=>p.dispose());return result;
}
