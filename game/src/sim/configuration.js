import {aircraftDefinition} from '../aircraft/registry.js';
import {moveToward} from './constants.js';

// One actual actuator path for every mission. Scripted failures and cumulative
// damage combine here without changing the player's selected configuration.
export function stepConfiguration(s,dt,{flapTarget=s.flaps,flapRate=1,gearEnabled=true,gearRate=1}={}){
 const d=aircraftDefinition(s),damage=s.flightEnvelope;
 if(!s.systems.flapsJammed&&damage?.flapJam==null)s.flapPosition=moveToward(s.flapPosition,flapTarget,dt*d.flaps.rate*flapRate);
 if(gearEnabled&&damage?.gearJam==null)s.gearPosition=moveToward(s.gearPosition,s.gear?1:0,dt*d.gear.rate*gearRate);
}
