import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {airportOf} from '../src/airports/registry.js';
import {updateNightClip} from '../src/airports/scenery-config.js';
import {districtPoints,lightRange,roadLamps} from '../src/airports/city-night-lighting.js';
import {configureDenseCityMaterial,createDenseCityRenderer} from '../src/airports/dense-city-render.js';
import {mappedCacheNamespaces} from '../src/airports/city-persistent-cache.js';
import {loadRunwayCity} from '../src/regions/runway-city.js';
import {loadMappedCity} from '../src/airports/mapped-city-world.js';

test('city clipping and traffic follow independent ranges without named landmarks',()=>{
 const camera=new THREE.PerspectiveCamera(45,1,1,30000);
 const profile={maxRange:36000,clipMargin:700};
 updateNightClip(camera,30000,profile,true);
 assert.equal(camera.far,36700);
 updateNightClip(camera,30000,profile,false);
 assert.equal(camera.far,30000);
 const range={local:[2000,4000],arterial:[5000,8000],stride:4};
 assert.equal(lightRange(true,4,range),8000);
 assert.equal(lightRange(false,0x80000000,range),3000);
 for(const id of ['pudong','hongqiao','lax']){
  const lights=airportOf(id).scenery.nightLights;
  assert.equal(lightRange(true,8,lights.vehicles),16500);
  assert.equal(lights.district[1],28500);
  assert.equal(lights.fieldRange??lights.maxRange,id==='lax'?39000:16500);
 }
});

test('shader keys include actual transfer distances, wall densities and roof shader',()=>{
 const airport=airportOf('lax'),base=airport.scenery.nightLights;
 function keys(profile,sampleFunction=''){
  const group=new THREE.Group(),wall=new THREE.MeshStandardMaterial();
  const windows=districtPoints(group,[],[],profile),street=roadLamps(group,[],{profile});
  configureDenseCityMaterial(wall,{airport:{...airport,scenery:{nightLights:profile}},
   bounds:[33,-119,35,-117],uniforms:{cityNight:{value:true}},sampleFunction});
  try{
   const shader={...THREE.ShaderLib.points,uniforms:{}};
   windows.material.onBeforeCompile(shader);
   assert(shader.fragmentShader.includes(profile.district[1]+'.,lightDistance'));
   return [windows.material,street.material,wall].map(m=>m.customProgramCacheKey());
  }finally{
   for(const o of group.children){o.geometry.dispose();o.material.dispose();}
   wall.dispose();
  }
 }
 const a=keys(base),b=keys({...base,handover:[900,3000]});
 assert.notEqual(a[0],b[0]);
 assert.notEqual(a[2],b[2]);
 assert.notEqual(a[1],keys({...base,district:[10000,20000]})[1]);
 assert.notEqual(a[2],keys({...base,facade:[.25,.3,.4]})[2]);
 assert.notEqual(a[2],keys(base,'different roof sample')[2]);
 assert.deepEqual(a,keys({...base}));
});

test('Shanghai shares decoded arrays but keeps model datums and revisions separate',()=>{
 const keys=airport=>mappedCacheNamespaces(airport,{sha256:'fixture'},airport.region.id);
 const east=airportOf('pudong'),west=airportOf(airportOf('hongqiao').sceneryAirportId);
 assert.equal(east.scenery.citySource,west.scenery.citySource);
 assert.equal(keys(east).sourceNamespace,keys(west).sourceNamespace);
 assert.notEqual(keys(east).namespaces.models,keys(west).namespaces.models);
 assert.notEqual(keys(east).namespaces.models,keys({...east,scenery:{citySource:{...east.region,revision:99}}}).namespaces.models);
});

test('late runway-frame load cannot publish a group or replace terrain UVs',async()=>{
 const scene=new THREE.Scene(),geometry=new THREE.PlaneGeometry(),uv=geometry.attributes.uv;
 const options={airport:airportOf('hongqiao'),camera:new THREE.PerspectiveCamera(),scene,terrain:{geometry}};
 let current=true,release,disposed=0;
 options.isCurrent=()=>current;
 const pending=loadRunwayCity(options,async({airport})=>{
  assert.equal(airport.id,'hongqiao-source');
  await new Promise(resolve=>{release=resolve;});
  return {dispose(){disposed++;}};
 });
 assert.equal(scene.children.length,0);
 current=false;
 release();
 await assert.rejects(pending,{name:'AbortError'});
 assert.equal(scene.children.length,0);
 assert.equal(disposed,1);
 assert.equal(geometry.attributes.uv,uv);
 await assert.rejects(loadMappedCity(options),{name:'AbortError'});
 geometry.dispose();
});

