import {installEarthFrame} from '../views/earth-render-frame.js';
import {regionTerrain} from '../terrain/region-terrain.js';
import {createRegionWorld} from '../terrain/region-world.js';
import {siteUrl} from '../urls.js';
import {views,apronViews} from './hongkong-review-views.js';
import {ARCHITECTURE_VERSION} from './airport-architecture.js';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {PUDONG,HONGQIAO,HONGKONG} from './registry.js';
import {buildRealAirportWorld} from './real-airport-world.js';
import {departureOf} from '../missions/ground.js';
const host=document.querySelector('#view'),status=document.querySelector('#status'),era=document.querySelector('#era'),shot=document.querySelector('#shot'),mode=document.querySelector('#mode');
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.setClearColor('#9dbccc');host.appendChild(renderer.domElement);
const camera=new THREE.PerspectiveCamera(42,1,.5,30000),controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=false;
const editions={pudong:PUDONG,hongqiao:HONGQIAO,baseline:HONGKONG,modern:HONGKONG};
const recorded={'2010':'hongkong-2010-v1','modern-v1':'hongkong-legacy-v1','2010-v1':'hongkong-2010-legacy-v1'};
// WGS84 lon/lat and AMSL metres, independent of each runway tangent frame.
const references={
 pudong:[[121.815,31.17,505],[121.802,31.164,15]],
 hongqiao:[[121.325,31.215,505],[121.338,31.209,15]]
};
const notes={
 approach:'07R 西进场 · 香港接线、沙螺湾聚落与桥下水面',
 departure:'07R 东离场 · 口岸查验区、旅检楼与环岛车道',
 eastFinal:'25L 东进场 · 口岸、接岸桥、机场东端与水道',
 westClimb:'25L 西离场 · 海上高架、南岸村落与开敞海面',
 town:'东涌 · 海岸住宅群、车站与山脚街区，保留海湾',
 cargo:'南货运区 · 货站、堆场与服务道路，远处为东涌',
 channel:'香港口岸 · 接岸高架与两岛间水道',
 pudong:'浦东 · 机场边缘道路、街区密度和开敞地',
 hongqiao:'虹桥 · 跑道北端、机场边缘与城市街区'
};
const shots={
 eastFinal:[[113.969,22.319,505],[113.945,22.312,12]],
 westClimb:[[113.897,22.296,505],[113.878,22.282,12]],
 approach:[[113.864,22.288,410],[113.879,22.279,14]],
 viaduct:[[113.882,22.284,110],[113.889,22.285,18]],
 departure:[[113.944,22.322,370],[113.952,22.317,12]],
 channel:[[113.95,22.308,420],[113.946,22.314,5]],
 scenic:[[113.929,22.292,120],[113.9325,22.2925,21]],
 island:[[113.850,22.278,320],[113.843,22.2825,5]],
 port:[[113.955,22.314,245],[113.9515,22.318,18]],
 town:[[113.943,22.304,505],[113.945,22.291,55]],
 cargo:[[113.922,22.305,475],[113.926,22.297,15]],
 taxi:[[113.926,22.302,18],[113.927,22.297,21]],
 climb:[[113.957,22.316,720],[113.94,22.295,60]],
 ...views,...apronViews};
