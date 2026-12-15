import * as THREE from 'three';

// Soft luminous cores stay visible on final even when the physical bulbs
// project to a fraction of a pixel. Fog and logarithmic depth remain active.
function lamps(parent,positions,colours,size,minPixels,opacity=1){
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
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

// Every six vertices describe one major-road marking quad. Sample the
// cached strips so regional tiles, elevated decks and tunnel gaps agree.
export function roadLamps(parent,paint){
 const positions=[],colours=[],amber=new THREE.Color('#ffb765'),ivory=new THREE.Color('#ffe5b2');
 for(let i=0;i+17<paint.length;i+=36){
  positions.push(paint[i],paint[i+1]+4,paint[i+2]);
  (i%144?amber:ivory).toArray(colours,colours.length);
 }
 return lamps(parent,positions,colours,8,1.8,.76);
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
