// Feedback from player-visible instruments only. No IAS/Mach, AoA, forces,
// aerodynamic truth, assessment state or ground-speed conversion is accepted.
import {RAD,clamp} from '../../src/sim/constants.js';
export const visibleObservation=s=>({time:s.time,pitch:s.pitch,roll:s.roll,pitchRate:s.pitchRate,rollRate:s.rollRate,verticalSpeed:s.verticalSpeed,throttle:s.throttle,mode:s.af447.mode});
export function createVisibleRecoveryPilot({sinkTrigger=-140,gain=.6}={}){
 let target,stage,previous,acceleration=0,initialThrust;
 return s=>{
  if(!previous){stage=s.mode==='guided'?1:0;target=stage?s.pitch:-55*RAD;initialThrust=s.throttle*.8;previous=s;}
  const dt=clamp(s.time-previous.time,0,2);
  if(dt>0)acceleration+=((s.verticalSpeed-previous.verticalSpeed)/dt-acceleration)*(1-Math.exp(-dt/.5));
  if(!stage&&s.pitch< -40*RAD&&s.verticalSpeed<sinkTrigger){stage=1;target=s.pitch;}
  if(stage)target=clamp(target+clamp((-s.verticalSpeed*.22-acceleration)*gain,-3,3)*RAD*dt,-1.1,.17);
  const thrust=s.mode==='guided'?initialThrust:stage?0:.78;
  previous=s;
  return{stick:{pitch:clamp((target-s.pitch)*4-s.pitchRate*2,-.85,.85),roll:clamp(-s.roll*3-s.rollRate*2,-.7,.7)},throttle:s.throttle<thrust-.01?1:s.throttle>thrust+.01?-1:stage&&s.mode==='guided'&&s.time<.2?1:0};
 };
}
