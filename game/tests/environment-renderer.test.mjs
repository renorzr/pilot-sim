import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {cockpitLighting,applyCockpitLighting} from '../src/views/cockpit-lighting.js';
import {placeAircraft} from '../src/views/aircraft-pose.js';
import {kansaiApproachLights} from '../src/airports/kansai-approach-lights.js';
import {AIRPORTS,airportRunwayId,runwayOptions,airportOf} from '../src/airports/registry.js';
import {atmosphereRange,createEnvironmentRenderer,environmentInputs} from '../src/views/environment-renderer.js';

function fixture(id='training'){
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),renderer={shadowMap:{}};
  const runway=new THREE.MeshStandardMaterial();
  let loaded,changes=0;
  const env=createEnvironmentRenderer({scene,camera,renderer,airport:airportOf(id),shadowResolution:512,
    loader:{load(url,callback){assert(url.endsWith('assets/sky.jpg'));loaded=callback;}},
    onChange(){changes++;}});
  const ambient=scene.children.find(o=>o.isHemisphereLight);
  const update=(weather,time=0)=>{
    const {atmosphere,surface}=environmentInputs(Object.freeze(weather),time);
    env.update(Object.freeze(atmosphere),Object.freeze(surface),runway);
  };
  return {camera,scene,renderer,runway,env,ambient,lines:camera.children[0],update,loaded,changes:()=>changes};
}

test('day and wet training match the original camera rain, fog and light curves',()=>{
  const {scene,runway,env,ambient,lines,update,loaded,changes}=fixture();
  update({overcast:.2});
  assert.equal(scene.background.getHexString(),'a4c6e0');
  const sky=new THREE.Texture();
  loaded(sky);update({});
  assert.equal(changes(),1);
  assert.equal(scene.background.getHexString(),'a4c6e0');
  assert.equal(scene.environment,sky);
  assert.equal(scene.backgroundIntensity,.9);
  assert.equal(scene.fog.density,1.978/42000);
  assert.deepEqual([env.sun.intensity,ambient.intensity,scene.environmentIntensity],[2.9,2.1,.35]);
  assert.equal(runway.roughness,.94);
  assert.equal(lines.visible,false);
  const weather={rain:.55,overcast:.7,visibility:18000,runwayFriction:.1};
  update(weather);
  assert.equal(scene.background.getHexString(),'a4afb6');
  assert.equal(scene.fog.color.getHexString(),'a4afb6');
  assert.equal(scene.fog.density,1.978/18000);
  assert.deepEqual([env.sun.intensity,ambient.intensity,scene.environmentIntensity],[1.3166000000000002,1.5855000000000001,.1785]);
  assert.equal(runway.roughness,.94-.55*.45);
  assert.equal(runway.color.getHexString(),'efefef');
  assert.equal(lines.visible,true);
  assert.equal(lines.material.opacity,.55*.45);
  const positions=lines.geometry.attributes.position.array,initial=positions.slice();
  assert.equal(initial.length,220*6);
  assert.deepEqual([...initial.slice(0,3)],[-4.185725212097168,1.5068626403808594,-6.4944610595703125]);
  update(weather,1);assert.notDeepEqual(positions,initial);
  update(weather,0);assert.deepEqual(positions,initial);
  assert.deepEqual(environmentInputs(weather,0),environmentInputs({...weather,runwayFriction:1},0));
  env.update({visibility:50,rain:0,overcast:0,time:1},{wetness:1},runway);
  assert.equal(scene.fog.density,1.978/150);
  assert.equal(scene.background.getHexString(),'a4c6e0');
  assert.equal(lines.visible,false);
  assert.equal(runway.roughness,.94-.45);
  env.dispose();
});

