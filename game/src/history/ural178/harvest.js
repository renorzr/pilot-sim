import * as T from 'three';

// A metre per texel. R clears the canopy, G marks exposed soil. Only
// upload changed spans (Three's DataTexture ranges are RGBA components).
export function harvest(scene,meshes,{data:{field},scenery:{surfaceAt,heightAt}}){
 const [l,r,a,b]=field.bounds,w=r-l,h=b-a;
 const bytes=new Uint8Array(4*w*h),map=new T.DataTexture(bytes,w,h);
 map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
 const dirty=new Map();
 function touch(k){
  const row=Math.floor(k/w),span=dirty.get(row);
  if(!span)dirty.set(row,[k,k]);
  else{span[0]=Math.min(span[0],k);span[1]=Math.max(span[1],k);}
 }
 for(const mesh of meshes){
  const top=mesh===meshes[0],row=mesh===meshes[1];
  mesh.material.customProgramCacheKey=()=>mesh.name+'-v2';
  mesh.material.onBeforeCompile=shader=>{
   shader.uniforms.trail={value:map};
   shader.vertexShader='varying vec3 plot;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    `#include <begin_vertex>
     ${row?`
      // Trim both ends before rasterization. Preserve the original
      // texture phase as the window follows the cockpit.
      transformed.z=clamp(position.z,cameraPosition.z-52.,cameraPosition.z+52.);
      vMapUv.x+=(position.z-transformed.z)/6.;
     `:''}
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
     if(d<36.&&band<-.54-smoothstep(15.,36.,d))discard;
    `:row?`
     if(d>41.+9.*sin(7.*p.x+3.*p.y))discard;
    `:''}
   `);
  };
 }
 meshes[0].material.addEventListener('dispose',()=>map.dispose());
 const make=(name,geo,color,n)=>{
  const mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial({color}),n);
  mesh.name=name;mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);return mesh;
 };
 const straw=make('flattened maize',new T.BoxGeometry(.34,.07,1.8),0xffffff,24000);
 const scars=make('belly furrows',new T.OctahedronGeometry(1),0xffffff,12000);
 const soil=make('earth spray',new T.IcosahedronGeometry(1,0),0x6c4729,480);
 const matrix=new T.Matrix4(),changed=[],tint=new T.Color(),scale=new T.Vector3();
 const random=k=>{const v=Math.sin(k*78.233)*43758.545;return v-Math.floor(v);};
 function mark(x,z,radius,angle,scar){
  for(let i=Math.floor(x-radius);i<=x+radius;i++)for(let j=Math.floor(-z-radius);j<=-z+radius;j++){
   const k=(j-a)*w+i-l,t=4*k,X=i+.5,Z=-j-.5;
   if(i<l||i>=r||j<a||j>=b||bytes[t+(scar?1:0)]||Math.hypot(X-x,Z-z)>radius+.24*Math.sin(k*19)||surfaceAt(X,Z)!=='corn')continue;
   if(!bytes[t])changed.push(k);
   bytes[t]=255;touch(k);
   const mesh=scar?scars:straw;
   if(scar)bytes[t+1]=255;
   if(mesh.count>=mesh.instanceMatrix.count)continue;
   const variation=random(k),twist=random(k+17),length=random(k+85);
   matrix.makeRotationY(angle+(twist-.5)*(scar?.45:1.3));
   if(scar)scale.set(.63+.38*variation,.07,1.18+length);
   else scale.set(.64+twist,1,.65+length*.65);
   matrix.scale(scale);
   matrix.setPosition(X+.65*(variation-.5),heightAt(X,Z)+(scar?.11:.065)+.04*variation,Z+.6*(twist-.5));
   tint.set(scar?0x54371f:variation>.55?0xb69946:0x8f873a).multiplyScalar(.5+length*.75);
   mesh.setColorAt(mesh.count,tint);
   mesh.setMatrixAt(mesh.count++,matrix);
  }
 }
 function draw(p,q){
  const angle=p.yaw===undefined?Math.atan2(p.x-q.x,p.z-q.z):-p.yaw;
  const n=Math.max(1,Math.ceil(Math.hypot(p.x-q.x,p.z-q.z)));
  for(let i=1;i<=n;i++){
   const x=q.x+(p.x-q.x)*i/n,z=q.z+(p.z-q.z)*i/n;
   if(p.time===undefined){mark(x,z,8,angle,false);continue;}
   // Swept lower fuselage and two nacelles. Crop contact extends
   // beyond soil contact, including the nose ahead of the CG.
   for(let d=-17;d<=16;d+=2)mark(x+d*Math.sin(angle),z+d*Math.cos(angle),2.45,angle,false);
   for(const side of [-1,1])mark(x+5.35*side*Math.cos(angle)-4*Math.sin(angle),z-5.35*side*Math.sin(angle)-4*Math.cos(angle),1.65,angle,false);
   for(const hit of p.hits){
    const prev=q.hits?.find(h=>h.key===hit.key)??hit;
    mark(prev.x+(hit.x-prev.x)*i/n,prev.z+(hit.z-prev.z)*i/n,.52+p.speed*.005,angle,true);
   }
  }
 }
 function spray(track,time){
  soil.count=0;
  for(let i=track.length-1;i>=0;i--){
   const p=track[i],age=time-p.time;
   if(age>1.2)break;
   if(!p.hits||age<0||p.speed<3)continue;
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
  spray(track,time);
  if(walk<cleared||!last.every((p,i)=>{
   const q=track[i];
   return q&&p.x===q.x&&p.z===q.z&&p.time===q.time&&p.yaw===q.yaw&&p.speed===q.speed&&p.break===q.break&&p.seed===q.seed&&
    p.hits?.length===q.hits?.length&&(!p.hits||p.hits.every((h,j)=>h.key===q.hits[j].key&&h.x===q.hits[j].x&&h.z===q.hits[j].z));
  })){
   for(const k of changed){bytes[4*k]=bytes[4*k+1]=0;touch(k);}
   changed.length=straw.count=scars.count=0;last=[];cleared=-1;
  }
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
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
   }
  }
  last=track.slice();
 };
}
