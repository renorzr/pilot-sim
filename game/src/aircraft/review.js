import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadAircraftVisual} from './visual.js';
import {aircraftDefinition} from './registry.js';
import {aircraftResources} from './catalog.js';
import reference from '../../../ops/assets/aircraft/a330-cockpit-reference.json';
import './review.css';
const views=[],status=document.querySelector('#status');let generation=0,syncing=false;
const combinations={af:['a330-203','air-france-fgzcp-2009'],yunji:['a330-342','yunji-a330-342'],cathay:['a330-342','cathay-bhll-2010']};
const angles={front:[0,1,-15],left:[-15,0,0],right:[15,0,0],frontLeft:[-10,3,-12],frontRight:[10,3,-12],close:[-6,2,-8],aft:[-35,17,65],gear:[-16,1,-28],whole:[-65,22,-75]};
const state={time:0,gearPosition:1,flapPosition:0,stickPitch:0,stickRoll:0,spoilersDeployed:false,controls:{rudderApplied:0},engines:[{status:'running',n1:24,spool:0},{status:'running',n1:24,spool:0}],throttle:0,airborne:false};
for(const version of [1,2]){
 const host=document.getElementById('version-'+version),renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setClearColor('#263e50');renderer.outputColorSpace=THREE.SRGBColorSpace;host.appendChild(renderer.domElement);
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(38,1,.05,500),ortho=new THREE.OrthographicCamera(-5,5,4,-4,.05,500),controls=new OrbitControls(camera,renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xe6f6ff,0x485065,3));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(-40,60,-40);scene.add(light);
 const v={host,renderer,scene,camera,ortho,controls,light,version,visual:null,resources:null};views.push(v);
 controls.addEventListener('change',()=>{if(syncing)return;syncing=true;for(const other of views){if(other===v)continue;other.camera.position.copy(camera.position);other.controls.target.copy(controls.target);other.camera.quaternion.copy(camera.quaternion);other.ortho.zoom=v.ortho.zoom;other.controls.update();draw(other);}draw(v);syncing=false;});
 new ResizeObserver(()=>{const r=host.getBoundingClientRect();renderer.setSize(r.width,r.height);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();draw(v);}).observe(host);
}
function draw(v){
 if(v.visual)v.visual.update({...state,aircraft:v.visual.appearance},0);
 const orthographic=document.querySelector('#projection').value==='orthographic';
 if(orthographic){const c=v.ortho,aspect=v.camera.aspect,dist=v.camera.position.distanceTo(v.controls.target),half=dist*Math.tan(THREE.MathUtils.degToRad(v.camera.fov/2));c.left=-half*aspect;c.right=half*aspect;c.top=half;c.bottom=-half;c.position.copy(v.camera.position);c.quaternion.copy(v.camera.quaternion);c.updateProjectionMatrix();}
 v.renderer.render(v.scene,orthographic?v.ortho:v.camera);
}
function angle(name){
 const offset=angles[name];if(!offset)return;
 const model=combinations[document.querySelector('#combination').value][0],datum=aircraftDefinition(model).geometry.cockpitEye.z;
 const target=new THREE.Vector3(0,1.25,['aft','whole'].includes(name)?0:name==='gear'?-7:datum-.5);
 syncing=true;for(const v of views){v.controls.target.copy(target);v.camera.position.copy(target).add(new THREE.Vector3(...offset));v.controls.update();draw(v);}syncing=false;
 document.querySelectorAll('[data-angle]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.angle===name)));document.body.dataset.angle=name;
}
async function load(){
 const id=++generation,started=performance.now();status.textContent='下载、解码并合批模型和纹理…';document.body.dataset.ready='false';delete document.body.dataset.error;
 const [model,livery]=combinations[document.querySelector('#combination').value],size=+document.querySelector('#size').value;
 const results=await Promise.allSettled(views.map(async v=>{
  const appearance={model,livery,assetVersion:v.version},resources=aircraftResources(appearance,size);
  const visual=await loadAircraftVisual({THREE,renderer:v.renderer,appearance,textureSize:size});
  if(id!==generation){visual.dispose();return;}v.visual?.dispose();v.visual=visual;v.resources=resources;v.scene.add(visual.group);
 }));
 if(id!==generation)return;
 const failed=results.find(r=>r.status==='rejected');if(failed){status.textContent=failed.reason.message;document.body.dataset.error=failed.reason.message;return;}
 angle(document.body.dataset.angle||'frontLeft');
 status.textContent=`${model.toUpperCase()} · ${size} px · 旧版 / 修正版已解码并显示 · ${((performance.now()-started)/1000).toFixed(1)} 秒`;document.body.dataset.ready='true';
}
document.querySelector('#combination').addEventListener('change',load);document.querySelector('#size').addEventListener('change',load);
document.querySelector('#projection').addEventListener('change',()=>views.forEach(draw));
document.querySelector('#angles').addEventListener('click',e=>angle(e.target.dataset.angle));
document.querySelector('#gear').addEventListener('change',e=>{state.gearPosition=e.target.checked?1:0;views.forEach(draw);});
document.querySelector('#flaps').addEventListener('change',e=>{state.flapPosition=e.target.checked?4:0;state.spoilersDeployed=e.target.checked;views.forEach(draw);});
document.querySelector('#light').addEventListener('input',e=>{const q=+e.target.value*Math.PI/180;views.forEach(v=>{v.light.position.set(Math.sin(q)*60,45,Math.cos(q)*60);draw(v);});});
document.querySelector('#capture').addEventListener('click',()=>{for(const v of views){draw(v);const a=document.createElement('a');a.download=`a330-${document.querySelector('#combination').value}-v${v.version}-${document.body.dataset.angle}.png`;a.href=v.renderer.domElement.toDataURL('image/png');a.click();}});
const refs=document.querySelector('#references');for(const r of reference.sources){const li=document.createElement('li'),a=document.createElement('a');a.href=r.url;a.target='_blank';a.rel='noopener';a.textContent=r.title;li.append(a,document.createTextNode(` — ${r.author} · ${r.date} · ${r.view} · ${r.license}`));refs.append(li);}
// Read-only diagnostics of resources actually rendered by the runtime loader.
window.__aircraftReview=()=>views.map(v=>v.visual?{...v.visual.stats(),resources:v.resources,version:v.version,render:{calls:v.renderer.info.render.calls,triangles:v.renderer.info.render.triangles},camera:{position:v.camera.position.toArray(),target:v.controls.target.toArray(),projection:document.querySelector('#projection').value}}:null);load();