test('city shadows and Atlantic night stay local to each world, even on late sky completion',()=>{
  const city=fixture('jfk'),ocean=fixture('af447');
  city.update({});
  assert.equal(city.renderer.shadowMap.enabled,true);
  assert.equal(city.env.sun.shadow.mapSize.x,512);
  assert.deepEqual([city.env.sun.intensity,city.ambient.intensity,city.scene.environmentIntensity],[3,1.35,.45]);
  assert.equal(city.runway.color.getHexString(),'747b7b');
  const oceanSky=new THREE.Texture();
  ocean.loaded(oceanSky);ocean.update({overcast:.9,visibility:18000});
  assert.equal(ocean.scene.background.getHexString(),'030813');
  assert.equal(ocean.scene.fog.color.getHexString(),'080f1e');
  assert.deepEqual([ocean.env.sun.intensity,ocean.ambient.intensity,ocean.scene.environmentIntensity],[.023839999999999997,.19180000000000003,.1295]);
  const late=new THREE.Texture(),disposed=[];
  for(const item of [late,city.lines.geometry,city.lines.material,oceanSky])item.addEventListener('dispose',()=>disposed.push(item));
  city.env.dispose();city.env.dispose();city.loaded(late);
  assert.equal(city.changes(),0);
  assert.equal(city.scene.environment,null);
  assert.equal(city.lines.parent,null);
  assert.equal(ocean.scene.environment,oceanSky);
  ocean.env.dispose();
  assert.equal(disposed.length,4);assert.equal(new Set(disposed).size,4);
});

test('late mountain imagery cannot bind to a released terrain material',async()=>{
  const {configureMountainMaterial}=await import('../src/terrain/mountain-material.js');
  const texture=new THREE.Texture(),shader={uniforms:{},vertexShader:'',fragmentShader:''};
  let finish,disposed=0;
  texture.addEventListener('dispose',()=>disposed++);
  const material=configureMountainMaterial(new THREE.MeshStandardMaterial(),{
    airport:airportOf('shuangliu'),
    textureLoader:{load(url,callback){finish=callback;return texture;}},
  });
  material.onBeforeCompile(shader);
  material.dispose();finish();
  assert.equal(disposed,1);
  assert.equal(shader.uniforms.mountainGroundReady.value,0);
  assert.notEqual(shader.uniforms.mountainGround.value,texture);
});

for(const {id} of AIRPORTS)test(id+' reuses the same world for night and day, even if sky completes at night',()=>{
 const {env,scene,ambient,renderer,runway,loaded}=fixture(id);
 const {atmosphere,surface}=environmentInputs({rain:.4,overcast:.35,visibility:9000},8);
 const read=()=>[scene.fog.color.getHex(),scene.fog.density,env.sun.color.getHex(),env.sun.intensity,ambient.intensity,scene.environmentIntensity,renderer.toneMappingExposure,runway.roughness];
 env.update(atmosphere,surface,runway);
 const day=read();
 env.update({...atmosphere,night:true},surface,runway);
 const sky=new THREE.Texture();
 loaded(sky);
 env.update({...atmosphere,night:true},surface,runway);
 assert.notEqual(scene.background,sky);
 assert(ambient.intensity<day[4]&&renderer.toneMappingExposure<day[6]);
 assert.equal(scene.fog.density,day[1]);
 assert.equal(runway.roughness,day[7]);
 env.update(atmosphere,surface,runway);
 assert.deepEqual(read(),day);
 env.dispose();
});

import {airportLights} from '../src/airports/city-night-lighting.js';
import {departureOf} from '../src/missions/ground.js';

