// Standalone WebGL fixture. Only the camera is fixed. Flight controls and
// mission acceptance are exercised separately in the normal application.
import {createWorld} from '../src/world.js';
import {createFlight} from '../src/flight.js';
import {airportOf} from '../src/airports/registry.js';
import {departureOf} from '../src/missions/ground.js';
import {createViewState} from '../src/views/view-state.js';

const params=new URLSearchParams(location.search);
const id=params.get('airport')==='hongqiao'?'hongqiao':'pudong';
const airport=airportOf(id),{stand,hold}=departureOf(id);
const geo=(lon,lat,y)=>{const {x,z}=airport.project(lon,lat);return [x,y,z];};
const shots={
 // Pudong traffic-v1 source ways 330863991/330863565, 1451391712,
 // 198863526 and the northern mouths at nodes 1655/1633 (source indices).
 straight:[[1841,15,-750],[1841,1,-932],37],
 curve:[[-1650,134,-5880],[-1430,12,-6000],47],
 deck:[[2450,33,-5850],[2240,7,-5725],32],
 portal:[[1899,60,-1440],[1841,0,-1260],43],
 stand:[[stand.x-58,37,stand.z+66],[stand.x,5,stand.z],42],
 final:[[0,121,2000],[0,0,-480],29],
 taxi:[[hold.x+28,12,hold.z+18],[hold.x-70,0,hold.z-8],47],
 skyline:[geo(121.477,31.249,670),geo(121.5,31.238,190),32],
 river:[geo(121.477,31.214,2250),geo(121.496,31.24,0),51],
};
let shot;
class FixedCamera {
 constructor(camera){this.camera=camera;}
 update(){
  const [position,target,fov]=shots[shot],camera=this.camera;
  camera.position.set(...position);
  camera.lookAt(...target);
  camera.fov=fov;
  camera.updateProjectionMatrix();
  this.sceneryFocus=camera.position;
  return true;
 }
}
let world;
const view=createViewState('exterior'),frame=()=>new Promise(requestAnimationFrame);
const ready=new Promise((resolve,reject)=>{
 world=createWorld(document.querySelector('main'),resolve,reject,id,p=>window.reviewStatus=p,{CameraRig:FixedCamera});
});
window.measure=async(name,timeOfDay,count=6,step=0)=>{
 await ready;
 shot=name;
 const state=createFlight(null,{levelId:id+'-takeoff',timeOfDay});
 const gl=document.querySelector('canvas').getContext('webgl2'),pixel=new Uint8Array(4);
 function draw(){
  world.update(state,undefined,{view});
  // Include the GPU work instead of timing only the JS submission.
  gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
 }
 draw();
 await world.settled();
 await frame();
 draw();
 window.trafficFrame=delta=>{
  state.time+=delta;
  draw();
  return gl.canvas.toDataURL('image/jpeg',.96);
 };
 const start=performance.now();
 for(let i=0;i<count;i++){await frame();state.time+=step;draw();}
 const ms=(performance.now()-start)/count;
 return {id,name,timeOfDay:state.timeOfDay,count,ms,fps:1000/ms,calls:world.stats().calls,triangles:world.stats().triangles};
};
