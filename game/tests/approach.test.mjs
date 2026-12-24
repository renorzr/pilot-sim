import {flightInput} from '../src/sim/input.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotInput} from './pilot.mjs';
import {observeIls} from '../src/sim/ils.js';
import {createFlight,advanceFlight,toggleAP,toggleApproach,stepFlaps,toggleGear,radioAltitude,KT,NM,RAD,setDetent,confirmChecklist,toggleReverse,beginGoAround,clamp,targetSpeed,restoreCheckpoint,setLever,setMotion} from '../src/flight.js';
import {monitorApproach} from '../src/missions/approach-monitor.js';
function advance(s,seconds,input=()=>({})){for(let i=0;i<seconds*40&&!s.result;i++)advanceFlight(s,input(s),.025);return s;}
function configure(s){const nm=s.z/NM;if(nm<8&&s.flaps<2)stepFlaps(s,1);if(nm<6&&!s.gear)toggleGear(s);if(nm<5&&s.flaps<3)stepFlaps(s,1);if(nm<4&&s.flaps<s.landingConfig)stepFlaps(s,1);if(nm<4){s.spoilersArmed=true;s.autoBrake='MED';if(s.gearPosition>.98&&Math.abs(s.flapPosition-s.landingConfig)<.05&&!s.landingChecklistConfirmed)confirmChecklist(s);}}
function followFD(s){return{stick:{pitch:clamp((s.guidance.pitch-s.pitch)*10-s.pitchRate*3,-.7,.7),roll:clamp((s.guidance.roll-s.roll)*8-s.rollRate*3,-.5,.5)}};}
function landingProfile(s){if(!s.apprArmed)toggleApproach(s);toggleAP(s);for(let i=0;i<16000&&!s.result;i++){configure(s);if(radioAltitude(s)<20&&!s.landed&&s.throttle>.025)setDetent(s,'IDLE');if(s.landed&&!s.reverse&&s.speed*KT>72)toggleReverse(s);if(s.reverse&&s.speed*KT<70)toggleReverse(s);advanceFlight(s,!s.autoPilot&&!s.landed?followFD(s):{},.025);}return s;}
function goaroundProfile(s){if(!s.autoPilot)toggleAP(s);beginGoAround(s);if(s.flaps>1)stepFlaps(s,-1);for(let i=0;i<8000&&!s.result;i++){if(s.verticalSpeed>1&&s.gear)toggleGear(s);if(s.flaps>1&&Math.abs(s.flapPosition-s.flaps)<.05&&s.speed*KT>150)stepFlaps(s,-1);if(radioAltitude(s)>s.goAroundStartAltitude+300)setDetent(s,'CL');advanceFlight(s,{},.025);}return s;}

