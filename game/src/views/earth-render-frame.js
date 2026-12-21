import * as THREE from 'three';

export const EARTH_RADIUS=6371000;

// X/Z here are metres in the current runway (or cruise) tangent frame.
// Heights in the simulation are relative to the active runway datum.
export function tangentPoint(point,eye,elevation=0,out=new THREE.Vector3()){
 const dx=point.x-eye.x,dz=point.z-eye.z,d=Math.hypot(dx,dz);
 const theta=d/EARTH_RADIUS,r=EARTH_RADIUS+elevation+point.y;
 const scale=d?r*Math.sin(theta)/d:1;
 return out.set(eye.x+dx*scale,point.y-2*r*Math.sin(theta/2)**2,eye.z+dz*scale);
}

// Conservative allowance for a flat bounding sphere. Do not change source
// bounds used by contact, ray casting or the prepared mesh cache.
export function earthPadding(distance,height=0){
 return distance*(distance*.5+Math.abs(height))/EARTH_RADIUS;
}

export function padTerrainBounds(mesh,site,drift){
 const g=mesh.geometry;
 if(!g.boundingSphere)g.computeBoundingSphere();
 const b=g.boundingSphere;
 mesh.boundingSphere??=b.clone();
 const d=Math.hypot(b.center.x-site.x,b.center.z-site.z)+b.radius+drift;
 // Include meridian convergence as well as vertical displacement.
 mesh.boundingSphere.radius=b.radius+3*earthPadding(d,10000);
}

// Airport source grids are affine in longitude/latitude. Recover angular
// steps from their own inverse projection (also for non-default runways).
const rad=Math.PI/180;
export function geographicBasis({source,site,heading},axis,latitude){
 if(!source){axis.set(0,0,0,0);return;}
 const a=source.unproject(site.x,site.z),b=source.unproject(site.x+1000,site.z);
 const c=source.unproject(site.x,site.z+1000);
 const step=k=>Math.hypot(b[k]-a[k],c[k]-a[k])*rad/1000;
 axis.set(Math.cos(heading*rad),Math.sin(heading*rad),step('longitude'),step('latitude'));
 latitude.set(Math.sin(a.latitude*rad),Math.cos(a.latitude*rad));
}

// The projected position already contains skinning, custom city transforms,
// batching and instanceMatrix. Work in eye-relative metres for precision on
// long flights. Shadow cameras must bend around the main eye as well.
const project=THREE.ShaderChunk.project_vertex.replace(
 'gl_Position = projectionMatrix * mvPosition;',`
 vec3 earthLocal=transpose(mat3(viewMatrix))*mvPosition.xyz;
 vec2 earthArc=earthLocal.xz+(cameraPosition.xz-earthEye.xz);
 float earthHeight=earthLocal.y+cameraPosition.y+earthEye.w;
 const float earthR=${EARTH_RADIUS}.0;
 float earthQ=dot(earthArc,earthArc)/(earthR*earthR);
 // Stable sinc(theta)-1 and cos(theta)-1, theta < 0.08 at the
 // streaming rim. Subtracting two full Earth radii loses the runway paint.
 float earthScale=earthHeight/earthR-(1.+earthHeight/earthR)*earthQ*(1./6.-earthQ/120.);
 vec3 earthDelta=vec3(earthArc.x*earthScale,
    -(earthR+earthHeight)*earthQ*(.5-earthQ*(1./24.-earthQ/720.)),earthArc.y*earthScale);
 // Preserve surveyed local metres at the airport. Farther out resolve
 // the source projection onto the sphere using half-angle differences.
 // Cruise patches already use great-circle arc metres.
 if(earthAxis.z>0. && earthQ>1.e-6){
  mat2 basis=mat2(earthAxis.x,-earthAxis.y,-earthAxis.y,-earthAxis.x);
  vec2 angle=(basis*earthArc)*earthAxis.zw;
  vec2 halfSin=sin(angle*.5);
  vec2 loss=2.*halfSin*halfSin;
  vec2 sine=sin(angle);
  float cosLat=earthLatitude.y*(1.-loss.y)-earthLatitude.x*sine.y;
  vec2 en=vec2(cosLat*sine.x,sine.y+earthLatitude.x*cosLat*loss.x);
  vec3 geographic=vec3(en.x,-loss.y-earthLatitude.y*cosLat*loss.x,en.y)*(earthR+earthHeight);
  geographic.xz=basis*geographic.xz-earthArc;
  earthDelta=mix(earthDelta,geographic,smoothstep(1.e-6,1.e-5,earthQ));
 }
 mvPosition.xyz+=mat3(viewMatrix)*earthDelta;
 gl_Position=projectionMatrix*mvPosition;
`);
const worldPosition=THREE.ShaderChunk.worldpos_vertex.replace(
 'worldPosition = modelMatrix * worldPosition;', '$&\n worldPosition.xyz+=earthDelta;');

const normal=`
 #ifndef FLAT_SHADED
  vec3 earthN=transpose(mat3(viewMatrix))*transformedNormal;
  vec2 tilt=earthArc/earthR;
  float along=dot(tilt,earthN.xz);
  earthN.xz+=tilt*(earthN.y-.5*along);
  earthN.y-=along+.5*earthQ*earthN.y;
  transformedNormal=mat3(viewMatrix)*earthN;
  vNormal=normalize(transformedNormal);
 #endif
`;