Object.assign(shots,{
 central:[[113.9298349, 22.3149733, 12], [113.9297198, 22.3141605, 15]],
 north:[[113.9320321, 22.3187211, 13], [113.9330458, 22.3187173, 15]],
 south:[[113.9343097, 22.312385, 13], [113.9351243, 22.3123622, 15]],
 nw:[[113.9220468, 22.3142896, 13], [113.9229365, 22.3148653, 15]],
 sw:[[113.9250878, 22.3083244, 13], [113.9254453, 22.3092567, 15]],
 satWest:[[113.9290474, 22.3166394, 12], [113.9297612, 22.317137, 15]],
 satEast:[[113.9311472, 22.3179749, 12], [113.9306307, 22.3173428, 15]],
 midfield:[[113.9193969, 22.3098259, 13], [113.918495, 22.309571, 15]],
 under:[[113.9314666, 22.3160274, 14], [113.9312084, 22.3166862, 29]],
 link:[[113.930466, 22.3157872, 14], [113.9308476, 22.3167371, 31]],
});
const historicShots={
 sw:[[113.9243917, 22.3081768, 12], [113.9247436, 22.309413, 14]],
 nw:[[113.9218347, 22.313645, 12], [113.9225264, 22.3144888, 14]],
 south:[[113.9314789, 22.3128875, 12], [113.9324536, 22.3128515, 14]],
 north:[[113.9320161, 22.3184195, 12], [113.9312829, 22.3184983, 14]],
 n24:[[113.9310385, 22.3148803, 10], [113.931449, 22.3148079, 13]],
 satEast:[[113.9310533, 22.3178192, 11], [113.930649, 22.317349, 14]],
};
let regional=null,active=null,generation=0,scene=null,terrain=null,originalMaterial=null,diagnosticMaterial=null,report={ready:false};
const vector=(p,airport)=>{const q=airport.project(p[0],p[1]);return new THREE.Vector3(q.x,p[2]-airport.elevationM,q.z);};
// Review camera only. The route follows the southern runway extension in
// both eras. No simulation state, aircraft controls or replay data are used.
let pass=null;
function cancelPass(){if(pass)cancelAnimationFrame(pass.frame);pass=null;}
function fly(outbound){
 cancelPass();
 const airport=editions[era.value],start=performance.now();
 const [from,to,look]=outbound?
  [[113.938,22.3091,185],[113.956,22.3149,390],[113.9516,22.318,18]]:
  [[113.849,22.2804,320],[113.880,22.2904,145],[113.885,22.283,20]];
 const a=vector(from,airport),b=vector(to,airport);
 pass={name:outbound?'outbound':'inbound',frame:0};
 function step(now){
  const t=Math.min(1,(now-start)/10000);
  camera.position.lerpVectors(a,b,t);controls.target.copy(vector(look,airport));controls.update();
  if(t<1)pass.frame=requestAnimationFrame(step);else pass=null;
 }
 pass.frame=requestAnimationFrame(step);
}
for(const id of ['inbound','outbound'])document.getElementById(id).onclick=()=>fly(id==='outbound');
controls.addEventListener('start',cancelPass);
function setShot(){cancelPass();const airport=editions[era.value],p=references[era.value]||(era.value.startsWith('2010')&&historicShots[shot.value])||shots[shot.value];const frozen=document.querySelector('#frozen');
 frozen.hidden=!(notes[shot.value]&&['modern','baseline'].includes(era.value));
 if(!frozen.hidden)frozen.href=siteUrl('assets/hongkong-3701561/'+shot.value+'.webp');
 document.querySelector('#caption').textContent=notes[era.value]||notes[shot.value]||'拖动旋转，滚轮缩放。视点使用固定地理坐标。';
 camera.position.copy(vector(p[0],airport));controls.target.copy(vector(p[1],airport));controls.update();draw();}
let bend;
function draw(){if(!scene)return;
 const source=editions[era.value];
 bend({source,site:camera.position,heading:source.runway.heading});
 active?.update(camera);regional?.update(camera);renderer.render(scene,camera);}
