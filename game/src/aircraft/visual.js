import {prepareQf32Damage} from '../history/qf32/damage-visual.js';
import {createBrakeEffects} from '../history/cx780/brake-effects.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {siteUrl} from '../urls.js';
import {AIRCRAFT_CONTACTS,aircraftContacts} from './contact-anchors.js';
import {resolveAircraft,aircraftResources,aircraftTextureSize} from './catalog.js';
import {aircraftDefinition,DEFAULT_DEFINITION} from './registry.js';
import {createAircraftRig,rigNodeNames} from './rig.js';
export {AIRCRAFT_CONTACTS};

export const AIRCRAFT_ASSET=siteUrl(DEFAULT_DEFINITION.visual.assetVersions[DEFAULT_DEFINITION.defaultAppearance.assetVersion].path);
// Preserve authored UVs, tangents and colours. Different attribute layouts or
// storage formats need separate batches, even when they share a material.
const attributeLayout=geometry=>JSON.stringify(Object.keys(geometry.attributes).sort().map(name=>{
 const a=geometry.attributes[name];return[name,a.itemSize,a.normalized,a.array.constructor.name,a.gpuType];
}));

// Both A330-342 GLBs interpolate from +pi to -pi across the underside
// of each Trent barrel. Cloudline v2 is symmetric about the crown, so
// sample one half of the engine island on both sides of that seam.
// Leave the original UVs intact for asymmetric lettering on older paints.
function foldTrentBands(mesh){
 if(!/^Trent_(700_nacelle|translating_reverser_sleeve)/.test(mesh.name))return;
 const uv=mesh.geometry.attributes.uv.clone(),crown=(1024+224/2)/2048;
 for(let i=0;i<uv.count;i++)uv.setY(i,crown+Math.abs(uv.getY(i)-crown));
 mesh.geometry.setAttribute('uv',uv);
}

// The PW4056 GLB stores only axial U (constant V for B-165). Split
// triangles at the crown/keel so the two upright cloud marks never
// interpolate into one another. Both cowls use the same local fan axis.
function mapCloudlineNacelle(mesh){
 if(!/^(Nacelle_outer_|Reverser_cowl_)/.test(mesh.name))return;
 const original=mesh.geometry;
 const geometry=original.index?original.toNonIndexed():original.clone();
 const {position:p,uv}=geometry.attributes;
 for(let i=0;i<p.count;i+=3){
  const row=p.getX(i)+p.getX(i+1)+p.getX(i+2)>0?1:0;
  for(let j=i;j<i+3;j++){
   const angle=Math.atan2(Math.abs(p.getX(j)),p.getY(j));
   uv.setY(j,(2700+650*(row+angle/Math.PI))/4096);
  }
 }
 mesh.geometry=geometry;
 original.dispose();
}

// Each high-lift mesh is authored in chord sections at constant local X.
// Its single X pivot would swing the swept tip away from the wing. Move
// each section's pivot to its own hinge (aft edge for slats, forward for
// flaps). Two relative GPU offsets supply R^-1 h - h before joint rotation.
// This preserves the authored UVs, draw batches and the recorded joint angle.
function sweptHinges(THREE,definition,get){
 const bindings=[];
 if(!definition.flaps.confOne&&!definition.visual.rig.sweptHinges)return bindings;
 for(const {node,signal} of definition.visual.rig.transforms){
  if(signal!=='slatAngle'&&signal!=='flapAngle'&&!(definition.visual.rig.sweptHinges&&['roll','spoiler','pitch'].includes(signal)))continue;
  const joint=get(node),slat=signal==='slatAngle';
  for(const mesh of joint?.children??[]){
   if(!mesh.isMesh)continue;
   const g=mesh.geometry,p=g.attributes.position,sections=new Map();
   for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const h=sections.get(x)??{bottom:y,top:y,z};
    h.bottom=Math.min(h.bottom,y);h.top=Math.max(h.top,y);
    h.z=slat?Math.max(h.z,z):Math.min(h.z,z);
    sections.set(x,h);
   }
   const sine=new THREE.BufferAttribute(new Float32Array(p.count*3),3);
   const cosine=new THREE.BufferAttribute(new Float32Array(p.count*3),3);
   for(let i=0;i<p.count;i++){
    const h=sections.get(p.getX(i)),y=(h.bottom+h.top)/2;
    sine.setXYZ(i,0,h.z,-y);cosine.setXYZ(i,0,y,h.z);
   }
   g.computeBoundingBox();g.computeBoundingSphere();
   g.morphTargetsRelative=true;g.morphAttributes.position=[sine,cosine];
   mesh.updateMorphTargets();
   bindings.push({joint,weights:mesh.morphTargetInfluences});
  }
 }
 return bindings;
}

