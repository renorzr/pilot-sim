import * as THREE from 'three';
import {siteUrl} from '../urls.js';
import {configureMappedLighting} from '../airports/mapped-lighting.js';

// Copy only presentation values. Grip stays in dynamics, independently of wetness.
export function environmentInputs({visibility,overcast,rain},time,night=false){
  return {
    atmosphere:{night,visibility:visibility||42000,overcast:overcast||0,rain:rain||0,time},
    surface:{wetness:rain||0},
  };
}

export function createEnvironmentRenderer({scene,camera,renderer,airport,loader,shadowResolution,onChange}){
  const {lighting,shadows,oceanSky}=airport.scenery;
  const clear=new THREE.Color('#a4c6e0'),cloud=new THREE.Color('#a4afb6'),night=new THREE.Color('#030813');
  scene.background=clear;
  scene.fog=new THREE.FogExp2('#bccfda',airport.mountainous?.000008:.000047);
  const sun=new THREE.DirectionalLight('#fff0d7',lighting.sun);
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

  function update({visibility,overcast,rain,time,night:nightMode},{wetness},runway){
    const cloudy=overcast>.2;
    scene.background=oceanSky?night:cloudy?cloud:sky||clear;
    scene.fog.color.set(oceanSky?'#080f1e':cloudy?'#a4afb6':'#bccfda');
    scene.fog.density=1.978/Math.max(150,visibility);
    sun.intensity=lighting.sun*(1-.78*overcast);
    ambient.intensity=lighting.ambient*(1-.35*overcast);
    scene.environmentIntensity=lighting.environment*(1-.7*overcast);
    if(airport.scenery.fixedNight){
      sun.castShadow=shadows&&!nightMode;
      renderer.toneMappingExposure=nightMode ? .72 : .88;
      sun.color.set(nightMode?'#8fb9ff':'#fff0d7');
      if(nightMode){
        scene.background=night;
        scene.fog.color.set('#152340');
        ambient.intensity*=.16;
        sun.intensity*=.045;
        scene.environmentIntensity*=.045;
      }
    }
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
  return {sun,update,dispose};
}