test('lighting batches follow each runway frame and restore day materials',()=>{
 for(const base of AIRPORTS)for(const end of runwayOptions(base.id)){
  const id=airportRunwayId(base.id,end.id);
  const airport=airportOf(id),group=new THREE.Group(),departurePlan=departureOf(id);
  const water=new THREE.MeshStandardMaterial({color:'#728e8c'}),white=new THREE.MeshBasicMaterial(),yellow=new THREE.MeshBasicMaterial();
  const papi=Array.from({length:4},()=>new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial()));
  assert(airport.scenery.fixedNight,id);
  const approachLighting=kansaiApproachLights(airport);
  const update=airportLights({airport,group,departurePlan,approachLighting,features:airport.data.osm.features,
   local:coords=>coords.map(pair=>airport.project(...pair)),water,white,yellow,papi});
  const root=group.children[0],points=root.children.filter(o=>o.isPoints);
  assert.equal(points.length,2);
  const xyz=points[0].geometry.attributes.position;
  assert(xyz.count>500&&xyz.array.every(Number.isFinite));
  if(approachLighting){
   const actual=[];
   for(let i=0;i<xyz.count;i++)if(Math.abs(xyz.getX(i))<=15&&xyz.getZ(i)>=30&&xyz.getZ(i)<=900&&xyz.getY(i)>1)
    actual.push([xyz.getX(i),xyz.getY(i),xyz.getZ(i)]);
   assert.deepEqual(actual,approachLighting.lamps.map(({x,y,z})=>[x,Math.fround(y),z]));
  }
  const flood=root.children.find(o=>o.isPointLight);
  if(departurePlan)assert.deepEqual(flood.position.toArray(),[departurePlan.stand.x,23,departurePlan.stand.z]);
  update({night:false});
  assert(!root.visible);
  papi[0].material.color.set('#ff5544');
  update({night:true});
  assert(root.visible);
  assert.equal(water.emissive.getHex(),id.startsWith('lax')?0x091829:0);
  assert.notEqual(water.color.getHexString(),'728e8c');
  assert.equal(new THREE.Color().fromBufferAttribute(points[1].geometry.attributes.color,0).getHexString(),'ff5544');
  update({night:false});
  assert(!root.visible);
  assert.equal(water.emissive.getHex(),0);
  assert.deepEqual([water,white,yellow].map(m=>m.color.getHexString()),['728e8c','e6e5d9','d1b35a']);
 }
});

import {createCloudQuality,hiddenTerrainBelow,sampleClouds} from '../src/views/dynamic-clouds.js';
import {createFlight,FT} from '../src/flight.js';
import {updateVisualReferences} from '../src/sim/systems.js';

test('airport overview clears both cloud passes without clearing weather or changing the next flight frame',()=>{
 const airport=airportOf('daxing'),s=createFlight(null,{levelId:'pkx-pvg',operationsSeed:2,randomEvents:false});
 const {scene,camera,env,runway,loaded}=fixture(airport.id);
 const sky=new THREE.Texture();
 loaded(sky);
 const mesh=camera.getObjectByName('dynamic-clouds'),u=mesh.material.uniforms;
 const eye={x:airport.viewCenter.x+Math.sin(.55)*2100,y:1250,z:airport.viewCenter.z+Math.cos(.55)*2100};
 const live=sampleClouds(s,eye,airport),overview=sampleClouds(s,eye,airport,true);
 // The former height-only whiteout at this same eye is actually a gap.
 assert.equal(sampleClouds({...s,operationsSeed:170},eye,airport).inside,0);
 assert.equal(live.inside,1);
 assert(live.mid>0);
 for(const k of ['base','top','level','altitude','coverage','u','v','shear'])assert.equal(overview[k],live[k],k);
 for(const night of [false,true])for(const visibility of [42000,550]){
  const {atmosphere,surface}=environmentInputs({visibility},0,night);
  const range=atmosphereRange(live.altitude,atmosphere,300000);
  const draw=field=>env.update(atmosphere,surface,runway,range,field,+night);
  draw(live);
  const density=scene.fog.density,light=scene.environmentIntensity;
  assert(density>.009);
  draw(overview);
  assert.equal(scene.fog.density,range.density);
  assert.equal(scene.environment,sky);
  assert.equal(scene.environmentIntensity,light);
  assert(mesh.visible&&u.mid.value<0);
  assert.equal(u.inside.value,0);
  assert.equal(u.blanket.value,0);
  draw(sampleClouds(s,eye,airport));
  assert.equal(scene.fog.density,density);
  assert.equal(u.inside.value,1);
  assert.equal(u.mid.value,live.mid);
 }
 const wet={...s,weather:{...s.weather,overcast:1},operationsSeed:42};
 const high={...eye,y:8000};
 assert(Number.isFinite(hiddenTerrainBelow(sampleClouds(wet,high,airport))));
 assert.equal(hiddenTerrainBelow(sampleClouds(wet,high,airport,true)),-Infinity);
 env.dispose();
});

