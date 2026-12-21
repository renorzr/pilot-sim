import {cityImageryProgram} from '../src/airports/mapped-city-world.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {EARTH_RADIUS,tangentPoint,geographicBasis,curveProgram,padTerrainBounds,installEarthFrame} from '../src/views/earth-render-frame.js';
import {atmosphereRange} from '../src/views/environment-renderer.js';
import {airportTranslation} from '../src/views/enroute-ground.js';
import {surfaceTriangles} from '../src/terrain/surface-triangles.js';
import {airportOf} from '../src/airports/registry.js';
import {terrainHeight} from '../src/terrain/heightfield.js';
import {runwayStrips} from '../src/terrain/runway-surface.js';
import {surfaceDepth,groundPaint} from '../src/airports/ground-layers.js';
import {geoMove} from '../src/missions/route-geography.js';
import {configureInstanceDepth} from '../src/airports/dense-city-instances.js';

const close=(a,b,tolerance=1e-6)=>assert(Math.abs(a-b)<tolerance,`${a} != ${b}`);
test('sea, deck, tyre, lamps and airborne objects follow a common radial vertical',()=>{
 const eye={x:12000000,z:-8000000},datum=87;
 for(const d of [0,60,250,1000,30000,130000,450000]){
  const place=h=>tangentPoint(Object.freeze({x:eye.x+.6*d,z:eye.z-.8*d,y:h-datum}),eye,datum);
  const sea=place(0);
  close(sea.y+datum,6371000*(Math.cos(d/6371000)-1));
  const up=sea.clone().sub(new THREE.Vector3(eye.x,-datum-EARTH_RADIUS,eye.z)).normalize();
  for(const h of [.06,.065,.085,12,12.34,160,10000]){
   const v=place(h).sub(sea);
   close(v.dot(up),h);close(v.cross(up).length(),0);
  }
 }
});

test('departure and receiving grids recover the same geographic anchor and angular steps',()=>{
 const geo=geoMove(airportOf('jfk').data.airport,100,32000);
 for(const id of ['lga','jfk@22L']){
  const source=airportOf(id),heading=source.runway.heading;
  const state=Object.freeze({x:282500,z:-781100,airline:{navigation:{kind:'enroute',geo}}});
  const shift=airportTranslation(state,source);
  const site={x:state.x-shift.x,z:state.z-shift.z};
  const axis=new THREE.Vector4(),lat=new THREE.Vector2();
  geographicBasis({source,site,heading},axis,lat);
  close(lat.x,Math.sin(geo.latitude*Math.PI/180),1e-10);
  const dx=35000,dz=-20000,q=source.unproject(site.x+dx,site.z+dz);
  close((q.longitude-geo.longitude)*Math.PI/180,(axis.x*dx-axis.y*dz)*axis.z,1e-10);
  close((q.latitude-geo.latitude)*Math.PI/180,(-axis.y*dx-axis.x*dz)*axis.w,1e-10);
 }
});

test('surface subdivision keeps winding, area and UVs across long thin faces',()=>{
 const {vertices:v,texcoords:u}=surfaceTriangles([0,0,0,0,0,100,4000,0,0],100,[0,0,0,1,1,0]);
 let area=0;
 for(let i=0;i<v.length;i+=9){
  const x=v[i],z=v[i+2];
  const twice=(v[i+5]-z)*(v[i+6]-x)-(v[i+3]-x)*(v[i+8]-z);
  assert(twice>0);area+=twice/2;
  for(let j=i;j<i+9;j+=3){
   assert(Math.abs(v[j]-x)<=100);
   close(u[j/3*2],v[j]/4000);close(u[j/3*2+1],v[j+2]/100);
  }
 }
 close(area,200000);
});

test('camera-relative expansion is bounded, never accumulates or changes raycast bounds',()=>{
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(50000,50000));
 mesh.geometry.computeBoundingSphere();
 const r=mesh.geometry.boundingSphere.radius;
 for(let i=0;i<2;i++)padTerrainBounds(mesh,{x:400000,z:0},10000);
 assert(mesh.boundingSphere.radius>r+13000);
 padTerrainBounds(mesh,{x:0,z:0},10000);
 assert(mesh.boundingSphere.radius<r+1000);
 assert.equal(mesh.geometry.boundingSphere.radius,r);
});

