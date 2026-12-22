import * as T from 'three';
import {layout,zone,west,east,startZ,endZ} from './legacy-layout.js';

export function buildMichoud(scene,camera,grass){
 const vertices=[],colors=[],uv=[];
 const ground=new T.BufferGeometry();
 // Subdivide only for colour and texture. All vertices lie on solver faces.
 for(const f of layout.strip.faces){
  const xs=[f.minX,...[-2500,-900,120,320,720,1600].filter(x=>x>f.minX&&x<f.maxX),f.maxX];
  // The renderer bends vertices around Earth. Keep chords short near
  // the playable corridor so water and both banks meet at the shoreline.
  const zs=[f.minZ];
  for(let z=-16000;z<=16000;z+=100){
   zs.push(z);
   if(z<startZ&&z+100>startZ)zs.push(startZ);
   if(z<endZ&&z+100>endZ)zs.push(endZ);
  }
  zs.push(f.maxZ);
  for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){
   const a=xs[i-1],b=xs[i],c=zs[j-1],d=zs[j];
   const area=zone({x:(a+b)/2,z:(c+d)/2});
   const tint=new T.Color(area==='crest'?0xcfe683:area==='slope'?0x87aa69:0x789486);
   tint.multiplyScalar(.86+.13*Math.sin(i+Math.floor(c/500)*37));
   for(const [x,z] of [[a,c],[a,d],[b,d],[a,c],[b,d],[b,c]]){
    vertices.push(x,f.height(x,z),z);colors.push(...tint);uv.push(x/220/21,z/700/21);
   }
  }
 }
 for(const [key,array,size] of [['position',vertices,3],['color',colors,3],['uv',uv,2]])
  ground.setAttribute(key,new T.Float32BufferAttribute(array,size));
 ground.computeVertexNormals();
 const runwayMat=new T.MeshStandardMaterial({map:grass,vertexColors:true});
 const terrain=new T.Mesh(ground,runwayMat);
 scene.add(terrain);
 // Broad bands of silt and fine wind ripples. Keep the mesh exactly level.
 const pixels=new Uint8Array(256*256*4);
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  const u=x*Math.PI/128,v=y*Math.PI/128;
  const ripple=6*Math.sin(39*v+3*Math.sin(6*u+v))+4*Math.cos(89*v-7*u+Math.sin(11*u));
  const value=Math.round(ripple+6*Math.cos(2*u+Math.sin(v))+3*Math.sin(3*v-u));
  pixels.set([52+value,94+value,96+value,255],4*(256*y+x));
 }
 const water=new T.DataTexture(pixels,256,256);
 water.wrapS=water.wrapT=T.RepeatWrapping;water.repeat.set(8,5000);
 water.colorSpace=T.SRGBColorSpace;water.generateMipmaps=true;
 water.minFilter=T.LinearMipmapLinearFilter;water.magFilter=T.LinearFilter;water.needsUpdate=true;
 const river=new T.Mesh(new T.PlaneGeometry(east-west,200000,4,2000),new T.MeshBasicMaterial({map:water}));
 river.rotation.x=-Math.PI/2;river.position.x=(east+west)/2;scene.add(river);
 const wall=new T.MeshStandardMaterial({color:0x939a92}),roof=new T.MeshStandardMaterial({color:0xd2d4c6});
 const panes=new T.MeshStandardMaterial({color:0x415564});
 for(const {cx,cz,width,depth,baseY,topY} of layout.obstacles){
  for(const [h,y,material] of [[topY-baseY-2,baseY,wall],[1.5,topY-2,panes],[.5,topY-.5,roof]]){
   const mesh=new T.Mesh(new T.BoxGeometry(width,h,depth),material);
   mesh.position.set(cx,y+h/2,cz);scene.add(mesh);
  }
 }
 const hail=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({color:0xf4fbff,size:.055}));
 const points=new T.BufferAttribute(new Float32Array(460*3),3);
 hail.geometry.setAttribute('position',points);hail.frustumCulled=false;camera.add(hail);
 return {terrain,runwayMat,update(s){
  hail.visible=!!s.taca110?.hail;
  if(!hail.visible)return;
  for(let i=0;i<points.count;i++){
   points.setXYZ(i,9*Math.sin(i*34),7-(i*7.8+s.time*25)%14,-21+(i*3.83+s.time*86)%20);
  }
  points.needsUpdate=true;
 },dispose(){hail.removeFromParent();hail.geometry.dispose();hail.material.dispose();}};
}
