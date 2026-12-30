import {is747} from '../aircraft/b747-controls.js';
import {configurationAlerts} from './configuration-alerts.js';
import {eventCatalog} from '../missions/event-catalog.js';
// Aural acknowledgement never changes engine status or system capability.
// Electronic cues are a game abstraction, not an aircraft-type ECAM trainer.
export const ALERT_REPEAT_SECONDS=5.7;
const permanentDamageKeys=new Set(['damage-structure','damage-flaps','damage-gear']);
// Known, irreversible damage remains visible/audible. Consumers deciding whether
// a transition is safe must distinguish it from an ongoing flight hazard.
export const isPermanentDamageAlert=alert=>permanentDamageKeys.has(alert?.key);
export function hasImmediateFlightHazard(s){
 const immediate=alert=>!isPermanentDamageAlert(alert);
 return !!(s.stallWarning?.active||s.terrain?.level||s.flightEnvelope?.damageIncreasing||s.flightEnvelope?.conditions?.some(immediate)||s.alerts?.items?.some(a=>!a.acknowledged&&immediate(a)));
}
export function updateFlightAlerts(s,{suspended=false}={}){
 const a=s.alerts??={sequence:0,revision:0,items:[]},wanted=[];
 const contact=s.runwayContact?.lastBodyContact;if(contact&&s.time-(s.runwayContact.lastBodyAt??contact.time)<3)wanted.push({key:'runway-body-contact',label:contact.part.startsWith('tail')?'TAIL STRIKE · 机尾擦地':'AIRFRAME CONTACT · 机体触地',level:'warning',repeat:0});
 const failed=(s.engines||[]).filter(e=>e.status==='failed'||s.taca110&&e.status==='off');
 if(failed.length>0&&failed.length===s.engines.length)wanted.push({key:'dual-engine',label:'ALL ENG FAIL',level:'warning',repeat:ALERT_REPEAT_SECONDS});
 else for(const e of failed)wanted.push({key:'engine-'+e.id,label:`ENG ${e.id+1} FAIL`,level:'caution',repeat:0});
 for(const e of s.airline?.eventPlan?.events||[]){
  if(e.status!=='active')continue;
  const def=eventCatalog[e.type],level=def.level===3?'warning':'caution';
  const key=e.type==='dual'?'dual-engine':e.type==='engine'?'engine-'+e.engine:'route-'+e.id;
  const existing=wanted.find(v=>v.key===key);
  if(existing)Object.assign(existing,{eventId:e.id,eventLevel:def.level,level});
  else wanted.push({key,eventId:e.id,eventLevel:def.level,label:def.label,level,repeat:0});
 }
 if(is747(s)&&!suspended){
  // A route event already owns its alert and acknowledgement. Local cells
  // use the same entry and exit thresholds as the windshear lesson.
  let shear=wanted.find(v=>v.label==='WINDSHEAR');
  const previous=a.items.some(v=>v.key==='windshear');
  const layer=s.weather?.shear;
  const insideLayer=layer&&s.y>layer.base&&s.y<layer.base+layer.depth&&
   ['x','y','z'].some(axis=>Math.abs(layer.delta[axis]??0)>0);
  const cell=s.airData?.disturbanceStrength>(previous ? .025 : .045);
  if(!shear&&s.airborne&&(insideLayer||cell)){
   shear={key:'windshear',label:'WINDSHEAR',level:'warning'};
   wanted.push(shear);
  }
  if(shear&&s.kaiTak){
   const strong=s.airData.disturbanceStrength>(a.items.some(v=>v.key===shear.key&&v.level==='warning') ? .22 : .64);
   Object.assign(shear,{level:strong?'warning':'caution',sound:strong?'windshear':'silent',priority:100,repeat:0});
  }else if(shear)Object.assign(shear,{sound:'master',priority:100,repeat:ALERT_REPEAT_SECONDS});
 }
 if(s.cx780){
  const caution=(key,label)=>wanted.push({key,label,level:'caution',repeat:0});
  for(const e of s.engines){
   if(e.master&&e.contamination>.88)caution('cx780-meter-'+e.id,`ENG ${e.id+1} THRUST CONTROL`);
   if(e.reverseFault)caution('cx780-rev-'+e.id,`ENG ${e.id+1} REV FAULT`);
   if(e.reversePosition>.2&&!s.reverse)caution('cx780-unlocked-'+e.id,`ENG ${e.id+1} REV UNLOCKED`);
  }
  if(s.cx780.flapRelief)caution('cx780-relief','F RELIEF');
  if(s.cx780.brakeTemp>300)caution('cx780-brakes','BRAKES HOT');
 }
 const f=s.mission?.fault;
 if(f?.active&&!['engine','dual'].includes(f.type))wanted.push({key:'system-'+f.type,label:s.mission.alert?.split(' · ')[0]||f.type.toUpperCase(),level:'caution',repeat:0});
 wanted.push(...(s.flightEnvelope?.conditions||[]));
 if(!suspended)wanted.push(...configurationAlerts(s));
 const keys=new Set(wanted.map(v=>v.key));
 const retained=a.items.filter(v=>keys.has(v.key));if(retained.length!==a.items.length){a.items=retained;a.revision++;}
 for(const v of wanted){const previous=a.items.find(p=>p.key===v.key);if(!previous){a.items.push({...v,id:++a.sequence,started:s.time,acknowledged:false});a.revision++;}else if(previous.label!==v.label||previous.level!==v.level){Object.assign(previous,v,{id:++a.sequence,started:s.time,acknowledged:false});a.revision++;}}
 // Persistent envelope violations re-arm after a short acknowledgement. A
 // system-failure acknowledgement retains the established one-shot semantics.
 for(const v of a.items)if(v.acknowledged&&v.rearm&&s.time-v.acknowledgedAt>=v.rearm){v.acknowledged=false;v.started=s.time;v.id=++a.sequence;a.revision++;}
 if(a.items.length>1)a.items.sort((x,y)=>Number(y.level==='warning')-Number(x.level==='warning')||(y.eventLevel||0)-(x.eventLevel||0));
 return a;
}
// Consume the action even when all current causes are quiet or waiting for
// their first real audio start. No checklist, event or failure acknowledgement.
export function silenceConfiguration(s){
 const active=s.alerts?.items.filter(v=>v.configuration);
 if(!active?.length)return false;
 for(const v of active)if(v.soundedAt!=null&&!v.silenced){
  v.silenced=true;s.alerts.revision++;
 }
 return true;
}
export function acknowledgeAlerts(s){
 if(silenceConfiguration(s))return true;
 const alerts=s.alerts?.items.filter(v=>!v.acknowledged)||[];
 const first=alerts.find(v=>v.eventId);
 const pending=alerts.filter(v=>!v.eventId||v===first);
 for(const v of pending){v.acknowledged=true;v.acknowledgedAt=s.time;}
 const plan=s.airline?.eventPlan;
 for(const e of plan?.events||[])if(pending.some(v=>v.eventId===e.id)){
  e.acknowledgedAt=s.time;plan.revision++;
 }
 if(pending.length)s.alerts.revision++;
 return pending.length>0;
}
