import {aircraftDefinition} from '../aircraft/registry.js';
import {moveToward} from './constants.js';

// One actual actuator path for every mission. Scripted failures and cumulative
// damage combine here without changing the player's selected configuration.
export function stepConfiguration(s,dt,{flapTarget=s.flaps,flapRate=1,gearEnabled=true,gearRate=1}={}){
 const d=aircraftDefinition(s),damage=s.flightEnvelope;
 if(s.systems.hydraulicFailure){flapRate*=.35;gearRate*=.4;}
 if(s.systems.gearFailure&&s.gear){gearEnabled=!!s.systems.alternateGear;gearRate*=.55;}
 if(s.cx780)s.cx780.speedBrakePosition=moveToward(s.cx780.speedBrakePosition,s.airborne&&s.cx780.speedBrake?1:0,dt*.8);
 if(!s.systems.flapsJammed&&damage?.flapJam==null)s.flapPosition=moveToward(s.flapPosition,flapTarget,dt*d.flaps.rate*flapRate);
 if(gearEnabled&&damage?.gearJam==null)s.gearPosition=moveToward(s.gearPosition,s.gear?1:0,dt*d.gear.rate*gearRate);
}
