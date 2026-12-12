import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadAircraftVisual} from './visual.js';
import './review.css';
const views=[],status=document.querySelector('#status'),angles={left:[-115,16,0],right:[115,16,0],front:[-12,7,-58],aft:[-35,17,65],gear:[-16,1,-28]};let generation=0;
const state={aircraft:{model:'a330-342'},time:0,gearPosition:1,flapPosition:0,stickPitch:0,stickRoll:0,spoilersDeployed:false,controls:{rudderApplied:0},engines:[{status:'running',n1:24,spool:0},{status:'running',n1:24,spool:0}],throttle:0,airborne:false};
for(const livery of ['yunji-a330-342','cathay-bhll-2010']){
 const host=document.getElementById(livery),renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setClearColor('#182a38');renderer.outputColorSpace=THREE.SRGBColorSpace;host.appendChild(renderer.domElement);
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(40,1,.1,500),controls=new OrbitControls(camera,renderer.domElement);camera.position.set(...angles.left);controls.target.set(0,1,0);controls.update();
 scene.add(new THREE.HemisphereLight(0xe6f6ff,0x485065,3));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(-40,60,-40);scene.add(light);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:'#35434a',roughness:.95}));floor.rotation.x=-Math.PI/2;floor.position.y=-4.6;scene.add(floor);
 const v={host,renderer,scene,camera,controls,livery,visual:null};views.push(v);controls.addEventListener('change',()=>draw(v));new ResizeObserver(()=>{const r=host.getBoundingClientRect();renderer.setSize(r.width,r.height);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();draw(v);}).observe(host);
}
function draw(v){v.visual?.update(state,0);v.renderer.render(v.scene,v.camera);}
async function load(){
 const id=++generation;status.textContent='加载模型和纹理…';document.body.dataset.ready='false';
 try{await Promise.all(views.map(async v=>{const visual=await loadAircraftVisual({THREE,renderer:v.renderer,appearance:{model:'a330-342',livery:v.livery},textureSize:+document.querySelector('#size').value});if(id!==generation){visual.dispose();return;}v.visual?.dispose();v.visual=visual;v.scene.add(visual.group);draw(v);}));if(id!==generation)return;status.textContent=`${document.querySelector('#size').value} px · 两套纹理已解码并显示`;document.body.dataset.ready='true';}catch(e){status.textContent=e.message;document.body.dataset.error=e.message;}
}
document.querySelector('#size').addEventListener('change',load);
document.querySelector('#angles').addEventListener('click',e=>{const p=angles[e.target.dataset.angle];if(!p)return;for(const v of views){v.camera.position.set(...p);v.controls.target.set(0,0,e.target.dataset.angle==='gear'?-7:0);v.controls.update();draw(v);}});
document.querySelector('#gear').addEventListener('change',e=>{state.gearPosition=e.target.checked?1:0;views.forEach(draw);});document.querySelector('#flaps').addEventListener('change',e=>{state.flapPosition=e.target.checked?4:0;state.spoilersDeployed=e.target.checked;views.forEach(draw);});
// Read-only diagnostics for actual rendered resources, with no simulation setters.
window.__aircraftReview=()=>views.map(v=>v.visual?.stats());load();
