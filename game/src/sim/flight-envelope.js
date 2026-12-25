import {configurationPosition} from './configuration.js';
import {cx780FlapLimit} from '../history/cx780/profile.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {airportOf} from '../airports/registry.js';
import {terrainRadioAltitude} from '../terrain/heightfield.js';
import {clamp,FT,KT,SEA_LEVEL_DENSITY,RAD,G,massOf} from './constants.js';

// Authored game envelope, not a certified aircraft protection/GPWS model.
// Instruments and warnings retain the conservative next-detent limit during
// travel. Physical damage uses continuous positions separately below.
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
// Position is already linear in actuator stroke between adjacent detents.
// Slats alone can reach CONF 1, then trailing-edge travel adds the 1+F penalty.
export function flapDamageLimitKt(s){
 const f=aircraftDefinition(s).flaps,p=clamp(configurationPosition(s),0,f.limitsKt.length-1);
 if(!p)return Infinity;
 const limit=i=>s.cx780?cx780FlapLimit(s,i):f.limitsKt[i];
 const split=f.confOne&&s.slatAngle!=null;
 if(split&&p<=1)return limit(0)+(limit(1)-limit(0))*p+(f.confOne.limitKt-limit(1))*s.flapPosition;
 const i=Math.floor(p),lo=split&&i===1?f.confOne.limitKt:limit(i);
 return p===i?lo:lo+(limit(i+1)-lo)*(p-i);
}

// Each lower bound is exclusive. Tolerate roundoff from converting IAS to
// knots and repeated fractional ticks without quantizing displayed speeds.
const speedBands=[
 {above:.03,delay:30},{above:.05,delay:15},{above:.10,delay:8},
 {above:.20,delay:4},{above:.30,delay:1.5},
];
const newExposure=()=>({
 structure:speedBands.map(()=>0),flaps:speedBands.map(()=>0),gear:speedBands.map(()=>0),
 positiveLoad:0,negativeLoad:0,
});
function exposedSeconds(timers,key,active,delay,dt){
 if(!active){timers[key]=Math.max(0,timers[key]-2*dt);return 0;}
 const elapsed=timers[key]+dt;
 timers[key]=Math.min(elapsed,delay);
 return elapsed-delay>1e-9?elapsed-delay:0;
}
function overspeedSeconds(timers,excess,dt){
 // Higher speeds also exceed the lower thresholds. Only the current band's
 // clock authorizes damage, so a mild excursion cannot prime a severe one.
 let seconds=0;
 for(let i=0;i<speedBands.length;i++){
  const {above,delay}=speedBands[i],active=excess>above+1e-12;
  const elapsed=exposedSeconds(timers,i,active,delay,dt);
  if(active)seconds=elapsed;
 }
 return seconds;
}
function accumulateDamage(s,f,l,ias,g,dt){
 const t=f.exposure;
 const speed=ias/l.airframeKt-1;
 const speedTime=overspeedSeconds(t.structure,speed,dt);
 const positive=exposedSeconds(t,'positiveLoad',g>l.maxG,2,dt);
 const negative=exposedSeconds(t,'negativeLoad',g<l.minG,2,dt);
 const loadTime=positive+negative;
 const load=Math.max(0,(g-l.maxG)/l.maxG,(l.minG-g)/Math.max(1,Math.abs(l.minG)));
 const speedRate=.8*Math.max(0,speed-.015)**2,loadRate=.8*load**2;
 // Both hazards occupy the end of the tick. Keep the existing larger rate
 // over their overlap, even if their grace periods expire at different times.
 const structure=speedRate*speedTime+loadRate*loadTime-Math.min(speedRate,loadRate)*Math.min(speedTime,loadTime);
 const flaps=ias/flapDamageLimitKt(s)-1;
 const gear=(ias/aircraftDefinition(s).gear.extensionLimitKt-1)*clamp(s.gearPosition,0,1);
 for(const part of ['structure','flaps','gear']){
  let increment=structure;
  if(part!=='structure'){
   const excess=part==='flaps'?flaps:gear,u=Math.max(0,excess-.015);
   increment=overspeedSeconds(t[part],excess,dt)*(.15*u+1.2*u*u);
  }
  const before=f.damage[part];
  f.damage[part]=clamp(before+increment,0,1);
  if(f.damage[part]>before)f.damageIncreasing=true;
 }
}
export const createFlightEnvelope=()=>({revision:0,conditions:[],timers:{},exposure:newExposure(),damage:{structure:0,flaps:0,gear:0},damageIncreasing:false,flapJam:null,gearJam:null});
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
 if(suspended||inactive(s)){f.timers={};f.exposure=newExposure();}
 else{
  const l=flightLimits(s),ias=(s.airData?.ias??s.speed)*KT,g=s.airData?.loadFactor??1;
  const agl=terrainRadioAltitude(s)*FT,sink=Math.max(0,-s.verticalSpeed)*FT*60;
  condition(f,'overspeed',ias>l.maxKt+1e-9,dt,{label:'OVERSPEED · 减速',priority:90});
  condition(f,'sink',agl<2500&&sink>1000+agl*.7,dt,{label:'SINK RATE · 减小下降率',delay:.6,priority:80});
  condition(f,'bank',Math.abs(s.roll)>45*RAD,dt,{label:'BANK ANGLE · 减小坡度',priority:70});
  condition(f,'pitch',s.pitch>20*RAD||s.pitch< -15*RAD,dt,{label:'PITCH · 修正俯仰',delay:.6,priority:60});
  condition(f,'load',g>l.maxG+.15||g<l.minG-.15,dt,{label:'G LIMIT · 减轻操纵',priority:85});
  // Legacy checkpoints mixed speed and load in one scalar. Keep damage and
  // jams, but never assign ambiguous elapsed time to a new hazard.
  if(!Array.isArray(f.exposure?.structure))f.exposure=newExposure();
  accumulateDamage(s,f,l,ias,g,dt);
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
