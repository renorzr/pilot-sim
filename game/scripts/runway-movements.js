// Browser checkpoint review. Only keyboard and pointer events drive the pilot.
import {advanceAtRate} from '../src/sim/time-acceleration.js';
import {flightInput} from '../src/sim/input.js';
import {toggleAP,toggleGear,stepFlaps,restoreCheckpoint,beginGoAround,setLever} from '../src/flight.js';
import {skipTaxi,groundTarget} from '../src/missions/ground.js';
import {runwayPose} from '../src/traffic/runway-movements.js';
import {createViewState} from '../src/views/view-state.js';
import {createWorld} from '../src/world.js';
import {sampleCabinMotion} from '../src/sim/cabin-motion.js';
import {applyCockpitLighting} from '../src/views/cockpit-lighting.js';
import {CockpitFrame} from '../src/views/CockpitFrame.jsx';
import {FCU,AircraftControls,Instruments} from '../src/aircraft/cockpits.jsx';
import {createElement as h} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import '../src/styles.css';

const name=location.search.slice(1),departure=name.endsWith('-out');
let s=await (await fetch('./'+name+'.json')).json();
if(s.result||(departure?s.ground.stage!=='taxi':s.airline.phase!=='approach'))throw Error('Invalid prefix');
const view=createViewState(),keys=new Set(),previous=new Map();
const rig=document.querySelector('.cockpit-rig'),panel=createRoot(rig);
const movements=()=>s.traffic.runways??(s.traffic.runway?[s.traffic.runway]:[]);
let world,steps=0,scale=1,stick=null;
addEventListener('pointermove',e=>{
 if(!departure||!e.buttons)return;
 stick={pitch:0,roll:e.clientX/500-1};
 setLever(s,e.clientY/3000);
});
addEventListener('keydown',e=>{
 keys.add(e.code);
 if(e.repeat)return;
 if(e.code==='KeyA')toggleAP(s);
 if(e.code==='KeyF')stepFlaps(s);
 if(e.code==='KeyG')toggleGear(s);
 if(e.code==='KeyX')scale=scale===1?2:1;
 if(e.code==='KeyT')beginGoAround(s);
 if(e.code==='KeyS')skipTaxi(s);
 if(e.code==='KeyK'){s=restoreCheckpoint(s);previous.clear();scale=1;stick=null;}
});
addEventListener('keyup',e=>keys.delete(e.code));
await new Promise((resolve,reject)=>{
 world=createWorld(document.querySelector('.scenery'),resolve,reject,s.airportId,p=>window.progress=p,
  {aircraft:s.aircraft,shadowResolution:512});
});
function checkStep(){
 if(s.result)throw Error(s.result.title);
 steps++;
 const current=[];
 for(const m of movements()){
  const p=runwayPose(m,s.time),q=previous.get(m.id);
  if(q&&s.time-q.time<.02&&Math.hypot(p.x-q.x,p.z-q.z,p.height-q.height)>p.speed*.011+.05)throw Error('Jump '+m.id);
  if(Math.hypot(p.x-s.x,p.z-s.z,p.height-s.y)<80)throw Error('Player conflict');
  if(current.some(r=>Math.hypot(p.x-r.x,p.z-r.z,p.height-r.height)<48))throw Error('Traffic conflict');
  previous.set(m.id,{...p,time:s.time});
  current.push(p);
 }
}
function snapshot(){
 return {time:s.time,x:s.x,z:s.z,yaw:s.yaw,yawRate:s.yawRate,speed:s.airData.groundSpeed,
  target:s.ground?.stage==='taxi'?groundTarget(s):null,stage:s.ground?.stage,scale,steps,ap:s.autoPilot,
  goAround:s.goAround,gear:s.gear,flaps:s.flaps,entry:s.ground?.entryCleared,phase:s.airline.phase,
  scheduled:movements().map(({id='baseline',strip,kind,start,cleared})=>({id,strip,kind,start,cleared}))};
}
window.runwayReview={
 snapshot,
 advance(seconds){
  advanceAtRate(s,flightInput(keys,{},stick),seconds,scale,{onStep:checkStep});
  return snapshot();
 },
 async draw(){
  const start=performance.now(),motion=sampleCabinMotion(s);
  flushSync(()=>panel.render([h(CockpitFrame,{state:s,key:1}),h(Instruments,{state:s,key:2}),
   h(FCU,{state:s,physical:true,key:3}),h(AircraftControls,{state:s,key:4})]));
  await document.querySelector('.cockpit-frame').decode();
  rig.style.transform='translate('+motion.x*100+'cqw,'+motion.y*100+'cqw) rotate('+motion.roll+'rad) scale(var(--cockpit-overscan))';
  world.update(s,motion,{view,dt:.1});
  applyCockpitLighting(document.querySelector('.cockpit-trim'),world.cockpitLight());
  const {operations,triangles}=world.stats();
  if(!world.aircraftReady()||triangles<10000||!operations)throw Error('Incomplete airport');
  const poses=operations.runways??(operations.runway?[{id:'baseline',kind:s.traffic.runway.kind,...operations.runway}]:[]);
  return {...snapshot(),poses,triangles,ms:performance.now()-start};
 }
};
