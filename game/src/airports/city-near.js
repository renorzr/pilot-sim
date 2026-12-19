// Detailed, flat-shaded walls use local metres so the floor pattern follows
// the facade even in a different runway frame. One shared mipmapped atlas.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

import {glslRange} from './city-light-profile.js';

export function facadeMaterial(night,profile){
 const pixels=new Uint8Array(32*32*4);
 for(let y=0;y<32;y++)for(let x=0;x<32;x++){
  const glass=y>8&&y<27&&x>2&&x<29&&x!==16;
  pixels.set(glass?[84+y,123+y,148+y,255]:y<3?[180,183,185,255]:[255,255,255,255],4*(y*32+x));
 }
 const map=new THREE.DataTexture(pixels,32,32);
 map.wrapS=map.wrapT=THREE.RepeatWrapping;
 map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.needsUpdate=true;
 const material=new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:.8});
 if(profile){
  material.onBeforeCompile=shader=>{
   shader.uniforms.cityNight=night;
   shader.fragmentShader='uniform bool cityNight;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
    #include <emissivemap_fragment>
    if(cityNight){
     // The reserved white texel masks roofs, works and untextured geometry.
     float pane=max(0.,sampledDiffuseColor.b-sampledDiffuseColor.r);
     float seed=fract(52.982*fract(dot(floor(vMapUv),vec2(.06711,.00584))));
     float fade=1.-smoothstep(${glslRange(profile.handover)},length(vViewPosition));
     float lit=mix(step(1.-${profile.facade[0]},seed),${profile.facade[0]},smoothstep(.1,.5,fwidth(vMapUv.y)));
     totalEmissiveRadiance+=vec3(2.3,1.7,1.1)*lit*fade*pane;
    }`);
  };
  material.customProgramCacheKey=()=>JSON.stringify([profile.handover,profile.facade]);
 }
 return material;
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
