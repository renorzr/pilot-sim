import {maizePlants} from './plants.js';
import * as T from 'three';

// A metre per texel. R clears the canopy, G marks exposed soil. Only
// upload changed spans (Three's DataTexture ranges are RGBA components).
export function harvest(scene,meshes,{data:{field},scenery:{surfaceAt,heightAt}},terrain){
 const [l,r,a,b]=field.bounds,w=r-l,h=b-a;
 const bytes=new Uint8Array(4*w*h),map=new T.DataTexture(bytes,w,h);
 map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
 const uv=`(vec2(position.x,-position.z)-vec2(${l}.0,${a}.0))/vec2(${w}.0,${h}.0)`;
 const plants=maizePlants(scene,field,heightAt,surfaceAt,map,uv);
 // Paint the DEM itself. The raised clods are optional relief, never
 // the source of coverage. Preserve floodplain registration/depth.
 const material=terrain.material,compile=material.onBeforeCompile;
 material.customProgramCacheKey=()=>'harvest-ground-'+field.bounds;
 material.onBeforeCompile=function(shader,renderer){
  compile.call(this,shader,renderer);
  shader.uniforms.trail={value:map};
  shader.vertexShader='varying vec2 furrowUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   `#include <begin_vertex>
    furrowUV=${uv};`);
  shader.fragmentShader='varying vec2 furrowUV; uniform sampler2D trail;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   if(all(greaterThanEqual(furrowUV,vec2(0.)))&&all(lessThan(furrowUV,vec2(1.)))){
    vec2 damage=texture2D(trail,furrowUV).rg;
    float fibre=sin(chart.x*37.+chart.y*3.7)*sin(chart.y*19.);
    vec3 stubble=vec3(.34,.24,.065)*(.82+.22*fibre);
    vec3 mud=vec3(.078,.037,.016)*(.88+.23*fibre);
    diffuseColor.rgb=mix(diffuseColor.rgb,stubble,damage.r);
    diffuseColor.rgb=mix(diffuseColor.rgb,mud,smoothstep(.08,.68,damage.g));
   }
  `);
 };
 const dirty=new Map();
 function touch(k){
  const row=Math.floor(k/w),span=dirty.get(row);
  if(!span)dirty.set(row,[k,k]);
  else{span[0]=Math.min(span[0],k);span[1]=Math.max(span[1],k);}
 }
 for(const mesh of meshes){
  const top=mesh===meshes[0];
  mesh.material.customProgramCacheKey=()=>mesh.name+'-v3'+field.bounds;
  mesh.material.onBeforeCompile=shader=>{
   shader.uniforms.trail={value:map};
   shader.vertexShader='varying vec3 plot;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    `#include <begin_vertex>
     plot=transformed;`);
   shader.fragmentShader='varying vec3 plot; uniform sampler2D trail;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
    #include <alphatest_fragment>
    vec2 p=vec2(plot.x,-plot.z);
    if(texture2D(trail,(p-vec2(${l}.0,${a}.0))/vec2(${w}.0,${h}.0)).r>.5)discard;
    float d=distance(cameraPosition,plot);
    ${top?`
     float band=cos(p.x*6.28318+.26*sin(p.y*.88));
     float patchTone=sin(p.x*.037+p.y*.023)*sin(p.y*.061-p.x*.021);
     float closeRows=1.-smoothstep(.18,.68,fwidth(p.x));
     diffuseColor.rgb*=1.+.21*band*closeRows+.10*sin(p.x*.079+p.y*.11)+.15*patchTone;
     // Fixed chart-space grain breaks up the transition without
     // temporal noise or a ring at the edge of the instance pool.
     float blend=smoothstep(22.,39.,d);
     float fleck=fract(52.982*fract(dot(floor(p*4.),vec2(.06711,.00584))));
     if(blend<1.&&blend<.07+.86*fleck-.06*band)discard;
    `:''}
   `);
  };
 }
 meshes[0].material.addEventListener('dispose',()=>map.dispose());
 const make=(name,geo,color,n)=>{
  const mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial({color}),n);
  mesh.name=name;mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);return mesh;
 };
 const straw=make('flattened maize',new T.BoxGeometry(.14,.045,1.55),0xffffff,24000);
 // Keep overturned straw at the shoulders as the ruts grow under it.
 straw.material.customProgramCacheKey=()=>'stubble-'+field.bounds;
 straw.material.onBeforeCompile=shader=>{
  shader.uniforms.trail={value:map};
  shader.vertexShader='uniform sampler2D trail;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vec3 root=instanceMatrix[3].xyz;
   float soil=texture2D(trail,${uv.replaceAll('position','root')}).g;
   transformed*=1.-smoothstep(.05,.36,soil);
  `);
 };
 const scars=make('belly furrows',new T.OctahedronGeometry(1),0xffffff,12000);
 const soil=make('earth spray',new T.IcosahedronGeometry(1,0),0x6c4729,480);
 const matrix=new T.Matrix4(),changed=[],tint=new T.Color(),scale=new T.Vector3();
 const random=k=>{const v=Math.sin(k*78.233)*43758.545;return v-Math.floor(v);};
 function mark(x,z,radius,angle,scar){
  for(let i=Math.floor(x-radius-.5);i<=x+radius+.5;i++)for(let j=Math.floor(-z-radius-.5);j<=-z+radius+.5;j++){
   const k=(j-a)*w+i-l,t=4*k,X=i+.5,Z=-j-.5;
   if(i<l||i>=r||j<a||j>=b||bytes[t+(scar?1:0)]===255)continue;
   const distance=Math.sqrt((X-x)**2+(Z-z)**2);
   const strength=scar?Math.min(255,Math.round(255*(radius+.5-distance))):distance<=radius+.17*Math.sin(k*19)?255:0;
   if(strength<=bytes[t+(scar?1:0)]||surfaceAt(X,Z)!=='corn')continue;
   const fresh=scar?bytes[t+1]<128:!bytes[t];
   if(!bytes[t])changed.push(k);
   bytes[t]=255;touch(k);
   const mesh=scar?scars:straw;
   if(scar)bytes[t+1]=strength;
   if(!fresh||scar&&strength<128)continue;
   if(mesh.count>=mesh.instanceMatrix.count)continue;
   const variation=random(k),twist=random(k+17),length=random(k+85);
   matrix.makeRotationY(angle+(twist-.5)*(scar?.45:1.3));
   if(scar)scale.set(.23+.19*variation,.045,.55+length*.38);
   else scale.set(.64+twist,1,.65+length*.65);
   matrix.scale(scale);
   matrix.setPosition(X+.65*(variation-.5),heightAt(X,Z)+(scar?.11:.065)+.04*variation,Z+.6*(twist-.5));
   tint.set(scar?0x47311f:variation>.55?0xb69946:0x8f873a).multiplyScalar(.5+length*.75);
   mesh.setColorAt(mesh.count,tint);
   mesh.setMatrixAt(mesh.count++,matrix);
  }
 }
 function draw(p,q){
  const angle=p.yaw===undefined?Math.atan2(p.x-q.x,p.z-q.z):-p.yaw;
  if(p.time===undefined){
   const n=Math.max(1,Math.ceil(Math.hypot(p.x-q.x,p.z-q.z)));
   for(let i=1;i<=n;i++)mark(q.x+(p.x-q.x)*i/n,q.z+(p.z-q.z)*i/n,8,angle,false);
   return;
  }
  for(const hit of p.hits??[]){
   const prev=q.hits?.find(h=>h.key===hit.key)??hit;
   const wheel=hit.key.startsWith('wheel:'),engine=['left','right'].includes(hit.key);
   const width=wheel?.56:engine?1.02:1.38;
   const dx=hit.x-prev.x,dz=hit.z-prev.z;
   const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.7));
   for(let i=1;i<=n;i++){
    const x=prev.x+dx*i/n,z=prev.z+dz*i/n;
    mark(x,z,width,angle,true);
    mark(x,z,width+(wheel?.56:.91),angle,false);
   }
  }
 }
 function spray(track,time){
  soil.count=0;
  for(let i=track.length-1;i>=0;i--){
   const p=track[i],age=time-p.time;
   if(age>1.2)break;
   if(!p.hits?.length||age<0||p.speed<3)continue;
   for(let j=0;j<14&&soil.count<480;j++){
    const hit=p.hits[j%p.hits.length];
    if(surfaceAt(hit.x,hit.z)!=='corn')continue;
    const k=p.seed+j*43,side=Math.sin(k)*(.3+p.speed*.092),back=p.speed*(.035+.027*Math.cos(k));
    const x=hit.x+age*(side*Math.cos(p.yaw)-back*Math.sin(p.yaw));
    const z=hit.z+age*(side*Math.sin(p.yaw)+back*Math.cos(p.yaw));
    const y=heightAt(hit.x,hit.z)+.2+age*(p.speed*(.072+.045*Math.sin(5*k))-4.905*age);
    if(y<heightAt(x,z))continue;
    const size=(.14+.087*Math.cos(k*4))*(1-age/1.2);
    matrix.makeScale(size,size*.81,size*1.6).setPosition(x,y,z);
    soil.setMatrixAt(soil.count++,matrix);
   }
  }
  soil.instanceMatrix.needsUpdate=true;
 }
 let last=[],cleared=-1;
 return (track=[],camera,time,state)=>{
  const u=state?.ural178;
  const walk=['evacuation','complete'].includes(u?.stage)?Math.ceil(Math.max(0,time-u.stopAt-2.85)*1.7):-1;
  if(camera)plants(camera);
  spray(track,time);
  if(walk<cleared||!last.every((p,i)=>{
   const q=track[i];
   return q&&p.x===q.x&&p.z===q.z&&p.time===q.time&&p.yaw===q.yaw&&p.speed===q.speed&&p.break===q.break&&p.seed===q.seed&&
    p.hits?.length===q.hits?.length&&(!p.hits||p.hits.every((h,j)=>h.key===q.hits[j].key&&h.x===q.hits[j].x&&h.z===q.hits[j].z));
  })){
   for(const k of changed){bytes[4*k]=bytes[4*k+1]=0;touch(k);}
   changed.length=straw.count=scars.count=0;last=[];cleared=-1;
  }
  const firstStraw=straw.count,firstScar=scars.count;
  for(let i=last.length;i<track.length;i++){
   const p=track[i];
   draw(p,p.break?p:track[i-1]??p);
  }
  // Open the same lanes that the four slides and walking groups occupy.
  if(walk>cleared){
   const c=Math.cos(state.yaw),d=Math.sin(state.yaw);
   const step=(x,z)=>mark(state.x+x*c-z*d,state.z+x*d+z*c,2,-state.yaw,false);
   for(const side of [-1,1])for(const z of [-15,14]){
    if(cleared<0)for(let x=2;x<7;x++)step(side*x,z);
    for(let i=cleared+1;i<=walk;i++)step(side*7,z+i);
   }
   cleared=walk;
  }
  if(dirty.size){
   for(const [min,max] of dirty.values())map.addUpdateRange(4*min,4*(max-min+1));
   dirty.clear();map.needsUpdate=true;
   for(const mesh of [straw,scars]){
    const start=mesh===straw?firstStraw:firstScar;
    if(mesh.count===start)continue;
    for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
     attr.addUpdateRange(start*attr.itemSize,(mesh.count-start)*attr.itemSize);
     attr.needsUpdate=true;
    }
   }
  }
  last=track.slice();
 };
}
