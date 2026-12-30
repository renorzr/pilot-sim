import {is747,switch747AutoThrust} from '../aircraft/b747-controls.js';
import {runwayHeading} from '../airports/registry.js';
import {RAD} from './constants.js';
import {resetIls} from './ils.js';
import {aircraftDefinition} from '../aircraft/registry.js';
// Capabilities are distinct from crew-selected modes. A failed system cannot
// be restored by pressing its normal ON button.
export const createSystems=source=>({...(aircraftDefinition(source).propulsion.restart?{power:{source:'GEN',apu:'off',progress:0}}:{}),...structuredClone(aircraftDefinition(source).capabilities),flapsJammed:false,jammedPosition:null,thrustLocked:false,heldCommands:[],emergencyPower:false,visualReferences:true});
export function failAutoThrust(s){
 s.systems.autoThrustAvailable=false;s.systems.thrustLocked=true;s.systems.heldCommands=s.engines.map(e=>e.command);s.autoThrust=false;s.autoThrustActive=false;
}
export function transferManualThrust(s,value,force=false){
 const training=s.mission?.kind==='athr-failure'&&s.mission.triggered&&!s.mission.leverMatched;
 if(!s.systems?.thrustLocked&&!training)return;
 const held=s.systems.heldCommands.reduce((a,b)=>a+b,0)/Math.max(1,s.systems.heldCommands.length);
 // A forced disconnect (e.g. TOGA) releases THR LK but does not prove a match.
 const matched=Math.abs(value-held)<aircraftDefinition(s).thrust.takeoverTolerance;
 if(training&&matched)s.mission.leverMatched=true;
 if(force||value>aircraftDefinition(s).thrust.takeoverThreshold||matched){s.systems.thrustLocked=false;if(s.mission)s.mission.manualTakenOver=true;}
}
export function loseILS(s){
 if(s.locCaptured)s.selectedHeading=(runwayHeading(s)+s.yaw/RAD+360)%360;
 s.systems.ils={localizer:false,glideSlope:false};resetIls(s);
 s.autoPilot=false;s.flightDirector=false;
}
export function jamFlaps(s){s.systems.flapsJammed=true;s.systems.jammedPosition=s.flapPosition;}
export function toggleAutoThrust(s){if(s.result||!s.systems.autoThrustAvailable||s.systems.power&&s.systems.power.source!=='GEN')return false;
 if(is747(s))switch747AutoThrust(s);
 else s.autoThrust=!s.autoThrust;
 return true;
}
export function updateVisualReferences(s){
 const d=Math.hypot(s.x,Math.max(s.z,0));
 s.systems.visualReferences=s.y-aircraftDefinition(s).airframe.referenceHeight<=(s.weather.cloudBase??10000)&&d<=(s.weather.visibility??42000);
}
