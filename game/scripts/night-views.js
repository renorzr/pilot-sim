// WebGL regression fixture. The same control driver as the aircraft tests
// produces both runs. No camera overrides, pose setters or debug state.
import {createWorld} from '../src/world.js';
import {createFlight,advanceFlight} from '../src/flight.js';
import {selectedAircraftPilot} from '../tests/helpers/selected-aircraft-pilot.mjs';
import {createViewState,setViewMode} from '../src/views/view-state.js';

const id=new URLSearchParams(location.search).get('airport');
const view=createViewState();
let world;
const ready=new Promise((resolve,reject)=>{
 world=createWorld(document.querySelector('main'),resolve,reject,id,p=>window.progress=p);
});
const frames=new Map();
window.segment=async(mode,timeOfDay)=>{
 await ready;
 const key=mode+timeOfDay;
 const s=createFlight(null,{levelId:id+'-'+mode,timeOfDay,randomEvents:false});
 const samples=[];
 const landing=mode==='landing';
 for(let i=0;i<60000&&!s.result;i++){
  advanceFlight(s,selectedAircraftPilot(s),.02);
  if(landing?s.z<=1900:s.speed>=55){
   if(!samples.length||s.time-samples.at(-1).time>=(landing?1:.8)){
    samples.push(structuredClone(s));
    if(samples.length==16)break;
   }
  }
 }
 frames.set(key,samples);
 return {count:samples.length,time:s.time,timeOfDay:s.timeOfDay,z:s.z,y:s.y};
};
window.draw=async(mode,timeOfDay,camera,index,settle)=>{
 const state=frames.get(mode+timeOfDay)[index];
 setViewMode(view,camera);
 if(settle){
  world.update(state,undefined,{view});
  await world.settled();
  await new Promise(requestAnimationFrame);
  view.revision++;
 }
 world.update(state,undefined,{view,dt:.1});
 const {triangles,city}=world.stats();
 const gl=document.querySelector('canvas').getContext('webgl2');
 const image=gl.canvas.toDataURL('image/jpeg',.96).split(',')[1];
 return {image,triangles,camera:world.viewStats().mode,failed:city.roadTraffic?.regional?.lights?.failed??city.region?.errors??0,error:gl.getError()};
};
