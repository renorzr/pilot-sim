// Browser checkpoint review. No flight, traffic or assessment state setters.
import {advanceAtRate} from '../src/sim/time-acceleration.js';
import {flightInput} from '../src/sim/input.js';
import {toggleAP,toggleGear,stepFlaps,restoreCheckpoint,beginGoAround} from '../src/flight.js';
import {skipTaxi} from '../src/missions/ground.js';
import {runwayPose} from '../src/traffic/runway-movements.js';
import {createViewState,orbitView} from '../src/views/view-state.js';
import {createWorld} from '../src/world.js';

const kind=location.search.slice(1),departure=kind==='departure';
let s=await (await fetch('./'+kind+'.json')).json();
if(s.result||s.airportId!=='daxing'||s.traffic.runway.kind!==kind||(departure?s.time!==s.traffic.runway.start:s.traffic.runway.start!=null))throw Error('Invalid prefix');
const view=createViewState(departure?'exterior':'cockpit'),keys=new Set();
let previous,world,steps=0,scale=1;
addEventListener('keydown',e=>{
 keys.add(e.code);
 if(e.repeat)return;
 if(e.code==='KeyA')toggleAP(s);
 if(e.code==='KeyF')stepFlaps(s);
 if(e.code==='KeyG')toggleGear(s);
 if(e.code==='KeyX')scale=scale===1?2:1;
 if(e.code==='KeyT')beginGoAround(s);
 if(e.code==='KeyS')skipTaxi(s);
 if(e.code==='KeyK'){s=restoreCheckpoint(s);previous=null;scale=1;}
});
addEventListener('keyup',e=>keys.delete(e.code));
let pointer;
addEventListener('pointerdown',e=>{pointer=e;});
addEventListener('pointermove',e=>{
 if(!e.buttons||!pointer)return;
 orbitView(view,e.clientX-pointer.clientX,e.clientY-pointer.clientY);
 pointer=e;
});
await new Promise((resolve,reject)=>{
 world=createWorld(document.querySelector('main'),resolve,reject,s.airportId,p=>window.progress=p,
  {aircraft:s.aircraft,shadowResolution:512});
});
function checkStep(){
 if(s.result)throw Error(s.result.title);
 steps++;
 const m=s.traffic.runway;
 if(!m){
  if(!s.ground?.skipped)throw Error('Unexpected loss of movement');
  return;
 }
 const p=runwayPose(m,s.time);
 if(previous&&Math.hypot(p.x-previous.x,p.z-previous.z,p.height-previous.height)>1)throw Error('Lead jumped');
 if(Math.hypot(p.x-s.x,p.z-s.z)<90)throw Error('Player conflict');
 previous=p;
}
function snapshot(){
 const m=s.traffic.runway;
 return {time:s.time,x:s.x,z:s.z,yaw:s.yaw,stage:s.ground?.stage,scale,steps,ap:s.autoPilot,
  azimuth:view.azimuth,goAround:s.goAround,gear:s.gear,flaps:s.flaps,entry:s.ground?.entryCleared,
  cleared:m?.cleared,elapsed:m?.start==null?null:s.time-m.start,lead:m&&runwayPose(m,s.time)};
}
window.runwayReview={
 snapshot,
 advance(seconds){
  advanceAtRate(s,flightInput(keys),seconds,scale,{onStep:checkStep});
  return snapshot();
 },
 draw(){
  const start=performance.now();
  world.update(s,undefined,{view,dt:.1});
  const {operations,triangles}=world.stats();
  if(!world.aircraftReady()||triangles<10000||!operations)throw Error('Incomplete airport');
  const image=document.querySelector('canvas').toDataURL('image/png');
  return {...snapshot(),pose:operations.runway,triangles,image,ms:performance.now()-start};
 }
};