import {airfieldLightMask,buildingLights,imageryWaterMask} from '../src/airports/city-district-lights.js';
import {buildNewYorkBridge} from '../src/regions/new-york-bridge-world.js';

test('mapped districts keep tower windows on the wall and low roofs sparse',()=>{
 for(const id of ['daxing','xiaoshan','shuangliu','changi','kansai','jfk','lga','hongkong','hongqiao','pudong']){
  const {windows,roads}=airportOf(id).scenery.nightLights;
  const tower={kind:'commercial',height:126,topY:118};
  const house={kind:'residential',height:9};
  assert(windows.probability(tower)>windows.probability(house));
  assert(windows.probability(house)>windows.probability({...house,kind:'industrial'}));
  assert(roads.mounts.primary[0]<roads.mounts.residential[0]);
  const {dx,dz,suites}=windows.spread(tower,90,33,50,83);
  assert.equal(dx,-40);assert.equal(dz,50);assert(suites>1);
  for(let i=0;i<suites;i++){
   const y=windows.elevation(tower,0x74d20ef1,i);
   assert(y<tower.topY&&y>tower.topY-tower.height);
  }
 }
});

test('raster water suppresses street lamps but preserves raised crossings',()=>{
 const airport=airportOf('changi'),geo=airport.unproject(0,0);
 const imagery={seaMask:{bounds:[geo.latitude-.1,geo.longitude-.1,geo.latitude+.1,geo.longitude+.1]}};
 const water=imageryWaterMask(airport,imagery,{image:{width:1,height:1,data:new Uint8Array([255])}});
 const profile=airport.scenery.nightLights;
 for(const raised of [false,true]){
  const y=raised?14:0;
  const path={positions:[0,y,0,0,y,500],lengths:[0,500],length:500};
  const road={id:'crossing',width:8,kind:'primary',raised,path};
  const batch=roadLamps(new THREE.Group(),[{road}],{profile,water,heightAt:()=>0});
  const p=batch.geometry.attributes.position;
  assert.equal(p.count>0,raised);
  for(let i=0;i<p.count;i++)assert.equal(p.getY(i),y+profile.roads.mounts.primary[1]);
 }
});

test('New York tower lights stay on the four modelled roof centres in either frame',()=>{
 for(const id of ['jfk','lga','us1549']){
  const root=buildNewYorkBridge({airport:airportOf(id),scene:new THREE.Scene()});
  const lights=root.getObjectByName('GWB tower beacons');
  if(id==='us1549'){assert(!lights);continue;}
  assert(!lights.visible);root.setNight(true);assert(lights.visible);
  const p=lights.geometry.attributes.position;
  assert.equal(p.count,4);
  const towers=root.children.filter(m=>m.name.startsWith('GWB-tower-'));
  for(const [i,{userData:{bridgeMember:m}}] of towers.entries()){
   assert(Math.hypot(p.getX(i)-m.cx,p.getZ(i)-m.cz,p.getY(i)-m.topY-.3)<.003);
  }
  root.setNight(false);assert(!lights.visible);
 }
});

test('district stays whole while member models arrive, then switches once with hysteresis',async()=>{
 const root=new THREE.Group(),material=new THREE.MeshStandardMaterial(),camera=new THREE.PerspectiveCamera(45,1,.7,30000);
 const tiles=[0,1].map(i=>({id:i+':0',start:i,count:1,minX:i*100,maxX:i*100+10,minZ:0,maxZ:10,topY:12}));
 const data={count:2,manifest:{tiles},building:i=>({
  ...tiles[i],cx:i*100+5,cz:5,baseY:0,height:12,kind:'home',seed:i,ringCount:1,
  frame:{x:i*100+5,z:5,width:10,depth:10,angle:0,fill:1},roofColor:0x555555,wallColor:0xaaaaaa
 })};
 const visible=()=>root.children.filter(m=>m.visible).map(m=>m.name.at(-1)).sort().join('');
 const move=z=>{camera.position.set(0,30,z);renderer.update(camera);};
 let intermediate;
 const renderer=createDenseCityRenderer({root,data,material,onProgress(){
  if(root.children.length===1&&camera.position.z===14000)move(10000);
  if(root.children.length===2)intermediate=visible();
 }});
 try{
  move(14000);await renderer.settled();
  assert.equal(intermediate,'2');assert.equal(visible(),'00');
  for(const [z,lods] of [[12000,'00'],[14000,'2'],[12000,'2'],[10000,'00'],[1800,'11'],[2500,'11'],[3300,'00']]){
   move(z);await renderer.settled();assert.equal(visible(),lods);
  }
 }finally{renderer.dispose();material.dispose();}
});

