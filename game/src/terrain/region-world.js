import {applySurfaceColor,surfaceCoordinates} from './surface-color.js';
import {padTerrainBounds} from '../views/earth-render-frame.js';
import {TRANSITION} from './global-terrain.js';
import * as THREE from 'three';
import {regionTerrain,TILE_SIZE} from './region-terrain.js';

// Keep legacy OSM water polygons inside the native DEM footprint.
export function clipToFrame(material,region,width,depth,keepInside){
 const transform=new THREE.Matrix4();
 if(region)transform.fromArray(region.toSource.elements);
 const compile=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>key+'-terrain-clip-'+keepInside;
 material.onBeforeCompile=(shader,renderer)=>{
  compile(shader,renderer);
  shader.uniforms.demFrame={value:transform};
  shader.uniforms.demExtent={value:new THREE.Vector2(width/2,depth/2)};
  shader.vertexShader=shader.vertexShader.replace('#include <common>',
   '#include <common>\nvarying vec2 demXY; uniform mat4 demFrame;').replace('#include <worldpos_vertex>',
   '#include <worldpos_vertex>\nvec4 demPoint=modelMatrix*vec4(transformed,1.0);\n#ifdef EARTH_FRAME\ndemPoint.xz-=airportOffset;\n#endif\ndemXY=(demFrame*demPoint).xz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
   '#include <common>\nvarying vec2 demXY; uniform vec2 demExtent;').replace('#include <clipping_planes_fragment>',
   '#include <clipping_planes_fragment>\nif('+ (keepInside?'!':'')+'all(lessThan(abs(demXY),demExtent))) discard;');
 };
}

const plains=new THREE.Color('#948c79'),hills=new THREE.Color('#597551'),rock=new THREE.Color('#928a7c');
export function landColor(color,msl){
 return color.copy(plains).lerp(hills,Math.min(1,msl/350)).lerp(rock,THREE.MathUtils.smoothstep(msl,1100,2400));
}

// Use the same central differences on both sides of a tile boundary.
// Per-geometry normals would omit the triangles in the adjacent chunk.
export function slope(grid,x,z,normal){
 const {step}=grid,h=(a,b)=>grid.extended(a,b).msl;
 return normal.set(h(x-step,z)-h(x+step,z),2*step,h(x,z-step)-h(x,z+step)).normalize();
}

// Fade only the detailed near layer. Broad imagery continues across the rim.
export function imageryWeight(x,z,half){
 return 1-THREE.MathUtils.smoothstep(Math.hypot(x,z)/half,.62,1);
}

export function blendFineEdge(g,region,clippedCoast=false){
 if(!region)return;
 const {grid}=region,{position:p,normal}=g.attributes,edge=grid.near.width/2,mountain=grid.source.mountainous;
 const fade=new Float32Array(p.count*4),color=new THREE.Color(),n=new THREE.Vector3(),v=new THREE.Vector3();
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),z=p.getZ(i),distance=edge-Math.max(Math.abs(x),Math.abs(z));
  if(mountain){
   const margin=grid.margin(x,z);
   if(margin<=TRANSITION){
    const {msl,wet}=grid.sample(x,z),weight=1-THREE.MathUtils.smoothstep(margin,0,TRANSITION);
    landColor(color,msl).toArray(fade,i*4);
    fade[i*4+3]=(1-2*wet)*weight;
    v.fromBufferAttribute(normal,i).lerp(slope(grid,x,z,n),weight).normalize();
    normal.setXYZ(i,v.x,v.y,v.z);
   }
   continue;
  }
  const weight=1-imageryWeight(x,z,edge);
  const sample=distance<1500?grid.sample(x,z):null;
  landColor(color,sample?.msl??p.getY(i)+grid.source.elevationM).toArray(fade,i*4);
  // Meshes with coast skirts already follow the surveyed shore.
  // Do not paint a second, coarser channel across a clipped island.
  const wet=sample?.water&&distance<500&&!clippedCoast;
  fade[i*4+3]=wet?-weight:weight;
  if(sample){
   v.fromBufferAttribute(normal,i).lerp(slope(grid,x,z,n),1-THREE.MathUtils.smoothstep(distance,0,1500)).normalize();
   normal.setXYZ(i,v.x,v.y,v.z);
  }
 }
 surfaceCoordinates(g,grid.source.unproject);
 g.setAttribute('terrainFade',new THREE.BufferAttribute(fade,4));
}

