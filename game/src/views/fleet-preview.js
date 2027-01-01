import * as THREE from 'three';
import {aircraftDefinition} from '../aircraft/registry.js';
import {aircraftIdentity} from '../aircraft/catalog.js';
import {loadAircraftVisual} from '../aircraft/visual.js';

const INITIAL_YAW=Math.PI/2,INITIAL_ELEVATION=.08;
const AUTO_YAW_PER_MS=.00006;

// Bound the whole yaw sweep, including the swept wing tips and tail. Use
// vertices, since the corners of an airliner's bounding box are mostly air.
export function frameAircraft(group){
 const box=new THREE.Box3().setFromObject(group,true),center=box.getCenter(new THREE.Vector3());
 // The flight reference passes through the cabin. Keep it under the pointer
 // at the centre of the view even when the tall fin rotates to the back.
 center.y=0;
 const point=new THREE.Vector3();
 let radiusSq=0;
 group.traverseVisible(mesh=>{
  if(!mesh.isMesh)return;
  const positions=mesh.geometry.attributes.position;
  for(let i=0;i<positions.count;i++){
   point.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld).sub(center);
   radiusSq=Math.max(radiusSq,point.x**2+point.z**2);
  }
 });
 group.position.sub(center);
 return {radius:Math.sqrt(radiusSq),height:Math.max(box.max.y,-box.min.y)};
}

export function createFleetPreview(host,report){
 const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
 const canvas=renderer.domElement,loadingManager=new THREE.LoadingManager();
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
 host.appendChild(canvas);
 const scene=new THREE.Scene(),pivot=new THREE.Group(),camera=new THREE.OrthographicCamera();
 const light=new THREE.DirectionalLight(0xfffaf2,2.6);
 light.position.set(-4,6,4);
 scene.add(pivot,light,new THREE.HemisphereLight(0xf3faff,0xa4b6cd,2.3));
 let visual,frame,requested,loading=false,closed=false,animation,last=0,held=false;
 let model,elevation,bounds;

 function fit(){
  const w=host.clientWidth,h=host.clientHeight;
  if(!w||!h)return;
  if(frame?.w!==w||frame?.h!==h)renderer.setSize(w,h,false);
  frame={w,h};
  if(!bounds)return;
  const {radius,height}=bounds,s=Math.sin(elevation),c=Math.cos(elevation);
  const half=1.04*Math.max(radius*h/w,height*c+radius*Math.abs(s));
  camera.position.set(0,150*s,150*c);
  camera.lookAt(0,0,0);
  Object.assign(camera,{left:-half*w/h,right:half*w/h,top:half,bottom:-half});
  camera.updateProjectionMatrix();
 }
 const observer=new ResizeObserver(fit);
 observer.observe(host);
 function draw(now){
  if(!held&&last)pivot.rotation.y+=Math.max(0,Math.min(now-last,100))*AUTO_YAW_PER_MS;
  last=now;
  renderer.render(scene,camera);
  canvas.dataset.yaw=pivot.rotation.y.toFixed(5);
  canvas.dataset.elevation=elevation.toFixed(5);
  animation=requestAnimationFrame(draw);
 }
 function clear(){
  cancelAnimationFrame(animation);
  visual?.dispose();
  visual=null;
  held=false;
  last=0;
  delete canvas.dataset.appearance;
  renderer.clear();
 }
 // Only one GLB/atlas pair in flight. Coalesce intermediate arrow presses.
 async function load(){
  loading=true;
  while(requested&&!closed){
   const appearance=requested;
   requested=null;
   try{
    const next=await loadAircraftVisual({THREE,loadingManager,renderer,appearance,textureSize:2048});
    if(closed||requested){next.dispose();continue;}
    visual=next;
    visual.update({time:.5,gearPosition:0,airborne:true});
    bounds=frameAircraft(visual.group);
    pivot.add(visual.group);
    fit();
    draw(performance.now());
    canvas.dataset.appearance=aircraftIdentity(visual.appearance);
    report('ready');
   }catch(error){
    if(!closed&&!requested){
     clear();
     console.error('Aircraft preview',error);
     report('error');
    }
   }
  }
  loading=false;
 }
 return {
  select(appearance){
   clear();
   // Track selections even while loading, so A → B → A resets the view.
   if(appearance.model!==model){
    model=appearance.model;
    pivot.rotation.y=INITIAL_YAW;
    elevation=INITIAL_ELEVATION;
   }
   report('loading');
   requested=appearance;
   if(!loading)load();
  },
  hit(x,y){
   if(!visual)return false;
   const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster();
   ray.setFromCamera({x:2*(x-rect.left)/rect.width-1,y:1-2*(y-rect.top)/rect.height},camera);
   const meshes=[];
   pivot.traverseVisible(node=>{if(node.isMesh)meshes.push(node);});
   const [hit]=ray.intersectObjects(meshes,false);
   if(!hit)return false;
   // The interior occlusion box follows each model's fuselage. Allow for
   // the skin outside it, excluding hits on the outboard wing and engines.
   const p=visual.group.worldToLocal(hit.point);
   const {min,max}=aircraftDefinition(model).geometry.selfOccluders.shell;
   return Math.abs(p.x)<=max[0]+.6&&p.y>=min[1]-1&&p.y<=max[1]+1;
  },
  hold(value){held=value;last=0;},
  rotate(dx,dy){
   pivot.rotation.y+=dx*2*Math.PI/host.clientWidth;
   elevation=THREE.MathUtils.clamp(elevation+dy*.009,-1.25,1.25);
   fit();
  },
  dispose(){
   closed=true;
   requested=null;
   observer.disconnect();
   loadingManager.abort();
   clear();
   renderer.dispose();
   renderer.forceContextLoss();
   canvas.remove();
  }
 };
}
