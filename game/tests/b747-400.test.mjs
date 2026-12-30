import test from 'node:test';
import {createHash} from 'node:crypto';
import {soundTargets} from '../src/audio/soundscape.js';
import {holdRadioForPlayback,clipUrl,setRadioLanguage,radioClipDuration} from '../src/comms/radio.js';
import {radioLineText} from '../src/i18n/index.js';
import {ci605Clip} from '../src/history/ci605/media.js';
import {startCi605Roll} from '../src/history/ci605/rollout.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {aircraftResources,aircraftIdentity} from '../src/aircraft/catalog.js';
import {createAircraftVisual} from '../src/aircraft/visual.js';
import {autoBrakeIndication,leverPosition,linkLevers} from '../src/aircraft/b747-controls.js';
import {placeCockpitCamera} from '../src/views/aircraft-pose.js';
import {cockpitLayoutFor} from '../src/views/fcu-layout.js';
import {audibleAlert} from '../src/audio/alerts.js';
import {setWeather} from '../src/sim/weather.js';
import {setEngineLever,setLever,toggleAutoThrust,toggleAP,beginGoAround} from '../src/flight.js';
import {gearAxle} from '../src/sim/runway-contact.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {prepareKaiTakScene} from '../src/history/kai-tak/index.js';
import {initializeArrival} from '../src/missions/arrival.js';
import {setMotion} from '../src/sim/aerodynamics.js';
import {getInstruction,advanceFlight,createFlight,radioAltitude,restoreCheckpoint,saveCheckpoint,setDetent,
 setEngineStatus,stepFlaps,toggleGear,toggleReverse,cycleAutoBrake,KT} from '../src/flight.js';

const model='b747-400',d=aircraftDefinition(model);
// Test the rollout on a straight final, without a selectable mission or story.
function flight(){
 const s=createFlight('landing',{aircraft:{model},operationsSeed:5,weight:265,landingConfig:4,
  weather:{runwayFriction:.29,rain:.58,overcast:.72,visibility:9500}});
 initializeArrival(s,{mode:'landing',finalDistance:3350});
 setMotion(s);
 s.ci605={timeline:[]};
 return s;
}
const close=(a,b,e=1e-5)=>assert(Math.abs(a-b)<e,a+' != '+b);

test('B-165 pins the 1993 paint, model and independent four-engine panel on restart, seek and retry',async()=>{
 const frame=await prepareKaiTakScene(null,path=>readFile(new URL('../../public/'+path,import.meta.url)));
 const start=()=>createFlight(null,{...frame,aircraft:{model:'a320'},operationsSeed:5});
 const s=start(),rec=new FlightRecording();
 assert.ok(s.ci605.story&&s.kaiTak);
 rec.observe(s);
 for(const f of [s,start(),restoreCheckpoint(s),rec.sample(0,0)]){
  assert.equal(aircraftIdentity(f.aircraft),'b747-400:1:1:winglets:china-airlines-b165-1993:1:b747-400-uv1');
  assert.equal(f.weight,265);
  assert.equal(f.engines.length,4);
  assert.equal(f.weather.runwayFriction,.29);
 }
 assert.match(cockpitLayoutFor(s).frameAsset,/b747-400-frame[.]svg/);
 for(let i=1;i<4;i++){
  assert(d.cockpit.engineGaugeCenters[i]>d.cockpit.engineGaugeCenters[i-1]);
  assert(d.engines[i].yawArmM<d.engines[i-1].yawArmM);
 }
 assert(d.engines.every(e=>e.reverseAvailable&&e.type==='PW4056'));
 assert(d.airframe.yawInertia>aircraftDefinition('a320').airframe.yawInertia);
 assert(d.controls.rollCommandRate<aircraftDefinition('a320').controls.rollCommandRate);
 for(const size of [2048,4096]){
  const {paint}=aircraftResources(s.aircraft,size);
  assert(paint.url.includes('china-airlines-b165-1993/v1/paint-'+size));
 }
});