test('LAX 7R cloud edges and gaps restore the weather fog at constant altitude in either direction',()=>{
 const s=createFlight(null,{levelId:'lax-landing',runwayId:'7R',operationsSeed:2587});
 const {camera,scene,env,runway}=fixture(s.airportId);
 const u=camera.getObjectByName('dynamic-clouds').material.uniforms;
 const along=t=>sampleClouds({...s,time:t},{x:s.x+24*t,y:s.y,z:s.z-110*t});
 const forward=Array.from({length:301},(_,i)=>along(i/20));
 assert(forward.every(f=>f.level>.38&&f.level<.62&&f.coverage<.12));
 assert.equal(forward[0].inside,1);
 assert.equal(forward.at(-1).inside,0);
 for(let i=1;i<forward.length;i++){
  assert(Math.abs(forward[i-1].inside-forward[i].inside)<.1);
  assert.equal(along((300-i)/20).inside,forward[300-i].inside);
 }
 const edge=forward.find(f=>f.inside>.3&&f.inside<.7);
 assert(edge);
 for(const visibility of [42000,550])for(const detail of [0,1]){
  const {atmosphere,surface}=environmentInputs({...s.weather,visibility},0);
  const range=atmosphereRange(edge.altitude,atmosphere,450000);
  const draw=f=>env.update(atmosphere,surface,runway,range,f,detail);
  draw(null);
  const clear=scene.fog.color.clone();
  for(const f of [forward[0],edge,forward.at(-1)]){
   draw(f);
   assert.equal(u.inside.value,f.inside);
   assert.equal(u.level.value,f.level);
   assert.equal(u.detail.value,detail);
   assert.equal(scene.fog.density,Math.hypot(range.density,.009*f.inside));
   assert(scene.fog.color.equals(clear.clone().lerp(new THREE.Color('#d8e0e6'),f.inside)));
   assert(u.haze.value.equals(scene.fog.color));
  }
  assert.equal(scene.fog.density,range.density);
  assert(scene.fog.color.equals(clear));
 }
 env.dispose();
});

test('increasing cloud cover fills the same patch without moving the noise or clearing cruise cover',()=>{
 const s=createFlight(null,{levelId:'lax-landing',runwayId:'7R',operationsSeed:2587});
 s.time=8;s.x+=192;s.z-=880;
 const at=overcast=>{
  const state={...s,weather:{...s.weather,overcast}};
  const f=sampleClouds(state,s);
  return sampleClouds(state,{...s,y:s.y-f.mid});
 };
 const light=at(0),medium=at(.5),heavy=at(1);
 for(const k of ['u','v','shear']){
  assert.equal(light[k],medium[k]);
  assert.equal(light[k],heavy[k]);
 }
 assert(light.inside<medium.inside&&medium.inside<heavy.inside);
 assert(heavy.inside>.95);
 const cruise=createFlight(null,{levelId:'takeoff',operationsSeed:44,weather:{overcast:1}});
 const high=sampleClouds(cruise,{...cruise,y:10000});
 assert.equal(high.inside,0);
 assert.equal(high.blanket,1);
 assert.equal(hiddenTerrainBelow(high),high.base-100);
});

test('cloud density is continuous across repeated texture edges and wind shear wraps',()=>{
 const s=createFlight(null,{levelId:'takeoff',operationsSeed:0,weather:{wind:{speedKt:0}}});
 const at=(u,v,time=0)=>{
  const airport={...airportOf(s),unproject:()=>({longitude:u*360/1024,latitude:v*360/1024})};
  const state={...s,time},f=sampleClouds(state,s,airport);
  return sampleClouds(state,{...s,y:(f.base+f.top)/2-airport.elevationM},airport).inside;
 };
 for(const sample of [(p,d)=>at(d,p),(p,d)=>at(p,d),(p,d)=>at(p,p,4800+d)]){
  let edges=0;
  for(let i=0;i<64;i++){
   const p=i/64,a=sample(p,-1e-8),b=sample(p,1e-8);
   if(a>.05&&a<.95)edges++;
   assert(Math.abs(a-b)<1e-4);
  }
  assert(edges>0);
 }
});

