import {aircraftDefinition} from '../aircraft/registry.js';
import {curve} from '../aircraft/flaps.js';
import {moveToward} from './constants.js';

// Continuous drive distance preserves transit times and speed margins at
// existing detents even when intermediate handle positions are added.
export const flapStroke=(f,p)=>f.stroke?curve(f.stroke,p):p;
export function remainingFlapStroke(s){
 const f=aircraftDefinition(s).flaps;
 return flapStroke(f,s.landingConfig)-flapStroke(f,s.flapPosition);
}
function moveFlaps(f,p,target,travel){
 if(!f.stroke)return moveToward(p,target,travel);
 const end=flapStroke(f,target),next=moveToward(flapStroke(f,p),end,travel);
 if(next===end)return target;
 const i=f.stroke.findIndex(x=>x>=next);
 if(i<=0)return 0;
 return i-1+(next-f.stroke[i-1])/(f.stroke[i]-f.stroke[i-1]);
}
// One actual actuator path for every mission. Scripted failures and cumulative
// damage combine here without changing the player's selected configuration.
export function stepConfiguration(s,dt,{flapTarget=s.flaps,flapRate=1,gearEnabled=true,gearRate=1}={}){
 const d=aircraftDefinition(s),damage=s.flightEnvelope;
 if(s.systems.hydraulicFailure){flapRate*=.35;gearRate*=.4;}
 if(s.systems.gearFailure&&s.gear){gearEnabled=!!s.systems.alternateGear;gearRate*=.55;}
 if(s.cx780)s.cx780.speedBrakePosition=moveToward(s.cx780.speedBrakePosition,s.airborne&&s.cx780.speedBrake?1:0,dt*.8);
 if(!s.systems.flapsJammed&&damage?.flapJam==null)s.flapPosition=moveFlaps(d.flaps,s.flapPosition,flapTarget,dt*d.flaps.rate*flapRate);
 if(gearEnabled&&damage?.gearJam==null)s.gearPosition=moveToward(s.gearPosition,s.gear?1:0,dt*d.gear.rate*gearRate);
}
