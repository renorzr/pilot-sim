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

// Exercise the first rendered frame before and after a route handoff, including
// the hidden destination warm-up. Only the lighting draws and event seed are fixed.
import {createDestinationPreview} from '../src/views/destination-preparation.js';
window.routeFrames=async(levelId,draws,skip)=>{
 await ready;
 const s=createFlight(null,{levelId,eventSeed:2,lightingRandom:()=>draws.shift()});
 const frames=[];
 function capture(state,stage){
  if(state.airportId!==id)throw Error('Wrong airport '+state.airportId);
  world.update(state,undefined,{view,cinematic:true,cinematicTime:0});
  const gl=document.querySelector('canvas').getContext('webgl2');
  const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
  gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  let total=0;
  for(let i=0;i<pixels.length;i+=4)total+=pixels[i]+pixels[i+1]+pixels[i+2];
  frames.push({stage,timeOfDay:state.timeOfDay,brightness:total/(pixels.length*.75),triangles:world.stats().triangles,error:gl.getError()});
 }
 if(id===s.airline.origin)capture(s,'departure');
 else{
  capture(createDestinationPreview(s.airline.destination,s),'preview');
  await world.settled();
  for(let i=0;i<75000&&!s.result&&!s.airline.arrivalReached;i++)advanceFlight(s,selectedAircraftPilot(s,{skip}),.02);
  if(!s.airline.arrivalReached)throw Error('No arrival at '+s.time+' in '+s.airline.phase);
  capture(s,s.airline.arrivalMode);
 }
 return frames;
};