test('full approach covers ILS, configuration, stable gates, manual flare and stop',()=>{const s=landingProfile(createFlight('landing',{scenario:'full'}));assert.equal(s.result?.title,'平安落地');assert(s.result.score>=85);assert(s.time>200&&s.time<350);assert.equal(s.gates.length,2);assert(s.gates.every(g=>g.passed&&!g.preset));assert(s.landingChecklistConfirmed);assert(s.touchdown.z<0&&s.touchdown.z>-1000);assert(s.touchdown.descent<2&&s.touchdown.offset<2);assert(s.spokenHeights.includes(30)&&s.spokenHeights.includes(20));assert(s.spoilersDeployed&&s.airData.groundSpeed<.6);});
test('short approach remains a rewarding complete landing exercise',()=>{const s=landingProfile(createFlight('landing',{scenario:'short'}));assert.equal(s.result?.success,true);assert(s.result.score>=85&&s.time<100);});
test('CONF 3 has its own target speed and valid landing configuration',()=>{const s=landingProfile(createFlight('landing',{scenario:'full',landingConfig:3}));assert.equal(s.vapp,150);assert.equal(s.flaps,3);assert.equal(s.result?.success,true);assert(s.gates.every(g=>g.passed));});
test('flap and gear commands enforce limits and take time to move',()=>{const s=createFlight('landing',{scenario:'full'});setMotion(s,{speed:220/KT});assert.equal(stepFlaps(s,1),false);assert.equal(s.flaps,1);setMotion(s,{speed:195/KT});assert(stepFlaps(s,1));assert.equal(s.flapPosition,1);advance(s,1);assert(s.flapPosition>1&&s.flapPosition<2);setMotion(s,{speed:260/KT});assert.equal(toggleGear(s),false);setMotion(s,{speed:190/KT});assert(toggleGear(s));advance(s,1);assert(s.gearPosition>0&&s.gearPosition<.98);advance(s,8);assert.equal(s.gearPosition,1);});
test('FULL does not wrap to clean and needs a separate retraction command',()=>{const s=createFlight('landing');assert.equal(s.flaps,4);assert.equal(stepFlaps(s,1),false);assert.equal(s.flaps,4);assert(stepFlaps(s,-1));assert.equal(s.flaps,3);});
test('autothrust changes actual thrust without moving the CL lever',()=>{const s=createFlight('landing',{scenario:'full'});s.speedMode='selected';s.selectedSpeed=220;const initial=s.thrust;advance(s,3);assert.equal(s.throttle,.78);assert(s.thrust>initial&&s.autoThrustActive);const powered=s.thrust;setDetent(s,'IDLE');advanceFlight(s,{},.025);assert(s.thrust>0&&s.thrust<powered);assert.equal(s.autoThrustActive,false);});
test('managed speed follows configuration; selected speed remains selected',()=>{const s=createFlight('landing',{scenario:'full'});assert.equal(targetSpeed(s),180);s.flaps=2;assert.equal(targetSpeed(s),160);s.flaps=4;assert.equal(targetSpeed(s),145);s.speedMode='selected';s.selectedSpeed=175;s.flaps=1;assert.equal(targetSpeed(s),175);});
test('FD gives commands without automatically flying the aircraft',()=>{const s=createFlight('landing',{scenario:'full'});s.selectedHeading-=10;toggleApproach(s);advance(s,1);assert(s.guidance.roll<0);assert.equal(s.autoPilot,false);assert.equal(s.roll,0);});
test('ILS needs APPR; manual input disconnects AP',()=>{const s=createFlight('landing',{scenario:'full'});toggleAP(s);advance(s,3);assert.equal(s.locCaptured,false);toggleApproach(s);assert(!s.locCaptured&&!s.gsCaptured);advance(s,12);assert(s.locCaptured&&s.gsCaptured&&s.autoPilot);advance(s,.5,()=>({stick:{pitch:.5,roll:0}}));assert.equal(s.autoPilot,false);});
test('checklist requires actual final configuration and ground system arming',()=>{const s=createFlight('landing',{scenario:'full'});assert.equal(confirmChecklist(s),false);s.gear=true;s.gearPosition=1;s.flaps=4;s.flapPosition=4;s.spoilersArmed=true;s.autoBrake='MED';assert(confirmChecklist(s));assert(s.landingChecklistConfirmed);});
test('unstable gates record missing conditions and allow a go-around decision',()=>{const s=createFlight('landing',{scenario:'full'});s.y=2.8+1001/3.28084;s.z=(s.y-2.8-15.24)/Math.tan(3*RAD);s.previousRA=1001;setMotion(s,{verticalSpeed:-5});s.pitch-=.055;advance(s,1);assert.equal(s.gates[0]?.height,1000);assert.equal(s.gates[0]?.passed,false);assert(s.gates[0].issues.includes('起落架三绿灯'));assert.equal(s.result,null);s.y=2.8+501/3.28084;s.z=(s.y-2.8-15.24)/Math.tan(3*RAD);s.previousRA=501;advance(s,1);assert.equal(s.gates[1]?.height,500);assert(s.warning.includes('不稳定'));assert.equal(s.result,null);});
test('TOGA begins a procedure and cancels approach modes without instant success',()=>{const s=createFlight('landing');toggleAP(s);assert(beginGoAround(s));assert(s.goAround);assert.equal(s.throttle,1);assert.equal(s.locCaptured,false);assert.equal(s.gsCaptured,false);assert.equal(s.result,null);advance(s,3);assert.equal(s.result,null);assert(s.gearPosition>.9);});
test('go-around needs climb and cleanup and rewards a safe unstable-approach decision',()=>{const s=createFlight('landing');s.gates=[{height:500,passed:false,issues:['速度']}];goaroundProfile(s);assert.equal(s.result?.title,'复飞成功');assert.equal(s.result?.score,100);assert(s.gearPosition<.02&&s.flapPosition<=1.05);assert(radioAltitude(s)>=s.selectedAltitude-30);});
test('spoilers and autobrake require IDLE; reverse requires touchdown',()=>{const s=createFlight('landing');toggleReverse(s);assert.equal(s.reverse,false);s.landed=true;s.airborne=false;s.y=2.8;s.z=-500;setMotion(s,{speed:60,verticalSpeed:0});s.spoilersArmed=true;s.autoBrake='MED';advanceFlight(s,{},.025);assert.equal(s.spoilersDeployed,false);assert.equal(s.autoBrakeActive,false);setDetent(s,'IDLE');advanceFlight(s,{},.025);assert(s.spoilersDeployed&&s.autoBrakeActive);toggleReverse(s);assert(s.reverse);});
test('phase retry restores a finite snapshot with neutral controls',()=>{const s=createFlight('landing',{scenario:'full'});const original=s.x;advance(s,2,()=>({steer:1}));const restored=restoreCheckpoint(s);assert.equal(restored.x,original);assert.equal(restored.time,0);assert.equal(restored.stickRoll,0);assert.equal(restored.checkpoint.checkpoint,undefined);assert.equal(restored.result,null);});
test('glideslope requires a sustained low-side crossing and drops sustained tracking errors',()=>{
 const s=createFlight('landing',{scenario:'full'});toggleApproach(s);
 s.x=0;s.locDeviation=0;s.airData.groundTrack=0;s.airData.groundSpeed=90;
 const events=[],observe=(seconds)=>{for(let i=0;i<seconds*20;i++)observeIls(s,.05,(_,text)=>events.push(text));};
 s.glideDeviation=.22;observe(2);assert(s.locCaptured&&!s.gsCaptured);
 s.glideDeviation=-.5;observe(1);assert(s.gsCaptureEligible);
 s.glideDeviation=-.06;s.verticalSpeed=-8;observe(1);assert(!s.gsCaptured);
 s.verticalSpeed=0;observe(.4);assert(!s.gsCaptured);observe(.5);assert(s.gsCaptured);
 s.glideDeviation=1.5;observe(1);assert(s.gsCaptured);observe(2.1);assert(!s.gsCaptured&&s.locCaptured);
 s.systems.ils.localizer=false;observe(.05);assert(!s.locCaptured);
 assert(events.some(text=>text.includes('G/S 跟踪丢失')));
});
test('LOC uses ground track, forward progress, speed and turning authority',()=>{
 const attempt=(changes,airData={})=>{
  const s=createFlight('landing',{scenario:'full'});toggleApproach(s);
  Object.assign(s,{x:0,locDeviation:0,yaw:0,...changes});
  Object.assign(s.airData,{groundTrack:0,groundSpeed:100,...airData});
  for(let i=0;i<50;i++)observeIls(s,.05,()=>{});
  return s.locCaptured;
 };
 assert(attempt({}));
 assert(!attempt({}, {groundTrack:29*RAD}));
 assert(!attempt({}, {groundTrack:Math.PI}));
 assert(!attempt({speed:257/KT}));
 assert(!attempt({x:1700,locDeviation:1.2}));
 assert(!attempt({systems:{...createFlight().systems,rollEffectiveness:.03}}));
});
test('late training intercept rejects capture and TOGA returns to two new stable gates',()=>{
 const s=createFlight(null,{levelId:'ils-approach',arrivalStart:'late'});toggleApproach(s);toggleAP(s);
 advance(s,5);assert(!s.locCaptured&&!s.gsCaptured);assert(s.ilsCapture.reason);
 const start=radioAltitude(s);assert(beginGoAround(s,'Late intercept'));assert(!s.locCaptured&&!s.gsCaptured);
 const retry=restoreCheckpoint(s);assert.equal(retry.arrival.start,'late');assert.equal(retry.approachAttempts[0].reason,'Late intercept');
 let climbed=false;
 for(let i=0;i<34000&&!s.result&&s.gates.length<2;i++){
  advanceFlight(s,pilotInput(s),.025);if(s.goAround&&radioAltitude(s)>start+250)climbed=true;
 }
 assert(climbed);assert(!s.result);assert(s.route?.recovery&&s.route.inFinal);
 assert(s.locCaptured&&s.gsCaptured);assert.equal(s.gates.length,2);assert(s.gates.every(g=>g.passed));
 assert(s.approachAttempts[0].lastDeviation);
});
test('high-and-fast training start can stabilize with early speed, altitude and configuration changes',()=>{
 const s=createFlight(null,{levelId:'ils-approach',arrivalStart:'high'});
 assert(s.speed*KT>250&&!s.apprArmed&&!s.gear&&s.flaps===0);
 advanceFlight(s,pilotInput(s),.025);
 assert.match(s.ilsCapture.reason,/速度过高/);
 const corrected=createFlight(null,{levelId:'ils-approach',arrivalStart:'high'});
 corrected.selectedAltitude-=1500;
 corrected.selectedSpeed=185;corrected.speedMode='selected';
 for(let i=0;i<15000&&!corrected.result&&corrected.gates.length<2;i++){
  if(corrected.flaps<2)stepFlaps(corrected,1);
  if(!corrected.gear&&corrected.speed*KT<240)toggleGear(corrected);
  if(corrected.flaps>=2)corrected.speedMode='managed';
  advanceFlight(corrected,pilotInput(corrected),.025);
 }
 assert.equal(corrected.gates.length,2);assert(corrected.gates.every(g=>g.passed));
});
test('moving below CL keeps autothrust active with reduced authority',()=>{const s=createFlight('landing');s.throttle=.6;advance(s,1);assert(s.autoThrustActive);assert.equal(s.thrustMode,'SPEED LMT');assert(s.thrust<.6);});
test('autothrust protects the selectable-speed floor in the landing preset',()=>{const s=createFlight('landing',{scenario:'full'});s.flaps=4;s.flapPosition=4;s.gear=true;s.gearPosition=1;setMotion(s,{speed:145/KT});s.pitch=.04;s.speedMode='selected';s.selectedSpeed=125;advance(s,40);assert(!s.landed);assert(s.speed*KT>=139);assert(s.speed*KT<142);});