test('747 actual GLB: 18 axle centres agree through steering, compression and retraction, swept controls and four independent fans',async()=>{
 const bytes=await readFile(new URL('../../public/'+aircraftResources({model}).asset.path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
 const node=n=>scene.getObjectByName(n);
 const bounds=new THREE.Box3().setFromObject(scene,true).getSize(new THREE.Vector3());
 close(bounds.x,64.44);close(bounds.z,70.67);close(bounds.y,19.41);
 const eye=d.geometry.cockpitEye,pane=new THREE.Box3().setFromObject(node('Windshield_L'),true);
 assert(eye.z>pane.max.z&&eye.x>pane.min.x&&eye.x<pane.max.x&&eye.y>pane.min.y&&eye.y<pane.max.y);
 const camera=new THREE.PerspectiveCamera();
 placeCockpitCamera(camera,{aircraft:{model},x:0,y:5.65,z:0,pitch:0,roll:0,yaw:0});
 close(camera.position.y,8.74);close(camera.position.z,eye.z);close(camera.position.x,eye.x);
 const s=flight(),v=createAircraftVisual({THREE,scene,appearance:s.aircraft});
 try{
  assert.equal(d.visual.rig.wheels.length,18);
  for(const [gear,steer] of [[1,.6],[.48,0],[0,0]]){
   s.gearPosition=gear;s.controls.noseSteering=steer;s.runwayContact={compression:{}};
   let index=0;
   for(const g of d.geometry.runwayContact.groups)s.runwayContact.compression[g.id]=gear===1?.08:0;
   v.update(s,0);
   for(const g of d.geometry.runwayContact.groups){
    assert.equal(node(g.node).visible,gear>0);
    for(const a of g.axles){
     const expected=gearAxle(s,g,a,s.runwayContact.compression[g.id]);
     const center=node('Wheel_'+index++).getWorldPosition(new THREE.Vector3());
     for(const k of ['x','y','z'])close(center[k],expected[k]);
     close(a.y-g.radius,-5.65);
    }
   }
   assert.equal(index,18);
  }
  // The aircraft travels along -Z. At the bottom of each tyre, rotation
  // about -X must oppose that translation, including the nose pair.
  s.gearPosition=1;
  s.wheelRotation=Object.fromEntries(d.visual.rig.wheels.map((w,i)=>[w.contact,.01*(i+1)]));
  v.update(s,0);
  for(let i=0;i<18;i++)close(node('Wheel_'+i).rotation.x,-.01*(i+1));
  s.stickRoll=.7;s.stickPitch=.5;s.controls.rudderApplied=.4;s.spoilersDeployed=true;
  s.engines.forEach((e,i)=>{e.n1=24+i*10;e.reversePosition=i/3;});
  s.time=.1;v.update(s,.1);
  for(const side of ['L','R']){
   close(node('Elevator_'+side).rotation.x,-.175);
   close(node('Aileron_'+side).rotation.x,(side==='L'?1:-1)*.196);
   for(let i=0;i<5;i++)close(node('Spoiler_'+side+'_'+i).rotation.x,-.95);
   for(let i=0;i<2;i++)close(node('Flap_'+side+'_'+i).rotation.x,d.flaps.angles[4]);
   assert(node('Slat_'+side).rotation.x<0);
  }
  close(node('Rudder').rotation.y,.152);
  for(let i=0;i<4;i++){
   const n=String(i+1);
   close(node('Fan_'+n).rotation.z,(24+i*10)*.085);
   close(node('Reverse_'+n).position.z,.55+.58*i/3);
   close(node('Engine_'+n).position.x,-d.engines[i].yawArmM);
  }
 }finally{v.dispose();}
});

test('TOGA builds gradually, retracts gear on command and preserves asymmetric thrust after one failure',()=>{
 const s=flight(),initial=s.engines[0].spool;
 toggleReverse(s);assert.equal(s.reverse,false);
 setDetent(s,'TOGA');assert(s.goAround);
 advanceFlight(s,{pitch:1},.02);
 assert(s.engines.every(e=>e.command===1&&e.spool>initial&&e.spool<initial+.01));
 for(let i=0;i<820;i++){
  if(s.verticalSpeed>0&&s.gear)toggleGear(s);
  if(s.gearPosition<.8&&s.flaps>2)stepFlaps(s,-1);
  advanceFlight(s,{pitch:s.pitch<.155?1:0},.02);
 }
 assert(s.verticalSpeed>1&&s.gearPosition===0&&s.flapPosition===2);
 assert(!s.reverse&&!s.autoBrakeActive&&!s.spoilersDeployed);
 assert(s.engines.every(e=>e.spool>.97&&e.thrustN>200000));
 setEngineStatus(s,0,'failed');advanceFlight(s,{},.05);
 assert.equal(s.engines[0].thrustN,0);assert(s.engines[0].n1<s.engines[3].n1);
 assert(s.propulsion.asymmetricMoment<0);
});

function approach(dt=.02,s=flight()){
 let flare;
 for(let i=0;i<60/dt&&!s.landed&&!s.result;i++){
  if(radioAltitude(s)<31&&!flare){setDetent(s,'IDLE');flare=s.time;}
  advanceFlight(s,{pitch:flare&&s.time-flare<.94?1:0},dt);
 }
 assert(s.landed&&s.touchdown.manual&&s.touchdown.descent<3);
 if(s.ci605)assert(s.gates.some(g=>g.height===500&&g.passed&&!g.preset));
 return s;
}

test('matched touchdown: wet vs dry grip, main loads, manual takeover, reverse stow, replay and taxi',()=>{
 const entry=approach();
 function rollout(mu,manual,reverse,taxi=false){
  const s=structuredClone(entry),rec=new FlightRecording();
  s.weather.runwayFriction=mu;
  if(manual)cycleAutoBrake(s);
  if(reverse)toggleReverse(s);
  let sample,turned=false,taxiAt,previous=Infinity;
  for(let i=0;i<3500&&!s.result;i++){
   // Without reverse the pilot must now restore idle and reselect MED.
   if(!reverse&&s.autoBrakeDisarmed){
    setDetent(s,'IDLE');cycleAutoBrake(s);cycleAutoBrake(s);
   }
   const gs=s.airData.groundSpeed;
   if(s.reverse&&gs*KT<=70)toggleReverse(s);
   if(taxi&&!taxiAt&&gs*KT<16)taxiAt=s.time;
   const elapsed=s.time-taxiAt;
   advanceFlight(s,{brake:manual||elapsed<.2||elapsed>3,steer:elapsed<.8?.5:0},.02);
   if(!taxiAt&&i>100){
    assert(s.airData.groundSpeed<=previous+.001,'forward surge after reverse');
    const injected=s.ci605.roll.injectedAt===s.time;
    if(injected)assert(!reverse&&s.autoBrakeDisarmed&&!s.spoilersDeployed);
    assert.equal(s.autoBrakeActive,!manual&&!injected);
   }
   previous=s.airData.groundSpeed;
   if(taxiAt){
    assert.equal(s.autoBrake,'OFF');
    turned||=s.controls.noseSteering>0&&s.yawRate>0&&!s.brake;
   }
   if(i===150){
    sample={speedKt:gs*KT,decel:(entry.airData.groundSpeed-gs)/3};
    assert(s.spoilersDeployed&&s.wheelBrakeN>0);
    assert(s.engines.every(e=>reverse?e.thrustN<0&&e.reversePosition===1:e.thrustN>=0));
    for(const g of d.geometry.runwayContact.groups){
     const keys=g.axles.map((_,i)=>g.id+'-'+i);
     assert(keys.some(k=>s.runwayContact.loads[k]>0));
     assert.equal(keys.some(k=>s.wheelBrakeForces[k]>0),g.kind==='main');
     assert(keys.every(k=>s.wheelRotation[k]>0));
    }
    saveCheckpoint(s,'rollout');rec.observe(s);
    for(const f of [restoreCheckpoint(s),rec.sample(0,s.time)]){
     assert.equal(f.autoBrakeActive,s.autoBrakeActive);
     close(f.wheelRotation['MainGear_L-0'],s.wheelRotation['MainGear_L-0'],.001);
     f.engines.forEach((e,j)=>{close(e.reversePosition,s.engines[j].reversePosition);close(e.thrustN,s.engines[j].thrustN,.02);});
    }
   }
  }
  assert(s.result?.success&&s.airData.groundSpeed<.6&&s.z>=-2600);
  if(taxi)assert(turned);
  const distance=entry.z-s.z;
  console.log({mu,manual,reverse,taxi,...sample,distance,seconds:s.time-entry.time});
  return distance;
 }
 const dry=rollout(1,false,true),wet=rollout(.29,false,true);
 assert(wet>dry+100);
 assert(rollout(1,true,true)<dry);
 assert(rollout(.29,false,false)>wet);
 rollout(.29,false,true,true);
});

test('B-165 touch and go unloads the reversers before forward spool, cancels drag devices and lifts off',()=>{
 const s=approach();
 toggleReverse(s);
 for(let i=0;i<125;i++)advanceFlight(s,{},.02);
 assert(s.engines.every(e=>e.thrustN<0)&&s.autoBrakeActive&&s.spoilersDeployed);
 setDetent(s,'TOGA');
 for(let i=0;i<20;i++)advanceFlight(s,{},.02);
 assert(s.goAround&&!s.reverse&&!s.autoBrakeActive&&!s.spoilersDeployed&&!s.wheelBrakeN);
 assert(s.engines.every(e=>e.reversePosition>0&&e.reversePosition<1&&e.thrustN===0));
 for(let i=0;i<1800&&!s.result&&!s.airborne;i++){
  if(s.flaps>2)stepFlaps(s,-1);
  advanceFlight(s,{pitch:s.speed*KT>154&&s.pitch<.145?1:0},.02);
 }
 assert(s.airborne&&!s.result&&s.verticalSpeed>0);
 assert(s.engines.every(e=>e.reversePosition===0&&e.thrustN>0));
 assert.equal(s.runwayContact.events.length,0);
});

test('747 MCP, yoke and linked lever handover preserve live A/T demand and independent engine lag',()=>{
 const s=flight(),handles=()=>s.engines.map(e=>leverPosition(s,e));
 toggleAP(s);assert(s.autoPilot);
 advanceFlight(s,{stick:{pitch:0,roll:.6}},.04);
 assert(!s.autoPilot&&s.autoThrustActive);
 assert(handles().every(v=>v===s.engines[0].command&&v!==s.throttle));
 const before=handles()[0];
 toggleAutoThrust(s);close(s.throttle,before);
 setEngineLever(s,1,.35);
 assert(handles().every(v=>v===.35));
 toggleAutoThrust(s);advanceFlight(s,{},.02);
 assert(s.autoThrustActive);
 s.splitThrust=true;
 setEngineLever(s,2,.64);
 const n=s.engines[2].n1;
 advanceFlight(s,{},.05);
 assert(s.engines[2].n1>n&&s.engines[2].spool<.64);
 assert.equal(s.engines[2].command,.64);
 assert(handles().every((v,i)=>v===(i===2?.64:s.engines[0].command)));
 const rec=new FlightRecording();rec.observe(s);
 const demand=handles()[0];
 advanceFlight(s,{throttle:1},.02);
 close(s.throttle,demand+.0044);
 assert(!s.autoThrust&&!s.splitThrust&&s.engines.every(e=>e.lever===null));
 advanceFlight(s,{},.05);rec.observe(s);
 close(rec.sample(0,0).engines[2].lever,.64);
 assert.equal(rec.sample(0,s.time).engines[2].lever,null);
 for(const takeover of [toggleAutoThrust,linkLevers,f=>setLever(f,.4),f=>setDetent(f,'IDLE'),beginGoAround]){
  s.splitThrust=true;setEngineLever(s,0,.15);takeover(s);
  assert(!s.splitThrust&&s.engines.every(e=>e.lever===null));
 }
 assert(s.goAround&&handles().every(v=>v===1));
});

test('747 physical windshear enters once, repeats while active and clears the aural source and display together',()=>{
 const s=flight(),field={x:0,z:s.z,radiusX:2000,radiusZ:1500,base:0,top:520,wind:{x:1,y:-5,z:-20}};
 assert.equal(audibleAlert(s),null);
 setWeather(s,{disturbances:[field]});advanceFlight(s,{},.02);
 const cue=audibleAlert(s);
 assert.equal(cue.item.label,'WINDSHEAR');assert.equal(cue.item.sound,'master');
 advanceFlight(s,{},.04);
 assert.equal(audibleAlert(s).key,cue.key);
 assert.equal(audibleAlert({...s,time:cue.item.started+cue.item.repeat+.01}).key,cue.item.id+':1');
 setWeather(s,{disturbances:[]});advanceFlight(s,{},.02);
 assert(!s.alerts.items.some(v=>v.label==='WINDSHEAR'));assert.equal(audibleAlert(s),null);
 setWeather(s,{shear:{base:s.y-.5,depth:40,delta:{x:0,y:-5,z:-20}}});
 advanceFlight(s,{},.02);assert.equal(audibleAlert(s).item.key,'windshear');
 for(let i=0;i<5;i++)advanceFlight(s,{},.04);
 assert.equal(audibleAlert(s),null);
});

test('747 braking distinguishes deliberate OFF, arm, active and latched manual release, including replay',()=>{
 const s=flight();
 assert.equal(autoBrakeIndication(s),'ARM');
 cycleAutoBrake(s);assert.equal(autoBrakeIndication(s),'OFF');
 const r=approach();
 r.splitThrust=true;setEngineLever(r,1,.2);toggleReverse(r);
 assert(!r.reverse);
 setDetent(r,'IDLE');toggleReverse(r);
 for(let i=0;i<120;i++)advanceFlight(r,{},.02);
 assert.equal(autoBrakeIndication(r),'ACTIVE');
 const speed=r.airData.groundSpeed,rec=new FlightRecording();rec.observe(r);
 advanceFlight(r,{brake:true},.05);advanceFlight(r,{brake:true},.05);
 assert(r.wheelBrakeN>0&&r.airData.groundSpeed<speed);
 assert(!r.autoBrakeActive&&r.autoBrake==='OFF');
 advanceFlight(r,{},.05);rec.observe(r);
 assert.equal(autoBrakeIndication(r),'DISARM');
 assert.equal(autoBrakeIndication(rec.sample(0,r.time)),'DISARM');
 cycleAutoBrake(r);assert.equal(autoBrakeIndication(r),'ARM');
});

let touchdown;
function matchedRoll(){
 touchdown??=approach(.01);
 return structuredClone(touchdown);
}
function advanceTo(s,seconds,input={}){
 while(s.time-s.touchdown.time<seconds-1e-7&&!s.result)advanceFlight(s,input,.01);
}
const points=(s,action)=>s.ci605.timeline.filter(e=>e.action===action);

test('CI605 matched rolls: early, late, unattended and established reverse, including backward seeks',()=>{
 const results={};
 for(const [branch,takeover] of [['late',8],['early',4],['unattended',Infinity],['reverse',Infinity]]){
  const s=matchedRoll(),rec=new FlightRecording(),start=s.touchdown.time;
  rec.observe(s);
  if(branch==='reverse')toggleReverse(s);
  let manual=false,prior,force;
  for(let tick=0;tick<6500&&!s.result;tick++){
   const elapsed=s.time-start;
   if(!manual&&elapsed>=takeover-1e-7){setDetent(s,'IDLE');manual=true;}
   if(s.reverse&&s.airData.groundSpeed*KT<=70)toggleReverse(s);
   const line=s.radio.active;
   if(line?.ci605Roll&&!line.audioSource&&s.time-line.started>.15){
    holdRadioForPlayback(s,{clip:line.clip,started:line.started,elapsed:.01},.01,s.time*1000);
   }
   const load=manual&&!force?s.runwayContact.wheels.reduce((n,w)=>n+(w.kind==='main'?w.normalN:0),0):0;
   const input={brake:manual};
   advanceFlight(s,input,.01);
   rec.observe(s,input);
   if(tick===298)prior={hint:getInstruction(s),sequence:s.calloutSequence};
   if(tick===299&&branch!=='reverse'){
    assert.equal(getInstruction(s),prior.hint);assert.equal(s.calloutSequence,prior.sequence);
    assert(!s.reverse&&!s.splitThrust&&!s.spoilersDeployed&&!s.autoBrakeActive&&!s.wheelBrakeN);
    assert.equal(autoBrakeIndication(s),'DISARM');
    assert(s.engines[0].command>d.thrust.idleThreshold&&s.engines[0].command<.2);
    assert(s.engines.slice(1).every(e=>e.lever===null&&e.command===0));
   }
   if(manual&&!force){
    force=s.wheelBrakeN;
    console.log(branch,'first pedal force',force,'main wheel load',load);
    close(force,Math.min(.62*s.weather.runwayFriction*load,d.operations.brakingMps2.manual*s.weight*1000));
    assert(force>0&&s.spoilersDeployed&&!s.autoBrakeActive);
   }
  }
  const log=s.ci605.timeline,end=log.at(-1);
  assert(s.result&&end.action==='roll-end');
  assert(log.every((e,i)=>e.roll===1&&e.seconds>=0&&e.speedKt>=0&&(!i||e.distanceM>=log[i-1].distanceM)));
  close(end.distanceM,s.touchdown.z-s.z);
  results[branch]=end.distanceM;
  console.log(branch,log.map(e=>[e.action,e.clip??e.reason??e.active,e.seconds.toFixed(2),e.distanceM.toFixed(1),e.speedKt.toFixed(1)]));
  const calls=points(s,'call-start'),played=points(s,'audio-start');
  assert.equal(calls.length,branch==='unattended'?3:branch==='late'?1:0);
  assert.equal(played.length,calls.length);
  const events=rec.timeline.filter(e=>e.type==='ci605');
  assert.equal(events.length,log.length);
  if(branch==='reverse'){
   assert.equal(points(s,'skipped')[0].reason,'reverse-effective');
   assert.equal(points(s,'lever-advance').length,0);
   const f=rec.sample(0,start+3.2);
   assert(f.engines.every(e=>e.reversePosition===1&&e.thrustN<0&&e.lever===null));
   assert(f.autoBrakeActive&&f.spoilersDeployed&&s.result.success);
   continue;
  }
  assert.equal(points(s,'lever-advance').length,1);
  const advance=points(s,'lever-advance')[0];
  close(advance.seconds,3,.01);
  assert(points(s,'spoilers')[0].active&&points(s,'autobrake')[0].active);
  assert(points(s,'autobrake')[0].time<advance.time);
  const after=rec.sample(0,advance.time+.6),before=rec.sample(0,advance.time-.001);
  assert(before.autoBrakeActive&&before.spoilersDeployed&&before.engines[0].lever===null);
  assert(!after.spoilersDeployed&&after.wheelBrakeN===0&&autoBrakeIndication(after)==='DISARM');
  close(after.engines[0].lever,advance.lever);
  assert(after.engines[0].n1>before.engines[0].n1);
  assert(soundTargets(after).engines[0].frequency>soundTargets(after).engines[1].frequency);
  assert.equal(points(before,'lever-advance').length,0);
  for(const [i,c] of calls.entries()){
   assert.equal(c.clip,'ci605-'+['disarm','reverse','decel'][i]);
   if(!i)close(c.seconds-advance.seconds,4,.02);
   assert(!rec.sample(0,c.time+.05).radio.active);
   assert.equal(rec.sample(0,played[i].time+.1).radio.active?.clip,c.clip);
  }
  if(manual){
   assert(s.result.success&&force>0);
   const handled=rec.sample(0,start+takeover+.3);
   assert(handled.engines[0].lever===null&&handled.wheelBrakeN>0&&!handled.radio.active?.ci605Roll);
   assert.equal(autoBrakeIndication(handled),'DISARM');
   assert(points(s,'call-cancel').length>=3-calls.length);
  }else{
   assert(s.engines[0].lever===advance.lever&&!s.autoBrakeActive&&!s.spoilersDeployed);
   assert(!s.result.success&&s.z< -2600);
  }
 }
 assert(results.unattended>results.late&&results.late>results.early&&results.early>results.reverse);
});

test('CI605 same-step pedal, sleeve travel, split controls, bounce and actual departure',()=>{
 const entry=matchedRoll();
 advanceTo(entry,2.99);
 for(const reason of ['manual-brake','reverse-travel','spoilers']){
  const s=structuredClone(entry);
  if(reason==='reverse-travel')toggleReverse(s);
  if(reason==='spoilers')s.spoilersArmed=false;
  advanceFlight(s,{brake:reason==='manual-brake'},.01);
  assert.equal(points(s,'skipped')[0]?.reason,reason);
  if(s.brake)assert(s.wheelBrakeN>0&&s.autoBrakeDisarmed);
  if(s.reverse)assert(s.engines.every(e=>e.reversePosition>0&&e.reversePosition<1));
  advanceTo(s,4);
  assert.equal(points(s,'lever-advance').length,0);
 }
 const s=structuredClone(entry);
 s.splitThrust=true;setEngineLever(s,2,.01);
 advanceFlight(s,{},.01);assert(s.engines[0].lever>0&&s.engines[2].lever===.01);
 setEngineLever(s,0,0);advanceFlight(s,{},.01);
 assert(s.spoilersDeployed&&s.autoBrakeDisarmed&&!s.autoBrakeActive);
 startCi605Roll(s);advanceTo(s,6.2);
 assert.equal(points(s,'lever-advance').length,1);
 setDetent(s,'TOGA');
 assert.equal(s.ci605.roll.ended,'go-around');
 for(let i=0;i<1800&&!s.result&&!s.touchAndGo.liftOffAt;i++){
  if(s.flaps>2)stepFlaps(s,-1);
  advanceFlight(s,{pitch:s.speed*KT>154&&s.pitch<.145?1:0},.02);
 }
 assert(s.airborne&&s.touchAndGo.liftOffAt&&s.touchdown===null);
 // Reuse the physical approach fixture as the next final, retaining the log.
 const next=flight();next.ci605=structuredClone(s.ci605);
 approach(.01,next);advanceTo(next,3.1);
 assert.equal(points(next,'lever-advance')[1]?.roll,2);
 assert.equal(flight().ci605.timeline.length,0);
 const other=approach(.02,createFlight('landing',{aircraft:{model},operationsSeed:5}));
 advanceTo(other,4);
 assert(!other.ci605&&other.spoilersDeployed&&other.autoBrakeActive);
});

test('CI605 stale pending and decoding calls, reverse corrections, language and recorded clips',async()=>{
 const entry=matchedRoll();
 advanceTo(entry,6.95);
 for(const blocked of [true,false]){
  const s=structuredClone(entry);
  if(blocked)s.radio.readyAt=s.time+2;
  advanceTo(s,7.1);
  const line=blocked?s.radio.pending.at(-1):s.radio.active;
  assert.equal(line.clip,'ci605-disarm');
  if(!blocked){
   setRadioLanguage(s,'en');
   holdRadioForPlayback(s,{...line,elapsed:0,loading:true},.01,0);
  }
  setDetent(s,'IDLE');advanceFlight(s,{brake:true},.01);
  assert(!s.radio.active&&!s.radio.pending.some(l=>l.ci605Roll));
  holdRadioForPlayback(s,{...line,elapsed:.1},.01,10);
  advanceTo(s,14,{brake:true});
  assert.equal(points(s,'audio-start').length,0);
  assert.equal(points(s,'call-start').length,blocked?0:1);
 }
 setDetent(entry,'IDLE');toggleReverse(entry);advanceTo(entry,14);
 assert(entry.engines.every(e=>e.thrustN<0));
 assert(!points(entry,'call-start').some(c=>c.clip==='ci605-reverse'));
 for(const language of ['zh','en'])for(const key of ['disarm','reverse','decel']){
  const clip='ci605-'+key,asset=ci605Clip(clip,language);
  assert.equal(asset.actor,language==='zh'?'g':'andrew');
  assert.equal(radioLineText({clip},language),asset.text);
  assert.equal(clipUrl(clip,language),'/'+asset.path);
  close(radioClipDuration(clip,language),asset.duration+.2);
  const bytes=await readFile(new URL('../../public/'+asset.path,import.meta.url));
  assert.equal(bytes.length,asset.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);
 }
});

test('CI605 keeps the first intercom call across catch-up and records a one-tick correction',()=>{
 const s=matchedRoll(),rec=new FlightRecording();
 advanceTo(s,6.99);
 rec.observe(s);
 holdRadioForPlayback(s,null,2,0);
 for(let i=0;i<200;i++){advanceFlight(s,{},.01);rec.observe(s);}
 const line=s.radio.active;
 assert.equal(line?.clip,'ci605-disarm');
 const onset=s.time;
 holdRadioForPlayback(s,{...line,elapsed:.01},.01,2000);
 setDetent(s,'IDLE');advanceFlight(s,{brake:true},.01);rec.observe(s);
 assert(!s.radio.active);
 assert(!rec.sample(0,onset-.01).radio.active);
 assert.equal(rec.sample(0,onset).radio.active?.clip,line.clip);
 assert(!rec.sample(0,s.time).radio.active);
});
