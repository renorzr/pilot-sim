import {staticLightRange} from './city-night-lighting.js';
import {laxNight} from './lax-config.js';

// Use world height for batched meshes as well as unmerged local geometry.
export function shapeEmission(material,expression){
 material.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 lampWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
   'lampWorld=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
  shader.fragmentShader='varying vec3 lampWorld;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
   '#include <emissivemap_fragment>\n totalEmissiveRadiance*='+expression+';');
 };
 material.customProgramCacheKey=()=>expression;
 return material;
}

export function officeWindows(base,index){
 const material=base.clone();
 material.name+='-suites-'+index;
 material.onBeforeCompile=shader=>{
  shader.uniforms.officeSeed={value:index+1};
  shader.uniforms.officeDensity={value:.39+.09*(index%4)};
  shader.vertexShader='varying vec3 suiteUV;\n'+shader.vertexShader.replace('#include <project_vertex>',
   'suiteUV=vec3(uv*vec2(3.,1.),abs(normal.y));\n#include <project_vertex>');
  shader.fragmentShader=`varying vec3 suiteUV;
   uniform float officeSeed,officeDensity;
   float suiteHash(vec2 cell){
    vec3 p=fract(vec3(cell,officeSeed)*vec3(.1031,.103,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
   }
  `+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
   vec2 bay=suiteUV.xy;
   vec2 aa=clamp(.5*fwidth(bay),vec2(.025),vec2(.22));
   vec2 pane=smoothstep(vec2(.17)-aa,vec2(.17)+aa,.5-abs(fract(bay)-.5));
   float floorLevel=suiteHash(vec2(floor(bay.y),-1.));
   float lit=step(suiteHash(floor(bay)),floorLevel*officeDensity);
   float level=lit*pane.x*pane.y*(1.-step(.5,suiteUV.z));
   totalEmissiveRadiance*=level*(1.-smoothstep(.45,1.4,length(fwidth(bay))));
  `);
 };
 material.customProgramCacheKey=()=>'LA-office-suites';
 return material;
}

// Physical outlines dominate close up. Sparse glows take over as the
// projected strip falls below a pixel, with less energy per overlapping bulb.
export function landmarkLights(THREE){
 const objects=[];
 function trace(parent,name,range,color,paths,spacing=9){
  const segments=[],bulbs=[];
  for(const path of paths){
   if(path.length===1)bulbs.push(...path[0]);
   for(let i=1;i<path.length;i++){
    const a=new THREE.Vector3(...path[i-1]),b=new THREE.Vector3(...path[i]);
    segments.push(...path[i-1],...path[i]);
    const count=Math.ceil(a.distanceTo(b)/spacing);
    for(let j=0;j<count;j++)bulbs.push(...a.clone().lerp(b,j/count).toArray());
   }
  }
  function add(points,positions){
   const options={color,transparent:true,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending};
   const beacon=!segments.length;
   const mat=points?new THREE.PointsMaterial({...options,size:beacon?4.4:3.4,sizeAttenuation:false}):new THREE.LineBasicMaterial(options);
   mat.onBeforeCompile=shader=>{
    staticLightRange(shader,range);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
     float distant=smoothstep(1200.,4800.,lightDistance);
     ${points?`
      float r=length(gl_PointCoord-.5)*2.;
      diffuseColor.a*=(1.-smoothstep(.05,1.,r))*${beacon?'1.':'distant*mix(.57,.14,smoothstep(4000.,20500.,lightDistance))'};
     `:'diffuseColor.a*=.78*(1.-distant);'}
     #include <opaque_fragment>`);
   };
   mat.customProgramCacheKey=()=>'LA-outline-'+range+'-'+points+'-'+beacon;
   const g=new THREE.BufferGeometry();
   g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
   const object=points?new THREE.Points(g,mat):new THREE.LineSegments(g,mat);
   object.name=name+(points?'-lights':'-strip');
   object.visible=false;
   objects.push(object);
   parent.add(object);
  }
  if(segments.length)add(false,segments);
  add(true,bulbs);
 }
 function tower(parent,{width:w,depth:d,height:h},kind){
  const range=laxNight.landmarks[kind];
  const rectangle=(x,z,y)=>[[-x,y,-z],[x,y,-z],[x,y,z],[-x,y,z],[-x,y,-z]];
  // FAA Daily DOF lighting R, OAS 06-038679, 06-038193 and 06-000857
  // respectively. Fixture positions on the model are estimates.
  if(kind==='wilshire'){
   const x=.36*w,z=.35*d,y=.78*h,peak=.90*h;
   trace(parent,'Wilshire-sail',range,0x69caff,[
    ...[-z,z].map(v=>[[-x,y,v],[-x,peak,v],[x,.83*h,v],[x,y,v]]),
    [[-x,peak,-z],[-x,peak,z]],rectangle(x,z,y)]);
   trace(parent,'Wilshire-spire',range,0xe1f6ff,[[[-w*.29-1,peak,0],[-w*.29-.22,h,0]]],5);
  }else if(kind==='bank'){
   const radius=Math.min(w,d)*.49;
   trace(parent,'US-Bank-rings',range,0xffdfa2,[[.94,.895],[.80,.94],[.61,.985]].map(([r,y])=>
    Array.from({length:17},(_,i)=>[Math.sin(i*Math.PI/8)*radius*r,y*h,Math.cos(i*Math.PI/8)*radius*r])));
  }else if(kind==='aon'){
   trace(parent,'Aon-parapet',range,0xffb56f,[rectangle(.425*w,.425*d,h)]);
  }else{
   trace(parent,'Gas-stepped-crown',range,0x87eee8,[rectangle(.435*w,.435*d,.967*h),rectangle(.35*w,.35*d,h)]);
   return;
  }
  trace(parent,kind+'-obstruction',range,0xff2312,[[[kind==='wilshire'?-w*.29:0,h,0]]]);
 }
 return {tower,trace,setNight(enabled){for(const o of objects)o.visible=enabled;}};
}