test('advancing the common thrust lever stows reverse',()=>{const s=createFlight('landing');s.landed=true;s.airborne=false;setDetent(s,'IDLE');toggleReverse(s);assert(s.reverse);setLever(s,.4);assert.equal(s.reverse,false);assert.equal(s.throttle,.4);});

test('final approach measures each excursion separately and clears it after two seconds in tolerance',()=>{
 const s=createFlight('landing',{scenario:'full'}),events=[];
 const emit=(_flight,text)=>events.push(text);
 const tick=(samples,deviations)=>{
  for(let i=0;i<samples;i++)monitorApproach(s,.01,deviations,emit);
 };
 tick(190,{lateral:true,glide:true,speed:false});
 assert.deepEqual(s.approachMonitor.issues,[]);
 tick(10,{lateral:false,glide:true,speed:false});
 assert.deepEqual(s.approachMonitor.issues,['下滑路径超差']);
 tick(199,{lateral:false,glide:false,speed:true});
 assert.deepEqual(s.approachMonitor.issues,['下滑路径超差']);
 tick(1,{lateral:false,glide:false,speed:true});
 assert.deepEqual(s.approachMonitor.issues,['指示空速超差']);
 tick(200,{lateral:false,glide:false,speed:false});
 assert.deepEqual(s.approachMonitor.issues,[]);
 assert.equal(events.at(-1),'进近偏差已恢复');
});

