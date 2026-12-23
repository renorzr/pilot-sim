import {aerodynamicPosition} from './configuration.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {KT} from './constants.js';
import {criticalAlpha} from './aerodynamics.js';
export const createStallWarning=()=>({level:0,active:false,ratio:0,clearSeconds:0,lastSpoken:-100,since:null});
// A game AoA warning, ahead of the synthetic lift peak. Hysteresis prevents
// flicker; neither altitude nor landing configuration disables an airborne alert.
export function updateStallWarning(s,dt,emit){
 const w=s.stallWarning??=createStallWarning(),critical=criticalAlpha(aerodynamicPosition(s),s.aerodynamics,aircraftDefinition(s));
 w.ratio=s.airData.alpha/critical;
 if(s.af447){
  const sources=(s.airDataSensors?.sources||[]).filter(v=>v.valid===true&&v.aoaValid===true&&Number.isFinite(v.ias)&&v.ias*KT>=60&&Number.isFinite(v.mach)),usable=sources.length>0;
  w.available=usable;
  if(!usable){w.active=false;w.level=0;w.clearSeconds=0;w.since=null;return;}
  const mach=Math.max(0,...sources.map(v=>v.mach));
  // Authored approximation of BEA's qualitative relation, not Airbus tables.
  const threshold=(mach<=.3?11:mach<=.75?11-(mach-.3)/.45*4.2:6.8-Math.min(1,(mach-.75)/.07)*2.3)*Math.PI/180;
  w.ratio=s.airData.alpha/Math.min(critical*.95,threshold);
 }
 if(!s.airborne||s.landed||s.result||!s.af447&&s.speed*KT<45){w.active=false;w.level=0;w.clearSeconds=0;w.since=null;return;}
 if(w.ratio>=.95||s.airData.stalled){if(!w.active){w.since=s.time;w.lastSpoken=-100;}w.active=true;w.clearSeconds=0;}
 else if(w.active){w.clearSeconds=w.ratio<.78?w.clearSeconds+dt:0;if(w.clearSeconds>=.6){w.active=false;w.since=null;}}
 w.level=w.active?2:s.af447?0:w.ratio>=.85?1:0;
 if(w.active&&s.time-w.lastSpoken>=3){w.lastSpoken=s.time;emit(s,s.af447?'STALL · 失速警告':'STALL · 失速警告 · 前推侧杆降低迎角','Stall, stall','warning');}
}
