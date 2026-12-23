import * as T from 'three';
import {buildMichoud as legacy} from './legacy-world.js';
import {createWaterWake} from '../water-wake.js';
import {layout,layoutFor,roads} from './layout.js';
import {faces,height,zone,section,frame} from './surface.js';

const palette={water:0x618681,marsh:0x687d54,reeds:0x979659,rough:0x90a376,slope:0x99ac61,crest:0xcddd81};
function mesh(scene,positions,colors,material,uv){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.computeVertexNormals();
 const m=new T.Mesh(g,material);
 scene.add(m);
 return m;
}
function ground(scene,grass,wet){
 const vertices=[],colors=[],uv=[];
 for(const {kind,corners} of faces){
  if((kind==='water')!==wet)continue;
  for(const {x,y,z} of corners){
   vertices.push(x,y,z);
   const tint=new T.Color(palette[kind]);
   const variation=Math.sin(.016*x+.009*z)+.58*Math.cos(.027*z-.018*x);
   colors.push(...tint.multiplyScalar(.95+variation*(kind==='marsh'?.19:.075)));
   uv.push((x+.17*z)/220/28,(z-.17*x)/700/28);
  }
 }
 if(!wet)return mesh(scene,vertices,colors,new T.MeshStandardMaterial({map:grass,vertexColors:true}),uv);
 const data=new Uint8Array(256*256*4);
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  const u=x*Math.PI/128,v=y*Math.PI/128;
  const r=13*Math.sin(41*v+4*Math.sin(5*u+v))+8*Math.cos(81*v-9*u+Math.sin(13*u));
  data.set([128,128+r,255,255],4*(256*y+x));
 }
 const normalMap=new T.DataTexture(data,256,256);
 normalMap.wrapS=normalMap.wrapT=T.RepeatWrapping;
 normalMap.repeat.set(57,110);normalMap.generateMipmaps=true;
 normalMap.minFilter=T.LinearMipmapLinearFilter;normalMap.magFilter=T.LinearFilter;
 normalMap.anisotropy=4;normalMap.needsUpdate=true;
 return mesh(scene,vertices,colors,new T.MeshStandardMaterial({vertexColors:true,normalMap,
  roughness:.28,metalness:.18,envMapIntensity:1.2}),uv);
}
function banks(scene){
 let seed=1988;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const v=[],colors=[];
 for(let i=0;i<1750;i++){
  const z=rand()*5600-2600,[,far,near]=section(z);
  const south=i%3!==0;
  if(!south&&(z>880||z< -1000))continue;
  const x=south?far-4-rand()**2*570:near+1+rand()*7;
  if(zone({x,z})==='water')continue;
  const h=(south?1+rand()*7:.46+rand()*.96);
  const color=new T.Color(south?0x425c39:0x839340).multiplyScalar(.62+rand()*.62);
  for(let j=0;j<7;j++){
   const a=x+(rand()-.5)*h*2,b=z+(rand()-.5)*h*3,y=height(a,b)-.15;
   if(y<0)continue;
   const w=h*(.22+rand()*.34);
   v.push(a-w,y,b-w,a+.3,y+h*(.54+.58*rand()),b,a+w,y,b+w,
    a-w,y,b+w,a+.3,y+h*.84,b,a+w,y,b-w);
   for(let k=0;k<6;k++)colors.push(...color.clone().multiplyScalar(k%3===1?1.4:.83));
  }
 }
 mesh(scene,v,colors,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
}
function industry(scene){
 const wall=new T.MeshStandardMaterial({color:0x969991}),roof=new T.MeshStandardMaterial({color:0xd3d4c9});
 const glass=new T.MeshStandardMaterial({color:0x445766}),vent=new T.MeshStandardMaterial({color:0x858984,polygonOffset:true,polygonOffsetFactor:-2});
 for(const {cx,cz,width:w,depth:d,baseY,topY,angle} of layout.obstacles){
  function box(x,z,y,width,depth,h,mat){
   const m=new T.Mesh(new T.BoxGeometry(width,h,depth),mat);
   m.rotation.y=-angle;
   m.position.set(cx+x*Math.cos(angle)-z*Math.sin(angle),y+h/2,cz+z*Math.cos(angle)+x*Math.sin(angle));
   scene.add(m);
  }
  box(0,0,baseY,w,d,topY-baseY-2.4,wall);
  box(0,0,topY-2.4,w,d,1.65,glass);
  box(0,0,topY-.75,w,d,.75,roof);
  for(let j=22;j<d-10;j+=37)box(0,j-d/2,topY-.05,w*.91,3,.05,vent);
  for(let j=11;j<w;j+=23)box(j-w/2,0,baseY,1.2,d,topY-baseY-.75,vent);
 }
 const v=[],colors=[];
 for(const road of roads)for(let i=1;i<road.length;i++){
  const [x,z]=road[i-1],dx=road[i][0]-x,dz=road[i][1]-z,len=Math.hypot(dx,dz);
  for(let j=0,n=Math.ceil(len/24);j<n;j++){
   for(const [k,w] of [[0,-5],[1,-5],[1,5],[0,-5],[1,5],[0,5]]){
    const a=x+dx*(j+k)/n+w*dz/len,b=z+dz*(j+k)/n-w*dx/len;
    v.push(a,height(a,b),b);colors.push(.195,.19,.16);
   }
  }
 }
 mesh(scene,v,colors,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2}));
}