test('a gate records a sustained excursion that has only just returned within limits and TOGA ends the cycle',()=>{
 const s=createFlight('landing',{scenario:'full'});
 s.y=2.8+1000.05/3.28084;s.z=(s.y-2.8-15.24)/Math.tan(3*RAD);s.x=0;s.previousRA=1000.05;
 s.apprArmed=s.locCaptured=s.gsCaptured=true;
 s.gear=true;s.gearPosition=1;s.flaps=s.flapPosition=4;
 setMotion(s,{speed:s.vapp/KT,verticalSpeed:-4,yaw:0});
 for(let i=0;i<200;i++)monitorApproach(s,.01,{lateral:true},()=>{});
 advanceFlight(s,{},.025);
 assert(Math.abs(s.locDeviation)<.4);
 assert.deepEqual(s.gates[0]?.deviations,['横向航迹超差']);
 assert.equal(s.gates[0].passed,false);
 assert.match(s.warning,/横向航迹超差/);
 assert.deepEqual(restoreCheckpoint(s).approachMonitor,s.approachMonitor);
 assert(beginGoAround(s));
 assert.equal(s.approachMonitor,undefined);
 assert.equal(restoreCheckpoint(s).approachMonitor,undefined);
});

test('holding and pressing W again on approach creates one TOGA checkpoint and one radio exchange',()=>{
 const s=createFlight(null,{levelId:'short-landing'});
 const up=flightInput(new Set(['KeyW']));
 for(let i=0;i<200&&!s.goAround;i++)advanceFlight(s,up,.01);
 assert(s.goAround);
 const checkpoint=s.checkpoint;
 assert.equal(checkpoint.checkpointLabel,'复飞起点');
 const exchange=()=>[...s.radio.history,s.radio.active,...s.radio.pending].filter(line=>line?.event==='goaround').map(line=>line.clip);
 const clips=exchange();
 assert(clips.length>0);
 for(const input of [up,flightInput(new Set(['KeyS'])),up]){
  for(let i=0;i<50;i++)advanceFlight(s,input,.01);
  assert(s.checkpoint===checkpoint);
  assert.equal(s.approachAttempts.length,1);
  assert.deepEqual(exchange(),clips);
 }
 assert.equal(s.throttle,1);
 assert.equal(restoreCheckpoint(s).time,checkpoint.time);
});
