// Render-only flyby. Use the airport, city, environment and contact providers
// from the game without creating or repositioning an aircraft.
import * as THREE from 'three';
import {LAX} from '../../../src/airports/registry.js';
import {cityLayout} from '../../../src/airports/city-layout.js';
import {buildRealAirportWorld} from '../../../src/airports/real-airport-world.js';
import {loadLaxCity,batchCityGeometry} from '../../../src/airports/lax-city-world.js';
import {createEnvironmentRenderer,environmentInputs} from '../../../src/views/environment-renderer.js';
import {departureOf} from '../../../src/missions/ground.js';
import {cityRay} from '../../../src/terrain/city-obstacles.js';
import {siteUrl} from '../../../src/urls.js';

const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(39,innerWidth/innerHeight,.7,30000);
const renderer=new THREE.WebGLRenderer({antialias:true,logarithmicDepthBuffer:LAX.scenery.logarithmicDepthBuffer});
renderer.setSize(innerWidth,innerHeight);
renderer.toneMapping=THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
const loader=new THREE.TextureLoader();
const environment=createEnvironmentRenderer({scene,camera,renderer,airport:LAX,loader,onChange(){}});
const asphalt=await loader.loadAsync(siteUrl('assets/asphalt.jpg'));
asphalt.colorSpace=THREE.SRGBColorSpace;
asphalt.wrapS=asphalt.wrapT=THREE.RepeatWrapping;
asphalt.repeat.set(4,150);
const built=buildRealAirportWorld({scene,airport:LAX,departurePlan:departureOf('lax'),asphalt,
 mat:(color,options)=>new THREE.MeshStandardMaterial({color,roughness:.88,...options})});
built.terrain.receiveShadow=true;
batchCityGeometry(scene,new Set());
const site=cityLayout().griffith;
function aim(east,height,south){
 const p=site.point(east,south),q=site.point(0,13);
 camera.position.set(p.x,site.grade+height,p.z);
 camera.lookAt(q.x,site.grade+6,q.z);
 camera.updateMatrixWorld();
}
aim(-52,49,-68);
const city=await loadLaxCity({scene,camera,terrain:built.terrain,airport:LAX,onProgress({stage,fraction}){
 window.progress=[stage,fraction];
}});
city.activate();
const draws=new Set();
city.root.traverse(o=>{
 if(o.material?.name?.startsWith('Griffith-'))o.onBeforeRender=()=>draws.add(o.material.name);
});
async function shot(east,height,south,night=false){
 aim(east,height,south);
 const {atmosphere,surface}=environmentInputs({visibility:42000},0,night);
 environment.update(atmosphere,surface,built.runwayMat);
 built.updateAirportLights?.({night});
 city.update(camera,{night});
 await city.settled();
 draws.clear();
 renderer.render(scene,camera);
 const q=site.point(0,29);
 const hit=cityRay({...q,y:site.grade+50},{...q,y:site.grade});
 return {distance:camera.position.distanceTo(city.root.getObjectByName('Griffith-Observatory').position),
  draws:[...draws],hit:hit?.obstacle.id,calls:renderer.info.render.calls,
  image:renderer.domElement.toDataURL('image/jpeg',.95)};
}
window.griffith={shot,stats:()=>city.stats(),async frame(t){
 // Equal time samples along a single curved pass from north to south.
 const d=Math.sinh(t*2.6);
 return shot(-59-9*d,23+61*Math.sqrt(1+d*d),13+86*d);
}};
