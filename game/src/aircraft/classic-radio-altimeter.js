import {clamp,FT} from '../sim/constants.js';
import {terrainRadioAltitude} from '../terrain/heightfield.js';
import {hasMainPower} from './classic-scales.js';

export const RA_LIMIT=2500;
export const decisionHeight=s=>s.systems.decisionHeightFt??200;

export function stepDecisionHeight(s,direction){
 s.systems.decisionHeightFt=clamp(decisionHeight(s)+10*direction,0,RA_LIMIT);
}

// The independent receiver sees terrain clearance, even where flight rules
// and callouts use runway-relative height. TEST never changes either input.
export function radioIndication(s,testing=false){
 const dh=decisionHeight(s);
 const powered=hasMainPower(s.systems.power.source);
 const ft=terrainRadioAltitude(s)*FT;
 // Above range a missing echo is expected. Power loss still flags the unit.
 if(!powered)return {dh,reading:null,flag:true,light:false};
 if(testing)return {dh,reading:100,flag:true,light:100<=dh};
 if(Number.isFinite(ft)&&ft>RA_LIMIT)return {dh,reading:null,flag:false,light:false};
 if(!Number.isFinite(ft)||s.systems.radioAltitudeValid===false)
  return {dh,reading:null,flag:true,light:false};
 return {dh,reading:ft,flag:false,light:ft<dh};
}
