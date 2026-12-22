import {surfaceDepth} from '../../airports/ground-layers.js';
import {surfaceTriangles} from '../../terrain/surface-triangles.js';
import * as T from 'three';

// The first 768 bytes hold an RGB palette. Texture coordinates are chart
// metres, independent of mesh subdivision and moving Earth-frame origin.
export function floodplainMaterial(mesh,{data:{albedo,parcels},scenery}){
 const {width,height,extent:[x,s,u,v]}=albedo;
 const pixels=new Uint8Array(width*height*4),bytes=scenery.albedo;
 for(let i=0;i<width*height;i++){
  const j=bytes[768+i]*3;
  pixels[i*4]=bytes[j];pixels[i*4+1]=bytes[j+1];pixels[i*4+2]=bytes[j+2];pixels[i*4+3]=128;
 }
 const {fields}=scenery;
 // Use the nearest plot code for the row phase, filtered RGB for the
 // photograph. Don't interpolate headings across a road or seam.
 const drill=[new T.Vector2()];
 if(fields){
  for(const p of fields.plots)drill.push(new T.Vector2(p.cos/p.spacing,p.sin/p.spacing));
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
   const hit=fields.at(x+(i+.5)*(u-x)/width,-s-(j+.5)*(v-s)/height);
   pixels[(j*width+i)*4+3]=hit.crop?hit.index+1:0;
  }
 }
 // Encode local drill direction in the otherwise unused alpha channel.
 else for(const [,angle,ring] of parcels){
  const code=Math.round(128+angle*2);
  for(let j=0;j<height;j++){
   const station=s+(j+.5)*(v-s)/height,cuts=[];
   for(let k=0;k<ring.length;k++){
    const [a,b]=ring[k],[c,d]=ring[(k+1)%ring.length];
    if((b>station)!==(d>station))cuts.push(a+(c-a)*(station-b)/(d-b));
   }
   cuts.sort((a,b)=>a-b);
   for(let k=1;k<cuts.length;k+=2){
    const column=X=>Math.round((X-x)*width/(u-x));
    for(let i=column(cuts[k-1]);i<column(cuts[k]);i++)pixels[(j*width+i)*4+3]=code;
   }
  }
 }
 const map=new T.DataTexture(pixels,width,height);
 map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=true;
 map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.anisotropy=4;map.needsUpdate=true;
 mesh.material.addEventListener('dispose',()=>map.dispose());
 mesh.material.onBeforeCompile=shader=>{
  // At oblique angles MSAA samples on a coarse triangle can win depth
  // over a coplanar, much finer road or shoreline. Bias soil alone, never
  // the surveyed vertices or the depth relationship of paint and aircraft.
  if(scenery.region)surfaceDepth(-100).onBeforeCompile(shader);
  shader.uniforms.floodplain={value:map};
  shader.vertexShader='varying vec2 chart;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nchart=vec2(position.x,-position.z);');
  if(fields)shader.uniforms.drill={value:drill};
  shader.fragmentShader=(fields?`uniform vec2 drill[${drill.length}];\n`:'')+'varying vec2 chart; uniform sampler2D floodplain;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   vec2 p=(chart-vec2(${x}.0,${s}.0))/vec2(${u-x}.0,${v-s}.0);
   vec2 parcelRim=smoothstep(vec2(0.),vec2(.12),min(p,1.-p));
   vec4 photo=texture2D(floodplain,p);
   vec3 soil=mix(vec3(.19,.225,.074),photo.rgb,parcelRim.x*parcelRim.y);
   ${fields?`
   ivec2 dims=textureSize(floodplain,0);
   int code=int(texelFetch(floodplain,clamp(ivec2(p*vec2(dims)),ivec2(0),dims-1),0).a*255.+.5);
   float phase=dot(chart,drill[code]);
   float rows=parcelRim.x*parcelRim.y*(1.-smoothstep(.12,.65,fwidth(phase)));
   float bands=cos(phase*6.283185)*min(1.,float(code));
   `:`
   float rows=1.-smoothstep(.12,.65,fwidth(chart.x));
   float angle=radians((photo.a*255.-128.)*.5);
   float bands=sin(dot(chart,vec2(cos(angle),sin(angle)))*6.28);
   `}
   diffuseColor.rgb*=soil*(1.45+.15*rows*bands);
  `);
 };
}

// Intersect a shoreline ribbon with each change of grade so neither bank
// bridges the slope break at the end of the runway.
export function drawBanks(water,{banks},fine=false){
 function clip(poly,s,k){
  const out=[];
  for(let i=0;i<poly.length;i++){
   const [x,a]=poly[i],[u,b]=poly[(i+1)%poly.length];
   if((a-s)*k>=0)out.push([x,a]);
   if((a-s)*(b-s)<0)out.push([x+(u-x)*(s-a)/(b-a),s]);
  }
  return out;
 }
 for(let i=1;i<banks.length;i++){
  const [a,b]=banks[i-1],[c,d]=banks[i];
  for(const [lo,hi] of [[-14000,0],[0,4600],[4600,7900],[7900,18000]]){
   const p=clip(clip([a,b,d,c],lo,1),hi,-1);
   for(let j=2;j<p.length;j++){
    if(!fine){water.quad([p[0],p[j-1],p[j],p[j]],0x345558);continue;}
    // Bound curvature error without moving the contact shoreline.
    const {vertices:v}=surfaceTriangles([p[0],p[j-1],p[j]].flatMap(([x,s])=>[x,0,s]),50);
    for(let k=0;k<v.length;k+=9){
     const point=i=>[v[k+i],v[k+i+2]];
     water.quad([point(0),point(3),point(6),point(6)],0x345558);
    }
   }
  }
 }
}
