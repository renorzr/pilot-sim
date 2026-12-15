import * as THREE from 'three';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {siteUrl} from '../urls.js';
import {sceneryFrame} from '../regions/scenery-frame.js';
import {airportOf} from './registry.js';
import {loadRegion} from './hongkong-region.js';
import {neighborhoodBlocks} from './hongkong-blocks.js';
import {hongkongBuildings,neighborhoodHash} from './hongkong-buildings.js';
import {HONGKONG_ARCHITECTURE_VERSION,hongkongMaterialColor} from './hongkong-architecture.js';
import {decodeHongkongTerrain,withHongkongCoastSkirts} from './hongkong-terrain.js';
import {createCityPersistentCache,cityCacheNamespaces} from './city-persistent-cache.js';
import {loadCityManifest} from './city-cached-assets.js';
const modelHash=async arrays=>{const names=['position','normal','color'],bytes=new Uint8Array(names.reduce((n,k)=>n+arrays[k].byteLength,0));let offset=0;for(const key of names){const a=arrays[key];bytes.set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),offset);offset+=a.byteLength;}return hash(bytes);};
const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
export async function validateHongkongManifest(value){
 if(!value?.layoutId||!Array.isArray(value.files))return false;
 const {sha256,tiles,...identity}=value;return hash(new TextEncoder().encode(JSON.stringify(identity)+'\n')).then(actual=>actual===sha256);
}
export async function verifiedHongkongResource(record,cache,namespace,{isCurrent=()=>true,signal}={}){
 const valid=async blob=>blob instanceof Blob&&blob.size===record.bytes&&await hash(await blob.arrayBuffer())===record.sha256;
 const key='bytes/'+record.sha256;let blob=await cache.get(namespace,key);
 if(!await valid(blob)){
  const response=await fetch(siteUrl(record.path),{signal});if(!response.ok)throw Error('Hong Kong resource unavailable: '+record.path);blob=await response.blob();
  if(!await valid(blob))throw Error('Hong Kong resource checksum mismatch: '+record.path);
  if(isCurrent())cache.put(namespace,key,blob);
 }
 if(!isCurrent())throw new DOMException('Hong Kong load cancelled','AbortError');return blob;
}
export async function loadHongkongCity({scene,terrain,airport,camera,loadingManager,includeRegion=true,isCurrent=()=>true,onProgress=()=>{},onChange=()=>{},maxAnisotropy=1}){
 const started=performance.now(),timings={},cache=createCityPersistentCache(airport.id),controller=new AbortController(),stale=()=>!isCurrent();
 const check=()=>{if(stale())throw new DOMException('Hong Kong load cancelled','AbortError');};
 const manifest=await loadCityManifest(airport.data.manifestPath,cache,airport.id+':'+airport.data.manifestHash,{layoutId:airport.data.layoutId,revision:airport.data.revision,sha256:airport.data.manifestHash,semanticHash:airport.data.semanticHash,validate:validateHongkongManifest});check();timings.manifestMs=performance.now()-started;
 const namespace=cityCacheNamespaces(airport.id,manifest),canonical=airportOf(airport.terrainFrameId||airport.id),frame=sceneryFrame(canonical,airport),terrainRecord=manifest.files.find(f=>f.kind==='terrain'),imageRecord=manifest.files.find(f=>f.kind==='imagery');
 if(!terrainRecord||terrainRecord.airportId!==(canonical.recordedFrameId||canonical.id)||terrainRecord.semanticHash!==airport.data.semanticHash)throw Error('Hong Kong terrain frame mismatch');
 const t=performance.now();onProgress({stage:'download',fraction:.05});
 const [packed,image]=await Promise.all([verifiedHongkongResource(terrainRecord,cache,namespace.source,{isCurrent,signal:controller.signal}),verifiedHongkongResource(imageRecord,cache,namespace.images,{isCurrent,signal:controller.signal})]);check();timings.downloadAndHashMs=performance.now()-t;
 onProgress({stage:'decompress',fraction:.65});const decodeAt=performance.now();
 const region=includeRegion&&manifest.layoutId==='vhhh/modern-v3'
  ?await loadRegion(airport,(record,id,signal)=>verifiedHongkongResource(record,cache,namespace.source+':region:'+id,
   {signal:signal||controller.signal,isCurrent:()=>isCurrent()&&!signal?.aborted}),isCurrent,onChange):null;
 timings.regionMs=performance.now()-decodeAt;
 const buffer=await new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();check();
 onProgress({stage:'decode',fraction:.72});const decoded=withHongkongCoastSkirts(decodeHongkongTerrain(buffer,terrainRecord),terrainRecord);
 const geometry=new THREE.BufferGeometry(),positions=decoded.positions,uv=new Float32Array(positions.length/3*2);
 geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
 if(decoded.index)geometry.setIndex(new THREE.BufferAttribute(decoded.index,1));
 const [west,south,east,north]=imageRecord.bounds;
 for(let i=0;i<positions.length;i+=3){const p=canonical.unproject(positions[i],positions[i+2]);uv[i/3*2]=(p.longitude-west)/(east-west);uv[i/3*2+1]=(p.latitude-south)/(north-south);}
 geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.computeVertexNormals();if(airport.terrainFrameId)geometry.applyMatrix4(new THREE.Matrix4().fromArray(frame.elements));geometry.computeBoundingSphere();
 let texture,bitmap;
 try{bitmap=await createImageBitmap(image,{imageOrientation:'flipY'});check();texture=new THREE.Texture(bitmap);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(maxAnisotropy,4);texture.needsUpdate=true;}catch(error){bitmap?.close?.();geometry.dispose();throw error;}
 onProgress({stage:'models',fraction:.8});check();terrain.geometry.dispose();terrain.geometry=geometry;terrain.material.map=texture;terrain.material.vertexColors=false;terrain.material.color.set('#ffffff');terrain.material.needsUpdate=true;
 timings.decodeAndModelMs=performance.now()-decodeAt;
 const root=new THREE.Group();root.name=airport.data.layoutId;scene.add(root);const material=new THREE.MeshStandardMaterial({color:'#c5c8c6',vertexColors:true,roughness:.84});
 if(region)root.add(region.mesh);
 const buildings=hongkongBuildings(airport.id).concat(region?.blocks||[]),version=neighborhoodHash(airport);
 const streamed=o=>version!=='legacy'&&!o.parts&&!o.terminal;
 const blocks=neighborhoodBlocks(buildings.filter(streamed),root,onChange);
 const tiles=new Map();for(const object of buildings.filter(o=>!streamed(o)))for(const detail of object.parts?.some(p=>p.detail)?[false,true]:[false]){const span=detail?2000:'resident',key=detail?Math.floor(object.cx/span)+':'+Math.floor(object.cz/span)+'/detail':'resident-core';if(!tiles.has(key))tiles.set(key,{key,detail,span,objects:[],cx:detail?Math.floor(object.cx/span)*span+span/2:0,cz:detail?Math.floor(object.cz/span)*span+span/2:0,mesh:null});tiles.get(key).objects.push(object);}
 let disposed=false,active=false,pending=Promise.resolve(),built=0,restored=0,modelBytes=0;
 const alive=()=>!disposed&&!stale();
 async function build(tile){
  const key='building-tile/v4/'+version+'/'+HONGKONG_ARCHITECTURE_VERSION+'/'+tile.span+'/'+tile.key,record=await cache.get(namespace.models,key);let arrays=record?.arrays;
  const valid=a=>a?.position instanceof Float32Array&&a?.normal instanceof Float32Array&&a?.color instanceof Float32Array&&a.position.length===a.normal.length&&a.position.length===a.color.length&&a.position.length%9===0&&a.position.every(Number.isFinite)&&a.normal.every(Number.isFinite)&&a.color.every(Number.isFinite);
  // Check a separate digest before accepting restored derived geometry.
  if(valid(arrays)){if(record.format!==3||record.generator!==HONGKONG_ARCHITECTURE_VERSION||record.sha256!==await modelHash(arrays))arrays=null;}else arrays=null;
  if(!alive())return;
  let g;
  if(arrays){g=new THREE.BufferGeometry();for(const name of ['position','normal','color'])g.setAttribute(name,new THREE.BufferAttribute(arrays[name],3));restored++;}
  else{
   const parts=[];
   for(const object of tile.objects){
    if(object.parts){const positions=[],colors=[];for(const p of object.parts.filter(p=>!!p.detail===!!tile.detail)){const triangles=p.renderTriangles||p.triangles,materials=p.renderTriangleMaterials||p.triangleMaterials;for(let i=0;i<triangles.length;i++){positions.push(...p.vertices[triangles[i]]);colors.push(...hongkongMaterialColor(materials[Math.floor(i/3)]));}}if(positions.length){const part=new THREE.BufferGeometry();part.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));part.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));part.computeVertexNormals();parts.push(part);}continue;}
    const shape=new THREE.Shape(object.points.map(p=>new THREE.Vector2(p.x,-p.z)));for(const ring of object.holes)shape.holes.push(new THREE.Path(ring.map(p=>new THREE.Vector2(p.x,-p.z))));const part=new THREE.ExtrudeGeometry(shape,{depth:object.height,bevelEnabled:false,steps:1});part.rotateX(-Math.PI/2);part.translate(0,object.baseY,0);part.deleteAttribute('uv');const n=part.getAttribute('normal'),colors=[];for(let i=0;i<n.count;i++){const roof=n.getY(i)>.7;colors.push(...(object.terminal?(roof?[.80,.82,.80]:[.35,.46,.49]):roof?[.66,.69,.68]:[.57,.61,.61]));}part.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));parts.push(part);}
   g=mergeGeometries(parts);for(const part of parts)part.dispose();
   // Weld matching roof/material vertices before computing normals. Closed
   // collision partitions remain exact; hidden internal faces and flat per-
   // triangle lighting must not turn a curved terminal into a faceted block.
   g.deleteAttribute('normal');const welded=mergeVertices(g,.001);welded.computeVertexNormals();const smooth=welded.index?welded.toNonIndexed():welded;g.dispose();if(smooth!==welded)welded.dispose();g=smooth;built++;
   arrays=Object.fromEntries(['position','normal','color'].map(name=>[name,g.getAttribute(name).array]));if(alive())cache.put(namespace.models,key,{format:3,generator:HONGKONG_ARCHITECTURE_VERSION,arrays,sha256:await modelHash(arrays)});
  }
  if(!alive()){g.dispose();return;}const mesh=new THREE.Mesh(g,material);mesh.name='hongkong-buildings/'+tile.key;mesh.castShadow=true;tile.mesh=mesh;if(version==='legacy')root.add(mesh);modelBytes+=Object.values(arrays).reduce((n,a)=>n+a.byteLength,0);onChange();
 }
 // Standalone approaches prepare with the aircraft 22 km away. Prime the
 // first airport presentation shot (FlightCameraRig) before the start gate.
 // The review loader supplies its own camera and has no loading manager.
 const opening=region&&loadingManager?{
  x:airport.viewCenter.x+Math.sin(.55)*2100,
  z:airport.viewCenter.z+Math.cos(.55)*2100
 }:null;
 let priming=!!opening;
 function update(view=camera,timing={}){
  if(!alive())return;
  blocks.update(view.position);
  if(priming&&(timing.time>0||Math.hypot(view.position.x-airport.viewCenter.x,view.position.z-airport.viewCenter.z)<8000))priming=false;
  region?.update(priming?opening:view.position);
  // The entire airport's roof silhouettes stay available on distant final;
  // only repeated facade detail is distance-limited. The bounded core fits the
  // same measured city budget and never becomes a row of absent terminals.
  const needed=[...tiles.values()].filter(t=>!t.detail||Math.hypot(t.cx-view.position.x,t.cz-view.position.z)<14000);
  for(const tile of tiles.values())if(tile.mesh)tile.mesh.visible=needed.includes(tile)&&(!tile.detail||Math.hypot(tile.cx-view.position.x,tile.cz-view.position.z)<3500);
  if(version!=='legacy')blocks.setAirportMeshes(needed.filter(t=>t.mesh?.visible).map(t=>t.mesh));
  const missing=needed.filter(t=>!t.mesh&&!t.loading);for(const tile of missing)tile.loading=true;
  if(missing.length)pending=pending.then(async()=>{let done=0,lastYield=performance.now();for(let offset=0;offset<missing.length;offset+=8){if(!alive())return;await Promise.all(missing.slice(offset,offset+8).map(async tile=>{await build(tile);onProgress({stage:'models',fraction:.8+.2*(++done/missing.length),completed:done,total:missing.length});}));if(performance.now()-lastYield>16){await new Promise(resolve=>setTimeout(resolve,0));lastYield=performance.now();}}});
 }
 function dispose(){if(disposed)return;disposed=true;blocks.dispose();region?.dispose();controller.abort();root.removeFromParent();for(const tile of tiles.values())tile.mesh?.geometry.dispose();material.dispose();texture.image?.close?.();texture.dispose();}
 try{update(camera);await pending;check();update(camera);await Promise.all([blocks.settled(),region?.settled()]);check();}catch(error){dispose();throw error;}
 timings.readyMs=performance.now()-started;onProgress({stage:'models',fraction:1});onChange();
 return{activate(){region?.contacts.activate();active=true;},deactivate(){region?.contacts.deactivate();active=false;},update,settled:()=>Promise.all([pending,blocks.settled(),region?.settled()]),stats:()=>({region:region?.stats(),neighborhoodHash:version,blocks:blocks.stats(),layoutId:manifest.layoutId,revision:manifest.revision,manifestHash:manifest.sha256,active,tiles:tiles.size,builtTiles:built,restoredTiles:restored,visibleTiles:[...tiles.values()].filter(t=>t.mesh?.visible).length,sourceBytes:(region?.stats().coreBytes||0)+manifest.files.reduce((n,f)=>n+f.bytes,0),sharedBytes:manifest.files.filter(f=>f.kind==='dem').reduce((n,f)=>n+f.bytes,0),gpuBytes:(region?.stats().gpuBytes||0)+positions.length/3*32+(decoded.index?.length||0)*4+imageRecord.width*imageRecord.height*4*4/3+(version==='legacy'?modelBytes:0)+blocks.stats().bytes,coastSkirtTriangles:decoded.coastSkirtTriangles||0,timings,cache:cache.stats()}),dispose};
}
