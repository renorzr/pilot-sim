import * as THREE from 'three';
import {airportOf} from '../airports/registry.js';
import {geoDistance,geoMove} from '../missions/route-geography.js';
import {globalSample,navigationAnchor} from '../terrain/global-terrain.js';
import {KT,RAD,FT} from '../sim/constants.js';
import {EARTH_RADIUS} from './earth-render-frame.js';

const {smoothstep:step,lerp}=THREE.MathUtils;
const circumference=2*Math.PI*EARTH_RADIUS,period=circumference/1024;
const fract=x=>x-Math.floor(x);
const bodyWeight=.74,coverScale=.38,edge=.35,core=.57;

// Sample the red channel exactly as a repeating, linearly filtered texture
// at level zero. Texel centres are half a texel in from the tile boundary.
function noiseHeight(u,v){
 const data=cloudNoise(),x=u*size-.5,y=v*size-.5;
 const i=Math.floor(x),j=Math.floor(y);
 const left=i&(size-1),right=(i+1)&(size-1);
 const a=(j&(size-1))*size,b=((j+1)&(size-1))*size;
 return lerp(lerp(data[2*(a+left)],data[2*(a+right)],x-i),
             lerp(data[2*(b+left)],data[2*(b+right)],x-i),y-j)/255;
}

// At the eye the ray offset is zero. Use the same rotated second octave
// and coverage threshold as the visible bank, independent of detail tier.
function localDensity(u,v,shear,coverage){
 const body=noiseHeight(u,v),wisps=noiseHeight(4*u-3*v,3*u+4*v+shear);
 const shape=lerp(wisps,body,bodyWeight)+coverScale*(coverage-.5);
 // Even a small fraction of dense fog obscures distant terrain. Let thin
 // fringes fade back to the weather's optical range before the clear gap.
 return step(shape,edge,core)**2;
}

// Follow the aircraft's geographic anchor even for a distant replay camera.
// Offset the eye in compass metres, independent of the current runway datum.
export function cloudCoordinates(s,eye,airport){
 const heading=airport.runway.heading;
 const anchor=navigationAnchor(s);
 const geo=Number.isFinite(anchor?.longitude)&&Number.isFinite(anchor.latitude)
  ?anchor:airport.unproject?.(s.x,s.z);
 const dx=eye.x-s.x,dz=eye.z-s.z;
 if(geo)return dx||dz?geoMove(geo,heading+Math.atan2(dx,-dz)/RAD,Math.hypot(dx,dz)):geo;
 // Procedural training airport, no surveyed projection.
 return geoMove({longitude:0,latitude:0},heading+Math.atan2(eye.x,-eye.z)/RAD,Math.hypot(eye.x,eye.z));
}

// Long flights can have different departure and arrival lighting. Finish
// twilight before the receiving runway's 65 km coordinate handoff.
export function skyNight(s){
 const night=+(s.timeOfDay==='night'),plan=s.airline?.timePlan,geo=navigationAnchor(s);
 if(!plan||plan.departure===plan.arrival||!Number.isFinite(geo?.latitude)||!Number.isFinite(geo.longitude))return night;
 const distance=geoDistance(geo,airportOf(s.airline.destination).data.airport);
 return lerp(+(plan.arrival==='night'),night,step(distance,75000,280000));
}