// Share the near water colour (including its night dimmer), specular
// response and mask threshold. Preserve city imagery inside the blend band.
export function terrainMaterial(material,water,fine,surface){
 const compile=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>key+'-regional-surface-'+fine+'-'+!!surface;
 material.onBeforeCompile=(shader,renderer)=>{
  compile(shader,renderer);
  if(surface)applySurfaceColor(shader,surface);
  shader.uniforms.regionalWater={value:water.color};
  shader.uniforms.regionalGlow={value:water.emissive};
  shader.vertexShader='attribute vec4 terrainFade; varying vec4 vFade;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFade=terrainFade;');
  shader.fragmentShader='uniform vec3 regionalWater,regionalGlow; varying vec4 vFade;\n'+shader.fragmentShader
   .replace(fine==='mountain'?'diffuseColor.rgb=mtColor(length(vViewPosition));':'#include <color_fragment>',`$&
    float blendWeight=${fine?'abs(vFade.a)':'1.0'};
    ${fine===true?'blendWeight=mix(blendWeight,1.,smoothstep(13000.,31000.,length(vViewPosition)));':''}
    float wet=1.-smoothstep(-.1,${fine===true?'0.':'.1'},vFade.a);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(${surface?'terrainAlbedo(vFade.rgb)':'vFade.rgb'},regionalWater,wet),blendWeight);
    totalEmissiveRadiance+=wet*blendWeight*regionalGlow;`)
   .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.3,wet*blendWeight);')
   .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.12,wet*blendWeight);');
 };
}

// Split only edges that cross the marine mask. In winding order, a is
// the odd vertex, and b connects to the midpoint of ca (see triangle).
export function splitCoast(g,marine,elevation){
 if(!marine.includes(1)||!marine.includes(0))return g;
 const source=g.index.array,indices=[],cuts=new Map();
 const {position,normal,terrainFade}=g.attributes;
 let p,n,f;
 function midpoint(a,b){
  const key=Math.min(a,b)*position.count+Math.max(a,b);
  if(cuts.has(key))return cuts.get(key);
  if(!p){
   p=Array.from(position.array);n=Array.from(normal.array);f=Array.from(terrainFade.array);
  }
  const id=p.length/3;
  p.push((position.getX(a)+position.getX(b))/2,-elevation,(position.getZ(a)+position.getZ(b))/2);
  for(let k=0;k<3;k++){
   n.push((normal.getComponent(a,k)+normal.getComponent(b,k))/2);
   f.push((terrainFade.getComponent(a,k)+terrainFade.getComponent(b,k))/2);
  }
  f.push((terrainFade.getW(a)+terrainFade.getW(b))/2);
  cuts.set(key,id);
  return id;
 }
 for(let i=0;i<source.length;i+=3){
  let a=source[i],b=source[i+1],c=source[i+2];
  if(marine[a]===marine[b]&&marine[b]===marine[c]){
   indices.push(a,b,c);continue;
  }
  if(marine[a]===marine[b])[a,b,c]=[c,a,b];
  else if(marine[a]===marine[c])[a,b,c]=[b,c,a];
  const ab=midpoint(a,b),ca=midpoint(c,a);
  indices.push(a,ab,ca,ab,b,ca,b,c,ca);
 }
 if(p){
  g.setIndex(indices);
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
  g.setAttribute('terrainFade',new THREE.Float32BufferAttribute(f,4));
 }
 return g;
}

export function tileGeometry(grid,left,top,elevation){
 const n=TILE_SIZE/grid.step;
 const g=new THREE.PlaneGeometry(TILE_SIZE,TILE_SIZE,n,n);
 g.rotateX(-Math.PI/2);
 g.translate(left+TILE_SIZE/2,0,top+TILE_SIZE/2);
 const {position:p,normal}=g.attributes,fade=new Float32Array(p.count*4);
 const color=new THREE.Color(),v=new THREE.Vector3(),marine=new Uint8Array(p.count);
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),z=p.getZ(i),{msl,wet,sea}=grid.sample(x,z);
  marine[i]=+sea;
  p.setY(i,msl-elevation);
  landColor(color,msl).toArray(fade,i*4);
  fade[i*4+3]=1-2*wet;
  slope(grid,x,z,v);
  normal.setXYZ(i,v.x,v.y,v.z);
 }
 g.setAttribute('terrainFade',new THREE.BufferAttribute(fade,4));
 splitCoast(g,marine,elevation);
 surfaceCoordinates(g,grid.source.unproject);
 return g;
}