export function curveProgram(shader,material,frame){
 if(!shader.vertexShader.includes('#include <project_vertex>'))return;
 Object.assign(shader.uniforms,frame);
 const lit=material.isMeshStandardMaterial||material.isMeshPhongMaterial||material.isMeshLambertMaterial;
 shader.vertexShader='#define EARTH_FRAME\nuniform vec4 earthEye,earthAxis; uniform vec2 earthLatitude; uniform vec2 airportOffset;\n'+shader.vertexShader
  .replace('#include <project_vertex>',project+(lit?normal:''))
  .replace('#include <worldpos_vertex>',worldPosition)
  .replace('#include <fog_vertex>','#ifdef USE_FOG\n vFogDepth=length(mvPosition.xyz);\n#endif\n');
 // Fade the last city cells in the source frame, independently of the
 // viewer's heading. Use depth-writing MSAA coverage for solid geometry.
 const district=material.userData.earthDistrict;
 if(district){
  shader.vertexShader='uniform mat4 cityFrame; uniform vec2 cityExtent; uniform float cityFadeStart; varying float cityCoverage;\n'+shader.vertexShader.replace('gl_Position=projectionMatrix*mvPosition;',`$&
   vec2 site=earthArc+earthEye.xz-airportOffset;
   vec2 uv=(cityFrame*vec4(site.x,0.,site.y,1.)).xz/cityExtent;
   cityCoverage=1.-smoothstep(cityFadeStart,1.,length(uv));
   cityCoverage*=1.-smoothstep(18000.,30000.,length(mvPosition.xyz));`);
  shader.fragmentShader='varying float cityCoverage;\n'+shader.fragmentShader.replace('#include <color_fragment>',
   district==='lamps'||material.alphaToCoverage?'$&\ndiffuseColor.a*=cityCoverage;':
   '$&\nif(cityCoverage<.5)discard;');
 }
 // Keep additive bulbs chromatic. Mixing in the fog colour once per bulb
 // produces a bright rectangular veil over dense districts.
 if(material.blending===THREE.AdditiveBlending){
  shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
   #if defined(USE_FOG) && defined(FOG_EXP2)
    float opticalDepth=vFogDepth*fogDensity;
    gl_FragColor.a*=exp(-.36*opticalDepth*opticalDepth);
   #endif`);
 }
 if(material.fog){
  shader.fragmentShader='uniform float earthFar;\n'+shader.fragmentShader.replace('#include <premultiplied_alpha_fragment>',`
   #ifdef USE_FOG
    float rim=smoothstep(.75*earthFar,.95*earthFar,vFogDepth);
    ${material.blending===THREE.AdditiveBlending?'gl_FragColor.a*=1.-rim;':'gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,rim);'}
   #endif
   #include <premultiplied_alpha_fragment>`);
 }
}

// Alpha selects covered MSAA samples. Keep destination alpha intact on the
// premultiplied WebGL canvas, or the page shows through opaque silhouettes.
export const opaqueCoverage=Object.freeze({
 alphaToCoverage:true,blending:THREE.CustomBlending,
 blendSrc:THREE.OneFactor,blendDst:THREE.ZeroFactor,
 blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
});

// Install only on this renderer. Three picks the effective depth material
// inside WebGLShadowMap (including lazily cloned variants), so intercept the
// shared draw entry before compilation rather than walking the scene per frame.
const frames=new WeakMap(),patched=new WeakSet();
export function installEarthFrame(renderer,camera,elevation=0,region){
 const frame={earthEye:{value:new THREE.Vector4()},earthFar:{value:camera.far},airportOffset:{value:new THREE.Vector2()}};
 frame.earthAxis={value:new THREE.Vector4()};
 frame.earthLatitude={value:new THREE.Vector2()};
 frame.cityFrame={value:new THREE.Matrix4()};
 frame.cityExtent={value:new THREE.Vector2(30000,30000)};
 frame.cityFadeStart={value:region?.grid.source?.region?.cityFadeStart??.62};
 if(region){
  frame.cityFrame.value.fromArray(region.toSource.elements);
  const {width,depth}=region.grid.near;
  frame.cityExtent.value.set(width/2,depth/2);
 }
 const multisampled=renderer.getContextAttributes().antialias;
 const installed=frames.has(renderer);
 frames.set(renderer,frame);
 const draw=renderer.renderBufferDirect;
 if(!installed)renderer.renderBufferDirect=function(view,scene,geometry,material,object,group){
  if(!patched.has(material)&&!material.isShaderMaterial){
   const district=material.userData.earthDistrict;
   if(multisampled&&(district==='buildings'||district==='trees'))Object.assign(material,opaqueCoverage);
   const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
   material.customProgramCacheKey=()=>key+'-earth-'+(material.userData.earthDistrict??'');
   material.onBeforeCompile=function(shader,owner){
    compile.call(this,shader,owner);
    const uniforms=frames.get(owner);
    if(uniforms)curveProgram(shader,this,uniforms);
   };
   patched.add(material);
  }
  return draw.call(this,view,scene,geometry,material,object,group);
 };
 return offset=>{
  const p=camera.position;
  geographicBasis(offset??{},frame.earthAxis.value,frame.earthLatitude.value);
  frame.earthEye.value.set(p.x,p.y,p.z,elevation);
  frame.earthFar.value=camera.far;
  frame.airportOffset.value.set(offset?.x??0,offset?.z??0);
 };
}
