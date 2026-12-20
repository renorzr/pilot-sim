import * as THREE from 'three';
import cover from './data/cover-v1.json' with {type:'json'};
import {siteUrl} from '../urls.js';

// Use the broadest footprint, breaking ties by ground area per texel.
// "overview" and "regional" have different meanings across city packs.
export function distantImage(records){
 const area=({bounds:[s,w,n,e]})=>(n-s)*(e-w)*Math.cos((n+s)*Math.PI/360);
 return records.reduce((a,b)=>{
  const delta=area(b)-area(a);
  return (delta>0||(!delta&&b.width*b.height<a.width*a.height))?b:a;
 });
}

// Store source geography before runway transforms, Earth curvature and
// re-anchoring. The same point then samples the same texel on all three LODs.
export function surfaceCoordinates(geometry,unproject){
 const p=geometry.attributes.position,geo=new Float32Array(p.count*2);
 for(let i=0;i<p.count;i++){
  const q=unproject(p.getX(i),p.getZ(i));
  geo[i*2]=q.longitude;geo[i*2+1]=q.latitude;
 }
 geometry.setAttribute('surfaceGeo',new THREE.BufferAttribute(geo,2));
}

export function createSurfaceColor(loader){
 const atlas=loader.load(siteUrl(cover.path));
 atlas.flipY=false;
 atlas.generateMipmaps=false;
 atlas.minFilter=atlas.magFilter=THREE.LinearFilter;
 // One byte per 3-degree cell. Zero selects the ordinary relief fallback.
 const cells=new Uint8Array(120*60);
 cover.tiles.forEach(([x,y],i)=>{cells[(y+90)/3*120+(x+180)/3]=i+1;});
 const index=new THREE.DataTexture(cells,120,60,THREE.RedFormat);
 index.needsUpdate=true;
 const uniforms={coverAtlas:{value:atlas},coverIndex:{value:index},
  distantMap:{value:null},distantRect:{value:new THREE.Vector4(0,0,0,0)},
  distantTint:{value:new THREE.Color()}};
 return {uniforms,
  bind(records,textures,tint){
   const record=distantImage(records),texture=textures[records.indexOf(record)];
   const [s,w,n,e]=record.bounds;
   uniforms.distantRect.value.set(w,s,1/(e-w),1/(n-s));
   uniforms.distantMap.value=texture;
   uniforms.distantTint.value.copy(tint);
   return ()=>{
    if(uniforms.distantMap.value!==texture)return;
    uniforms.distantRect.value.set(0,0,0,0);
    uniforms.distantMap.value=null;
   };
  },
  dispose(){index.dispose();atlas.dispose();}
 };
}

const stride=cover.size+2*cover.pad;
export function applySurfaceColor(shader,surface){
 Object.assign(shader.uniforms,surface.uniforms);
 shader.vertexShader='attribute vec2 surfaceGeo; varying vec2 vSurfaceGeo;\n'+
  shader.vertexShader.replace('#include <begin_vertex>','$&\nvSurfaceGeo=surfaceGeo;');
 shader.fragmentShader=`
 varying vec2 vSurfaceGeo;
 uniform sampler2D coverAtlas,coverIndex,distantMap;
 uniform vec4 distantRect;
 uniform vec3 distantTint;
 vec3 terrainAlbedo(vec3 relief){
  vec2 cell=(vSurfaceGeo+vec2(180.,90.))/3.;
  float id=floor(texture2D(coverIndex,cell/vec2(120.,60.)).r*255.+.5)-1.;
  if(id>=0.){
   vec2 tile=vec2(mod(id,${cover.side}.),floor(id/${cover.side}.));
   vec2 local=vec2(fract(cell.x),1.-fract(cell.y));
   vec2 uv=(tile*${stride}.+${cover.pad}.+local*${cover.size}.)/${stride*cover.side}.;
   vec4 c=texture2D(coverAtlas,uv);
   // Atlas stores premultiplied sRGB, with confidence independent of wetness.
   vec3 land=c.rgb/max(c.a,.004);
   relief=mix(relief,sRGBTransferEOTF(vec4(land,1.)).rgb,c.a);
  }
  vec2 p=(vSurfaceGeo-distantRect.xy)*distantRect.zw;
  vec2 border=min(p,1.-p);
  float edge=min(border.x,border.y);
  vec2 dx=dFdx(p),dy=dFdy(p);
  if(edge>0.){
   vec4 photo=textureGrad(distantMap,p,dx,dy);
   relief=mix(relief,photo.rgb*distantTint,photo.a*smoothstep(0.,.085,edge));
  }
  return relief;
 }
 `+shader.fragmentShader;
}
