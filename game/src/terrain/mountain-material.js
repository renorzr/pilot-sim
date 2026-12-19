import * as THREE from 'three';
import {terrainSource} from '../airports/registry.js';
import {sceneryFrame} from '../regions/scenery-frame.js';
import {siteUrl} from '../urls.js';
import {createMountainHeightTexture} from './mountain-height-texture.js';

// Authored sub-grid rock/snow relief is visual only. Large landforms, rendering
// vertices, collision and terrain awareness share mountain-surface.js.
const functions=imagery=>`
varying vec3 vMountainPosition;
varying vec3 vMountainNormal;
uniform sampler2D mountainGround;
uniform vec4 mountainGeo;
uniform vec4 mountainProjection;
uniform float mountainElevation;
uniform float mountainGroundReady;
uniform sampler2D mountainHeights;
uniform vec3 mountainSun;
uniform vec2 sourceExtent;
uniform mat4 sourceFrame;
float mtHeightAt(vec2 p){vec4 c=texture2D(mountainHeights,clamp((sourceFrame*vec4(p.x,0.,p.y,1.)).xz/sourceExtent+0.5,0.0,1.0));return (c.r*65280.0+c.g*255.0)*.25-2000.0;}
float mtSunVisibility(){
 vec2 p=vMountainPosition.xz,dir=normalize(mountainSun.xz);float rise=mountainSun.y/max(.01,length(mountainSun.xz)),visible=1.0,d=400.0;
 for(int i=0;i<7;i++){float gap=vMountainPosition.y+d*rise-mtHeightAt(p+dir*d);visible=min(visible,smoothstep(-25.0,100.0,gap));d*=1.85;}
 return visible;
}
float mtValley(){vec2 p=vMountainPosition.xz;float around=(mtHeightAt(p+vec2(2000,0))+mtHeightAt(p-vec2(2000,0))+mtHeightAt(p+vec2(0,2000))+mtHeightAt(p-vec2(0,2000)))*.25;return smoothstep(0.0,650.0,around-vMountainPosition.y);}
float mtHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float mtNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mtHash(i),mtHash(i+vec2(1,0)),f.x),mix(mtHash(i+vec2(0,1)),mtHash(i+vec2(1,1)),f.x),f.y);}
float mtFbm(vec2 p){return mtNoise(p)*.57+mtNoise(p*2.13+17.3)*.28+mtNoise(p*4.37+31.2)*.15;}
float mountainSurfaceRelief;float mountainValley;
float mtSnow(){
 float altitude=vMountainPosition.y+mountainElevation,up=clamp(normalize(vMountainNormal).y,0.0,1.0);
 float drift=mtFbm(vMountainPosition.xz*.0016),breaks=mtFbm(vMountainPosition.xz*.009);
 return clamp(smoothstep(2500.0+drift*450.0,3550.0+drift*350.0,altitude)*mix(.10,1.0,smoothstep(.70,.98,up))*mix(1.0,.12,mountainValley)+(breaks-.5)*.16,0.0,1.0);
}
vec3 mtColor(float viewDistance){
 vec2 p=vMountainPosition.xz;float altitude=vMountainPosition.y+mountainElevation;mountainValley=mtValley();
 float detail=1.0-smoothstep(12000.0,45000.0,viewDistance);float grain=mix(.5,mtFbm(p*.008),detail),strata=.5+.5*sin(altitude*.065+mtFbm(p*.003)*11.0);
 float ridge=abs(mtFbm(p*.006)-.5),aa=fwidth(ridge)*1.5;float veins=detail*(1.0-smoothstep(.012-aa,.075+aa,ridge));
 vec3 rock=mix(vec3(.15,.142,.135),vec3(.27,.25,.22),grain)*mix(.72,1.0,strata)*mix(1.0,.74,veins);
 vec3 snow=vec3(.84,.89,.93)*(.91+.09*grain)*mix(1.0,.89,veins);float cover=mtSnow();vec3 mountain=mix(rock,snow,cover);mountainSurfaceRelief=mix(grain*4.0,grain*.8,cover);
 float lon=mountainGeo.x+p.x*mountainProjection.x+p.y*mountainProjection.y;
 float lat=mountainGeo.y+p.x*mountainProjection.z+p.y*mountainProjection.w;
 vec2 uv=vec2((lon-mountainGeo.z)/mountainGeo.w,(lat-${imagery.bounds[0].toFixed(9)})/${(imagery.bounds[2]-imagery.bounds[0]).toFixed(9)});
 float edge=min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y));
 float coverage=smoothstep(0.0,.008,edge)*mountainGroundReady*(1.0-smoothstep(1250.0,2700.0,altitude));
 vec3 lowland=texture2D(mountainGround,clamp(uv,0.0,1.0)).rgb;
 return mix(mountain,lowland,coverage);
}
float mtRelief(){return mountainSurfaceRelief;}
`;

