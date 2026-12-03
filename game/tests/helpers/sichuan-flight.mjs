import{surfaceHeight}from'../../src/terrain/heightfield.js';
import{speedLimitedDescent}from'../../src/sim/flight-envelope.js';
import{workMask}from'./sichuan-mask.mjs';
// Numerical force-integration fixture; not native browser flight evidence.
import{createFlight,advanceFlight,stepFlaps,toggleGear}from'../../src/flight.js';import{sichuanMask,sichuanCrew,sichuanCommunicate,sichuanChecks}from'../../src/history/sichuan/runtime.js';import{msl}from'../../src/history/sichuan/geometry.js';import{trimAlpha}from'../../src/sim/aerodynamics.js';import{availableThrust}from'../../src/sim/engines.js';import{KT,clamp,G}from'../../src/sim/constants.js';
export function flySichuan(options={}){const s=createFlight(null,{levelId:'history-sichuan8633',sichuan:options});let prev='',mark=-1;for(let i=0;i<250000&&!s.result;i++){
 options.onStep?.(s);const q=s.sichuan;if(!options.noMask&&q.cracked&&!q.maskFitted){if(!q.maskTask)sichuanMask(s);else workMask(s,{stabilize:true});}if(q.broken&&!q.transponder)sichuanCommunicate(s);if(q.routeIndex>=2&&!q.checks)sichuanChecks(s);
 if(q.stage==='approach'){const k=s.speed*KT;if(s.flaps<3&&k<[350,230,210,190][s.flaps+1])stepFlaps(s);if(!s.gear&&k<240)toggleGear(s);s.spoilersArmed=true;}
 let input={};if(s.airborne){let pitch=options.escapePitch&&q.broken&&q.routeIndex<2?options.escapePitch(s):s.guidance.pitch;const h=s.y-2.8;if(q.stage==='approach'&&h<22){const sink=clamp(-.5-(h-1)*.08,-2.8,-.5);pitch=trimAlpha(s)+Math.atan2(sink,Math.max(30,s.airData.horizontal))+(sink-s.verticalSpeed)*.018;}input={stick:{pitch:clamp((pitch-s.pitch)*5-s.pitchRate*2,-.8,.8),roll:clamp(((q.stage==='approach'?s.guidance.roll:s.guidance.roll*1.5)-s.roll)*3-s.rollRate,-1,1)}};const target=(q.stage==='approach'?s.vapp:s.selectedSpeed)/KT/Math.sqrt(s.airData.density/1.225),force=s.airData.drag+s.weight*1000*G*Math.sin(s.airData.gamma)+s.weight*1000*clamp((target-s.airData.tas)*.15,-1,1),lever=q.stage==='approach'&&h<7?0:clamp(force/availableThrust(s),0,.9);input.throttle=Math.abs(lever-s.throttle)>.002?Math.sign(lever-s.throttle):0;}
 if(s.landed){s.throttle=0;input.brake=true;}
 advanceFlight(s,input,.02);
}
return s;
}

// Low-altitude numerical pilot; only control inputs are produced. It observes
// the same terrain used by rendering/contact and never writes aircraft motion.
export function lowEscapePitch(s){let floor=0;const heading=s.yaw;for(let d=0;d<=Math.max(1800,s.airData.groundSpeed*12);d+=150)for(const side of[-80,0,80])floor=Math.max(floor,surfaceHeight(s.x+Math.sin(heading)*d+Math.cos(heading)*side,s.z-Math.cos(heading)*d+Math.sin(heading)*side,s));const target=floor+160,vs=speedLimitedDescent(s,clamp((target-s.y)*.16,-45,10));return clamp(trimAlpha(s)+Math.atan2(vs-s.airData.wind.y,Math.max(30,s.airData.horizontal))+(vs-s.verticalSpeed)*.01,-.22,.24);}