import {sceneryFrame} from '../src/regions/scenery-frame.js';

test('shared night profiles put a tower on multiple floors and walls in both runway frames',()=>{
 for(const [source,other] of [['pudong','hongqiao@18L'],['jfk','lga']]){
  const a=airportOf(source),b=airportOf(other),profile=a.scenery.nightLights;
  assert.equal(profile,b.scenery.nightLights);
  assert(profile.transmission&&profile.fadeFacade);
  const local=sceneryFrame(a,b),back=sceneryFrame(b,a);
  const ring=[9001,31,9031,31,9031,67,9001,67,9001,31];
  const tower={id:'way/304',kind:'commercial',height:150,topY:136,rings:[ring]};
  const data={manifest:{tiles:[{id:'6:0',start:0,count:1}]},building:()=>tower};
  const root=new THREE.Group();
  buildingLights(root,data,()=>false,null,profile);
  const {position:p,color}=root.children[0].geometry.attributes;
  assert.equal(color.itemSize,4);
  assert(color.getW(0)>0&&color.getW(0)<1);
  const floors=new Set(),sides=new Set();
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   const point=back.point(local.point({x,y,z}));
   assert(Math.hypot(point.x-x,point.z-z)<.01);
   assert(y<tower.topY&&y>tower.topY-tower.height);
   floors.add(y);
   assert(x===9001||x===9031||z===31||z===67);
   sides.add(x===9001||x===9031?x:z);
  }
  assert.equal(sides.size,4);
  assert.equal(floors.size,p.count);
  for(const rw of a.data.sceneRunways||a.data.runways){
   const [start,end]=rw.ends.map(e=>a.project(e.longitude,e.latitude));
   assert(airfieldLightMask(a)((start.x+end.x)/2,(start.z+end.z)/2));
  }
 }
});

test('a full window budget spreads over source order and respects water, aprons and the candidate cap',()=>{
 const profile=airportOf('hongqiao').scenery.nightLights;
 const tile={id:'test',start:0,count:3200};
 const collect=()=>{
  const root=new THREE.Group(),visited=new Set();
  buildingLights(root,{manifest:{tiles:[tile]},building(i,rings=true){
   if(!rings){assert(!visited.has(i));visited.add(i);}
   const x=2*i;
   return {id:'way/'+i,kind:'commercial',height:120,topY:120,rings:[[x,0,x+1,0,x+1,1,x,1]]};
  }},x=>x<1000,x=>x>5500,profile);
  const p=root.children[0].geometry.attributes.position;
  assert.equal(p.count,profile.windows.limit);
  assert(visited.size<=profile.windows.candidates);
  let first=Infinity,last=0;
  for(let i=0;i<p.count;i++){
   first=Math.min(first,p.getX(i));last=Math.max(last,p.getX(i));
  }
  assert(first>=1000&&first<1300&&last<=5500&&last>5200);
  return p.array;
 };
 const a=collect(),b=collect();
 assert(a.every((x,i)=>x===b[i]));
});

import {buildShanghaiLandmarks} from '../src/airports/shanghai-landmark-world.js';
import {curveProgram} from '../src/views/earth-render-frame.js';

test('Shanghai glass and spherical fog compose without conflicting fragment declarations',()=>{
 const group=new THREE.Group(),airport=airportOf('pudong');
 const landmarks=buildShanghaiLandmarks({THREE,group,airport});
 const materials=new Set();
 group.traverse(o=>{if(o.isMesh)materials.add(o.material);});
 const glasses=[...materials].filter(m=>m.map);
 assert.equal(glasses.length,3);
 for(const m of glasses){
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  m.onBeforeCompile(shader);
  curveProgram(shader,m,{});
  assert.equal(shader.fragmentShader.match(/float rim=/g)?.length,1);
  assert.match(shader.fragmentShader,/glassRim/);
  landmarks.setNight(true);
  assert(m.emissive.getHex()>0);
  landmarks.setNight(false);
  assert.equal(m.emissive.getHex(),0);
 }
});

