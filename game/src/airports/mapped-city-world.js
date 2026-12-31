import {opaqueCoverage} from '../views/earth-render-frame.js';
import {airfieldLightMask,buildingLights,lightWaterMask,imageryWaterMask} from './city-district-lights.js';
import {validateSceneryFrame} from '../regions/scenery-source.js';
import {airportOf} from './registry.js';
import {loadRunwayCity} from '../regions/runway-city.js';
import * as THREE from 'three';
import {mergeGeometries}from 'three/addons/utils/BufferGeometryUtils.js';
import {siteUrl}from '../urls.js';
import {surfaceHeight}from '../terrain/heightfield.js';
import {createImageryStream,selectImageryTiles}from './imagery-stream.js';
import {configureInstanceDepth}from './dense-city-instances.js';
import {readDenseResponse,restoreDenseCity}from './dense-city-data.js';
import {createCityPersistentCache,mappedCacheNamespaces,cityCacheNamespaces}from './city-persistent-cache.js';
import {loadCachedCityTexture,loadCityManifest,validateResourceManifest}from './city-cached-assets.js';
import {createDenseCityRenderer,configureDenseCityMaterial}from './dense-city-render.js';
import {installDenseCity,installWoodlands,installRoadTraffic}from '../terrain/city-obstacles.js';
import {loadWoodlands}from './woodland-world.js';
import {loadRoadWorld}from './road-world.js';

export function geographicUv(airport,bounds,x,z){const [south,west,north,east]=bounds,p=airport.unproject(x,z);return[(p.longitude-west)/(east-west),(p.latitude-south)/(north-south)];}
export function detailRect(overview,tile){const[s,w,n,e]=overview,[ts,tw,tn,te]=tile;return[(tw-w)/(e-w),(ts-s)/(n-s),(te-tw)/(e-w),(tn-ts)/(n-s)];}

export function batchCityGeometry(root,sourceGeometries){
 root.updateMatrixWorld(true);const batches=new Map(),inverse=root.matrixWorld.clone().invert();
 root.traverse(o=>{if(o.geometry)sourceGeometries.add(o.geometry);if(!o.isMesh||o.isInstancedMesh||o.userData.cityTile||Array.isArray(o.material))return;if(!batches.has(o.material))batches.set(o.material,[]);batches.get(o.material).push(o);});
 for(const[material,meshes]of batches){if(meshes.length<2)continue;const parts=meshes.map(m=>{const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();g.applyMatrix4(inverse.clone().multiply(m.matrixWorld));const keep=['position','normal',...(material.map?['uv']:[]),...(material.vertexColors?['color']:[])];for(const a of Object.keys(g.attributes))if(!keep.includes(a))g.deleteAttribute(a);if(!g.attributes.normal)g.computeVertexNormals();return g;}),merged=mergeGeometries(parts,false);parts.forEach(g=>g.dispose());if(!merged)throw Error('City geometry merge failed');const mesh=new THREE.Mesh(merged,material);mesh.name='city-batch-'+material.name;mesh.renderOrder=meshes[0].renderOrder;mesh.castShadow=meshes.some(m=>m.castShadow);mesh.receiveShadow=meshes.some(m=>m.receiveShadow);root.add(mesh);meshes.forEach(m=>m.removeFromParent());}
}
export async function loadMappedCity(options){
 const {airport,signal,isCurrent:current=()=>true}=options;
 const isCurrent=()=>!signal?.aborted&&current();
 options={...options,isCurrent};
 const source=airport.scenery?.citySource;
 if(!isCurrent())throw new DOMException('City load cancelled','AbortError');
 if(airport.data?.layoutId&&!source?.manifestHash)throw Error('Missing city manifest');
 if(airport.sceneryAirportId&&!source?.manifestHash)return loadRunwayCity(options,loadMappedCity);
 if(source){
  const canonical=source.manifestHash?airportOf(source.sourceAirportId):airport;
  if(source.frame)validateSceneryFrame(canonical,source.frame,source.id);
  if(source.manifestHash){
   const registered=airportOf(airport.id);
   if(canonical.scenery.citySource!==source||registered.scenery.citySource!==source||
      registered.data!==airport.data||registered.runway!==airport.runway||
      registered.project!==airport.project||registered.unproject!==airport.unproject||registered.elevationM!==airport.elevationM||
      (airport.terrainFrameId||airport.id)!==canonical.id)throw Error('City layout/frame mismatch');
   options={...options,canonical};
  }
  options={...options,...source,regionId:source.id};
 }
 // Keep ownership through download, decoding and preparation, including
 // textures that finish after a sibling request failed.
 const resources=new Set();
 let released=false;
 function own(resource){
  if(released||!isCurrent()){
   resource.dispose();
   throw new DOMException('City load cancelled','AbortError');
  }
  resources.add(resource);
  return resource;
 }
 function release(){
  if(released)return;
  released=true;
  for(const resource of [...resources].reverse())resource.dispose();
  resources.clear();
 }

 try{
  const city=await prepareMappedCity(options,{own,resources});
  if(!isCurrent())throw new DOMException('City load cancelled','AbortError');
  let active=false;
  function deactivate(){
   if(!active)return;
   active=false;
   city.deactivate();
  }
  return {...city,
   activate(){if(!released&&!active&&isCurrent()){city.activate();active=true;}},
   deactivate,
   update(...args){if(!released&&isCurrent())city.update(...args);},
   settled:async()=>{if(!released)await city.settled();},
   dispose(){deactivate();release();},
  };
 }
 catch(error){release();throw error;}

}