// The caller owns world position/attitude and camera state. This module reads
// flight state and changes only the authored visual joints inside the model.
export function createAircraftVisual({THREE,scene,appearance,paint=null}){
 const identity=resolveAircraft(appearance),definition=aircraftDefinition(identity),asset=definition.visual.assetVersions[String(identity.assetVersion)];
 if(identity.livery==='yunji-b747-400')scene.traverse(o=>{if(o.isMesh)mapCloudlineNacelle(o);});
 if(identity.livery==='yunji-a330-342'&&identity.liveryVersion===2)scene.traverse(o=>{if(o.isMesh)foldTrentBands(o);});
 const group=new THREE.Group();group.name='Player-aircraft';group.add(scene);
 const named=new Map(),sourceGeometries=new Set(),materials=new Set();scene.updateMatrixWorld(true);
 scene.traverse(o=>{if(o.name)named.set(o.name,o);if(o.geometry)sourceGeometries.add(o.geometry);for(const m of o.material?Array.isArray(o.material)?o.material:[o.material]:[]){materials.add(m);m.side=THREE.DoubleSide;m.envMapIntensity=.8;if(m.name===asset.paintMaterial&&paint){if(!o.geometry?.attributes.uv)throw new Error('Aircraft paint surface has no UVs: '+o.name);m.map=paint;m.color.set(0xffffff);m.needsUpdate=true;}}});
 for(const [kind,variant]of Object.entries(definition.visual.variants))for(const name of variant.nodes){const node=named.get(name);if(node){node.visible=identity.variant===kind;if(!node.visible){const hidden=[];node.traverse(o=>{if(o.isMesh)hidden.push(o);});hidden.forEach(o=>o.removeFromParent());}}}
 // Multi-axle wheel carriers must not rotate as a complete bogie. Introduce
 // runtime spin pivots at the authored axles, preserving mesh/UV transforms.
 const spinNames=[];
 for(const wheel of definition.visual.rig.wheels){if(!wheel.spinAxles)continue;const carrier=named.get(wheel.node);if(!carrier)continue;
  const meshes=[...carrier.children],pivots=wheel.spinAxles.map((a,i)=>{const pivot=new THREE.Group();pivot.name=wheel.node+'-spin-'+i;pivot.position.set(0,a.y,a.z);carrier.add(pivot);named.set(pivot.name,pivot);spinNames.push(pivot.name);return pivot;});carrier.updateMatrixWorld(true);
  for(const mesh of meshes){if(!mesh.geometry)continue;mesh.geometry.computeBoundingBox();const center=mesh.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);carrier.worldToLocal(center);let index=0;wheel.spinAxles.forEach((a,i)=>{if(Math.hypot(a.y-center.y,a.z-center.z)<Math.hypot(wheel.spinAxles[index].y-center.y,wheel.spinAxles[index].z-center.z))index=i;});pivots[index].attach(mesh);}
 }
 scene.updateMatrixWorld(true);
 const damage=identity.livery==='qantas-vh-oqa-2010'?prepareQf32Damage(named):null;
 damage?.isolated.forEach(m=>{sourceGeometries.add(m.geometry);materials.add(m.material);});
 // Only the selected static variant enters the shared airframe batch.
 const jointNames=new Set([...rigNodeNames(definition),...spinNames].flatMap(name=>[name,name.replaceAll(' ','_')]));
 const airframe=named.get('Airframe')||scene,animated=new Set([...named.values()].filter(o=>jointNames.has(o.name))),batches=new Map();
 if(damage)animated.add(damage.vanes);
 scene.traverse(o=>{
  if(!o.isMesh||damage?.isolated.has(o)||Array.isArray(o.material))return;
  let owner=o;while(owner&&!animated.has(owner)&&owner!==airframe)owner=owner.parent;owner??=airframe;
  const key=owner.uuid+':'+o.material.uuid+':'+attributeLayout(o.geometry);if(!batches.has(key))batches.set(key,{owner,material:o.material,meshes:[]});batches.get(key).meshes.push(o);
 });
 for(const {owner,material,meshes}of batches.values()){
  if(meshes.length<2)continue;
  const inverse=owner.matrixWorld.clone().invert(),parts=meshes.map(m=>{const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();g.applyMatrix4(inverse.clone().multiply(m.matrixWorld));if(!g.attributes.normal)g.computeVertexNormals();return g;});
  const geometry=mergeGeometries(parts,false);parts.forEach(p=>p.dispose());if(!geometry)throw new Error('Aircraft material batch failed');
  const mesh=new THREE.Mesh(geometry,material);mesh.name='Aircraft-batch-'+owner.name+'-'+material.name;mesh.castShadow=true;mesh.receiveShadow=true;owner.add(mesh);meshes.forEach(m=>m.removeFromParent());sourceGeometries.add(geometry);
 }
 group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
 const get=name=>named.get(name)||named.get(name.replaceAll(' ','_')),rig=createAircraftRig(get,definition);
 const hinges=sweptHinges(THREE,definition,get);
 let currentSummary={},brakes=null;
 function updateBrakes(s,dt,replay){
  if(!brakes&&s.cx780&&identity.model==='a330-342')brakes=createBrakeEffects(THREE,group,get,definition);
  if(!brakes)return false;
  group.updateMatrixWorld(true);
  return brakes.update(s,dt,replay);
 }
 function update(s,dt=0){damage?.show(!!s.qf32?.triggered);currentSummary=rig.update(s,dt);
  for(const {joint,weights} of hinges){
   const angle=s.slatAngle==null&&!definition.visual.rig.sweptHinges?0:joint.rotation.x;
   weights[0]=Math.sin(angle);weights[1]=Math.cos(angle)-1;
  }
  const damagedGlass=get('Sichuan_right_windshield');if(damagedGlass)damagedGlass.visible=!s.sichuan?.broken;group.updateMatrixWorld(true);}
 function stats(){let triangles=0,draws=0;const box=new THREE.Box3();scene.traverseVisible(o=>{if(o.isMesh){triangles+=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3;draws++;box.expandByObject(o);}});return{appearance:{...identity},...(get('Sichuan_right_windshield')?{damage:{rightWindshieldMissing:!get('Sichuan_right_windshield').visible}}:{}),texture:paint?{width:paint.image?.width,height:paint.image?.height,compressed:!!paint.isCompressedTexture,mipLevels:paint.mipmaps?.length,gpuBytes:paint.mipmaps?.reduce((n,m)=>n+(m.data?.byteLength||0),0)}:null,triangles,draws,materials:materials.size,bounds:{min:box.min.toArray(),max:box.max.toArray()},joints:[...animated].map(o=>o.name),...currentSummary};}
 let released=false;
 function dispose(){if(released)return;released=true;brakes?.dispose();sourceGeometries.forEach(g=>g.dispose());const textures=new Set();if(paint)textures.add(paint);materials.forEach(m=>{for(const value of Object.values(m))if(value?.isTexture)textures.add(value);m.dispose();});textures.forEach(t=>t.dispose());group.removeFromParent();}
 return{group,update,updateBrakes,dispose,stats,appearance:identity,detailParts:part=>(definition.visual.details[part==='wheel'?'wheel':'tail']||[]).map(get).filter(Boolean),anchors:aircraftContacts(identity)};
}

