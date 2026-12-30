import {EARTH_RADIUS,tangentPoint} from './earth-render-frame.js';
import {createCloudSky} from './dynamic-clouds.js';
import * as THREE from 'three';
import {siteUrl} from '../urls.js';
import {configureMappedLighting} from '../airports/mapped-lighting.js';

// Optical range is the distance at which two percent of contrast remains.
// Keep enough headroom beyond it for elevated terrain and airborne targets.
export function atmosphereRange(height,{visibility,overcast,rain,night,twilight=+!!night},limit){
 const h=Math.max(0,height);
 const horizon=Math.sqrt(h*(2*EARTH_RADIUS+h));
 const clear=THREE.MathUtils.smoothstep(visibility,5000,42000)*(1-.8*overcast)*(1-.85*rain);
 const range=Math.min(limit*.88,Math.max(150,visibility)+clear*horizon*THREE.MathUtils.lerp(.87,.56,twilight));
 const far=Math.min(limit,Math.max(12000,h+5000,range*1.32));
 return {horizon,range,far,density:1.978/range};
}

// Fill the sky down to the depressed horizon with the same output colour
// as fully fogged geometry. Depth testing leaves the terrain untouched.
function horizonHaze(camera,color){
 const material=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,toneMapped:false,
  uniforms:{haze:{value:color},dip:{value:0}},
  vertexShader:`varying vec3 ray;
   void main(){
    vec4 p=inverse(projectionMatrix)*vec4(position.xy,0.,1.);
    ray=transpose(mat3(viewMatrix))*p.xyz;
    gl_Position=vec4(position.xy,1.,1.);
   }`,
  fragmentShader:`varying vec3 ray;uniform vec3 haze;uniform float dip;
   void main(){
    gl_FragColor=vec4(haze,1.-smoothstep(.005,.18,normalize(ray).y+dip));
    #include <colorspace_fragment>
   }`,
 });
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
 mesh.frustumCulled=false;mesh.renderOrder=-10000;camera.add(mesh);
 return mesh;
}

// Copy only presentation values. Grip stays in dynamics, independently of wetness.
export function environmentInputs({visibility,overcast,rain,wetness},time,night=false){
  return {
    atmosphere:{night,visibility:visibility||42000,overcast:overcast||0,rain:rain||0,time},
    surface:{wetness:wetness??rain??0},
  };
}

export function createEnvironmentRenderer({scene,camera,renderer,airport,loader,shadowResolution,onChange}){
  const {lighting,shadows,oceanSky}=airport.scenery;
  const clear=new THREE.Color('#a4c6e0'),cloud=new THREE.Color('#a4afb6'),night=new THREE.Color('#030813');
  scene.background=clear;
  scene.fog=new THREE.FogExp2('#bccfda',airport.mountainous?.000008:.000047);
  const sun=new THREE.DirectionalLight(lighting.dawn?'#ffdaab':'#fff0d7',lighting.sun);
  sun.position.set(-2000,4000,1500);
  const ambient=new THREE.HemisphereLight('#d5e9ff','#77745b',lighting.ambient);
  scene.add(sun,ambient);
  if(shadows)configureMappedLighting({THREE,renderer,scene,sun,airport,shadowResolution});

  let sky=null,disposed=false;
  loader.load(siteUrl('assets/sky.jpg'),texture=>{
    if(disposed){texture.dispose();return;}
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.mapping=THREE.EquirectangularReflectionMapping;
    sky=texture;
    scene.environment=sky;
    scene.backgroundIntensity=.9;
    onChange();
  });

  let seed=81;
  const random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  const drops=Array.from({length:220},()=>({x:(random()-.5)*18,y:random()*12,z:-2-random()*16}));
  const positions=new THREE.BufferAttribute(new Float32Array(drops.length*6),3);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',positions);
  const material=new THREE.LineBasicMaterial({color:'#c1d4df',transparent:true,opacity:0,depthWrite:false});
  const rainLines=new THREE.LineSegments(geometry,material);
  camera.add(rainLines);

  const haze=airport.event?horizonHaze(camera,scene.fog.color):null;
  const clouds=haze?null:createCloudSky(camera,scene.fog.color);
  const nightHaze=new THREE.Color('#152340'),moon=new THREE.Color('#8fb9ff');
  if(clouds)rainLines.renderOrder=21;
  const aim=sun.target.position.clone(),direction=sun.position.clone().sub(aim);
  function alignSun(offset){
    if(!shadows)return;
    const target={x:aim.x+(offset?.x??0),y:aim.y,z:aim.z+(offset?.z??0)};
    tangentPoint(target,camera.position,airport.elevationM,sun.target.position);
    sun.position.copy(sun.target.position).add(direction);
    sun.castShadow=!nightActive&&offset?.home!==false;
  }
  let nightActive=false;
  function update({visibility,overcast,rain,time,night:nightMode},{wetness},runway,range,field,detail=0,twilight=+nightMode){
    nightActive=nightMode;
    if(haze)haze.material.uniforms.dip.value=(range?.horizon??0)/EARTH_RADIUS;
    const cloudy=overcast>.2;
    scene.background=oceanSky?night:cloudy?cloud:clear;
    scene.fog.color.set(oceanSky?'#080f1e':cloudy?'#a4afb6':'#bccfda');
    if(clouds)scene.fog.color.set('#bccfda').lerp(cloud,THREE.MathUtils.smoothstep(overcast,0,.7));
    scene.fog.density=range?.density??1.978/Math.max(150,visibility);
    if(lighting.dawn){
      scene.fog.color.set('#e0d6c5');
      scene.fog.density=Math.max(scene.fog.density,.000165);
      scene.backgroundIntensity=.76;
    }
    sun.intensity=lighting.sun*(1-.78*overcast);
    ambient.intensity=lighting.ambient*(1-.35*overcast);
    scene.environmentIntensity=lighting.environment*(1-.7*overcast);
    if(airport.scenery.fixedNight){
      sun.castShadow=shadows&&!nightMode;
      renderer.toneMappingExposure=THREE.MathUtils.lerp(.88,.72,twilight);
      sun.color.set('#fff0d7').lerp(moon,twilight);
      if(nightMode)scene.background=night;
      scene.fog.color.lerp(nightHaze,twilight);
      ambient.intensity*=THREE.MathUtils.lerp(1,.16,twilight);
      sun.intensity*=THREE.MathUtils.lerp(1,.045,twilight);
      scene.environmentIntensity*=THREE.MathUtils.lerp(1,.045,twilight);
    }
    clouds?.update(field,range,twilight,Math.max(overcast,rain),detail,lighting.dawn);
    if(field)scene.fog.density=Math.hypot(scene.fog.density,field.inside*.009);
    runway.roughness=.94-wetness*.45;
    runway.color.set(airport.data?'#747b7b':'#ffffff').multiplyScalar(1-wetness*.25);
    rainLines.visible=rain>0;
    material.opacity=rain*.45;
    if(!rainLines.visible)return;
    drops.forEach((drop,i)=>{
      const y=((drop.y-time*9)%12+12)%12-6;
      positions.array.set([drop.x,y,drop.z,drop.x+.07,y-.7,drop.z],i*6);
    });
    positions.needsUpdate=true;
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    clouds?.dispose();
    if(haze){haze.removeFromParent();haze.geometry.dispose();haze.material.dispose();}
    rainLines.removeFromParent();
    geometry.dispose();
    material.dispose();
    sun.removeFromParent();
    sun.target.removeFromParent();
    sun.dispose();
    ambient.removeFromParent();
    scene.background=scene.environment=null;
    sky?.dispose();
  }
  return {sun,update,alignSun,dispose};
}