test('seeded cloud floor, depth and drift stay continuous through both faces in either direction',()=>{
 const s=createFlight(null,{levelId:'takeoff',operationsSeed:44});
 const initial=sampleClouds(s,s);
 for(let operationsSeed=0;operationsSeed<100;operationsSeed++){
  const f=sampleClouds({...s,operationsSeed},s);
  assert(f.base*FT>=2000&&f.base*FT<=6000);
  assert((f.top-f.base)*FT>=1500&&(f.top-f.base)*FT<=4500);
 }
 assert.notEqual(initial.u,sampleClouds({...s,operationsSeed:45},s).u);
 const moved=sampleClouds({...s,time:10},s);
 assert.notEqual(initial.u,moved.u);
 assert.deepEqual(initial,sampleClouds(s,s));
 const {camera,env,scene,runway}=fixture();
 const mesh=camera.getObjectByName('dynamic-clouds'),uniforms=mesh.material.uniforms;
 const {atmosphere,surface}=environmentInputs(s.weather,0);
 const at=level=>{
  const y=initial.base+(initial.top-initial.base)*level;
  const f=sampleClouds(s,{x:s.x,z:s.z,y});
  env.update(atmosphere,surface,runway,null,f,0);
  return scene.fog.density;
 };
 const levels=[-.2,0,.2,.5,.8,1,1.2];
 const samples=levels.map(at);
 assert(samples[0]<samples[1]&&samples[1]<samples[2]&&samples[2]<samples[3]);
 assert(samples[3]>.008&&samples[4]>samples[5]&&samples[5]>samples[6]);
 assert.deepEqual(levels.reverse().map(at),samples.reverse());
 for(let i=-20;i<120;i++)assert(Math.abs(at(i/100)-at((i+1)/100))<.0003);
 assert.equal(uniforms.detail.value,0);
 let freed=0;
 for(const item of [uniforms.clouds.value,mesh.geometry,mesh.material])item.addEventListener('dispose',()=>freed++);
 env.dispose();env.dispose();assert.equal(freed,3);assert.equal(mesh.parent,null);
});

test('foreground FPS, hysteresis, minimum residence, interruptions and user cap',()=>{
 const quality=createCloudQuality();
 let now=0;
 const frames=(n,ms)=>{for(let i=0;i<n;i++)quality.frame(now+=ms);};
 for(let i=0;i<4;i++){frames(25,50);quality.interrupt();now+=30000;}
 assert.equal(quality.detail,1);
 frames(65,50);assert.equal(quality.detail,0);
 frames(500,16);assert.equal(quality.detail,0);
 frames(240,25);assert.equal(quality.detail,0);
 frames(200,16);assert.equal(quality.detail,1);
 frames(300,25);assert.equal(quality.detail,1);
 quality.setLimit('low');frames(1200,16);assert.equal(quality.detail,0);
});

test('holes, unknown cover and approaching descent never suppress terrain',()=>{
 const field={altitude:6000,top:2000,base:950,blanket:1};
 assert.equal(hiddenTerrainBelow(field),850);
 for(const f of [null,{...field,blanket:.99999},{...field,altitude:3499}])assert.equal(hiddenTerrainBelow(f),-Infinity);
 assert.equal(hiddenTerrainBelow({...field,altitude:3800},-15),-Infinity);
});

test('ordinary cloud sampling leaves decision height, visibility and dedicated storm layers alone',()=>{
 const s=createFlight(null,{levelId:'low-visibility'});
 Object.freeze(s.weather);
 for(const [y,z,expected] of [[120,300,false],[80,600,false],[80,300,true]]){
  Object.assign(s,{x:0,y,z});updateVisualReferences(s);
  assert.equal(s.systems.visualReferences,expected);
  Object.freeze(s.systems);
  assert.equal(sampleClouds(s,s).base,110);
  s.systems={...s.systems};
 }
 for(const airportId of ['af447','michoud-1988-v2']){
  const f=fixture(airportId);
  assert.equal(sampleClouds({airportId},s),null);
  assert(!f.camera.getObjectByName('dynamic-clouds'));f.env.dispose();
 }
});

