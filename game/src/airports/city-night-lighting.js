import {cityLights,vehicleRange,glslRange} from './city-light-profile.js';
import {waterLighting} from '../regions/water-world.js';
import {sampleRoadPath,trafficRandom} from './road-data.js';
import * as THREE from 'three';

// Soft luminous cores stay visible on final even when the physical bulbs
// project to a fraction of a pixel. Fog and logarithmic depth remain active.
export function lamps(parent,positions,colours,size,minPixels,opacity=1,channels=3){
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,channels));
 const material=new THREE.PointsMaterial({vertexColors:true,size,transparent:true,depthWrite:false,
  opacity,blending:THREE.AdditiveBlending,toneMapped:false});
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <logdepthbuf_vertex>',
   'gl_PointSize=clamp(gl_PointSize,'+minPixels.toFixed(1)+',32.);\n#include <logdepthbuf_vertex>');
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   float radius=length(gl_PointCoord-.5)*2.;
   diffuseColor.a*=(1.-smoothstep(.1,1.,radius))*(.35+1.25*exp(-10.*radius*radius));`);
 };
 material.customProgramCacheKey=()=>'city-lamps-'+minPixels;
 const points=new THREE.Points(geometry,material);
 points.name='City night lights';
 parent.add(points);
 return points;
}

export function* coreLightSections({roads,source}){
 const offsets=new Map();
 for(const road of roads){
  const id=road.way?'way/'+road.way:road.id,offset=offsets.get(id)||0;
  offsets.set(id,offset+road.path.length);
  yield {road,id,offset,center:source.center,radius:source.radius};
 }
}
export function* regionalLightSections(tile,routes,manifest,include){
 for(const [index,start,end] of tile.pieces){
  const record=tile.routes[index];
  if(include(record))yield {road:routes.get(record.id),start,end,center:manifest.center,radius:manifest.innerRadiusM,regional:true};
 }
}
// Keep the soft kernel wider than two pixels to avoid phase flicker as
// sub-pixel points move. The original airport and vehicle shaders stay intact.
// Additive lamps contribute transmitted light only. Mixing each lamp with
// the fog colour would leave a luminous veil even in zero visibility.
export function staticLightRange(shader,range,near){
 const varying='varying float lightDistance;\n';
 shader.vertexShader=varying+shader.vertexShader.replace('#include <logdepthbuf_vertex>',
  'lightDistance=length(mvPosition.xyz);\n#include <logdepthbuf_vertex>');
 shader.fragmentShader=varying+shader.fragmentShader.replace('#include <fog_fragment>',`
  float transmission=1.-smoothstep(${glslRange(range)},lightDistance);
  ${near?'transmission*=smoothstep('+glslRange(near)+',lightDistance);':''}
  #if defined(USE_FOG) && defined(FOG_EXP2)
   float opticalDepth=lightDistance*fogDensity;
   transmission*=exp(-.36*opticalDepth*opticalDepth);
  #endif
  gl_FragColor.a*=transmission;`);
}
function districtFade(points,weights,regional=false,profile=cityLights){
 const {material,geometry}=points,compile=material.onBeforeCompile;
 const ready={value:new THREE.Vector3(...(regional?[0,0,0]:[1,1,1]))};
 const {district,handover,transmission,roads:{major,minor}}=profile;
 material.userData.earthDistrict='lamps';
 points.name=weights?'Street lamps':'District windows';
 if(weights)geometry.setAttribute('lampWeight',new THREE.Float32BufferAttribute(weights,2));
 let previous=performance.now();
 points.userData.advance=(major,full)=>{
  const now=performance.now(),step=Math.min(.1,(now-previous)/750);
  previous=now;
  const approach=(value,target)=>target?Math.min(1,value+step):Math.max(0,value-step);
  ready.value.set(approach(ready.value.x,major),approach(ready.value.y,full),approach(ready.value.z,true));
 };
 material.onBeforeCompile=shader=>{
  compile(shader);
  shader.uniforms.lampReady=ready;
  shader.vertexShader='varying float lampAlpha; uniform vec3 lampReady;\n'+
   (weights?'attribute vec2 lampWeight;\n':'')+
   shader.vertexShader.replace('#include <logdepthbuf_vertex>',`
    float rangeM=length(mvPosition.xyz);
    float horizon=${transmission?'1.':'1.-smoothstep('+glslRange(district)+',rangeM)'};
    ${weights?`
    float nearWeight=lampWeight.y>0.5
      ? lampReady.x*(1.-smoothstep(${glslRange(major)},rangeM))
      : lampReady.y*(1.-smoothstep(${glslRange(minor)},rangeM));
    lampAlpha=lampReady.z*mix(lampWeight.x*horizon,1.,nearWeight);
    `:`
    lampAlpha=${transmission?'1.':'smoothstep('+glslRange(handover)+',rangeM)*horizon'};
    `}
    if(lampAlpha<.001||rangeM>=${glslRange([district[1]])})gl_Position=vec4(2.,2.,2.,1.);
    #include <logdepthbuf_vertex>`);
  shader.fragmentShader='varying float lampAlpha;\n'+shader.fragmentShader.replace(
   '#include <color_fragment>','#include <color_fragment>\n diffuseColor.a*=lampAlpha;');
  if(transmission)staticLightRange(shader,district,weights?null:handover);
 };
 const key=JSON.stringify([material.customProgramCacheKey(),!!weights,!!transmission,district,handover,major,minor]);
 material.customProgramCacheKey=()=>key;
 return points;
}
export function districtPoints(parent,positions,colors,profile,channels=3){
 return districtFade(lamps(parent,positions,colors,1,3.2,.44,channels),null,false,profile);
}