// A short recorded flight can keep its whole horizon resident. The fine
// insert occupies exactly two tiles, including all possible slide endpoints.
function recordedRegion(scene,airport,terrain){
 const {region:{step,radius},heightAt}=airport.scenery;
 const sample=(x,z)=>({msl:heightAt(x,z)+airport.elevationM,wet:0,sea:false});
 const grid={step,source:airport,sample,extended:sample};
 const root=new THREE.Group();
 root.name='regional-terrain';
 for(let z=-radius;z<radius;z+=TILE_SIZE)for(let x=-radius;x<radius;x+=TILE_SIZE){
  if(x===-5000&&(z===-15000||z===-5000))continue;
  const g=tileGeometry(grid,x,z,airport.elevationM);
  const {position,uv}=g.attributes;
  g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(position.count*3).fill(1),3));
  for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)/25,-position.getZ(i)/25);
  const mesh=new THREE.Mesh(g,terrain.material);
  mesh.name='terrain-'+x+','+z;
  root.add(mesh);
 }
 scene.add(root);
 return {root,dispose(){
  root.removeFromParent();
  for(const mesh of root.children)mesh.geometry.dispose();
 }};
}

export function createRegionWorld(scene,airport,water,surface,terrain){
 if(airport.event)return airport.scenery.region&&terrain?recordedRegion(scene,airport,terrain):null;
 const region=regionTerrain(airport);
 if(!region||airport.mountainous)return null;
 const {grid,toLocal}=region,near=grid.near;
 const root=new THREE.Group(),tiles=new Map(),material=new THREE.MeshStandardMaterial({roughness:1});
 root.name='regional-terrain';root.matrixAutoUpdate=false;root.matrix.fromArray(toLocal.elements);scene.add(root);
 terrainMaterial(material,water??{color:new THREE.Color(airport.scenery.waterColor??'#728e8c'),emissive:new THREE.Color(0)},false,surface);
 const half=TILE_SIZE/2;
 let last=null;
 function update(camera,offset={x:0,z:0}){
  root.matrix.fromArray(toLocal.elements);
  root.matrix.elements[12]+=offset.x;root.matrix.elements[14]+=offset.z;
  root.matrixWorldNeedsUpdate=true;
  const p=region.point(camera.position.x-offset.x,camera.position.z-offset.z),radius=(Math.ceil(camera.far/TILE_SIZE)+2)*TILE_SIZE;
  if(last&&last.radius===radius&&Math.hypot(p.x-last.x,p.z-last.z)<TILE_SIZE)return;
  last={...p,radius};
  const start=q=>Math.floor((q-radius)/TILE_SIZE)*TILE_SIZE;
  for(let z=Math.max(-grid.halfDepth,start(p.z));z<Math.min(grid.halfDepth,p.z+radius);z+=TILE_SIZE){
   for(let x=Math.max(-grid.halfWidth,start(p.x));x<Math.min(grid.halfWidth,p.x+radius);x+=TILE_SIZE){
    if(Math.abs(x+half)<near.width/2&&Math.abs(z+half)<near.depth/2)continue;
    const dx=x+half-p.x,dz=z+half-p.z,key=x+','+z;
    if(tiles.has(key)||Math.hypot(dx,dz)>radius)continue;
    const mesh=new THREE.Mesh(tileGeometry(grid,x,z,airport.elevationM),material);
    mesh.userData={x,z};mesh.name='terrain-'+key;root.add(mesh);tiles.set(key,mesh);
   }
  }
  for(const [key,mesh] of tiles){
   padTerrainBounds(mesh,p,TILE_SIZE);
   const {x,z}=mesh.userData;
   if(Math.hypot(x+half-p.x,z+half-p.z)>radius+TILE_SIZE){
    mesh.removeFromParent();mesh.geometry.dispose();tiles.delete(key);
   }
  }
 }
 return {root,update,dispose(){
  root.removeFromParent();
  for(const mesh of tiles.values())mesh.geometry.dispose();
  tiles.clear();material.dispose();
 }};
}