function wheelMarks(scene){
 const g=new T.BufferGeometry(),mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,
  side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
 const m=new T.Mesh(g,mat);
 m.name="michoud-wheel-marks";
 m.userData.eventAnimated=true;m.frustumCulled=false;
 const points=new T.BufferAttribute(new Float32Array(4096*18),3);
 const colors=new T.BufferAttribute(new Float32Array(4096*24),4);
 g.setAttribute('position',points);g.setAttribute('color',colors);g.setDrawRange(0,0);
 scene.add(m);
 // Cache draped strip edges by sample index. Invalidate on a different path
 // (retry/seek) even if the frame contains exactly the same number of points.
 const edges=[];
 return s=>{
  let i=0,index=0;
  const prior=new Map();
  for(const p of s.taca110?.tracks??[]){
   const slot=index++,age=s.time-p.time;
   if(age<0||age>50)continue;
   let edge=edges[slot];
   if(!edge||edge.x!==p.x||edge.z!==p.z){
    const {x,z}=p;
    edge=edges[slot]={x,z,valid:[-.24,.24].every(w=>zone({x:x+w,z})==='crest'),
     left:height(x-.24,z)+.018,right:height(x+.24,z)+.018};
   }
   const a=prior.get(p.id);prior.set(p.id,{edge,time:p.time});
   if(!edge.valid||!a?.edge.valid||p.time-a.time>.6||Math.hypot(p.x-a.edge.x,p.z-a.edge.z)>3||i+6>points.count)continue;
   for(const [q,w] of [[a.edge,-1],[a.edge,1],[edge,1],[a.edge,-1],[edge,1],[edge,-1]]){
    points.setXYZ(i,q.x+.24*w,w<0?q.left:q.right,q.z);
    colors.setXYZW(i++,.055,.046,.017,p.strength*(1-age/50)*.74);
   }
  }
  g.setDrawRange(0,i);
  if(i)points.needsUpdate=colors.needsUpdate=true;
 };
}

export function buildMichoud(scene,camera,grass,id=frame){
 const site=layoutFor(id);
 const world=site===layout?buildCurrent(scene,camera,grass):legacy(scene,camera,grass);
 const wake=createWaterWake(scene,{waterAt:site.waterAt,levelAt:site.height,current:{x:0,z:0}});
 return {...world,update(s,sampleState){
  world.update(s);
  wake.update(s,{sampleState});
 },dispose(){wake.dispose();world.dispose();}};
}

function buildCurrent(scene,camera,grass){
 const terrain=ground(scene,grass,false);
 terrain.name='shared-DEM-terrain'; // Camera rig samples this surface directly.
 const river=ground(scene,grass,true);industry(scene);banks(scene);
 const marks=wheelMarks(scene);
 const hail=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({color:0xf4fbff,size:.066,transparent:true,depthWrite:false}));
 const points=new T.BufferAttribute(new Float32Array(760*3),3);
 hail.geometry.setAttribute('position',points);hail.frustumCulled=false;camera.add(hail);
 // Camera-local turbulent veil. Absolute time keeps paused/seeked cloud identical.
 const veil=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  depthWrite:false,depthTest:false,transparent:true,uniforms:{clock:{value:0},density:{value:0}},
  vertexShader:'varying vec2 p; void main(){p=position.xy;gl_Position=vec4(p,0.,1.);}',
  fragmentShader:`varying vec2 p;uniform float clock,density;
  float hash(vec2 a){return fract(sin(dot(a,vec2(51.61,31.33)))*1372.43);}
  float noise(vec2 a){
   vec2 i=floor(a),f=smoothstep(vec2(0.),vec2(1.),fract(a));
   return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  void main(){
   vec2 a=p*vec2(2.6,1.7)+vec2(clock*.23,clock*.09);
   float v=noise(a+noise(a*2.+clock*.22))*.55+noise(a*3.)*.3+noise(a*8.)*.15;
   gl_FragColor=vec4(mix(vec3(.19,.24,.29),vec3(.76,.81,.84),v),density*.68);
  }`
 }));
 veil.frustumCulled=false;veil.renderOrder=-2;camera.add(veil);
 return {terrain,river,runwayMat:terrain.material,update(s){
  const {hailDensity=0,cloud=0,weatherSeed=110}=s.taca110??{};
  marks(s);
  veil.visible=cloud>0;veil.material.uniforms.clock.value=s.time;
  veil.material.uniforms.density.value=cloud;
  hail.visible=hailDensity>0;
  if(!hail.visible)return;
  hail.material.opacity=Math.sqrt(hailDensity);
  const n=Math.round(hailDensity*points.count);
  hail.geometry.setDrawRange(0,n);
  for(let i=0;i<n;i++){
   const k=i+weatherSeed;
   points.setXYZ(i,10*Math.sin(k*34),7-(k*7.83+s.time*25)%14,-21+(k*3.83+s.time*86)%20);
  }
  points.needsUpdate=true;
 },dispose(){for(const o of [hail,veil]){o.removeFromParent();o.geometry.dispose();o.material.dispose();}}};
}