export function sampleClouds(s,eye,airport=airportOf(s),airportOverview=false){
 if(airport.event||airport.offField||airport.oceanic)return null;
 const geo=cloudCoordinates(s,eye,airport),w=s.weather,wind=w.wind;
 const seed=Math.imul(s.operationsSeed??0,2654435761)>>>0;
 const eastScale=1/Math.max(.25,Math.cos(geo.latitude*RAD));
 const drift=(wind?.speedKt??5)/KT*s.time,from=(wind?.directionDeg??270)*RAD;
 // Integer longitude periods keep the date line seamless. Reduce phases
 // on the CPU before uploading floats, including after long replay seeks.
 const x=geo.longitude/360*1024+drift*Math.sin(from)*eastScale/period+(seed&65535)/1024;
 const y=geo.latitude/360*1024+drift*Math.cos(from)/period+(seed>>>16)/1024;
 const front=Math.sin(x*Math.PI/4+y*.54),wave=Math.cos(y*1.43-x*Math.PI/8);
 const terrain=airport.unproject?globalSample(geo).msl:0;
 const storm=Math.max(w.overcast||0,w.rain||0);
 const nominal=(4000+1260*front+700*wave-900*storm)/FT;
 // A low ceiling belongs to the mission. Ease into it over the weather
 // cell's existing fade, never write the visual field back to weather.
 const ceiling=w.cloudBase??10000;
 const base=terrain+lerp(Math.min(nominal,ceiling),nominal,step(ceiling,500,1800));
 const thickness=(2900+920*wave-460*front+200*storm)/FT;
 const top=base+thickness,altitude=eye.y+airport.elevationM;
 const level=(altitude-base)/thickness;
 // Keep the airport overview looking out from below the deck. Both scene
 // fog and the sky shader consume inside, and terrain culling uses blanket.
 // Leave the actual heights, weather visibility and wind drift intact.
 const vertical=airportOverview?0:step(level,-.12,.38)*(1-step(level,.62,1.12));
 const coverage=.5+.26*front+.14*wave+.5*storm;
 const u=fract(x),v=fract(y),shear=fract(s.time/4800);
 const inside=vertical>0?vertical*localDensity(u,v,shear,coverage):0;
 const blanket=airportOverview?0:step(coverage,.69,.87)*step(altitude-top,100,900);
 const mid=altitude-(base+top)/2;
 return {base,top,altitude,level,inside,coverage,blanket,eastScale,mid:airportOverview?Math.min(mid,-120):mid,
  u,v,shear,heading:airport.runway.heading*RAD};
}

// Only cull terrain whose entire height interval lies behind the opaque
// sheet. Leave a descent buffer even after full opacity has been reached.
export function hiddenTerrainBelow(field,verticalSpeed=0){
 if(field?.blanket!==1||field.altitude-field.top<1500+Math.max(0,-verticalSpeed)*25)return -Infinity;
 return field.base-100;
}

// One controller follows the foreground canvas through airport changes.
// A missed draw, loading frame, hidden tab or paused orbit breaks the clock.
export function createCloudQuality(limit='medium'){
 let medium=limit!=='low',detail=+medium,previous=null,elapsed=0,changed=0;
 const samples=[];
 function interrupt(){previous=null;samples.length=0;}
 return {
  interrupt,
  setLimit(value){
   limit=value;
   if(value==='low'){medium=false;detail=0;}
   changed=elapsed;interrupt();
  },
  frame(now){
   const ms=previous===null?0:now-previous;
   previous=now;
   if(ms<=0||ms>1000){samples.length=0;return;}
   elapsed+=ms;
   samples.push(now);
   while(samples.length>1&&samples[1]<=now-2000)samples.shift();
   const span=now-samples[0];
   if(span>=1900&&elapsed-changed>=(medium?3000:12000)){
    const fps=(samples.length-1)*1000/span;
    if(medium?fps<30:limit!=='low'&&fps>48){
     medium=!medium;changed=elapsed;samples.length=0;
    }
   }
   detail+=THREE.MathUtils.clamp(+medium-detail,-ms/600,ms/600);
  },
  get detail(){return detail;},
  get limit(){return limit;},
 };
}

