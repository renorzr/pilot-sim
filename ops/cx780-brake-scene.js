// Isolated browser QA, following runway-contact-scene. One pointer sample
// drives 30 production physics ticks, irrespective of software GPU throughput.
import * as THREE from '../game/node_modules/three/build/three.module.js';
import {advanceFlight,restoreCheckpoint,setDetent,stepFlaps,toggleAutoThrust,toggleGear,toggleReverse} from '../game/src/flight.js';
import {flightInput} from '../game/src/sim/input.js';
import {selectEngineMaster} from '../game/src/history/cx780/propulsion.js';
import {newCx780} from '../game/tests/helpers/cx780-pilot.mjs';
import {FlightRecording} from '../game/src/replay/flight-recording.js';
import {loadAircraftVisual} from '../game/src/aircraft/visual.js';
import {placeAircraft} from '../game/src/views/aircraft-pose.js';

let flight=newCx780(),shown;
const recording=new FlightRecording(),keys=new Set();
const renderer=new THREE.WebGLRenderer();
renderer.setSize(400,225);
document.body.append(renderer.domElement);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,400/225,.1,5000);
scene.background=new THREE.Color(0xbcd7df);
scene.add(new THREE.HemisphereLight(0xffffff,0x8899aa,3));
const visual=await loadAircraftVisual({THREE,renderer,appearance:flight.aircraft});
scene.add(visual.group);
const seek=document.querySelector('input');
function draw(s,replay=false){
 shown=s;
 placeAircraft(visual.group,s);
 visual.update(s,.3);
 visual.updateBrakes(s,.3,replay);
 camera.position.copy(visual.group.localToWorld(new THREE.Vector3(10,-2.6,4.8)));
 camera.lookAt(visual.group.localToWorld(new THREE.Vector3(5.34,-3.5,2)));
 renderer.render(scene,camera);
}
const actions={
 KeyU:()=>toggleAutoThrust(flight),KeyB:()=>{flight.spoilersArmed=!flight.spoilersArmed;},
 KeyF:()=>stepFlaps(flight),KeyG:()=>toggleGear(flight),KeyZ:()=>setDetent(flight,'IDLE'),
 KeyV:()=>toggleReverse(flight),KeyM:()=>selectEngineMaster(flight,0),KeyN:()=>selectEngineMaster(flight,1),
 KeyK:()=>{flight=restoreCheckpoint(flight);draw(flight);},
};
addEventListener('keydown',e=>{keys.add(e.code);actions[e.code]?.()});
addEventListener('keyup',e=>keys.delete(e.code));
document.querySelector('button').onpointerdown=e=>{
 if(flight.result)return;
 const r=e.currentTarget.getBoundingClientRect();
 const input=flightInput(keys,{},{
  roll:2*(e.clientX-r.left)/r.width-1,pitch:2*(e.clientY-r.top)/r.height-1,
 });
 for(let i=0;i<30&&!flight.result;i++){
  advanceFlight(flight,input,.01);
  if(flight.landed)recording.observe(flight,input);
 }
 draw(flight);
};
seek.oninput=()=>{
 const seg=recording.segments[0];
 draw(recording.sample(seg.id,seg.start+(seg.end-seg.start)*seek.value/1000),true);
};
draw(flight);
window.readBrakes=()=>{
 const {time,x,y,z,pitch,roll,yaw,rollRate,pitchRate,velocity,airData,gearPosition,aircraft,landed,result,cx780,mission}=shown;
 const particles=visual.group.children.find(o=>o.isInstancedMesh);
 const fire=[];
 for(let i=0;i<particles.count;i++)if(particles.geometry.attributes.puff.getZ(i)<0)fire.push(i);
 return {time,x,y,z,pitch,roll,yaw,rollRate,pitchRate,velocity,airData,gearPosition,aircraft,landed,result,
  practice:mission?.practice,temps:cx780.wheels.map(w=>w.temperature),flames:fire.length,particles:particles.count};
};