export async function loadAircraftVisual({THREE,loadingManager,renderer,appearance,textureSize=aircraftTextureSize(renderer)}){
 const resource=aircraftResources(appearance,textureSize),loader=new GLTFLoader(loadingManager),ktx=new KTX2Loader(loadingManager);let scene,paint;
 const ticket='aircraft-ready:'+resource.paint.url;loadingManager?.itemStart(ticket);
 try{
  if(!renderer)throw new Error('A renderer is required for aircraft texture capability detection');
  ktx.setTranscoderPath(resource.transcoder).setWorkerLimit(1).detectSupport(renderer);
  // Settle both requests before releasing anything: a failed request must not
  // leak its successful sibling's geometry/texture or worker.
  const results=await Promise.allSettled([loader.loadAsync(resource.model),ktx.loadAsync(resource.paint.url)]);
  if(results[0].status==='fulfilled')scene=results[0].value.scene;
  if(results[1].status==='fulfilled')paint=results[1].value;
  for(const result of results)if(result.status==='rejected')throw result.reason;
  if(scene.getObjectByName(resource.asset.root)?.userData.uvLayout!==resource.appearance.uvLayout)throw new Error('Aircraft model and paint UV layouts do not match');
  paint.colorSpace=THREE.SRGBColorSpace;paint.flipY=false;paint.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);
  return createAircraftVisual({THREE,scene,appearance:resource.appearance,paint});
 }catch(error){
  const geometries=new Set(),materials=new Set();scene?.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of o.material?Array.isArray(o.material)?o.material:[o.material]:[])materials.add(m);});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());paint?.dispose();throw error;
 }finally{ktx.dispose();loadingManager?.itemEnd(ticket);}
}