function diagnostic(){if(!terrain||!originalMaterial)return;diagnosticMaterial?.dispose();diagnosticMaterial=null;if(mode.value==='lit')terrain.material=originalMaterial;else{diagnosticMaterial=new THREE.MeshBasicMaterial({map:mode.value==='unlit'?originalMaterial.map:null,color:mode.value==='wireframe'?'#d4e8b7':'#ffffff',wireframe:mode.value==='wireframe'});terrain.material=diagnosticMaterial;}draw();}
function batchGround(){
 const groups=new Map();scene.updateMatrixWorld(true);scene.traverse(o=>{if(!o.isMesh||o===terrain||Array.isArray(o.material)||o.isInstancedMesh)return;if(!groups.has(o.material))groups.set(o.material,[]);groups.get(o.material).push(o);});
 for(const[material,meshes]of groups){if(meshes.length<2)continue;const parts=meshes.map(m=>{const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();g.applyMatrix4(m.matrixWorld);for(const key of Object.keys(g.attributes))if(!['position','normal',...(material.map?['uv']:[])].includes(key))g.deleteAttribute(key);if(!g.attributes.normal)g.computeVertexNormals();return g;});const geometry=mergeGeometries(parts);parts.forEach(g=>g.dispose());if(geometry){const mesh=new THREE.Mesh(geometry,material);mesh.renderOrder=meshes[0].renderOrder;meshes.forEach(m=>m.removeFromParent());scene.add(mesh);}}
}
function disposeScene(){regional?.dispose();regional=null;active?.dispose();active=null;diagnosticMaterial?.dispose();diagnosticMaterial=null;if(scene){const geometries=new Set(),materials=new Set(),textures=new Set();scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}scene=null;terrain=null;originalMaterial=null;}
let controller;
async function load(){
 controller?.abort();controller=new AbortController();
 cancelPass();
 const shanghai=!!references[era.value];
 shot.hidden=shanghai;
 document.querySelector('#shotLabel').textContent=shanghai?'机场边缘 · 505 m':'视点';
 for(const control of [shot,...document.querySelectorAll('#inbound,#outbound')])control.disabled=shanghai;
 const id=++generation;report={ready:false,edition:era.value};document.body.dataset.ready='false';disposeScene();
 try{
 if(!editions[era.value]){
  const key=era.value;
  const {prepareRecordedAirport}=await import('../replay/recorded-airports.js');
  if(id!==generation)return;
  editions[key]=await prepareRecordedAirport(recorded[key]);
  if(id!==generation)return;
 }
 const airport=editions[era.value];
 bend=installEarthFrame(renderer,camera,airport.elevationM,regionTerrain(airport));
 scene=new THREE.Scene();scene.background=new THREE.Color('#9dbccc');scene.add(new THREE.HemisphereLight('#e4f1fa','#69725d',2.1));const sun=new THREE.DirectionalLight('#fff0d7',2.8);sun.position.set(-3000,5000,1500);scene.add(sun);setShot();
  const built=buildRealAirportWorld({scene,airport,asphalt:null,grass:null,mat:(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.88,...extra}),departurePlan:departureOf(airport.id)});terrain=built.terrain;originalMaterial=terrain.material;batchGround();regional=createRegionWorld(scene,airport,built.water);
  const loader=await airport.scenery.cityLoader();
  if(id!==generation)return;
  let queued=false;
  const selectedScene=scene,selectedTerrain=terrain,city=await loader({signal:controller.signal,includeRegion:era.value!=='baseline',scene:selectedScene,terrain:selectedTerrain,airport,camera,isCurrent:()=>id===generation,onProgress:p=>{if(id===generation)status.textContent=(airport.data.layoutId||airport.id)+' · '+p.stage+' '+Math.round(p.fraction*100)+'%';},onChange:()=>{
   // Model completion emits many notifications before the root is attached.
   // Draw the accepted scene once per animation frame, never a stale scene.
   if(id!==generation||!active||queued)return;
   queued=true;
   requestAnimationFrame(()=>{queued=false;if(id===generation)draw();});
  }});
  if(id!==generation){city.dispose();return;}active=city;active.activate();diagnostic();await active.settled();if(id!==generation)return;draw();
  report={ready:true,edition:era.value,layoutId:airport.data.layoutId||airport.id,manifestHash:airport.data.manifestHash,semanticHash:airport.data.semanticHash,sceneStats:active.stats()};document.body.dataset.ready='true';status.textContent=`${report.layoutId}\n资源 ${report.sceneStats.region?.id||report.manifestHash||airport.id}\n拖动查看或切换固定视点；保存按钮导出当前画布原图。`;
 }catch(e){if(id!==generation)return;report.error=e.message;status.textContent=e.message;document.body.dataset.error=e.message;console.error(e);}
}
new ResizeObserver(()=>{const r=host.getBoundingClientRect();renderer.setSize(r.width,r.height);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();draw();}).observe(host);
controls.addEventListener('change',draw);era.addEventListener('change',load);shot.addEventListener('change',setShot);mode.addEventListener('change',diagnostic);
document.querySelector('#save').addEventListener('click',()=>{draw();renderer.domElement.toBlob(blob=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`hongkong-${era.value}-${shot.value}-${mode.value}.png`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});});
// Each camera change may enqueue another tile and near-detail pass.
window.__hongkongReviewSettled=async()=>{
 const city=active;
 if(!city)throw Error('No active Hong Kong scene');
 await city.settled();
 if(active!==city)throw Error('Scene changed during capture');
 draw();
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
};
window.__hongkongReview=()=>({...report,sceneFingerprint:__HK_SCENE_FINGERPRINT__,architectureGenerator:ARCHITECTURE_VERSION,pass:pass?.name,sceneStats:active?.stats(),shot:shot.value,mode:mode.value,camera:{position:camera.position.toArray(),target:controls.target.toArray(),fov:camera.fov,near:camera.near,aspect:camera.aspect,far:camera.far},calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,resources:performance.getEntriesByType('resource').map(r=>({name:r.name,bytes:r.encodedBodySize,duration:r.duration}))});
// Read-only pixel rays identify actual scenery behind a visual defect. CSS
// coordinates are relative to the canvas, with no camera or scene mutation.
window.__hongkongReviewRay=(x,y)=>{const bounds=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(x/bounds.width*2-1,1-y/bounds.height*2),camera);return ray.intersectObjects(scene.children,true).slice(0,8).map(hit=>({name:hit.object.name,parent:hit.object.parent?.name,distance:hit.distance,point:hit.point.toArray(),normal:hit.face?.normal.toArray(),materialColor:hit.object.material?.color?.getHexString(),map:!!hit.object.material?.map}));};
const params=new URLSearchParams(location.search);
for(const select of [era,shot]){
 const value=params.get(select.id);
 if(Array.from(select.options).some(o=>o.value===value))select.value=value;
}
load();
