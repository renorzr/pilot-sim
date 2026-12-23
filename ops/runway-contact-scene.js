// Browser-only, explicit pre-flight QA fixture. Not imported by the application.
import * as THREE from '../game/node_modules/three/build/three.module.js';
import {runwayFixture} from '../game/tests/helpers/runway-fixture.mjs';
import {advanceSimulation,stepFlaps,setDetent,toggleGear,beginGoAround,adjustStick} from '../game/src/flight.js';
import {flightInput} from '../game/src/sim/input.js';
import {loadAircraftVisual} from '../game/src/aircraft/visual.js';
import {placeAircraft,placeCockpitCamera} from '../game/src/views/aircraft-pose.js';
import {FlightCameraRig} from '../game/src/views/camera-rig.js';
import {createViewState} from '../game/src/views/view-state.js';
import {contactTelemetry} from '../game/src/sim/runway-contact.js';
import {runwayStrips} from '../game/src/terrain/runway-surface.js';
import {aircraftDefinition} from '../game/src/aircraft/registry.js';
const params=new URLSearchParams(location.search),model=params.get('model')||'a320',airportId=params.get('airport')||'changi',mode=params.get('mode')||'takeoff',taxi=mode==='taxi',s=runwayFixture({model,airportId,mode:taxi?'takeoff':mode}),keys=new Set();
const scene=new THREE.Scene();scene.background=new THREE.Color('#aecbdc');scene.add(new THREE.HemisphereLight(0xffffff,0x666655,3));const sun=new THREE.DirectionalLight(0xffffff,3);sun.position.set(-30,100,-50);scene.add(sun);
const renderer=new THREE.WebGLRenderer({antialias:false});renderer.setSize(1000,600);renderer.setPixelRatio(taxi?.8:.35);document.querySelector('#scene').append(renderer.domElement);
const runwayMeshes=[];
const camera=new THREE.PerspectiveCamera(40,1000/600,.05,30000),cockpit=new THREE.PerspectiveCamera(),d=aircraftDefinition(s),ground=new THREE.Mesh(new THREE.PlaneGeometry(18000,22000),new THREE.MeshStandardMaterial({color:'#79836e'}));ground.rotation.x=-Math.PI/2;ground.position.set(0,-.1,-3500);scene.add(ground);
for(const r of runwayStrips(s)){const p=new THREE.Mesh(new THREE.PlaneGeometry(r.width,r.length),new THREE.MeshStandardMaterial({color:'#505658',polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));p.rotation.set(-Math.PI/2,-Math.atan2(r.b.x-r.a.x,-(r.b.z-r.a.z)),0,'YXZ');p.position.set((r.a.x+r.b.x)/2,r.height,(r.a.z+r.b.z)/2);scene.add(p);runwayMeshes.push(p);}
const visual=await loadAircraftVisual({THREE,renderer,appearance:s.aircraft,textureSize:2048});scene.add(visual.group);let pointerStick=null;document.querySelector('#stick').onpointerdown=e=>{e.currentTarget.setPointerCapture(e.pointerId);const r=e.currentTarget.getBoundingClientRect();pointerStick={pitch:Math.max(-1,Math.min(1,(e.clientY-r.top)/r.height*2-1)),roll:0};};document.querySelector('#stick').onpointermove=e=>{if(!pointerStick)return;const r=e.currentTarget.getBoundingClientRect();pointerStick={pitch:Math.max(-1,Math.min(1,(e.clientY-r.top)/r.height*2-1)),roll:0};};document.querySelector('#stick').onpointerup=()=>pointerStick=null;let playing=false,previous=performance.now(),frames=0,milestones={},logs=[],lastLogged=-1,liftoff=null,nose=false,minGap=0,maxModelError=0,lastAirborne=s.airborne,maxSurfaceError=0,maxDy=0,lastTick={y:s.y,vy:s.velocity.y,airborne:s.airborne,pitch:s.pitch};
const contactSpec=d.geometry.runwayContact;
const snapshot=()=>({ready:true,playing,pointerStick,stickPitch:s.stickPitch,controls:s.controls,model,airportId,mode,time:s.time,y:s.y,pitch:s.pitch,pitchRate:s.pitchRate,roll:s.roll,speed:s.speed,verticalSpeed:s.verticalSpeed,velocity:s.velocity,airborne:s.airborne,landed:s.landed,noseWheelDown:s.noseWheelDown,touchdown:s.touchdown,guidance:s.guidance,throttle:s.throttle,goAround:s.goAround,touchAndGo:s.touchAndGo,result:s.result,runwayContact:s.runwayContact,frames,nose,liftoff,minGap,maxModelError,maxSurfaceError,maxDy,cameraY:cockpit.position.y,telemetry:contactSpec?contactTelemetry(s):null});
const exterior=taxi?new FlightCameraRig(camera):null;
const exteriorView=createViewState('exterior');
Object.assign(exteriorView,{azimuth:1.35,elevation:-.05,distance:45});
const taxiJoints=taxi?['L','R'].flatMap(side=>{
 const carrier='MainWheels_'+side;
 return [carrier,carrier+'-spin-0',carrier+'-spin-1'].map(name=>visual.group.getObjectByName(name));
}):[];
const taxiSnapshot=()=>({
 assetVersion:visual.appearance.assetVersion,yaw:s.yaw,groundSpeed:s.airData.groundSpeed,
 x:s.x,z:s.z,brake:s.brake,noseAngle:visual.group.getObjectByName('NoseSteering').rotation.y,
 mainAngles:taxiJoints.map(node=>node.rotation.x),camera:exterior.stats()
});
if(taxi){
 const sideButton=document.querySelector('#side');
 sideButton.hidden=false;
 sideButton.onclick=()=>{exteriorView.azimuth*=-1;exteriorView.resetSerial++;};
}
window.__runwayQA={snapshot:taxi?()=>({...snapshot(),taxi:taxiSnapshot()}):snapshot,logs:()=>logs,milestones:()=>milestones};
document.querySelector('#start').onclick=()=>{playing=true;previous=performance.now();};
addEventListener('keydown',e=>{e.preventDefault();if(!playing||s.result)return;const actions={KeyF:()=>stepFlaps(s),KeyT:()=>s.mode==='landing'?beginGoAround(s):setDetent(s,'TOGA'),KeyZ:()=>setDetent(s,'IDLE'),KeyG:()=>toggleGear(s)};if(actions[e.code]){if(!e.repeat)actions[e.code]();return;}if(!e.repeat){const n={ArrowDown:.08,ArrowUp:-.08}[e.code];if(n)adjustStick(s,n,0);}keys.add(e.code);});addEventListener('keyup',e=>keys.delete(e.code));
function frame(now){const elapsed=Math.min(.5,(now-previous)/1000);previous=now;const before={y:s.y,vy:s.velocity.y,pitch:s.pitch};if(playing&&!s.result)advanceSimulation(s,flightInput(keys,{},pointerStick),elapsed,{onStep:state=>{if(!lastTick.airborne&&state.airborne&&!liftoff)liftoff={time:state.time,yBefore:lastTick.y,yAfter:state.y,vyBefore:lastTick.vy,vyAfter:state.velocity.y,pitchBefore:lastTick.pitch,pitchAfter:state.pitch};maxDy=Math.max(maxDy,Math.abs(state.y-lastTick.y));lastTick={y:state.y,vy:state.velocity.y,airborne:state.airborne,pitch:state.pitch};}});
 visual.update(s,elapsed);placeAircraft(visual.group,s);placeCockpitCamera(cockpit,s);visual.group.updateMatrixWorld(true);
 if(playing&&contactSpec&&s.time-lastLogged>=.05){
  const t=contactTelemetry(s);minGap=Math.min(minGap,...t.wheels.filter(w=>w.gap!==null).map(w=>w.gap));nose||=!s.noseWheelDown&&s.runwayContact?.supported;
  lastAirborne=s.airborne;
  scene.updateMatrixWorld(true);for(const w of t.wheels){if(w.gap===null||!w.surface||w.surface==='ground')continue;const hit=new THREE.Raycaster(new THREE.Vector3(w.position.x,100,w.position.z),new THREE.Vector3(0,-1,0)).intersectObjects(runwayMeshes)[0];if(!hit)throw Error('Rendered runway missing below physical tyre '+w.id);maxSurfaceError=Math.max(maxSurfaceError,Math.abs(hit.point.y-(w.position.y-w.gap)));}
  // Contact is the rotating tyre envelope. A folded door or strut
  // inside the bay can be below the wheel when retracted.
  let modelError=0;const vertex=new THREE.Vector3();for(const g of contactSpec.groups){let min=Infinity;visual.group.getObjectByName(g.wheelNode??g.node).traverse(o=>{if(!o.geometry)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){vertex.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);min=Math.min(min,vertex.y);}});const physical=Math.min(...t.wheels.filter(w=>w.group===g.id).map(w=>w.position.y));if(Math.abs(s.roll)<.02)modelError=Math.max(modelError,Math.abs(min-physical));}maxModelError=Math.max(maxModelError,modelError);
  logs.push({time:s.time,y:s.y,vy:s.velocity.y,pitch:s.pitch,pitchRate:s.pitchRate,airborne:s.airborne,landed:s.landed,wheels:t.wheels,body:t.body,correction:s.runwayContact?.correction||0,supportN:s.runwayContact?.supportN||0,modelError,maxSurfaceError,cameraY:cockpit.position.y,events:s.runwayContact?.events});lastLogged=s.time;
 }
 // A close side view follows the actual body origin; no hull-height compensation.
 if(exterior)exterior.update(s,exteriorView,elapsed);
 else{camera.position.set(s.x+Math.cos(s.yaw)*d.authoring.dimensionsM.length*.95,s.y+1.5,s.z+Math.sin(s.yaw)*d.authoring.dimensionsM.length*.95+5);camera.lookAt(s.x,s.y,s.z);}
 renderer.render(scene,camera);frames++;
 for(const [name,active]of Object.entries({rotation:s.runwayContact?.supported&&!s.noseWheelDown,liftoff:!!liftoff,touchdown:!!s.touchdown,strike:!!s.runwayContact?.events.length})){if(playing&&active&&!milestones[name])milestones[name]=renderer.domElement.toDataURL('image/png');}
 document.querySelector('#status').textContent=JSON.stringify({model,airportId,time:s.time.toFixed(1),kt:(s.speed*1.94384).toFixed(1),pitch:(s.pitch*180/Math.PI).toFixed(1),airborne:s.airborne,landed:s.landed,minGap:minGap.toFixed(4),modelError:maxModelError.toFixed(4),feedback:s.warning,result:s.result?.title},null,2);requestAnimationFrame(frame);
}requestAnimationFrame(frame);
