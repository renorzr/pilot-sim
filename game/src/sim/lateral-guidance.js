import {aircraftDefinition} from '../aircraft/registry.js';
import {G,RAD,clamp,wrap} from './constants.js';
export function lateralPerformance(s){
 const c=aircraftDefinition(s).controls,integrity=1-(s.flightEnvelope?.damage.structure??0)*.55,authority=clamp(((s.speed||80)-c.authorityMinSpeed)/c.authoritySpeedRange,0,1),effectiveness=clamp(s.systems?.rollEffectiveness??1,0,1);
 return{bank:Math.min(24*RAD,c.rollMax*.75)*integrity*effectiveness,rollRate:Math.max(.005,c.rollCommandRate*authority*integrity*effectiveness),rollLag:c.rollTimeConstant+1/c.apRollGain};
}
export function lateralGuidance(s,path){
 const a=s.airData,performance=lateralPerformance(s),track=path.track,crosswind=a.wind.x*Math.cos(track)+a.wind.z*Math.sin(track),ratio=crosswind/Math.max(a.horizontal,20),windFeasible=Math.abs(ratio)<1;
 const heading=path.headingMode?track:track-Math.asin(clamp(ratio,-.95,.95));let error=wrap(heading-s.yaw);
 if(path.turn&&!path.turnEstablished){if(path.turn==='left'&&error>0)error-=2*Math.PI;if(path.turn==='right'&&error<0)error+=2*Math.PI;}
 const feedforward=path.headingMode?0:Math.atan((path.curvature||0)*Math.max(a.groundSpeed,20)**2/G);
 const roll=clamp(error*2+feedforward,-performance.bank,performance.bank);
 return{roll,heading,track,headingError:error,windFeasible,performance};
}