export function roadLamps(parent,sections,options={}){
 const {roads}=options.profile??cityLights;
 const weights=[];
 let distant=0;
 const positions=[],colours=[],amber=new THREE.Color('#ffc077'),ivory=new THREE.Color('#ffe2aa'),p={};
 for(const {road,id=road.id,start=0,end=road.path.length,offset=0,center,radius,regional=false} of sections){
  if(road.tunnel)continue;
  const [spacing,height]=roads.mounts[road.kind]||[34,8];
  const phase=trafficRandom(id,73)*spacing;
  const stride=roads.strides?.[height>=10?0:height>=8?1:2];
  const residue=stride?Math.floor(trafficRandom(id,92)*stride):0;
  const side=(road.oneway===-1?-1:1)*(road.width/2+(road.raised?-.15:.6));
  // Half-open intervals: a point on a cut belongs to the following piece.
  for(let i=Math.ceil((offset+start-phase)/spacing);;i++){
   const d=i*spacing+phase-offset;
   if(d>=Math.min(end,road.path.length))break;
   sampleRoadPath(road.path,d,p);
   // Core exports can trim a way before its first junction. Keep a small
   // setback on both sides of this seam even if chainage origins differ.
   if(center&&(Math.hypot(p.x-center[0],p.z-center[1])-radius)*(regional?1:-1)<8)continue;
   const x=p.x-p.tz*side,z=p.z+p.tx*side;
   if(options.exclude?.(x,z))continue;
   if(options.water?.(x,z)&&!(road.raised&&p.y>options.heightAt(p.x,p.z)+.5))continue;
   const major=height>=7;
   const sparse=stride
    ? major&&i%stride===residue
    : major&&distant<(options.regional?roads.regionalLimit:roads.coreLimit)&&trafficRandom(id,Math.imul(i+1,0x9e3779b1))<roads.probability[height>=9?0:1];
   if(sparse)distant++;
   weights.push(sparse?roads.distantWeight:0,major?1:0);
   positions.push(x,p.y+height,z);
   (height>=10?ivory:amber).toArray(colours,colours.length);
  }
 }
 return districtFade(lamps(parent,positions,colours,2.5,2.8,.64),weights,options.regional&&!options.initial,options.profile);
}

// The car matrix maps local -Z to travel direction, including deck pitch.
// Keep both pairs fixed in model space even when the camera turns at pause.
export function vehicleLights(parent,capacity){
 const points=lamps(parent,new Float32Array(capacity*12),new Float32Array(capacity*16),1.65,4.2,1,4);
 points.name='traffic/headlights-and-tails';
 points.frustumCulled=false;
 points.renderOrder=8;
 const {geometry}=points,{position,color}=geometry.attributes;
 position.setUsage(THREE.DynamicDrawUsage);
 color.setUsage(THREE.DynamicDrawUsage);
 const eye=new THREE.Vector3(),bulb=new THREE.Vector3();
 const white=new THREE.Color('#f3f8ff'),red=new THREE.Color('#ff1710');
 let count=0;
 return {
  get count(){return count;},
  begin(){count=0;},
  add(v,matrix,camera,fade,brake=0){
   if(count+4>position.count)return;
   const m=matrix.elements;
   eye.set(camera.x-m[12],camera.y-m[13],camera.z-m[14]).normalize();
   const facing=-(eye.x*m[8]+eye.y*m[9]+eye.z*m[10]);
   const front=THREE.MathUtils.smoothstep(facing,-.45,.45);
   const strength=fade*(.52+.48*Math.abs(facing));
   for(let end=-1;end<=1;end+=2){
    const c=end<0?white:red,alpha=strength*(end<0?front:1-front);
    for(let side=-1;side<=1;side+=2){
     bulb.set(side*v.width*.31,v.height*.34,end*(v.length/2+.07)).applyMatrix4(matrix);
     position.setXYZ(count,bulb.x,bulb.y,bulb.z);
     color.setXYZW(count++,c.r,c.g,c.b,alpha*(end>0?1+1.6*brake:1));
    }
   }
  },
  finish(){
   points.visible=count>0;
   geometry.setDrawRange(0,count);
   for(const attr of [position,color]){
    attr.clearUpdateRanges();
    attr.addUpdateRange(0,count*attr.itemSize);
    attr.needsUpdate=true;
   }
  },
  dispose(){points.removeFromParent();geometry.dispose();points.material.dispose();},
 };
}