export function configureMountainMaterial(material,{airport,textureLoader,sun}={}){
 const a=airport.unproject(0,0),east=6378137*Math.PI/180*Math.cos(a.latitude*Math.PI/180),north=6378137*Math.PI/180,angle=airport.runway.heading*Math.PI/180;
 const placeholder=new THREE.DataTexture(new Uint8Array([130,131,114,255]),1,1);placeholder.needsUpdate=true;placeholder.colorSpace=THREE.SRGBColorSpace;
 const source=terrainSource(airport),imagery=source.scenery.mountainImagery;
 const uniforms={mountainGround:{value:placeholder},mountainGroundReady:{value:0},mountainElevation:{value:airport.elevationM},mountainGeo:{value:new THREE.Vector4(a.longitude,a.latitude,imagery.bounds[1],imagery.bounds[3]-imagery.bounds[1])},mountainProjection:{value:new THREE.Vector4(Math.cos(angle)/east,-Math.sin(angle)/east,-Math.sin(angle)/north,-Math.cos(angle)/north)}};
 uniforms.sourceFrame={value:new THREE.Matrix4().fromArray(sceneryFrame(airport,source).elements)};
 uniforms.sourceExtent={value:new THREE.Vector2(source.terrainConfig.width,source.terrainConfig.depth)};
 const heights=createMountainHeightTexture(source);uniforms.mountainHeights={value:heights};uniforms.mountainSun={value:new THREE.Vector3(-5000,3500,5000).normalize()};
 material.userData.updateMountainSun=()=>{if(sun)uniforms.mountainSun.value.copy(sun.position).sub(sun.target.position).normalize();};
 let texture,disposed=false;
 if(textureLoader){texture=textureLoader.load(siteUrl(imagery.path)+'?v='+imagery.sha256.slice(0,16),()=>{if(disposed)return;uniforms.mountainGround.value=texture;uniforms.mountainGroundReady.value=1;});texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;}
 material.userData.mountainImagery={path:imagery.path,sha256:imagery.sha256,bounds:imagery.bounds};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader='varying vec3 vMountainPosition;varying vec3 vMountainNormal;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvMountainPosition=(modelMatrix*vec4(transformed,1.0)).xyz;vMountainNormal=normal;\n#ifdef EARTH_FRAME\nvMountainPosition.xz-=airportOffset;\n#endif\n');
  shader.fragmentShader=functions(imagery)+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mtColor(length(vViewPosition));');
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   float mtNear=1.0-smoothstep(7000.0,28000.0,length(vViewPosition));
   float mtHeight=mtRelief()*mtNear;
   vec3 mtDx=dFdx(-vViewPosition),mtDy=dFdy(-vViewPosition),mtR1=cross(mtDy,normal),mtR2=cross(normal,mtDx);
   float mtDet=dot(mtDx,mtR1);
   vec3 mtGradient=sign(mtDet)*(dFdx(mtHeight)*mtR1+dFdy(mtHeight)*mtR2);
   normal=normalize((abs(mtDet)+1e-8)*normal-mtGradient);
  `);
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
   float mtMountain=smoothstep(1300.0,2300.0,vMountainPosition.y+mountainElevation);
   float mtShadow=mtSunVisibility(),mtOcclusion=mountainValley;
   reflectedLight.directDiffuse*=mix(1.0,mtShadow,mtMountain);
   reflectedLight.indirectDiffuse*=mix(1.0,.50*(1.0-.72*mtOcclusion),mtMountain);
  `);
 };
 material.customProgramCacheKey=()=> 'mountain-snow-rock-v4-'+imagery.sha256.slice(0,12);
 material.addEventListener('dispose',()=>{if(disposed)return;disposed=true;placeholder.dispose();heights.dispose();texture?.dispose();});
 return material;
}