// Decoded footprints live in the source frame. Prepared meshes also depend
// on the airport datum and region revision, so they stay in the airport cache.
async function loadCityBuildings({airport,regionId,buildingManifestPath,sourceAirportId,
 sourceCache,persistentCache,imageNamespace,isCurrent,onProgress,signal}){
 const expected=sourceAirportId?{
  airportId:sourceAirportId,
  validate({frame}){
   const {longitude,latitude}=frame.threshold;
   validateSceneryFrame(airport,{threshold:[longitude,latitude],heading:frame.heading},sourceAirportId);
   return true;
  },
 }:null;
 const buildingManifest=await loadCityManifest(buildingManifestPath,sourceCache,imageNamespace,expected,signal);
 const {namespaces,sourceNamespace}=mappedCacheNamespaces(airport,buildingManifest,regionId);
 let denseData=null,sourceCacheHit=false;
 onProgress({stage:'cache',fraction:.12});
 let arrays=await sourceCache.getArrays(sourceNamespace,'decoded',{isCurrent,onProgress:d=>onProgress({stage:'cache',fraction:.12+.6*d.completed/Math.max(1,d.total),...d})});
 if(!arrays&&regionId){arrays=await persistentCache.getArrays(namespaces.source,'decoded',{isCurrent});if(arrays)await sourceCache.putArrays(sourceNamespace,'decoded',arrays,{isCurrent});}
 if(!isCurrent())throw new DOMException('City load cancelled','AbortError');
 if(arrays)try{denseData=restoreDenseCity(arrays,buildingManifest);sourceCacheHit=true;}catch{await sourceCache.remove(sourceNamespace,'decoded');}
 if(!denseData){
  const buildingResponse=await fetch(siteUrl(buildingManifest.path)+'?v='+buildingManifest.sha256.slice(0,12),{signal});if(!buildingResponse.ok)throw Error('City footprints unavailable');
  denseData=await readDenseResponse(buildingResponse,buildingManifest,{isCurrent,onProgress:detail=>{const ranges={download:[.12,.4],decompress:[.52,.06],decode:[.58,.14]},[start,size]=ranges[detail.stage];onProgress({...detail,fraction:start+size*detail.fraction});}});
  onProgress({stage:'save',fraction:.72});await sourceCache.putArrays(sourceNamespace,'decoded',denseData.snapshot(),{isCurrent});
 }
 if(!isCurrent())throw new DOMException('City load cancelled','AbortError');
 return {buildingManifest,namespaces,sourceNamespace,denseData,sourceCacheHit};
}

