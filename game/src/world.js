import {displayedFrame} from './diagnostics/frame.js';
import {createTrainingGate} from './training-gates.js';
import {cockpitLighting} from './views/cockpit-lighting.js';
import {createScrapeEffects} from './history/scrape-effects.js';
import {GLOBAL_RADIUS} from './terrain/global-terrain.js';
import {regionTerrain} from './terrain/region-terrain.js';
import {createSurfaceColor} from './terrain/surface-color.js';
import {createRegionWorld} from './terrain/region-world.js';
import {createCloudQuality,hiddenTerrainBelow,sampleClouds,skyNight} from './views/dynamic-clouds.js';
import {installEarthFrame} from './views/earth-render-frame.js';
import {TRAINING_RUNWAY_HEIGHT} from './terrain/runway-surface.js';
import {buildMichoud} from './history/taca110/world.js';
import {buildAf447World} from './history/af447/world.js';
import {createQf32Effects}from'./history/qf32/effects.js';
import {buildNewYorkBridge} from './regions/new-york-bridge-world.js';
import {airportShotContext} from './replay/shot-context.js';
import {createReplayDetailLayer} from './replay/replay-details.js';
import {createLoadingProgress}from './loading-progress.js';
import {loadAircraftVisual} from './aircraft/visual.js';
import {aircraftIdentity} from './aircraft/catalog.js';
import {FlightCameraRig} from './views/camera-rig.js';
import {cameraObstacles} from './views/camera-obstacles.js';
import {placeAircraft} from './views/aircraft-pose.js';
import {createContactShadow} from './views/contact-shadow.js';
import {createViewState} from './views/view-state.js';
import {airportTranslation,createEnrouteGround} from './views/enroute-ground.js';
import {cityRay}from './terrain/city-obstacles.js';
import {surfaceHeight} from './terrain/heightfield.js';
import {departureOf} from './missions/ground.js';
import {sampleCabinMotion} from './sim/cabin-motion.js';
import * as THREE from 'three';
import {t,subscribeLanguage} from './i18n/index.js';
import {siteUrl} from './urls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RUNWAY } from './sim/constants.js';
import {TERRAIN,vertexHeight,coastline} from './terrain/heightfield.js';
import {airportOf} from './airports/registry.js';
import {createAirportOperations} from './airports/airport-operations-world.js';
import {buildRealAirportWorld} from './airports/real-airport-world.js';
import {createEnvironmentRenderer,environmentInputs,atmosphereRange} from './views/environment-renderer.js';
import {buildHistoricalWorld} from './history/nyc-world.js';
import {createHistoricalEffects} from './history/effects.js';

const rand = (seed) => { let n = seed; return () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; }; };

