// Numerical force-integration fixture. This is not browser/manual flight evidence.
import {createFlight,advanceFlight,stepFlaps,toggleGear}from'../../src/flight.js';
import{chooseQf32,qf32Question,qf32AlternateGear,qf32Disembark,qf32SetEngine}from'../../src/history/qf32/runtime.js';
import{qf32Navigation,QF32_RUNWAY}from'../../src/history/qf32/geometry.js';
import{qf32Performance}from'../../src/history/qf32/performance.js';
import{availableThrust}from'../../src/sim/engines.js';
import{trimAlpha}from'../../src/sim/aerodynamics.js';
import{KT,RAD,clamp}from'../../src/sim/constants.js';
export function flyQf32({seed=0,damageMode='historical'}={}){const s=createFlight(null,{levelId:'history-qf32',qf32:{damageMode,seed}});
const strategy={stabilize:'level',engine:'engine2',assess:'inspect',check:'crew-check',plan:'calculate',ground:'shutdown',exit:'protect'};
for(let i=0;i<220000&&!s.result;i++){
 const q=s.qf32,n=qf32Navigation(s),p=qf32Performance(s),question=qf32Question(s);if(question)chooseQf32(s,strategy[question.id]);if(q.stage==='disembark-ready')qf32Disembark(s);
 if(q.stage==='approach'){
  if(n.along< -10000&&s.speed*KT<235&&s.flaps<3)stepFlaps(s);
  if(n.along< -8000&&s.speed*KT<230&&!s.gear){if(q.damage.normalGear)toggleGear(s);else qf32AlternateGear(s);}s.spoilersArmed=true;
 }
 let input={};if(!s.autoPilot&&s.airborne){
  let pitch=s.guidance.pitch;
  if(n.height<22&&q.stage==='approach'){const sink=clamp(-.5-(n.height-1)*.08,-2.8,-.5);pitch=trimAlpha(s)+Math.atan2(sink,Math.max(30,s.airData.horizontal))+(sink-s.verticalSpeed)*.018;}
  input={stick:{pitch:clamp((pitch-s.pitch)*5-s.pitchRate*2,-.8,.8),roll:clamp((s.guidance.roll-s.roll)*2.5-s.rollRate,-.8,.8)}};
  const target=p.targetSpeedKt/KT,force=s.airData.drag+s.weight*1000*9.80665*Math.sin(s.airData.gamma)+s.weight*1000*clamp((target-s.speed)*.2,-.8,.8),lever=n.height<7?0:clamp(force/Math.max(1,availableThrust(s)),0,.9);
  input.throttle=Math.abs(lever-s.throttle)>.002?Math.sign(lever-s.throttle):0;
 }
 if(s.landed){s.throttle=0;s.reverse=true;input.brake=true;}
 advanceFlight(s,input,.01);

}
return s;}