export function airportLights({group,airport,features,local,departurePlan,water,white,yellow,papi,approachLighting,terminal}){
 const root=new THREE.Group();
 root.visible=false;
 group.add(root);
 const positions=[],colours=[],colour=new THREE.Color();
 const add=(x,z,tint,y=.45)=>{
  positions.push(x,y,z);
  colour.set(tint).toArray(colours,colours.length);
 };
 const warm='#ffefcc',green='#52ffa7',red='#ff3828';
 const width=airport.runway.width,length=airport.runway.length;
 for(const rw of airport.data.sceneRunways||airport.data.runways){
  const [a,b]=rw.ends.map(e=>airport.project(e.longitude,e.latitude));
  const len=Math.hypot(b.x-a.x,b.z-a.z),dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
  for(let d=0;d<len;d+=60)for(const side of [-1,1]){
   const offset=side*(rw.widthM/2+3);
   add(a.x+d*dx-offset*dz,a.z+d*dz+offset*dx,warm,.75);
  }
 }
 for(let d=15;d<length;d+=30)add(0,-d,d>length-300||d>length-900&&d%60===15?red:warm,.2);
 for(let x=-width/2;x<=width/2;x+=3){add(x,3,green);add(x,-length,red);}
 if(approachLighting){
  for(const {x,y,z} of approachLighting.lamps)add(x,z,warm,y);
 }else for(let z=30;z<=(airport.scenery.approachLength??900);z+=30){
  const span=z===300?15:4;
  for(let x=-span;x<=span;x+=2)add(x,z,warm,1.4);
 }
 function line(points,spacing,edge=0){
  let next=0;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
   for(;next<len;next+=spacing){
    const x=a.x+dx*next/len,z=a.z+dz*next/len;
    if(edge){
     if(Math.abs(x)<width/2+8&&z<0&&z>-length)continue;
     for(const sign of [-1,1])add(x-sign*edge*dz/len,z+sign*edge*dx/len,'#398bff');
    }else add(x,z,green,.2);
   }
   next-=len;
  }
 }
 for(const feature of features){
  if(feature.tags?.aeroway==='taxiway'&&feature.geometry?.length>1)
   line(local(feature.geometry),45,(Number(feature.tags.width)||23)/2);
 }
 if(departurePlan){
  const {stand,taxiPoints,entryPoints}=departurePlan;
  line([stand,...taxiPoints,...entryPoints],14);
  for(const side of [-1,1])add(stand.x+side*32,stand.z+18,warm,14);
  const flood=new THREE.PointLight('#ffe5bb',1900,115,2);
  flood.position.set(stand.x,23,stand.z);
  root.add(flood);
 }
 // Minimum pixel sizes are useful on final but merge into a solid
 // white strip at altitude. Keep the original colours and near intensity.
 const field=lamps(root,positions,colours,4,3);
 const approach=lamps(root,papi.flatMap(p=>p.position.toArray()),papi.flatMap(()=>[1,1,1]),7,5);
 for(const points of [field,approach]){
  const material=points.material,compile=material.onBeforeCompile;
  const {fieldRange,maxRange}=airport.scenery.nightLights;
  const end=fieldRange??maxRange;
  const range=[points===field?6500:10000,end];
  const key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-field-'+range.join('-');
  material.onBeforeCompile=shader=>{compile(shader);staticLightRange(shader,range);};
 }
 const updateWater=waterLighting(water,airport.scenery.nightLights.water);
 let previous;
 return ({night})=>{
  if(previous!==night){
   root.visible=previous=night;
   terminal?.setNight?.(night);
   if(terminal?.glass)terminal.glass.emissive.setHex(night?airport.scenery.nightLights.glass:0);
   updateWater(night);
   white.color.set(night?'#949da4':'#e6e5d9');
   yellow.color.set(night?'#ffcb57':'#d1b35a');
  }
  if(night){
   const tint=approach.geometry.attributes.color;
   papi.forEach((p,i)=>tint.setXYZ(i,...p.material.color.toArray()));
   tint.needsUpdate=true;
  }
 };
}

// Keep the same arterial subset when a route returns to the active tiles.
export function lightRange(major,seed,{local,arterial,stride}=vehicleRange){
 if(major&&seed%stride===0)return arterial[1];
 return local[0]+(local[1]-local[0])*(seed>>>0)/4294967296;
}