async function prepareMappedCity(options,{own,resources}){
 if(options.canonical){
 const {airport,canonical,signal:parentSignal,isCurrent}=options;
 const started=performance.now(),timings={},cache=createCityPersistentCache(canonical.id);
 const source=airport.scenery.citySource,controller=new AbortController();
 const signal=parentSignal?AbortSignal.any([parentSignal,controller.signal]):controller.signal;
 own({dispose:()=>controller.abort()});
 const alive=()=>!signal.aborted&&isCurrent();
 const check=()=>{if(!alive())throw new DOMException('City load cancelled','AbortError');};
 const {layoutId,revision,manifestHash,semanticHash}=source;
 check();
 const manifest=await loadCityManifest(source.manifestPath,cache,canonical.id+':'+manifestHash,
  {layoutId,revision,sha256:manifestHash,semanticHash,validate:validateResourceManifest},signal);
 check();timings.manifestMs=performance.now()-started;
 const {namespaces:namespace,sourceNamespace}=mappedCacheNamespaces(airport,manifest,source.id);
 const previous=cityCacheNamespaces(airport.id,manifest);
 const terrainRecord=manifest.files.find(f=>f.kind==='terrain'),imageRecord=manifest.files.find(f=>f.kind==='imagery');
 if(!terrainRecord||terrainRecord.airportId!==(canonical.recordedFrameId||canonical.id)||terrainRecord.semanticHash!==airport.data.semanticHash)throw Error('City terrain frame mismatch');
 const {loadMeshLayers}=await import('./city-mesh-layers.js');
 check();
 return loadMeshLayers(options,{own,started,timings,cache,source,signal,alive,check,manifest,namespace,sourceNamespace,previous,terrainRecord,imageRecord});
 }

 const {scene,terrain,airport,camera=null,loadingManager,onProgress=()=>{},onChange=()=>{},isCurrent=()=>true,maxAnisotropy=8,regionId=null,season='summer',buildingManifestPath,imageryManifestPath,woodlandSourcePath=null,trafficManifestPath=null,adaptData=null,installContacts=null,materialAirport=airport,createLandmarks=()=>({stats:{triangles:0},records:[]})}=options;
 const persistentCache=createCityPersistentCache(airport.id),sourceCache=regionId?createCityPersistentCache(regionId):persistentCache,imageNamespace=(regionId||airport.id)+':images:1';
 const loadTexture=(record,loader)=>loadCachedCityTexture(record,loader,sourceCache,imageNamespace);
 onProgress({stage:'imagery',fraction:0});let imageryDone=0;const imageryStep=()=>onProgress({stage:'imagery',fraction:.12*(++imageryDone/4)});
 const catalog=await loadCityManifest(imageryManifestPath,sourceCache,imageNamespace,null,options.signal);
 const imagery=options.extraDetailTiles?{...catalog,tiles:[...catalog.tiles,...options.extraDetailTiles]}:catalog;
 const loader=new THREE.TextureLoader(loadingManager),records=[imagery.overview,imagery.regional];
 const textures=await Promise.all(records.map(async item=>{const t=own(await loadTexture(item,loader));t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;t.anisotropy=8;imageryStep();return t;}));
 for(const t of textures){t.anisotropy=Math.min(8,maxAnisotropy);t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;}
 async function loadMask(record){
  if(!record){const t=new THREE.DataTexture(new Uint8Array([0]),1,1,THREE.RedFormat,THREE.UnsignedByteType);t.needsUpdate=true;imageryStep();return own(t);}
  const original=own(await loadTexture(record,loader)),canvas=document.createElement('canvas');canvas.width=record.width;canvas.height=record.height;const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(original.image,0,0);const rgba=context.getImageData(0,0,canvas.width,canvas.height).data,red=new Uint8Array(canvas.width*canvas.height);
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++)red[y*canvas.width+x]=rgba[((canvas.height-1-y)*canvas.width+x)*4];
  const t=new THREE.DataTexture(red,canvas.width,canvas.height,THREE.RedFormat,THREE.UnsignedByteType);t.generateMipmaps=true;
  t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
  t.anisotropy=Math.min(8,maxAnisotropy);t.needsUpdate=true;resources.delete(original);original.dispose();imageryStep();return own(t);
 }
 const[seaMask,coastMask]=await Promise.all([loadMask(imagery.seaMask),loadMask(imagery.coastMask)]);
 const root=new THREE.Group();root.name=airport.id+'-city-region';const sourceGeometries=new Set();
 const {buildingManifest,namespaces,sourceNamespace,denseData:decoded,sourceCacheHit}=await loadCityBuildings({
  airport,regionId,buildingManifestPath,sourceAirportId:options.sourceAirportId,
  sourceCache,persistentCache,imageNamespace,isCurrent,onProgress,signal:options.signal,
 });
 const denseData=adaptData?adaptData(decoded,airport):decoded;
 onProgress({stage:'models',fraction:.72,completed:0,total:buildingManifest.tiles.length});
 resources.add({dispose(){
  root.removeFromParent();
  const geometries=new Set(sourceGeometries),materials=new Set(),maps=new Set();
  root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);});
  for(const g of geometries)g.dispose();
  for(const m of materials){
   for(const value of Object.values(m))if(value?.isTexture&&!resources.has(value))maps.add(value);
   m.dispose();
  }
  for(const t of maps)t.dispose();
 }});
 const landmarks=createLandmarks({airport,THREE,group:root,project:airport.project,heightAt:(x,z)=>surfaceHeight(x,z,airport.id)});batchCityGeometry(root,sourceGeometries);
 const uv=terrain.geometry.attributes.uv,p=terrain.geometry.attributes.position;for(let i=0;i<p.count;i++)uv.setXY(i,...geographicUv(airport,imagery.overview.bounds,p.getX(i),p.getZ(i)));uv.needsUpdate=true;
 const material=terrain.material;
 const fallback=new THREE.Color('#a8a18b'),detailLoader=new THREE.TextureLoader(),uniforms={cityRegional:{value:textures[1]},cityRegionRect:{value:new THREE.Vector4(...detailRect(imagery.overview.bounds,imagery.regional.bounds))},citySeaMask:{value:seaMask},citySeaRect:{value:new THREE.Vector4(...detailRect(imagery.overview.bounds,imagery.seaMask?.bounds||imagery.overview.bounds))},cityCoastMask:{value:coastMask},cityCoastRect:{value:new THREE.Vector4(...detailRect(imagery.overview.bounds,imagery.coastMask?.bounds||imagery.regional.bounds))},cityFallback:{value:fallback}};
 const slots=3,capacity=4;
 for(let i=0;i<slots;i++){uniforms['cityDetail'+i]={value:textures[0]};uniforms['cityRect'+i]={value:new THREE.Vector4(2,2,1,1)};}
 function syncDetails(){
  const active=stream.active();for(let i=0;i<slots;i++){const entry=active[i];uniforms['cityDetail'+i].value=entry?.texture||textures[0];uniforms['cityRect'+i].value.set(...(entry?detailRect(imagery.overview.bounds,entry.tile.bounds):[2,2,1,1]));}onChange();
 }
 const stream=createImageryStream({slots,capacity,concurrency:2,onChange:syncDetails,load:async tile=>{
  // Optional details use their own manager: a failed tile never blocks flight.
  const t=await loadTexture(tile,detailLoader);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;t.anisotropy=Math.min(8,maxAnisotropy);t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;return t;
 }});
 const cityNight=airport.scenery?.fixedNight?{value:false}:null;
 const roofUniforms={...uniforms,...(cityNight?{cityNight}:{}),cityOverview:{value:textures[0]}},roofDeclarations='uniform sampler2D cityOverview;uniform sampler2D cityRegional;uniform vec4 cityRegionRect;'+Array.from({length:slots},(_,i)=>`uniform sampler2D cityDetail${i};uniform vec4 cityRect${i};`).join('');
 const roofSample=roofDeclarations+`\nvec4 sampleCityRoof(vec2 p){vec4 c=vec4(0.);vec2 uv=(p-cityRegionRect.xy)/cityRegionRect.zw;if(all(greaterThanEqual(uv,vec2(0.)))&&all(lessThanEqual(uv,vec2(1.)))){c=vec4(texture2D(cityRegional,uv).rgb,${imagery.roofProjectionOpacity??.12});}`+Array.from({length:slots},(_,i)=>`{vec2 q=(p-cityRect${i}.xy)/cityRect${i}.zw;if(all(greaterThanEqual(q,vec2(0.)))&&all(lessThanEqual(q,vec2(1.)))){vec4 tex=texture2D(cityDetail${i},q);float edge=min(min(q.x,q.y),min(1.-q.x,1.-q.y));c=mix(c,vec4(tex.rgb,${imagery.roofProjectionOpacity??.95}),tex.a*smoothstep(0.,.012,edge));}}`).join('')+'return c;}\n';
 const cityMaterial=new THREE.MeshStandardMaterial({color:'#ffffff',vertexColors:true,roughness:.88});cityMaterial.name=airport.id+'-continuous-source-city';configureDenseCityMaterial(cityMaterial,{airport:materialAirport,bounds:imagery.overview.bounds,uniforms:roofUniforms,sampleFunction:roofSample});
 const nearMaterial=cityMaterial.clone(),farMaterial=cityMaterial.clone(),depthMaterial=configureInstanceDepth(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}));
 configureDenseCityMaterial(nearMaterial,{airport:materialAirport,bounds:imagery.overview.bounds,uniforms:roofUniforms,sampleFunction:roofSample,instanced:true});
 configureDenseCityMaterial(farMaterial,{airport:materialAirport,bounds:imagery.overview.bounds,uniforms:roofUniforms,sampleFunction:roofSample,instanced:true,detail:false});
 let preparing=true;
 const denseRenderer=createDenseCityRenderer({persistentCache,modelNamespace:namespaces.models,onProgress:detail=>{if(preparing)onProgress({stage:'models',fraction:.72+.21*(detail.total?detail.completed/detail.total:0),...detail});},root,data:denseData,material:cityMaterial,instanceMaterials:{near:nearMaterial,far:farMaterial},depthMaterial,onChange:()=>{if(root.parent)onChange();},isCurrent});let uninstallDenseCity=()=>{},uninstallWoodland=()=>{},uninstallRoads=()=>{},active=false;
 for(const resource of [stream,cityMaterial,nearMaterial,farMaterial,depthMaterial,denseRenderer])resources.add(resource);
 if(camera){
  denseRenderer.update(camera);
  await denseRenderer.settled();
  if(!isCurrent())throw new DOMException('City load cancelled','AbortError');
 }
 let roads=null,woodlands,mask,windows;
 const staticMask=options.staticMask?.(airport,imagery,seaMask,coastMask);
 let field;
 function onAirfield(x,z){
  if(!field){
   // A secondary airport can supply additional apron polygons. Always
   // project the union into the canonical frame, whichever approach loaded it.
   const features=airport.regionAirports?.flatMap(id=>airportOf(id).data.osm.features);
   field=airfieldLightMask(airport,features);
  }
  return field(x,z);
 }
 const exclude=staticMask??(airport.scenery.nightLights?.windows.perimeter?onAirfield:null);
 // Coastal raster masks extend beyond the OSM coverage. Treat them as
 // water, not a hard exclusion, so elevated bridge decks stay illuminated.
 const coastal=!staticMask&&(imagery.seaMask||imagery.coastMask)
  ?imageryWaterMask(airport,imagery,seaMask,coastMask):null;
 const water=cityNight?(x,z)=>(mask??=lightWaterMask(airport))(x,z)||!!coastal?.(x,z):null;
 if(trafficManifestPath)roads=own(await loadRoadWorld({root,airport,water,exclude,path:trafficManifestPath,cache:persistentCache,sourceCache,isCurrent,camera,onChange,onProgress:d=>onProgress({stage:'roads',fraction:.93+.025*d.fraction})}));
 woodlands=own(await loadWoodlands({root,airport,denseData,imagery,textures,camera,cache:persistentCache,sourceCache,season,isCurrent,onChange,onProgress:d=>onProgress({stage:'models',fraction:(roads ? .955 : .93)+(roads ? .035 : .06)*d.completed/Math.max(1,d.total),...d}),extraSourcePath:woodlandSourcePath,extraExclusions:[...(roads?.woodlandExclusions||[]),...(landmarks.exclusions||[])]}));
 if(roads)roads.woodlandExclusions.length=0;
 preparing=false;onProgress({stage:'save',fraction:.99});await Promise.all([persistentCache.settled(),sourceCache.settled()]);
 if(!isCurrent())throw new DOMException('City load cancelled','AbortError');
 persistentCache.prune([...Object.values(namespaces),woodlands.namespace,...(roads?[roads.namespace,...roads.extraNamespaces]:[])]);if(regionId)sourceCache.prune([sourceNamespace,imageNamespace]);onProgress({stage:'models',fraction:1});
 // Publish the terrain binding only after every required layer is ready.
 const previousMap=material.map,previousKey=material.customProgramCacheKey;
 const previousColor=material.color.clone(),{vertexColors,roughness}=material;
 const previousCoverage=Object.fromEntries(Object.keys(opaqueCoverage).map(k=>[k,material[k]]));
 const terrainDepth=material.onBeforeCompile,terrainDepthKey=material.customProgramCacheKey();
 resources.add({dispose(){
  if(material.map!==textures[0])return;
  material.map=previousMap;
  material.color.copy(previousColor);
  material.vertexColors=vertexColors;
  material.roughness=roughness;
  Object.assign(material,previousCoverage);
  material.onBeforeCompile=terrainDepth;
  material.customProgramCacheKey=previousKey;
  material.needsUpdate=true;
 }});
 if(options.multisampled&&(imagery.seaMask||imagery.coastMask))Object.assign(material,opaqueCoverage);
 material.map=textures[0];material.vertexColors=false;material.color.set('#eeeede');material.roughness=1;
 if(options.surfaceColor)resources.add({dispose:options.surfaceColor.bind(records,textures,material.color)});
 material.onBeforeCompile=cityImageryProgram(terrainDepth,uniforms,slots);
 material.customProgramCacheKey=()=>`${airport.id}-imagery-lod-v4-mask-rect-${slots}-${terrainDepthKey}`;material.needsUpdate=true;scene.add(root);
 const proceduralTextures=new Set();root.traverse(o=>{if(o.material?.map)proceduralTextures.add(o.material.map);});const proceduralTextureBytes=[...proceduralTextures].reduce((sum,t)=>sum+t.image.width*t.image.height*4,0);
 const baseBytes=records.reduce((s,r)=>s+r.bytes,0)+(imagery.seaMask?.bytes||0)+(imagery.coastMask?.bytes||0),baseGpuBytes=records.reduce((s,r)=>s+r.width*r.height*4*4/3,0)+(imagery.seaMask?imagery.seaMask.width*imagery.seaMask.height*4/3:1)+(imagery.coastMask?imagery.coastMask.width*imagery.coastMask.height*4/3:1);
 const stats={airportId:airport.id,regionId,season,imagery:imagery.label||imageryManifestPath,imageryNativeGsdM:imagery.sourceNativeGsdM,captureDates:imagery.captureDates,overviewBounds:imagery.overview.bounds,availableDetailTiles:imagery.tiles.length,blocks:denseData.count,sourceCacheHit,heightSources:buildingManifest.heightSources,buildingDataBytes:buildingManifest.bytes,buildingDecodedBytes:denseData.byteLength,proceduralTextureCount:proceduralTextures.size,proceduralTextureBytes,landmarks:landmarks.records||[],landmarkStats:landmarks.stats};
 const direction=new THREE.Vector3(),focus=new THREE.Vector3();
 function deactivate(){
  if(!active)return;
  active=false;
  uninstallRoads();uninstallDenseCity();uninstallWoodland();
 }
 function activate(){
  if(active||!isCurrent())return;
  if(installContacts)uninstallDenseCity=installContacts(denseData,woodlands.data,roads?.index);
  else{
   uninstallDenseCity=installDenseCity(denseData,airport.id);
   uninstallWoodland=installWoodlands(woodlands.data,airport.id);
   if(roads)uninstallRoads=installRoadTraffic(roads.index,airport.id);
  }
  active=true;
 }
 return{root,activate,deactivate,update(camera,timing={}){
  landmarks.update?.(camera);
  if(cityNight&&cityNight.value!==!!timing.night){
   cityNight.value=!!timing.night;
   landmarks.setNight?.(cityNight.value);
   if(!windows){
    windows=new THREE.Group();
    buildingLights(windows,denseData,water,exclude,airport.scenery.nightLights);
    root.add(windows);
   }
   windows.visible=cityNight.value;
  }
  camera.getWorldDirection(direction);const height=surfaceHeight(camera.position.x,camera.position.z,airport.id),distance=direction.y<-.03?Math.min(6000,Math.max(0,(camera.position.y-height)/-direction.y)):6000;
  focus.copy(camera.position).addScaledVector(direction,distance);stream.update(selectImageryTiles(imagery.tiles,airport,camera.position,focus,slots));denseRenderer.update(camera);woodlands.update(camera);roads?.update(camera,timing);
 },settled:()=>Promise.all([stream.settled(),denseRenderer.settled(),roads?.settled()]),stats(){const info=stream.stats(),urban=denseRenderer.stats(),forest=woodlands.stats(),traffic=roads?.stats(),cached=imagery.tiles.filter(t=>info.cachedDetailIds.includes(t.id));return{...stats,...info,persistentCache:persistentCache.stats(),sharedSourceCache:sourceCache.stats(),urbanStats:urban,woodlandStats:{...forest,sourceCacheHit:woodlands.sourceCacheHit,offlinePrepared:woodlands.offlinePrepared},roadTraffic:traffic,triangles:urban.triangles+landmarks.stats.triangles+forest.triangles+(traffic?traffic.surfaceTriangles+traffic.render.triangles+(traffic.regional?traffic.regional.surfaceTriangles+traffic.regional.render.triangles:0):0),textureCount:textures.length+2+cached.length+proceduralTextures.size,textureBytes:baseBytes+proceduralTextureBytes+cached.reduce((s,r)=>s+r.bytes,0),estimatedTextureGpuBytes:Math.ceil(baseGpuBytes+proceduralTextureBytes*4/3+cached.reduce((s,r)=>s+r.width*r.height*4*4/3,0))};}};
}

