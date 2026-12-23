import {configurationPosition} from './configuration.js';
import {cx780FlapLimit} from '../history/cx780/profile.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {airportOf} from '../airports/registry.js';
import {terrainRadioAltitude} from '../terrain/heightfield.js';
import {clamp,FT,KT,SEA_LEVEL_DENSITY,RAD,G,massOf} from './constants.js';

// Authored game envelope, not a certified aircraft protection/GPWS model.
// Limits are shared by instruments, warnings and physical damage. Actual flap
// and gear positions matter; selected switches cannot conceal an exceedance.
export function flightLimits(s){
 const d=aircraftDefinition(s),e=d.envelope;
 const altitude=Math.max(0,s.y-(airportOf(s).oceanic?0:d.airframe.referenceHeight)+airportOf(s).elevationM);
 const sound=Math.sqrt(1.4*287.05*(288.15-.0065*Math.min(11000,altitude)));
 const machLimitKt=e.maxMach*sound*KT*Math.sqrt((s.airData?.density??SEA_LEVEL_DENSITY)/SEA_LEVEL_DENSITY);
 const airframeKt=Math.min(e.maxIasKt,machLimitKt);
 const flapIndex=Math.ceil(clamp(configurationPosition(s)-.01,0,d.flaps.limitsKt.length-1));
 const plusF=flapIndex===1&&s.slatAngle!=null&&s.flapPosition>.001;
 const flapKt=!flapIndex?Infinity:plusF?d.flaps.confOne.limitKt:s.cx780?cx780FlapLimit(s,flapIndex):d.flaps.limitsKt[flapIndex];
 const gearKt=s.gearPosition>.01?d.gear.extensionLimitKt:Infinity;
 const extended=flapIndex>0;
 return{airframeKt,flapKt,gearKt,maxKt:Math.min(airframeKt,flapKt,gearKt),maxG:extended?e.extendedMaxG:e.maxG,minG:extended?e.extendedMinG:e.minG};
}
// Guidance only: an idle descent can still accelerate beyond the red line.
// Near the limit, ask for a shallower path using actual drag/thrust/airspeed.
// This never assigns velocity, limits player inputs or repairs an overspeed.
export function speedLimitedDescent(s,vs){
 if(vs>=0)return vs;
 const a=s.airData,limit=flightLimits(s).maxKt,ias=a.ias*KT;
 const u=clamp((ias-(limit-25))/20,0,1);if(!u)return vs;
 const accel=clamp((limit-15-ias)/KT*.08,-.8,.5);
 const equilibrium=((s.totalThrustN*Math.cos(s.pitch)-a.drag)/massOf(s)-accel)*a.tas/G+a.wind.y;
 const safe=Math.max(vs,clamp(equilibrium,-30,8));
 return vs+(safe-vs)*u*u*(3-2*u);
}
export const createFlightEnvelope=()=>({revision:0,conditions:[],timers:{},exposure:{structure:0,flaps:0,gear:0},damage:{structure:0,flaps:0,gear:0},damageIncreasing:false,flapJam:null,gearJam:null});
const inactive=s=>!s.airborne||s.landed||s.water||s.result||s.presentationKind||s.sichuan?.incapacitation;
function condition(state,key,active,dt,{label,level='warning',delay=.3,priority=50}){
 const t=state.timers[key]??={on:0,off:0,active:false};
 t.on=active?t.on+dt:0;t.off=active?0:t.off+dt;
 if(t.on>=delay)t.active=true;
 if(t.off>=.8)t.active=false;
 if(t.active)state.next.push({key:'envelope-'+key,label,level,priority,repeat:3,rearm:6});
}
export function updateFlightEnvelope(s,dt,{suspended=false}={}){
 const f=s.flightEnvelope??=createFlightEnvelope();
 const old=JSON.stringify(f.conditions),wasIncreasing=!!f.damageIncreasing;f.next=[];f.damageIncreasing=false;
 if(suspended||inactive(s)){f.timers={};f.exposure={structure:0,flaps:0,gear:0};}
 else{
  const l=flightLimits(s),ias=(s.airData?.ias??s.speed)*KT,g=s.airData?.loadFactor??1;
  const agl=terrainRadioAltitude(s)*FT,sink=Math.max(0,-s.verticalSpeed)*FT*60;
  condition(f,'overspeed',ias>l.maxKt+3,dt,{label:'OVERSPEED · 减速',priority:90});
  condition(f,'sink',agl<2500&&sink>1000+agl*.7,dt,{label:'SINK RATE · 减小下降率',delay:.6,priority:80});
  condition(f,'bank',Math.abs(s.roll)>45*RAD,dt,{label:'BANK ANGLE · 减小坡度',priority:70});
  condition(f,'pitch',s.pitch>20*RAD||s.pitch< -15*RAD,dt,{label:'PITCH · 修正俯仰',delay:.6,priority:60});
  condition(f,'load',g>l.maxG+.15||g<l.minG-.15,dt,{label:'G LIMIT · 减轻操纵',priority:85});
  const speedStress=Math.max(0,ias/l.airframeKt-1.015);
  const loadStress=Math.max(0,(g-l.maxG)/l.maxG,(l.minG-g)/Math.max(1,Math.abs(l.minG)));
  const stress={structure:Math.max(speedStress,loadStress),flaps:Number.isFinite(l.flapKt)?Math.max(0,ias/l.flapKt-1.015):0,gear:Number.isFinite(l.gearKt)?Math.max(0,ias/l.gearKt-1.015):0};
  for(const part of ['structure','flaps','gear']){
   const u=stress[part],before=f.damage[part];f.exposure[part]=u>0?f.exposure[part]+dt:Math.max(0,f.exposure[part]-dt*2);
   if(f.exposure[part]>(part==='structure'?2:1.5))f.damage[part]=clamp(f.damage[part]+dt*(part==='structure'?.8*u*u:.15*u+1.2*u*u),0,1);
   if(f.damage[part]>before)f.damageIncreasing=true;
  }
  if(f.damage.flaps>=.45&&f.flapJam==null){f.flapJam=s.flapPosition;f.revision++;}
  if(f.damage.gear>=.55&&f.gearJam==null){f.gearJam=s.gearPosition;f.revision++;}
  if(f.damage.structure>=1&&!s.af447){
   s.autoPilot=false;
   s.result={success:false,physicalSuccess:false,levelCleared:false,score:0,reason:'structural',title:'机体结构严重损坏',detail:'持续超速或过载造成结构失效。及时减速，以柔和操纵恢复到飞行包线内。'};
   s.mission?.events?.push({type:'structural-failure',time:s.time});
  }
 }
 if(f.damage.structure>=.02)f.next.push({key:'damage-structure',label:'AIRFRAME DAMAGE · 机体受损，升力与操纵效能下降',level:f.damage.structure>=.15?'warning':'caution',priority:f.damage.structure>=.15?75:35,repeat:5.7});
 if(f.damage.flaps>=.02)f.next.push({key:'damage-flaps',label:f.flapJam!=null?'FLAPS DAMAGED · 襟翼受损卡滞':'FLAPS DAMAGED · 襟翼受损，阻力增加',level:'caution',priority:35,repeat:0});
 if(f.damage.gear>=.02)f.next.push({key:'damage-gear',label:f.gearJam!=null?'GEAR DAMAGED · 起落架受损卡滞':'GEAR DAMAGED · 起落架受损，阻力增加、刹车减弱',level:'caution',priority:35,repeat:0});
 if(s.af447||s.cx780)f.next=f.next.map(c=>({...c,label:c.label.split(' · ')[0]}));
 f.conditions=f.next.sort((a,b)=>b.priority-a.priority);delete f.next;
 if(JSON.stringify(f.conditions)!==old||f.damageIncreasing!==wasIncreasing)f.revision++;
 return f;
}
