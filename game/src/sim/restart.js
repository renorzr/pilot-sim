import {KT} from './constants.js';
import {aircraftDefinition} from '../aircraft/registry.js';

// A running APU supplies the bus and starter, never propulsion. Permanent
// mission failures remain failed even with starter air and electrical power.
export function updateBus(s){
 const p=s.systems.power;
 if(!p)return;
 const generator=s.engines.some(e=>e.status==='running');
 p.source=generator?'GEN':p.apu==='ready'?'APU':s.ground&&['gate','parking','parked'].includes(s.ground.stage)?'EXT':'BAT';
 s.systems.emergencyPower=p.source==='BAT';
 if(p.source==='BAT')s.autoPilot=false;
 if(!generator&&s.airborne)s.autoThrust=s.autoThrustActive=false;
}
export function startApu(s){
 const p=s.systems.power;
 if(s.result||!p||p.apu!=='off')return false;
 p.apu='starting';
 return true;
}
const canLight=(s,e,r)=>e.restartable&&e.status==='off'&&!e.irrecoverable&&e.health>0&&
 (s.systems.power.apu==='ready'||s.airData.ias*KT>=r.minWindmillKt);
export function startEngine(s,index){
 const e=s.engines[index],r=aircraftDefinition(s).propulsion.restart;
 if(!r||!e||s.result||!s.airborne||e.start==='cranking'||e.status!=='off')return false;
 e.startProgress=0;
 e.start=canLight(s,e,r)?'cranking':'abort';
 return e.start==='cranking';
}
export function stepRestart(s,r,dt){
 const p=s.systems.power;
 if(p.apu==='starting'){
  p.progress=Math.min(1,p.progress+dt/r.apuSeconds);
  if(p.progress>=1)p.apu='ready';
 }
 for(const e of s.engines){
  if(e.start!=='cranking')continue;
  if(!canLight(s,e,r)){e.start='abort';e.startProgress=0;continue;}
  e.startProgress=Math.min(1,e.startProgress+dt/r.startSeconds);
  // Water ingestion permits starter-assisted ignition, but no idle.
  if(s.taca110){
   if(p.apu==='ready'&&e.startProgress>=.4)s.taca110.ignition=true;
   if(e.startProgress===1)e.start=p.apu==='ready'?'hung':'abort';
   continue;
  }
  if(e.startProgress===1){
   e.status='running';e.spool=0;e.start='running';e.restartable=false;
  }
 }
 updateBus(s);
}