export function cityImageryProgram(terrainDepth,uniforms,slots){
 return function(shader,renderer){
  // A draw during loading already installed the renderer's earth frame.
  // Keep it when imagery recompiles the DEM, or flat terrain hides curved pavement.
  terrainDepth.call(this,shader,renderer);
  Object.assign(shader.uniforms,uniforms);
  let declarations='uniform vec3 cityFallback;uniform sampler2D citySeaMask;uniform sampler2D cityCoastMask;uniform vec4 citySeaRect;uniform vec4 cityCoastRect;uniform sampler2D cityRegional;uniform vec4 cityRegionRect;\n';
  // Keep the original .98 boundary in magnification. In the distance the
  // filtered mask measures water coverage over the whole pixel footprint.
  declarations+=`
float maskedWater(sampler2D mask,vec2 uv){
 vec2 size=vec2(textureSize(mask,0));
 float footprint=max(length(dFdx(uv)*size),length(dFdy(uv)*size));
 float water=texture2D(mask,uv).r;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return 0.;
 return mix(smoothstep(.96,1.,water),water,smoothstep(1.,4.,footprint));
}
`;
  let samples=`vec2 cityUV=vMapUv;
float waterCoverage=max(maskedWater(citySeaMask,(cityUV-citySeaRect.xy)/citySeaRect.zw),
                        maskedWater(cityCoastMask,(cityUV-cityCoastRect.xy)/cityCoastRect.zw));
#ifdef ALPHA_TO_COVERAGE
 diffuseColor.a*=1.-waterCoverage;
#else
 if(waterCoverage>.5)discard;
#endif
`;
  samples+='vec4 cityColor=vec4(cityFallback,1.);\nif(all(greaterThanEqual(cityUV,vec2(0.)))&&all(lessThanEqual(cityUV,vec2(1.)))){vec4 c=texture2D(map,cityUV);float edge=min(min(cityUV.x,cityUV.y),min(1.-cityUV.x,1.-cityUV.y));cityColor.rgb=mix(cityColor.rgb,c.rgb,c.a*smoothstep(0.,.008,edge));}\n';
  samples+='vec2 regionUV=(cityUV-cityRegionRect.xy)/cityRegionRect.zw;if(all(greaterThanEqual(regionUV,vec2(0.)))&&all(lessThanEqual(regionUV,vec2(1.)))){float edge=min(min(regionUV.x,regionUV.y),min(1.-regionUV.x,1.-regionUV.y));vec4 c=texture2D(cityRegional,regionUV);cityColor.rgb=mix(cityColor.rgb,c.rgb,c.a*smoothstep(0.,.008,edge));}\n';
  for(let i=0;i<slots;i++){
   declarations+=`uniform sampler2D cityDetail${i};uniform vec4 cityRect${i};\n`;
   samples+=`{vec2 uv=(cityUV-cityRect${i}.xy)/cityRect${i}.zw;if(all(greaterThanEqual(uv,vec2(0.)))&&all(lessThanEqual(uv,vec2(1.)))){float border=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));vec4 c=texture2D(cityDetail${i},uv);cityColor.rgb=mix(cityColor.rgb,c.rgb,smoothstep(0.,.012,border)*c.a);}}\n`;
  }
  shader.fragmentShader=declarations+shader.fragmentShader.replace('#include <map_fragment>',samples+'diffuseColor*=cityColor;');
 };
}
