import {aircraftDefinition} from './registry.js';

export const is747=s=>s.aircraft?.model==='b747-400';

// A/T uses throttle as its authority limit. The moving handles follow the
// common demand, even when one of the four engines has failed or is split.
export function linkedLever(s){
 if(s.autoThrustActive){
  const driving=s.engines.find(e=>e.status==='running'&&e.lever==null);
  if(driving)return driving.command;
 }
 return s.throttle;
}
export const leverPosition=(s,e)=>e.lever??linkedLever(s);

export function linkLevers(s){
 s.splitThrust=false;
 for(const e of s.engines)e.lever=null;
}

export function takeManualThrust(s){
 s.autoThrust=s.autoThrustActive=false;
 linkLevers(s);
}

export function switch747AutoThrust(s){
 if(s.autoThrust){
  s.throttle=linkedLever(s);
  s.autoThrust=s.autoThrustActive=false;
 }else{
  linkLevers(s);
  if(s.airborne&&!s.landed)s.throttle=aircraftDefinition(s).thrust.climbLever;
  s.autoThrust=true;
 }
}

export function autoBrakeIndication(s){
 if(s.systems.autoBrakeUnavailable)return 'INOP';
 if(s.autoBrakeDisarmed)return 'DISARM';
 if(s.autoBrake==='OFF')return 'OFF';
 return s.autoBrakeActive?'ACTIVE':'ARM';
}