const level={pitch:0,roll:0,yaw:0},clearDay={twilight:0,overcast:0,rain:0};
const light=(s,sun,weather={},field=null,id='training')=>
 cockpitLighting(s,sun,{...clearDay,...weather},field,airportOf(id).scenery);

test('cockpit sun follows the aircraft basis through a turn, not the camera or shadow target',()=>{
 const {env}=fixture('jfk'),{sun}=env;
 const pose={...level,x:100,y:200,z:300,pitch:.16,yaw:1.3,roll:-.4};
 const group=new THREE.Group();
 placeAircraft(group,pose);
 for(const side of [-1,1]){
  const ray=new THREE.Vector3(side,1,-1).applyQuaternion(group.quaternion);
  sun.position.copy(sun.target.position).add(ray);
  const result=light(pose,sun);
  assert(side*(result.x-50)>35&&result.direct>.95);
  const shift=new THREE.Vector3(18000,11,-53000);
  sun.target.position.add(shift);sun.position.add(shift);
  assert(Math.abs(result.x-light(pose,sun).x)<1e-8);
 }
 let prev;
 for(let i=0;i<=720;i++){
  const next=light({...level,yaw:i*Math.PI/360},sun);
  if(prev)assert(Math.abs(next.x-prev.x)<1.2&&Math.abs(next.direct-prev.direct)<.03);
  prev=next;
 }
 env.dispose();
});

test('cockpit direct light vanishes in night, rain, cloud, ocean darkness and the TACA veil',()=>{
 const {env}=fixture(),sun=env.sun;
 const noon=light(level,sun);
 assert(noon.direct>0);
 for(const weather of [{twilight:1},{overcast:.8},{rain:.2}]){
  const dim=light(level,sun,weather);
  assert.equal(dim.direct,0);assert(dim.brightness<noon.brightness&&dim.cool>0);
 }
 assert.equal(light(level,sun,{},null,'af447').direct,0);
 assert.equal(light({...level,taca110:{cloud:1}},sun).direct,0);
 const deck={level:-1,coverage:.92,inside:0};
 assert.equal(light(level,sun,{},deck).direct,0);
 assert.equal(light(level,sun,{},{...deck,level:1.25}).direct,noon.direct);
 assert.equal(light(level,sun,{},{...deck,coverage:.2,inside:.9}).direct,0);
 env.dispose();
});

test('twilight and cloud fades are continuous and repeated paused frames do not touch styles',()=>{
 const {env}=fixture(),sun=env.sun;
 for(const sample of [
  t=>light(level,sun,{twilight:t}),t=>light(level,sun,{overcast:t}),
  t=>light(level,sun,{rain:t}),t=>light(level,sun,{},{inside:t,coverage:.25,level:t}),
 ]){
  let last=sample(0);
  for(let i=1;i<=1000;i++){
   const next=sample(i/1000);
   for(const k of ['brightness','warm','cool','direct'])assert(Math.abs(next[k]-last[k])<.014);
   assert(next.direct<=last.direct);
   last=next;
  }
 }
 const map=new Map();let writes=0;
 const el={style:{getPropertyValue:k=>map.get(k),setProperty:(k,v)=>{writes++;map.set(k,v);}}};
 applyCockpitLighting(el,light(level,sun));const first=writes;
 applyCockpitLighting(el,light(level,sun));assert(first>0&&writes===first);
 applyCockpitLighting(el,light(level,sun,{twilight:1}));assert.equal(+map.get('--sun-strength'),0);
 env.dispose();
});

test('leaving cloud does not rotate the base paint as the cool tint reaches zero',()=>{
 const {env}=fixture(),map=new Map();
 const el={style:{getPropertyValue:k=>map.get(k),setProperty:(k,v)=>map.set(k,v)}};
 for(const inside of [.85,.01,.0001,0]){
  const field={inside,coverage:.3,level:0};
  applyCockpitLighting(el,light(level,env.sun,{},field));
  const rotations=map.get('--frame-light').matchAll(/hue-rotate\((-?\d+)deg\)/g);
  assert.equal([...rotations].reduce((sum,m)=>sum+Number(m[1]),0),0);
 }
 env.dispose();
});