// Tiled fractal noise and a directional height derivative share one small
// mip chain. Generate the immutable bytes once, not on every airport swap.
const size=256;
let bytes;
function cloudNoise(){
 if(bytes)return bytes;
 let seed=716;
 const field=new Float32Array(size*size);
 for(let n=4;n<=size;n*=2){
  const grid=Float32Array.from({length:n*n},()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/2**32-.5);
  const at=(x,y)=>grid[(y%n)*n+x%n],weight=.82*(4/n)**.55;
  for(let i=0;i<size*size;i++){
   const x=i%size*n/size,y=(i>>8)*n/size,a=Math.floor(x),b=Math.floor(y);
   const u=step(x-a,0,1),v=step(y-b,0,1);
   field[i]+=weight*lerp(lerp(at(a,b),at(a+1,b),u),lerp(at(a,b+1),at(a+1,b+1),u),v);
  }
 }
 bytes=new Uint8Array(size*size*2);
 const height=(x,y)=>field[(y&255)*size+(x&255)];
 const encode=v=>Math.round(255*THREE.MathUtils.clamp(.5+v,0,1));
 for(let i=0;i<field.length;i++){
  const x=i%size,y=i>>8;
  bytes[2*i]=encode(field[i]);
  bytes[2*i+1]=encode((height(x+2,y-1)-height(x-2,y+1))*1.9);
 }
 return bytes;
}

// One screen quad replaces the horizon overlay. Depth-test the deck at
// its mid-plane against actual terrain, including logarithmic airports.
const vertexShader=`
 varying vec3 ray;
 void main(){
  vec4 p=inverse(projectionMatrix)*vec4(position.xy,0.,1.);
  ray=transpose(mat3(viewMatrix))*p.xyz/(-p.z);
  gl_Position=vec4(position.xy,1.,1.);
 }`;
const fragmentShader=`
 varying vec3 ray;
 uniform sampler2D clouds;
 uniform vec3 haze,zenith,shade,light;
 uniform vec2 origin,axis;
 uniform float eastScale,shear,mid,level,inside,coverage,blanket,dip,detail;
 uniform mat4 projectionMatrix;
 #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
  uniform float logDepthBufFC;
 #endif
 void main(){
  vec3 d=normalize(ray);
  vec2 en=mat2(axis.x,-axis.y,-axis.y,-axis.x)*d.xz;
  vec2 slope=en*vec2(eastScale,1.)/${period};
  float up=smoothstep(.0,.57,d.y);
  vec3 sky=mix(haze,zenith,sqrt(up));
  float above=step(0.,mid);
  float facing=d.y*(1.-2.*above);
  float path=max(abs(mid),120.)/max(.012,facing);
  float depth=1.;
  if(above>0. && ray.y<0.){
   float z=max(mid,300.)/(-ray.y);
   #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
    depth=log2(z+1.)*logDepthBufFC*.5;
   #else
    depth=.5*(1.-projectionMatrix[2].z+projectionMatrix[3].z/z);
   #endif
  }
  gl_FragDepth=min(1.,depth);

  // Thin high streaks and a lower, wind-sheared bank. Use integer
  // frequencies so wrapping a field phase never changes the image.
  vec2 high=origin+slope*(5400./max(.04,d.y));
  float cirrus=texture2D(clouds,high*vec2(1.,3.)+vec2(shear,0.)).r;
  sky=mix(sky,light,.32*smoothstep(.45,.85,cirrus)*smoothstep(.01,.26,d.y));
  vec2 uv=origin+slope*path;
  vec2 body=texture2D(clouds,uv).rg;
  // Offset the second surface along the sight line for parallax. The
  // integer rotation keeps the two scales seamless across tile boundaries.
  vec2 face=uv-slope*(body.r-.45)*210./max(.10,facing);
  vec2 wisps=texture2D(clouds,mat2(4.,3.,-3.,4.)*face+vec2(0.,shear)).rg;
  float height=mix(wisps.r,body.r,${bodyWeight});
  float relief=body.g*.65+wisps.g*.35;
  // Only the medium tier integrates local density through the cloud face.
  if(detail>0. && path<16000. && facing>0.){
   float density=0.;
   for(int i=0;i<3;i++){
    float layer=float(i)-1.;
    vec2 p=uv+slope*layer*130./max(.12,facing);
    float sampleDensity=texture2D(clouds,p*9.+vec2(layer*.13,shear)).r;
    density+=smoothstep(.28,.8,sampleDensity+height*.55-.28-abs(layer)*.08);
   }
   float weight=detail*(1.-smoothstep(5000.,16000.,path))*smoothstep(0.,.12,facing);
   relief+=weight*(density/3.-.4)*.36;
  }
  // Keep holes open within the layer. Ease into the denser cruise view
  // only at the top, and fade the projected sheet through its depth flip.
  float topView=above*smoothstep(.9,1.12,level);
  float sheet=smoothstep(0.,120.,abs(mid));
  float shape=height+mix(${coverScale},.24,topView)*(coverage-.5);
  float opacity=mix(smoothstep(${edge},${core},shape),smoothstep(.055,.29,shape),topView);
  opacity=mix(opacity,1.,blanket);
  float lit=mix(.54-.32*height,.14+.81*height,above)+1.02*(relief-.5);
  vec3 bank=mix(shade,light,clamp(lit,0.,1.));
  float horizon=smoothstep(.0,.10,facing-dip*above);
  bank=mix(haze,bank,horizon*(1.-smoothstep(20000.,110000.,path)));
  vec3 color=mix(sky,bank,sheet*opacity*smoothstep(0.,.06,facing));
  float alpha=1.;
  if(above>0. && d.y<0.){
   color=mix(haze,bank,sheet);
   alpha=sheet*mix(1.,opacity,horizon);
  }
  // The mist follows the wind even when the deck fills the entire view.
  vec2 mistUV=origin*23.+en*.31+vec2(d.y*.29,shear);
  float mist=inside>0.?texture2D(clouds,mistUV).r:.5;
  // Terrain converges to unmodulated haze at the horizon. Keep the eye
  // veil independent of the projected sheet, even at full opacity.
  vec3 veil=haze*(1.+.2*(mist-.5)*smoothstep(0.,.22,d.y));
  gl_FragColor=vec4(mix(color,veil,inside),mix(alpha,1.,inside));
  #include <colorspace_fragment>
 }`;