test('depth and lit shaders share the post-instance bend, additive fog has no grey contribution',()=>{
 function shader(material,lib){
  const program={...THREE.ShaderLib[lib],uniforms:{}};
  material.onBeforeCompile(program);
  curveProgram(program,material,{});
  assert.equal(program.vertexShader.match(/mvPosition.xyz\+=mat3/g)?.length,1);
  return program;
 }
 const depth=shader(configureInstanceDepth(new THREE.MeshDepthMaterial()),'depth');
 assert(depth.vertexShader.indexOf('cityRotate(vec3(position')<depth.vertexShader.indexOf('earthLocal='));
 const lit=shader(new THREE.MeshStandardMaterial(),'standard');
 assert(lit.vertexShader.includes('worldPosition.xyz+=earthDelta'));
 const lamp=shader(new THREE.PointsMaterial({blending:THREE.AdditiveBlending}),'points');
 assert(lamp.fragmentShader.includes('gl_FragColor.a*=exp'));
 assert(lamp.fragmentShader.includes('gl_FragColor.a*=1.-rim'));
 assert(!lamp.fragmentShader.includes('#include <fog_fragment>'));
});

test('LAX reciprocal final keeps both runway edges above the curved DEM and paint depth-tested',()=>{
 const airport=airportOf('lax@7R');
 assert.equal(airport.runway.id,'7R');
 assert.equal(airport.scenery.logarithmicDepthBuffer,true);
 const strips=runwayStrips(airport);
 assert.equal(strips.length,4);
 for(const strip of strips)for(const eye of [{x:0,z:5500},{x:12,z:1500}]){
  for(let i=0;i<=100;i++)for(const cross of [-strip.width/2,0,strip.width/2]){
   const x=strip.a.x+strip.dx*strip.length*i/100-strip.dz*cross;
   const z=strip.a.z+strip.dz*strip.length*i/100+strip.dx*cross;
   const height=y=>tangentPoint({x,y,z},eye,airport.elevationM).y;
   assert(height(strip.height)>height(terrainHeight(x,z,airport.id)),strip.id);
  }
 }
 const paint=groundPaint(new THREE.MeshBasicMaterial());
 assert(paint.depthTest&&!paint.depthWrite);
 for(const material of [new THREE.MeshStandardMaterial(surfaceDepth(5)),paint]){
  const shader={...THREE.ShaderLib[material===paint?'basic':'standard'],uniforms:{}};
  material.onBeforeCompile(shader);
  curveProgram(shader,material,{});
  assert.match(shader.fragmentShader,/#ifdef USE_LOGARITHMIC_DEPTH_BUFFER\s+gl_FragDepth -= /);
  material.dispose();
 }
});

test('clear views extend with MSL and fade within coverage, wet and dark views contract',()=>{
 const clear={visibility:42000,overcast:0,rain:0};
 let previous=0;
 for(const h of [0,1000,3000,10000]){
  const day=atmosphereRange(h,clear,450000);
  const night=atmosphereRange(h,{...clear,night:true},450000);
  const rain=atmosphereRange(h,{visibility:550,overcast:.95,rain:.7},450000);
  assert(day.far>previous&&day.far<=450000);
  assert(rain.far<night.far&&night.far<=day.far);
  assert(rain.density>day.density);
  assert(day.range<.95*day.far);
  previous=day.far;
 }
 assert(previous>350000);
});

test('orthophoto strength is independent of bearing and vanishes before all four corners',async()=>{
 const {imageryWeight}=await import('../src/terrain/region-world.js');
 for(let i=0;i<72;i++){
  const a=i*Math.PI/36;
  const sample=r=>imageryWeight(r*Math.cos(a),r*Math.sin(a),30000);
  close(sample(16000),1);close(sample(30000),0);close(sample(42000),0);
  assert(sample(20000)>sample(25000)&&sample(25000)>sample(29000));
  close(sample(25000),imageryWeight(25000,0,30000));
 }
});

test('opaque districts use multisample coverage without screen-space discard noise',()=>{
 for(const type of ['buildings','trees','lamps']){
  for(const msaa of [false,true]){
   const renderer={getContextAttributes:()=>({antialias:msaa}),renderBufferDirect(){}};
   installEarthFrame(renderer,new THREE.PerspectiveCamera());
   const material=new THREE.MeshStandardMaterial();
   material.userData.earthDistrict=type;
   const shader={...THREE.ShaderLib.standard,uniforms:{}};
   renderer.renderBufferDirect(null,null,null,material);
   material.onBeforeCompile(shader,renderer);
   assert.equal(material.alphaToCoverage,msaa&&type!=='lamps');
   if(material.alphaToCoverage){
    assert(material.depthWrite&&!material.transparent);
    assert.equal(material.blending,THREE.CustomBlending);
    assert.equal(material.blendSrcAlpha,THREE.ZeroFactor);
    assert.equal(material.blendDstAlpha,THREE.OneFactor);
   }
   assert.doesNotMatch(shader.fragmentShader,/gl_FragCoord/);
   assert(shader.fragmentShader.includes(msaa||type==='lamps'?'diffuseColor.a*=cityCoverage':'if(cityCoverage<.5)discard'));
   assert(shader.vertexShader.includes('smoothstep(18000.,30000.,length(mvPosition.xyz))'));
   material.dispose();
  }
 }
});

test('shared Shanghai city fade keeps the 410 frontage and both terminals opaque',async()=>{
 const {regionTerrain}=await import('../src/terrain/region-terrain.js');
 const airport=airportOf('pudong');
 const {cityFadeStart,extent}=airport.region;
 for(const id of ['way/633747369','way/93184730','relation/21913345']){
  for(const point of airport.data.osm.features.find(f=>f.id===id).geometry){
   const {x,z}=airport.project(...point);
   assert(Math.hypot(x,z)<extent*cityFadeStart,id);
  }
 }
 assert(cityFadeStart<1);
 for(const id of ['pudong','hongqiao','jfk']){
  const renderer={getContextAttributes:()=>({antialias:true}),renderBufferDirect(){}};
  installEarthFrame(renderer,new THREE.PerspectiveCamera(),0,regionTerrain(id));
  const material=new THREE.MeshStandardMaterial();
  material.userData.earthDistrict='buildings';
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  renderer.renderBufferDirect(null,null,null,material);
  material.onBeforeCompile(shader,renderer);
  assert.equal(shader.uniforms.cityFadeStart.value,id==='jfk'?.62:cityFadeStart);
  assert.match(shader.vertexShader,/smoothstep\(cityFadeStart,1\.,length\(uv\)\)/);
 }
});

test('city imagery keeps the terrain in the runway earth frame regardless of first draw timing',()=>{
 const renderer={getContextAttributes:()=>({antialias:true}),renderBufferDirect(){}};
 const camera=new THREE.PerspectiveCamera();
 const update=installEarthFrame(renderer,camera);
 function compile(material){
  renderer.renderBufferDirect(null,null,null,material);
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(shader,renderer);
  return shader;
 }
 const runway=new THREE.MeshStandardMaterial(surfaceDepth(5));
 const frame=compile(runway).uniforms.earthEye;
 assert(frame);
 for(const early of [true,false]){
  const terrain=new THREE.MeshStandardMaterial(surfaceDepth(-4));
  if(early)compile(terrain);
  const imagery={cityRegionRect:{value:new THREE.Vector4()}};
  terrain.onBeforeCompile=cityImageryProgram(terrain.onBeforeCompile,imagery,3);
  const shader=compile(terrain);
  assert.equal(shader.uniforms.earthEye,frame);
  assert.equal(shader.uniforms.cityRegionRect,imagery.cityRegionRect);
  assert.equal(shader.vertexShader.match(/mvPosition.xyz\+=mat3/g)?.length,1);
  assert.match(shader.fragmentShader,/gl_FragDepth -= -0\.000004/);
  assert.match(shader.fragmentShader,/cityDetail2/);
  camera.position.set(12,1250,early?1500:5500);
  update();
  assert.equal(shader.uniforms.earthEye.value.z,camera.position.z);
  terrain.dispose();
 }
 runway.dispose();
});