test('upper floors and static points share both distance ramps on compact and detailed meshes',()=>{
 const airport=airportOf('hongqiao'),profile=airport.scenery.nightLights;
 const point=districtPoints(new THREE.Group(),[0,0,0],[1,1,1],profile);
 const bulb={...THREE.ShaderLib.points,uniforms:{}};
 point.material.onBeforeCompile(bulb);
 for(const instanced of [true,false])for(const detail of [false,true]){
  const wall=new THREE.MeshStandardMaterial();
  configureDenseCityMaterial(wall,{airport,bounds:[30,121,32,122],uniforms:{cityNight:{value:true}},sampleFunction:'',instanced,detail});
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  wall.onBeforeCompile(shader);
  for(const [a,b] of [profile.handover,profile.district]){
   const ramp='smoothstep('+a+'.,'+b+'.,';
   assert(shader.fragmentShader.includes(ramp)&&bulb.fragmentShader.includes(ramp));
  }
  assert(shader.fragmentShader.includes('if(cityNight && cityFacade.z<2.5)'));
  assert(shader.fragmentShader.includes('upper*remote*density'));
 }
});

test('New York reserves floor bands for late towers without exceeding the district budget',()=>{
 const profile=airportOf('jfk').scenery.nightLights;
 const tile={id:'14:1',start:0,count:1600,topY:250};
 const data={manifest:{tiles:[tile]},building(i){
  const x=4*i,height=i>=1560?180:35;
  return {id:'way/'+i,kind:'commercial',height,topY:height,rings:[[x,0,x+3,0,x+3,3,x,3]]};
 }};
 function collect(){
  const root=new THREE.Group();
  buildingLights(root,data,x=>x>=6396,x=>x>=6392&&x<6396,profile);
  const floors=new Map(),tints=new Set(),samples=[];
  for(const points of root.children){
   const {position:p,color:c}=points.geometry.attributes;
   for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),id=Math.floor(x/4);
    assert(x<6392);
    samples.push(x,y,p.getZ(i),c.getX(i),c.getY(i),c.getZ(i),c.getW(i));
    if(id<1560)continue;
    if(!floors.has(id))floors.set(id,new Set());
    floors.get(id).add(y);
    tints.add(c.getX(i)>c.getZ(i));
   }
   points.geometry.dispose();points.material.dispose();
  }
  assert.equal(samples.length/7,profile.windows.limit);
  assert.equal(floors.size,38);
  assert([...floors.values()].every(rows=>rows.size>=3));
  assert.equal(tints.size,2);
  return samples;
 }
 const a=collect(),b=collect();
 assert(a.every((v,i)=>v===b[i]));
});

test('New York crossfades panes, floor groups and district points on the same ramps',()=>{
 const airport=airportOf('jfk'),profile=airport.scenery.nightLights;
 assert.equal(airportOf('lga').scenery.nightLights,profile);
 assert.equal(profile.fieldRange,24000);
 assert.deepEqual(profile.district,[18500,28500]);
 const points=districtPoints(new THREE.Group(),[],[],profile);
 const bulb={...THREE.ShaderLib.points,uniforms:{}};
 points.material.onBeforeCompile(bulb);
 const ramp=([a,b])=>'smoothstep('+a+'.,'+b+'.,';
 for(const instanced of [true,false]){
  const wall=new THREE.MeshStandardMaterial();
  configureDenseCityMaterial(wall,{airport,bounds:[40,-75,41,-73],uniforms:{cityNight:{value:true}},sampleFunction:'',instanced});
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  wall.onBeforeCompile(shader);
  const fragment=shader.fragmentShader;
  assert(shader.vertexShader.includes('wallNormal=mat3(modelMatrix)*objectNormal'));
  assert(fragment.includes('if(cityNight && cityFacade.z<2.5)'));
  assert(fragment.includes('light*=1.-'+ramp(profile.handover)));
  assert(fragment.includes('remote='+ramp(profile.handover)));
  assert(fragment.includes('1.-'+ramp(profile.district)));
  assert(fragment.includes('floorLights(nightWall/'));
  wall.dispose();
 }
 for(const range of [profile.handover,profile.district]){
  assert(bulb.fragmentShader.includes(ramp(range)));
  const [start,end]=range;
  let last=0;
  for(let d=start-1;d<=end+1;d++){
   const next=THREE.MathUtils.smoothstep(d,start,end);
   assert(next>=last&&next-last<.002);
   last=next;
  }
  assert.equal(last,1);
 }
 points.geometry.dispose();points.material.dispose();
});
