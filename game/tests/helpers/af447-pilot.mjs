// Deterministic feedback pilots for unit verification. They issue ordinary stick
// and throttle inputs; they never assign physical state or assessment evidence.
import {KT,RAD,clamp} from '../../src/sim/constants.js';
import {trimAlpha} from '../../src/sim/aerodynamics.js';
import {availableThrust} from '../../src/sim/engines.js';
import {recoveryBounds} from '../../src/history/af447/assessment.js';
export function recoveryPilot(s,strategy='alpha'){
 const a=s.airData,alpha=a.alpha/RAD,kt=a.ias*KT,b=recoveryBounds(s);
 let target;
 if(alpha>8||kt<225){
  // Strategy A tracks incidence. B unloads to a fixed modest descent attitude,
  // deepening it only if the flight path continues to steepen.
  target=strategy==='alpha'?clamp(a.gamma+5*RAD,-1,.17):Math.min(-4*RAD,a.gamma+6*RAD);
 }else target=clamp(trimAlpha(s)+Math.atan2(-a.wind.y,a.horizontal)-s.verticalSpeed*.009,-.35,.17);
 const pitch=clamp((target-s.pitch)*4-s.pitchRate*2,-.85,.85);
 const targetKt=Math.min(250,b.maxKt-7);
 const thrust=clamp((a.drag+s.weight*1000*9.80665*Math.sin(a.gamma)+s.weight*1000*clamp((targetKt-kt)/KT*.07,-.8,.8))/availableThrust(s),.02,1);
 return{stick:{pitch,roll:clamp(-s.roll*3-s.rollRate*2,-.7,.7)},throttle:Math.abs(thrust-s.throttle)>.01?Math.sign(thrust-s.throttle):0};
}