export function createWorld(host, onReady, onError, airportId='training',onProgress=()=>{},{activate=true,mark=()=>{},cloudQuality=createCloudQuality(),shadowResolution=2048,aircraft:initialAircraft,CameraRig=FlightCameraRig}={}) {
  const airport=airportOf(airportId),{scenery}=airport,realAirport=!!airport.data;
  let renderer;
  try {
    // Mapped scenes can span centimetre-separated airport surfaces and
    // tens of kilometres. Ordinary depth loses those layers at distance.
    renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: !!scenery.logarithmicDepthBuffer, powerPreference: 'high-performance' });
  } catch {
    onError('当前浏览器无法启动 3D 画面，请开启硬件加速或换用支持 WebGL 2 的浏览器。');
    return { update() {}, dispose() {} };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .88;
  host.appendChild(renderer.domElement);
  const label=()=>renderer.domElement.setAttribute('aria-label',t('实时 3D 机场外景'));
  label();const stopLanguage=subscribeLanguage(label);
  const scene = new THREE.Scene();
  const cityController=new AbortController();
  const hasMappedCity=!!scenery.cityLoader;
  let cityActive=activate;
  let cloudField=null,cockpitLight=null;
  let updateCount=0,renderCount=0,lastReplay=null;
  let dirty = true, lastView = '',disposed=false,aircraft=null,aircraftReady=false,texturesReady=false,readyReported=false,lastAnimationTime=null,visualOffset=0,replayDetails=null,city=null,cityReady=!hasMappedCity,cityTerrain=null,regionalWater=null,exitSigns=[];
  const progress=createLoadingProgress(value=>{if(!disposed)onProgress(value);},{hasCity:hasMappedCity});progress.update('assets',0);
  const defaultView=createViewState();
  const reportReady=()=>{if(!disposed&&aircraftReady&&texturesReady&&cityReady&&!loadError&&!readyReported){readyReported=true;airportShotContext(airportId);progress.complete();onReady();}};
  const hasGlobal=realAirport&&!airport.event&&!!regionTerrain(airport);
  const camera = new THREE.PerspectiveCamera(36, 1, .7, hasGlobal?GLOBAL_RADIUS:airport.mountainous?180000:30000);
  const dayFar=camera.far;
  const earthFrame=installEarthFrame(renderer,camera,airport.elevationM,hasGlobal?regionTerrain(airport):null);
  camera.rotation.order = 'YXZ';
  if(airport.event)camera.position.set(airport.viewCenter.x,1400,airport.viewCenter.z);
  const loading = new THREE.LoadingManager();
  let loadError = false,uploaded=false;
  function contextLost(event){
    event.preventDefault();
    mark('lost',airportId);
    loadError=true;
    cityController.abort();
    onError('3D 画面已中断，请重试。');
  }
  const contextRestored=()=>mark('restored',airportId);
  renderer.domElement.addEventListener('webglcontextlost',contextLost);
  renderer.domElement.addEventListener('webglcontextrestored',contextRestored);
  loading.onProgress=(_url,completed,total)=>progress.update('assets',completed/total);
  loading.onLoad = () => { if(disposed)return; dirty = true;texturesReady=true;progress.update('assets',1);reportReady(); };
  loading.onError = (url) => { if(disposed)return; loadError = true; onError('场景素材加载失败，请重试。'); console.error('Asset load failed:', url); };
  let aircraftKey='',aircraftSerial=0,aircraftLoad;
  function requestAircraft(appearance=airport.aircraft){
    const key=aircraftIdentity(appearance);if(key===aircraftKey)return;
    aircraftKey=key;const serial=++aircraftSerial;aircraftReady=false;readyReported=false;if(aircraft)aircraft.group.visible=false;
    aircraftLoad=loadAircraftVisual({THREE,loadingManager:loading,renderer,appearance}).then(visual=>{
      if(disposed||serial!==aircraftSerial){visual.dispose();return;}
      replayDetails?.dispose();aircraft?.dispose();aircraft=visual;lastAnimationTime=null;
      replayDetails=createReplayDetailLayer(aircraft,{onChange:()=>{dirty=true;}});scene.add(aircraft.group);aircraftReady=true;progress.update('aircraft',1);dirty=true;reportReady();
    }).catch(error=>{if(!disposed&&serial===aircraftSerial){loadError=true;onError('飞机模型加载失败，请重试。');console.error('Aircraft asset load failed:',error);}});
  }
  requestAircraft(initialAircraft);
  const loader = new THREE.TextureLoader(loading);
  const surfaceColor=hasGlobal?createSurfaceColor(loader):null;
  function texture(url, repeatX = 1, repeatY = 1) {
    const t = loader.load(siteUrl(url));
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    return t;
  }
  const asphalt = texture('/assets/asphalt.jpg', 4, 150);
  const grass = texture('/assets/grass.jpg', 220, 700);
  const environment=createEnvironmentRenderer({
    scene,camera,renderer,airport,loader,shadowResolution,onChange:()=>{dirty=true;},
  });
  const mat = (color, options = {}) => new THREE.MeshStandardMaterial({ color, roughness: .88, ...options });
  const white = mat('#e1e0d9');
  const concrete = mat('#b4b5af');
  const navyGlass = mat('#60777e', { roughness: .25, metalness: .55 });
  const darkRoof = mat('#798387', { roughness: .6, metalness: .3 });
  const markingMat = new THREE.MeshBasicMaterial({ color: '#e5e5d9' });
  function box(w, h, d, material, x, y, z, parent = scene) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y + h / 2, z);
    parent.add(mesh);
    return mesh;
  }
  function ground(w, d, material, x, z, y = .02) {
    const step=w>10000?500:125;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w,d,Math.ceil(w/step),Math.ceil(d/step)), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  }

  let runwayMat,oceanWorld,updateAirportLights,updateEvent;
  const papi=[];
  if(airport.offField){oceanWorld=buildMichoud(scene,camera,grass,airport.id);runwayMat=oceanWorld.runwayMat;cityTerrain=oceanWorld.terrain;}else if(airport.oceanic){oceanWorld=buildAf447World({scene});runwayMat=oceanWorld.runwayMat;cityTerrain=oceanWorld.terrain;}else if(realAirport){
    const built=airport.event?(scenery.buildWorld??buildHistoricalWorld)({scene,airport,grass,asphalt}):buildRealAirportWorld({scene,surfaceColor,asphalt,grass,mat,airport,textureLoader:new THREE.TextureLoader(loading),terrainSun:environment.sun,departurePlan:departureOf(airport.id)});updateEvent=built.updateEvent;updateAirportLights=built.updateAirportLights;runwayMat=built.runwayMat;exitSigns=built.exitSigns||[];cityTerrain=built.terrain;regionalWater=built.water;cityTerrain.receiveShadow=scenery.shadows;papi.push(...built.papi);
  }else{

  // One small coastal airport, with a smooth continuous terrain mesh. The flat
  // infield and runway use the same world coordinates as the flight model.
  // Continue the procedural coast beyond the native contact grid. Keep
  // the original diagonals and texture scale inside it, with coarser
  // samples outside. The western margin is already underwater.
  const margin=64,columns=TERRAIN.columns+margin,rows=TERRAIN.rows+2*margin;
  const terrainGeo=new THREE.PlaneGeometry(1,1,columns,rows);
  terrainGeo.rotateX(-Math.PI / 2);
  const vertices = terrainGeo.attributes.position;
  const colors = [];
  const color = new THREE.Color();
  for (let i = 0; i < vertices.count; i++) {
    const u=i%(columns+1),v=Math.floor(i/(columns+1))-margin;
    const x=Math.fround(u>TERRAIN.columns?TERRAIN.width/2+(u-TERRAIN.columns)*500:
      -TERRAIN.width/2+u*TERRAIN.width/TERRAIN.columns);
    const z=Math.fround(v<0?-TERRAIN.depth/2+v*500:v>TERRAIN.rows?
      TERRAIN.depth/2+(v-TERRAIN.rows)*500:-TERRAIN.depth/2+v*TERRAIN.depth/TERRAIN.rows);
    vertices.setXYZ(i,x,0,z);
    terrainGeo.attributes.uv.setXY(i,x/TERRAIN.width+.5,.5-z/TERRAIN.depth);
    const coast=x-coastline(z),y=vertexHeight(x,z);
    vertices.setY(i, y);
    const variation = .96 + Math.sin(x / 280) * Math.cos(z / 470) * .06;
    color.set(coast < 120 ? '#c3b99a' : y > 500 ? '#a0a19a' : '#c4c5ab').multiplyScalar(variation);
    colors.push(color.r, color.g, color.b);
  }
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ map: grass, vertexColors: true, roughness: 1 }));
  terrain.name='shared-DEM-terrain';scene.add(terrain);
  ground(40000, 114000, new THREE.MeshPhysicalMaterial({ color: '#39798d', roughness: .22, metalness: .16, clearcoat: .8, clearcoatRoughness: .25 }), -20000, 0, TERRAIN.waterLevel);

  runwayMat = new THREE.MeshStandardMaterial({ map: asphalt, color: '#c3c7c8', roughness: .94 });
  ground(72, RUNWAY.length + 100, mat('#a6a698', { map: asphalt }), 0, -RUNWAY.length / 2, .015);
  ground(RUNWAY.width, RUNWAY.length, runwayMat, 0, -RUNWAY.length / 2, TRAINING_RUNWAY_HEIGHT);
  const taxiMap = texture('/assets/asphalt.jpg', 2, 90);
  const taxiMat = mat('#b1b2ad', { map: taxiMap });
  ground(25, 2300, taxiMat, 190, -1300, .025);
  ground(460, 620, concrete, 485, -1250, .025);
  for (const z of [-250, -1050, -2150]) ground(190, 22, taxiMat, 100, z, .03);
  for (const x of [-28, 28]) ground(.65, 2560, markingMat, x, -1300, .05);
  for (let z = -140; z > -2500; z -= 65) ground(1.1, 28, markingMat, 0, z, .055);
  for (const z of [-15, -2585]) {
    for (let x = -24; x <= 24; x += 6) if (Math.abs(x) > 3) ground(3.4, 36, markingMat, x, z - (z > -100 ? 14 : -14), .055);
  }
  for (const z of [-280, -450]) for (const x of [-17, 17]) ground(4, 32, markingMat, x, z, .06);
  for (const x of [-19, 19]) ground(6, 45, markingMat, x, -350, .06);
  // Runway numbers are a native painted sign texture, not decorative UI art.
  const numberCanvas = document.createElement('canvas'); numberCanvas.width = 256; numberCanvas.height = 256;
  const nc = numberCanvas.getContext('2d'); nc.fillStyle = '#e2e2d9'; nc.font = 'bold 190px sans-serif'; nc.textAlign = 'center'; nc.fillText('27', 128, 202);
  ground(20, 35, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(numberCanvas), transparent: true, depthWrite: false }), 0, -92, .07);
  const yellow = new THREE.MeshBasicMaterial({ color: '#d7ba59' });
  ground(.32, 2300, yellow, 190, -1300, .05);
  for (const z of [-250, -1050, -2150]) ground(190, .32, yellow, 100, z, .06);

  const lightGeo = new THREE.SphereGeometry(.48, 6, 4);
  const lightWhite = new THREE.MeshBasicMaterial({ color: '#fff4c9' });
  const lightGreen = new THREE.MeshBasicMaterial({ color: '#70e9a2' });
  for (let z = 0; z >= -2600; z -= 55) {
    for (const x of [-32, 32]) {
      const lamp = new THREE.Mesh(lightGeo, lightWhite); lamp.position.set(x, .6, z); scene.add(lamp);
    }
  }
  for (let x = -27; x <= 27; x += 4.5) {
    const lamp = new THREE.Mesh(lightGeo, lightGreen); lamp.position.set(x, .65, 4); scene.add(lamp);
  }
  for (let z = 60; z < 600; z += 60) {
    box(.3, 1.2, .3, darkRoof, 0, 0, z);
    for (const x of [-4, 0, 4]) { const lamp = new THREE.Mesh(lightGeo, lightWhite); lamp.position.set(x, 1.3, z); scene.add(lamp); }
  }
  // PAPI gives a visible approach cue without covering the windscreen.
  for (let i = 0; i < 4; i++) {
    box(1.5, .55, 1.1, white, -52 - i * 4, .15, -180);
    const light = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .35), new THREE.MeshBasicMaterial({ color: i < 2 ? '#ff5544' : '#fff5ce' }));
    light.position.set(-52 - i * 4, .72, -179.4); scene.add(light); papi.push(light);
  }

  // Terminal: layered roof slabs, glass bands, mullions, jetways and aprons.
  box(270, 11, 70, concrete, 540, 0, -1390);
  box(272, 7, 72, navyGlass, 540, 6, -1390);
  box(282, 1.6, 80, white, 540, 13, -1390);
  box(230, 2, 38, darkRoof, 540, 14.6, -1390);
  for (let x = 411; x < 670; x += 12) box(.7, 12, .8, white, x, 0, -1353);
  for (let x = 445; x < 660; x += 68) {
    box(5, 3.5, 26, white, x, 3, -1339);
    box(8, 3.8, 7, navyGlass, x, 2.8, -1324);
    ground(28, .45, yellow, x, -1290, .06);
  }
  const tower = new THREE.Group(); tower.position.set(760, 0, -1510); scene.add(tower);
  box(12, 42, 12, concrete, 0, 0, 0, tower);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(13, 10, 8, 8), navyGlass); cab.position.y = 44; tower.add(cab);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 1.5, 8), white); cap.position.y = 49; tower.add(cap);
  box(.35, 12, .35, darkRoof, 0, 49, 0, tower);
  for (let i = 0; i < 3; i++) {
    const z = -1850 - i * 140;
    box(100, 15, 65, mat('#bdc2bd'), 500, 0, z);
    box(83, 12, .4, navyGlass, 500, 0, z + 32.8);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(50, 50, 68, 18, 1, false, 0, Math.PI), darkRoof);
    roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2; roof.scale.y = .25; roof.position.set(500, 15, z); scene.add(roof);
  }

  // Small static aircraft are geometry-native game models, with swept wings
  // and rounded fuselages rather than flat image billboards.
  function parkedAircraft(x, z) {
    const group = new THREE.Group(); group.position.set(x, 4.6, z); scene.add(group);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.8, 27, 5, 12), white); body.rotation.x = Math.PI / 2; group.add(body);
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([-18,-.4,7, -2,-.4,-4, 2,-.4,-4, -18,-.4,7,2,-.4,-4,18,-.4,7, -18,-.4,7,18,-.4,7,2,-.4,3],3));
    wingGeo.computeVertexNormals();
    group.add(new THREE.Mesh(wingGeo, new THREE.MeshStandardMaterial({color:'#d4d6d3',roughness:.6,side:THREE.DoubleSide})));
    const tail = box(.35, 6.5, 5, mat('#345b70'), 0, .5, 13, group); tail.rotation.x = -.3;
    box(12, .3, 3, white, 0, .5, 11, group);
    for (const ex of [-5, 5]) { const engine = new THREE.Mesh(new THREE.CylinderGeometry(.95, .85, 3.4, 12), darkRoof); engine.rotation.x = Math.PI / 2; engine.position.set(ex,-1.1,1); group.add(engine); }
    for (const gx of [-2,2]) box(.55, 2.8, 1.3, mat('#202427'), gx, -4.6, 5, group);
  }
  parkedAircraft(444,-1270); parkedAircraft(579,-1270); parkedAircraft(647,-1270);

  const random = rand(27);
  // Trees and distant houses are instanced to keep the scene light enough for
  // laptop browsers. The near runway corridor is deliberately unobstructed.
  const treeTexture=texture('/assets/tree.png');
  const trees = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 19), new THREE.MeshStandardMaterial({map:treeTexture,alphaTest:.5,side:THREE.DoubleSide,roughness:1}), 600);
  const matrix = new THREE.Matrix4();
  for (let i=0; i<600; i++) {
    let x = 950 + random()*2400, z=-3600+random()*7200;
    if (i<200) { x=-300-random()*180; z=-3500+random()*7000; }
    const size=.7+random()*1.1;
    matrix.compose(new THREE.Vector3(x,9.1*size,z),new THREE.Quaternion(),new THREE.Vector3(size,size,size)); trees.setMatrixAt(i,matrix);
  }
  scene.add(trees);
  const homes = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat('#d5cdbb'),160);
  const roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,4),mat('#a78065'),160);
  for (let i=0;i<160;i++) {
    const x=1200+random()*1600,z=-3000+random()*6000,w=10+random()*10,h=5+random()*8,d=10+random()*9;
    matrix.compose(new THREE.Vector3(x,h/2,z),new THREE.Quaternion(),new THREE.Vector3(w,h,d));homes.setMatrixAt(i,matrix);
    const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/4);
    matrix.compose(new THREE.Vector3(x,h+2.5,z),q,new THREE.Vector3(w*.8,5,d*.8));roofs.setMatrixAt(i,matrix);
  }
  scene.add(homes,roofs);
  ground(9,7000,mat('#99978d'),880,-800,.01);
  for (let i=0;i<22;i++) {
    const z=-3500+i*240; box(.25,12,.25,darkRoof,820,0,z);
  }
  }

  // Batch static surfaces that share a material. Hundreds of runway stripes,
  // lights and terminal pieces become a handful of GPU submissions.
  scene.updateMatrixWorld(true);
  const originalObstruction=cameraObstacles(scene),obstruction=(a,b,options={})=>{
   const length=a.distanceTo(b),steps=options.segmented?Math.ceil(length/800):1;
   for(let i=0;i<steps;i++){const start=a.clone().lerp(b,i/steps),end=a.clone().lerp(b,(i+1)/steps),original=originalObstruction(start,end,{near:i?0:options.near??4}),cityHit=cityRay(start,end,airportId),hit=cityHit&&(!original||cityHit.distance<original.distance)?cityHit:original;if(hit)return{...hit,distance:hit.distance+length*i/steps};}return null;
  },cameraRig=new CameraRig(camera,{obstruction});
  const batches=new Map(),sourceGeometries=new Set();
  scene.traverse(o=>{
    if(o.geometry)sourceGeometries.add(o.geometry);
    // City imagery retains this terrain reference, and the detail child shares
    // its shader/update hook. Keep that hierarchy intact rather than merging it.
    if(!o.isMesh||o.userData.eventAnimated||o.isInstancedMesh||Array.isArray(o.material)||papi.includes(o)||o===cityTerrain||o.parent===cityTerrain)return;
    if(!batches.has(o.material))batches.set(o.material,[]);
    batches.get(o.material).push(o);
  });
  for(const [material,meshes] of batches){
    if(meshes.length<2)continue;
    const needsUV=material.map||material.defines?.USE_UV!==undefined;
    const parts=meshes.map(m=>{
      const clone=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();clone.applyMatrix4(m.matrixWorld);
      for(const name of Object.keys(clone.attributes))if(!['position','normal',...(needsUV?['uv']:[])].includes(name))clone.deleteAttribute(name);
      if(!clone.attributes.normal)clone.computeVertexNormals();
      if(needsUV&&!clone.attributes.uv)clone.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(clone.attributes.position.count*2),2));
      return clone;
    });
    const merged=mergeGeometries(parts,false);
    if(merged){const batch=new THREE.Mesh(merged,material);batch.renderOrder=meshes[0].renderOrder;batch.castShadow=meshes.some(m=>m.castShadow);batch.receiveShadow=meshes.some(m=>m.receiveShadow);meshes.forEach(m=>m.removeFromParent());scene.add(batch);}
    parts.forEach(g=>g.dispose());
  }

  // During continuous navigation move the airport and its terrain together
  // by the small difference between integrated X/Z and the navigation anchor.
  const airportRoot=hasGlobal?new THREE.Group():scene;
  if(hasGlobal){
    for(const child of [...scene.children])if(!child.isLight&&child!==environment.sun.target)airportRoot.add(child);
    scene.add(airportRoot);
  }
  const operations=realAirport&&(!airport.event||scenery.departurePavement)?createAirportOperations(airportRoot,airport):null;
  async function requestCity(){
    try{
      const loadCity=await scenery.cityLoader();
      if(disposed)return;
      const value=await loadCity({
        scene:airportRoot,terrain:cityTerrain,surfaceColor,airport,camera,loadingManager:loading,signal:cityController.signal,
        onProgress:detail=>progress.update('city',detail.fraction,detail),
        isCurrent:()=>!disposed,onChange:()=>{dirty=true;},
        maxAnisotropy:renderer.capabilities.getMaxAnisotropy(),multisampled:renderer.getContextAttributes().antialias,
      });
      if(disposed){value.dispose();return;}
      city=value;
      if(cityActive)city.activate?.();
      cityReady=true;
      dirty=true;
      reportReady();
    }catch(error){
      if(disposed)return;
      loadError=true;
      onError('城市场景加载失败，请重试。');
      console.error('City scene load failed:',error);
    }
  }
  const cityLoad=hasMappedCity?requestCity():null;
  const bridge=scenery.newYorkBridge?buildNewYorkBridge({scene:airportRoot,airport}):null;
  let scrapeEffects;
  const historyEffects=scenery.historicalEffects?createHistoricalEffects(scene):null;
  const qf32Effects=scenery.qf32Effects&&!airport.baseAirportId?createQf32Effects(scene):null;
  const contactShadow=createContactShadow(scene);
  let width = 0, height = 0, frameRevision = 0, bufferRevision = 0;
  function resize() {
    const rect = host.getBoundingClientRect();
    if (rect.width !== width || rect.height !== height) {
      frameRevision++;
      width=rect.width; height=rect.height;
      dirty=true;
      camera.aspect=width/height; camera.updateProjectionMatrix();
    }
  }
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(host);resize();
  scene.add(camera);
  const updateGate=airportId==='training'?createTrainingGate(scene):null;
  const cityCamera=new THREE.PerspectiveCamera();
  const regionWorld=realAirport?createRegionWorld(scene,airport,regionalWater,surfaceColor,cityTerrain):null;
  const enrouteGround=hasGlobal?createEnrouteGround(scene,airport,regionalWater,()=>{dirty=true;},undefined,surfaceColor):null;
  return {
    activate(){cityActive=true;city?.activate?.();},
    deactivate(){cityActive=false;city?.deactivate?.();},
    settled:async()=>{await Promise.all([aircraftLoad,cityLoad]);if(!disposed)await city?.settled?.();},
    aircraftReady:()=>aircraftReady&&!loadError,
    relativeCamera:()=>cameraRig.relativePose(),
    seedContinuousCamera:(pose,s,angle,view)=>{cameraRig.seedRelative(pose,s,angle,view);dirty=true;},
    update(s,motion=sampleCabinMotion(s),{cinematic=false,cinematicTime=null,cruise=null,replay=null,history=null,view=defaultView,dt=.016,render=true,frameTime=null}={}) {
      if(disposed)return;
      updateCount++;
      if(updateGate)updateGate(replay?{}:s);
      requestAircraft(s.aircraft??airport.aircraft);
      if(replay&&!aircraftReady)return;
      oceanWorld?.update(s,replay?.sampleState);
      const animationDt=lastAnimationTime===null?0:Math.max(0,Math.min(.1,s.time-lastAnimationTime));
      if(aircraft&&aircraftReady){lastAnimationTime=s.time;replayDetails?.beforeBase();aircraft.update(s,animationDt);visualOffset=placeAircraft(aircraft.group,s,aircraft.anchors,surfaceHeight);aircraft.group.visible=cinematic?!s.kaiTak:view.mode!=='cockpit';
       if(aircraft.updateBrakes(s,dt,replay)&&aircraft.group.visible)dirty=true;
      }
      const wasOverview=realAirport&&cameraRig.mode==='intro';
      const cameraChanged=cameraRig.update(s,view,dt,{motion,cinematic,cinematicTime,cruise,replay,history,airport,visualOffset});
      const airportOverview=realAirport&&cinematic&&cameraRig.mode==='intro';
      // The cockpit and the full-screen overview use different aspect ratios.
      if(airportOverview!==wasOverview)resize();
      qf32Effects?.update(s,replay?.sampleState);historyEffects?.update(s,history,{sampleState:replay?.sampleState});
      if(aircraftReady)replayDetails?.update(replay?cameraRig.replayShot?.part??'aircraft':null,s,animationDt);
      const night=!!scenery.fixedNight&&s.timeOfDay==='night';
      const {atmosphere,surface}=environmentInputs(s.weather,s.time,night);
      atmosphere.twilight=scenery.fixedNight?skyNight(s):0;
      const range=atmosphereRange(camera.position.y+(airport.elevationM??0),atmosphere,dayFar);
      if(camera.far!==range.far){camera.far=range.far;camera.updateProjectionMatrix();}
      const translation=hasGlobal?airportTranslation(s,airport):{x:0,z:0};
      if(city||operations){
        // Streaming, traffic frusta and texture selection stay in airport metres.
        const focus=cameraRig.sceneryFocus??s;
        cityCamera.copy(camera,false);
        cityCamera.position.x-=translation.x;
        cityCamera.position.z-=translation.z;
        cityCamera.updateMatrixWorld();
        city?.update(cityCamera,{...atmosphere,visibility:range.range,presentationTime:cinematicTime??cruise?.elapsed??null,
          position:{x:focus.x-translation.x,y:focus.y,z:focus.z-translation.z},velocity:s.velocity});
      }
      if(!render){dirty=true;return;}
      const key=[s.operationsSeed,cloudQuality.limit,night,atmosphere.twilight,history?.elapsed,replay?.elapsed,replay?.index,cinematic,cinematicTime,view.mode,view.revision,view.resetSerial,s.time,s.x,s.y,s.z,s.pitch,s.yaw,s.roll,atmosphere.visibility,atmosphere.rain,atmosphere.overcast,surface.wetness,motion.x,motion.y,motion.roll,motion.cameraY].join(',');
      if(!dirty&&key===lastView&&!cameraChanged){if(cityActive)cloudQuality.interrupt();return;}
      dirty=false;lastView=key;
      operations?.update(s,cityCamera,night);
      cloudField=sampleClouds(s,camera.position,airport,airportOverview);
      if(cityActive){
        if(cloudField&&readyReported&&frameTime!==null&&width&&height)cloudQuality.frame(frameTime);
        else cloudQuality.interrupt();
      }
      environment.update(atmosphere,surface,runwayMat,range,cloudField,cloudQuality.detail,atmosphere.twilight);
      if(s.taca110?.weatherSeed)runwayMat.roughness=.53+.12*(1-atmosphere.rain);
      contactShadow.update(s,cinematic||view.mode!=='cockpit');
      const pathAngle=Math.atan2(s.y-airport.runway.ground,Math.max(s.z+(realAirport?300:180),1))*180/Math.PI;
      const papiOffset=(airport.runway.navigation?.glideSlopeDeg??3)-3,reds=pathAngle>3.4+papiOffset?0:pathAngle>3.1+papiOffset?1:pathAngle>2.7+papiOffset?2:pathAngle>2.3+papiOffset?3:4;
      papi.forEach((p,i)=>p.material.color.set(i<reds?'#ff5544':'#fff5ce'));
      bridge?.setNight?.(night);
      updateAirportLights?.(atmosphere);
      if(s.offField?.heat)scrapeEffects??=createScrapeEffects(scene);
      scrapeEffects?.(s);
      updateEvent?.(s,camera,renderer,aircraft?.group.visible,replay?.sampleState,cinematic&&s.kaiTak?cinematicTime:null);
      const offset=enrouteGround?.update(s,camera,translation);
      if(offset){
        enrouteGround.occlude(hiddenTerrainBelow(cloudField,s.velocity?.y));
        airportRoot.visible=offset.home;
        airportRoot.position.set(offset.x,0,offset.z);
        if(regionWorld){
          regionWorld.root.visible=offset.home;
          if(offset.home)regionWorld.update(camera,offset);
        }
      }
      earthFrame(offset);
      environment.alignSun(offset);
      cockpitLight=view.mode==='cockpit'?cockpitLighting(s,environment.sun,atmosphere,cloudField,scenery):null;
      // ResizeObserver can run after the final overview draw. Changing the
      // buffer clears it, so always pair that change with the next paint.
      if(bufferRevision!==frameRevision){
        renderer.setSize(width,height,false);
        bufferRevision=frameRevision;
      }
      const uploading=readyReported&&!uploaded;
      if(uploading)mark('upload',airportId,renderer.info.memory);
      renderer.render(scene,camera);
      if(uploading){
        uploaded=true;
        mark('rendered',airportId,renderer.info.memory);
      }
      renderCount++;
      // Prepared worlds keep this private until the manager promotes their canvas.
      lastReplay=replay?displayedFrame(camera,aircraft.group,cameraRig,renderer.domElement,s,replay):null;
    },
    displayedReplay:()=>lastReplay,
    viewStats(includeProjection=false) {const stats=cameraRig.stats();return{...stats,...(includeProjection?{orientation:camera.quaternion.toArray(),projection:camera.projectionMatrix.toArray()}:{}),distance:stats.mode.startsWith('cruise-')?stats.aircraftDistance:camera.position.distanceTo(new THREE.Vector3(...stats.target)),visualOffset};},
    aircraftStats() {return aircraft?{...aircraft.stats(),position:aircraft.group.position.toArray(),rotation:[aircraft.group.rotation.x,aircraft.group.rotation.y,aircraft.group.rotation.z],visible:aircraft.group.visible}:null;},
    cockpitLight:()=>cockpitLight,
    frameRevision:()=>frameRevision,
    frameStats:()=>({airportId,updateCount,renderCount}),
    stats() { return { clouds:cloudField&&{...cloudField,fogDensity:scene.fog.density,fogColor:scene.fog.color.getHexString(),detail:cloudQuality.detail,limit:cloudQuality.limit},crops:updateEvent?.cropStats?.(),operations:operations?.stats(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,rendererMemory:{...renderer.info.memory,programs:renderer.info.programs?.length||0},exitSigns,city:city?.stats()??null,replayDetails:replayDetails?.stats()??null,historyEffects:historyEffects?.stats()??null }; },
    dispose() {
      if(disposed)return;
      disposed=true;cityController.abort();operations?.dispose();environment.dispose();stopLanguage();resizeObserver.disconnect();contactShadow.dispose();oceanWorld?.dispose();updateEvent?.dispose?.();historyEffects?.dispose();qf32Effects?.dispose();replayDetails?.dispose();aircraft?.dispose();city?.dispose();enrouteGround?.dispose();regionWorld?.dispose();surfaceColor?.dispose();
      const geometries=new Set(sourceGeometries), materials=new Set(), textures=new Set();
      scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material){for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
      materials.forEach(m=>{for(const value of Object.values(m))if(value?.isTexture)textures.add(value);m.dispose();});
      geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());
      renderer.domElement.removeEventListener('webglcontextlost',contextLost);
      renderer.domElement.removeEventListener('webglcontextrestored',contextRestored);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
