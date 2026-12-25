// Standalone browser review, like runway-contact-scene. Start only from
// a recorded touchdown. The driver has keyboard/pointer inputs and a clock,
// no API for assigning flight, traffic, clearance or assessment state.
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {Instruments} from '../src/Instruments.jsx';
import {advanceSimulation,setLever,cycleAutoBrake} from '../src/flight.js';
import {flightInput} from '../src/sim/input.js';
import {createWorld} from '../src/world.js';
import {createViewState,orbitView,zoomView} from '../src/views/view-state.js';
import {cockpitFrameAsset} from '../src/views/fcu-layout.js';
import {guideOnDuty,guiding,GUIDE_MAX_SPEED} from '../src/traffic/follow-me.js';
import {groundPilot} from '../tests/ground-pilot.mjs';
import '../src/styles.css';

const stage=document.createElement('main'),host=document.createElement('div'),rig=document.createElement('div');
stage.className='stage';
host.className='scenery';
rig.className='cockpit-rig';
document.body.append(stage);
stage.append(host,rig);
const instruments=createRoot(rig);
const keys=new Set();
let stick=null;
addEventListener('keydown',e=>{
 if(s&&e.code==='KeyM'&&!e.repeat)cycleAutoBrake(s);
 keys.add(e.code);
});
addEventListener('keyup',e=>keys.delete(e.code));
const seed=await (await fetch('./touchdown.json')).json();
if(!seed.landed||seed.ground||seed.result||!seed.touchdown?.checklistConfirmed)throw Error('Expected prepared landing');
let s,world,view,previous,seen,frames;
addEventListener('pointermove',e=>{
 if(!s?.ground)return;
 stick={pitch:0,roll:2*e.clientX/innerWidth-1};
 setLever(s,.18*(1-e.clientY/innerHeight));
});
await new Promise((ready,reject)=>{
 world=createWorld(host,ready,reject,seed.airportId,p=>window.progress=p,{aircraft:seed.aircraft,shadowResolution:512});
});
const frame=()=>new Promise(requestAnimationFrame);
function checkStep(){
 const t=s.traffic,car=t?.guide??t?.parkedGuides?.[0];
 if(s.result&&!s.result.success)throw Error(s.result.title);
 if(!car&&seen&&!['parking','parked'].includes(s.ground?.stage))throw Error('Lost guide');
 if(!car)return;
 if((t.parkedGuides?.length??0)+Number(!!t.guide)!==1||car.id!=='player/follow')throw Error('Duplicate guide');
 if(!seen&&s.ground.runwayVacated)throw Error('Late pickup');
 if(previous&&Math.hypot(car.x-previous.x,car.z-previous.z)>.01*GUIDE_MAX_SPEED+1e-7)throw Error('Guide jump');
 if(!s.ground.runwayVacated&&guiding(s))throw Error('Premature lead');
 seen=true;
 previous={x:car.x,z:car.z};
}
function snapshot(){
 const g=s.ground,t=s.traffic,v=t?.guide??t?.parkedGuides?.[0];
 const copy={...s,systems:{...s.systems}},input=groundPilot(copy)??{brake:true};
 return {time:s.time,elapsed:s.time-seed.time,x:s.x,z:s.z,yaw:s.yaw,speed:s.airData.groundSpeed,
  stage:g?.stage??s.phase,exit:g?.exit,exitAhead:g&&s.z-g.points[1].z,vacated:g?.runwayVacated,
  stand:g?.stand,remaining:g&&Math.hypot(s.x-g.stop.x,s.z-g.stop.z),
  guide:v&&{id:v.id,x:v.x,z:v.z,yaw:v.yaw,speed:v.speed,state:v.state,coverage:v.coverage,
   active:guideOnDuty(s),guiding:guiding(s),reserved:!!v.reservation},
  control:{brake:!!input.brake,lever:copy.throttle,roll:input.stick?.roll??0}};
}
function draw(){
 if(view.mode==='cockpit')flushSync(()=>instruments.render(<>
  <img className="cockpit-frame" src={cockpitFrameAsset(s)}/><Instruments state={{...s}}/>
 </>));
 world.update(s,undefined,{view,dt:.1});
 const {triangles,operations}=world.stats();
 if(!world.aircraftReady()||triangles<10000||!operations)throw Error('Incomplete scene');
 return {triangles,playerVehicles:operations.playerVehicles,frame:frames++};
}
window.escortReview={
 async start(mode){
  s=structuredClone(seed);previous=null;seen=false;frames=0;stick=null;keys.clear();
  view=createViewState(mode);
  orbitView(view,105,52);
  zoomView(view,150);
  stage.className='stage view-'+mode;
  rig.hidden=mode!=='cockpit';
  await frame();await frame();
  draw();await world.settled();
  if(!rig.hidden)await rig.querySelector('img').decode();
  await frame();
  return snapshot();
 },
 advance(){
  advanceSimulation(s,flightInput(keys,{},stick),.2,{onStep:checkStep});
  return snapshot();
 },
 draw,
};
