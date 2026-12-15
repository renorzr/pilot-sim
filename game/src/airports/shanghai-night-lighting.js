import {sampleRoadPath,trafficRandom} from './road-data.js';
import * as THREE from 'three';

// Soft luminous cores stay visible on final even when the physical bulbs
// project to a fraction of a pixel. Fog and logarithmic depth remain active.
function lamps(parent,positions,colours,size,minPixels,opacity=1,channels=3){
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
 material.customProgramCacheKey=()=>'shanghai-lamps-'+minPixels;
 const points=new THREE.Points(geometry,material);
 points.name='Shanghai night lights';
 parent.add(points);
 return points;
}

// Metres along the centreline, then mounting height above the deck.
const lampProfiles={
 motorway:[48,11],trunk:[44,10],primary:[40,9],secondary:[38,8],tertiary:[42,7],
 residential:[65,6],unclassified:[65,6],living_street:[75,5],service:[85,5],
};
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
export function roadLamps(parent,sections){
 const positions=[],colours=[],amber=new THREE.Color('#ffc077'),ivory=new THREE.Color('#ffe2aa'),p={};
 for(const {road,id=road.id,start=0,end=road.path.length,offset=0,center,radius,regional=false} of sections){
  if(road.tunnel)continue;
  const [spacing,height]=lampProfiles[road.kind]||[34,8];
  const phase=trafficRandom(id,73)*spacing;
  const side=(road.oneway===-1?-1:1)*(road.width/2+(road.raised?-.15:.6));
  // Half-open intervals: a point on a cut belongs to the following piece.
  for(let i=Math.ceil((offset+start-phase)/spacing);;i++){
   const d=i*spacing+phase-offset;
   if(d>=Math.min(end,road.path.length))break;
   sampleRoadPath(road.path,d,p);
   // Core exports can trim a way before its first junction. Keep a small
   // setback on both sides of this seam even if chainage origins differ.
   if(center&&(Math.hypot(p.x-center[0],p.z-center[1])-radius)*(regional?1:-1)<8)continue;
   positions.push(p.x-p.tz*side,p.y+height,p.z+p.tx*side);
   (height>=10?ivory:amber).toArray(colours,colours.length);
  }
 }
 return lamps(parent,positions,colours,2.5,2.2,.83);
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
  begin(){count=0;},
  add(v,matrix,camera,fade){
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
     color.setXYZW(count++,c.r,c.g,c.b,alpha);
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

export function airportLights({group,airport,features,local,departurePlan,water,white,yellow,papi,terminal}){
 const root=new THREE.Group();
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
 for(let z=30;z<=900;z+=30){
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
 lamps(root,positions,colours,4,3);
 const approach=lamps(root,papi.flatMap(p=>p.position.toArray()),papi.flatMap(()=>[1,1,1]),7,5);
 const dayWater=water.color.clone();
 let previous;
 return night=>{
  if(previous!==night){
   root.visible=previous=night;
   terminal?.setNight?.(night);
   water.color.copy(dayWater).multiplyScalar(night ? .09 : 1);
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