export function createCloudSky(camera,haze){
 const noise=new THREE.DataTexture(cloudNoise(),size,size,THREE.RGFormat);
 noise.wrapS=noise.wrapT=THREE.RepeatWrapping;
 noise.magFilter=THREE.LinearFilter;noise.minFilter=THREE.LinearMipmapLinearFilter;
 noise.generateMipmaps=true;noise.needsUpdate=true;
 const uniforms={clouds:{value:noise},haze:{value:haze},origin:{value:new THREE.Vector2()},axis:{value:new THREE.Vector2()}};
 for(const key of ['zenith','shade','light'])uniforms[key]={value:new THREE.Color()};
 for(const key of ['eastScale','shear','mid','level','inside','coverage','blanket','dip','detail'])uniforms[key]={value:0};
 const material=new THREE.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false});
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
 mesh.name='dynamic-clouds';mesh.frustumCulled=false;mesh.renderOrder=20;
 camera.add(mesh);
 const nightSky=new THREE.Color('#020617'),nightShade=new THREE.Color('#0d182e'),nightLight=new THREE.Color('#46577a');
 const fog=new THREE.Color(),nightFog=new THREE.Color('#2c3953'),grey=new THREE.Color('#8895a1');
 return {
  update(f,range,night,storm,detail,dawn){
   mesh.visible=!!f;
   if(!f)return;
   uniforms.origin.value.set(f.u,f.v);
   uniforms.axis.value.set(Math.cos(f.heading),Math.sin(f.heading));
   uniforms.mid.value=f.mid;
   uniforms.detail.value=detail;
   uniforms.dip.value=(range?.horizon??0)/EARTH_RADIUS;
   for(const key of ['eastScale','shear','level','inside','coverage','blanket'])uniforms[key].value=f[key];
   uniforms.zenith.value.set(dawn?'#8098bd':'#3476b4').lerp(grey,storm).lerp(nightSky,night);
   uniforms.shade.value.set(dawn?'#897f8b':'#7389a1').lerp(nightShade,night);
   uniforms.light.value.set(dawn?'#ffe4bc':'#fffefa').lerp(grey,.65*storm).lerp(nightLight,night);
   haze.lerp(fog.set('#d8e0e6').lerp(grey,storm).lerp(nightFog,night),f.inside);
  },
  dispose(){mesh.removeFromParent();noise.dispose();mesh.geometry.dispose();material.dispose();},
 };
}
