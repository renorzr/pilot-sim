import {configurationPosition} from '../../sim/configuration.js';
import {installApproachWeather} from '../../missions/approach-weather.js';
import {approachDeviations,approachDeviationWarning,monitorApproach,resetApproachMonitor} from '../../missions/approach-monitor.js';
import {aircraftDefinition} from '../../aircraft/registry.js';
import {bodyGroundContact,wheelSupportHeight,wheelSupportVelocity} from '../../aircraft/ground-contact.js';
import {runwayOf} from '../../airports/registry.js';
import {probePosition} from '../../sim/water-contact.js';
import {clamp,FT,KT,RAD,wrap} from '../../sim/constants.js';
import {setWeather,windVector} from '../../sim/weather.js';
import {refreshAirData,setMotion,trimAlpha} from '../../sim/aerodynamics.js';
import {stepEngines} from '../../sim/engines.js';
import {createWheelBrakes,stepBrakeHeat} from '../../sim/ground-brakes.js';
import {runwayStrips} from '../../terrain/runway-surface.js';
import {queueCx780} from './media.js';
import {cx780Entry,cx780Heat,cx780Winds,cx780ApproachWeather,cx780FlapLimit} from './profile.js';
import {initializeMetering} from './propulsion.js';

export const CX780_ID='history-cx780';
export const CX780_REVISION=2;
export const CX780_APPEARANCE=Object.freeze({
 model:'a330-342',definitionVersion:1,assetVersion:3,uvLayout:'a330-342-uv1',
 variant:'winglet',livery:'cathay-bhll-2010',liveryVersion:1,
});

export function initializeCx780(s){
 if(s.airportLayout?.layoutId!=='vhhh/2010-v2'||runwayOf(s).id!=='07L')throw Error('CX780 requires historical 07L');
 delete s.arrival;
 const {x,z,heightM,iasKt,headingOffsetDeg,verticalSpeed}=cx780Entry;
 const speed=iasKt/KT,yaw=headingOffsetDeg*RAD;
 Object.assign(s,{x,y:wheelSupportHeight(s)+heightM,z,speed,verticalSpeed,roll:0,yaw,
  flaps:1,flapPosition:1,gear:false,gearPosition:0,throttle:.78,autoPilot:false,
  apprArmed:false,locCaptured:false,gsCaptured:false,gsCaptureEligible:false,autoBrake:'LOW',
  phase:'intercept',selectedSpeed:222,speedMode:'selected',spoilersArmed:false,gates:[],
  landingChecklistConfirmed:false,checkpointLabel:'海侧切入'});
 s.cx780={id:CX780_ID,revision:CX780_REVISION,mode:'challenge',stage:'intercept',wheels:createWheelBrakes(),
  parkBrake:false,speedBrake:false,speedBrakePosition:0,flapRelief:false,brakeTemp:25,peakBrakeTemp:25,
  remainingM:null,stoppedSeconds:0,dualCutSeconds:0,glideLanding:false,
  touchCount:0,impactDamage:0,bodyContact:null,failure:null};
 setWeather(s,{ambientTurbulence:0,runwayFriction:.68,wind:cx780Winds.touchdown});
 const heading=runwayOf(s).heading;
 const base=windVector(cx780Winds.touchdown.speedKt,cx780Winds.touchdown.directionDeg-heading);
 const tower=windVector(cx780Winds.tower.speedKt,cx780Winds.tower.directionDeg-heading);
 const fields=cx780ApproachWeather.fields.map(field=>({...field,wind:{x:tower.x-base.x,y:0,z:tower.z-base.z}}));
 installApproachWeather(s,{...cx780ApproachWeather,fields});
 setMotion(s,{speed,verticalSpeed,yaw});
 s.pitch=trimAlpha(s)+s.airData.gamma;
 refreshAirData(s);
 initializeMetering(s);
 stepEngines(s,speed,0);
}

export function toggleCx780Park(s){
 if(!s.cx780||s.result||s.airborne)return false;
 s.cx780.parkBrake=!s.cx780.parkBrake;
 return true;
}
export function toggleCx780SpeedBrake(s){
 if(!s.cx780||s.result||!s.airborne)return false;
 s.cx780.speedBrake=!s.cx780.speedBrake;
 return true;
}
export function selectCx780Lever(s,index,value){
 if(!s.cx780||s.result||!s.engines[index])return false;
 s.engines[index].lever=clamp(value,0,1);
 s.reverse=false;
 return true;
}
export const cx780Idle=s=>s.engines.every(e=>(e.lever??s.throttle)<.025);
export {cx780FlapLimit} from './profile.js';
export function updateCx780Relief(s){
 // Report CONF 2 selected with trailing-edge flaps at 8° instead of 14°.
 s.cx780.flapRelief=s.flaps===2&&(s.speed*KT>204||(s.cx780.flapRelief&&s.speed*KT>199));
}
function fail(s,reason,title,detail){
 s.cx780.failure=reason;
 s.result={success:false,physicalSuccess:false,levelCleared:false,title,detail};
}

function pavement(s){
 const strip=runwayStrips(s).find(r=>r.id==='07L/25R'||r.id==='25R/07L');
 const forward=strip.dz<0?1:-1,origin=forward===1?strip.a:strip.b;
 return point=>{
  const x=point.x-origin.x,z=point.z-origin.z;
  const along=(x*strip.dx+z*strip.dz)*forward,cross=x*strip.dz-z*strip.dx;
  return {along,remaining:strip.length-along,inside:along>=0&&along<=strip.length&&Math.abs(cross)<=strip.width/2};
 };
}

const angleFromRunway=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));

function finishStop(s){
 const h=s.cx780,{damage}=s.flightEnvelope;
 const thermalOutcome=h.brakeTemp>=cx780Heat.fire?'fire':h.brakeTemp>=cx780Heat.rescue?'hot':'controlled';
 const [title,detail]={
  controlled:['受控停稳','飞机在历史07L铺面内停稳，轮刹热负荷受控。'],
  hot:['停稳 · 轮刹过热','飞机在历史07L铺面内停稳，消防需冷却轮刹并确认撤离出口。'],
  fire:['停稳 · 严重起火','模拟结局：轮刹严重过热引发火灾，造成机上人员伤亡。'],
 }[thermalOutcome];
 h.stage='stopped';
 const success=thermalOutcome!=='fire';
 if(!success)h.failure='brake-fire';
 const penalty=h.impactDamage*36+damage.structure*28+damage.gear*21+
  Math.max(0,h.brakeTemp-cx780Heat.rescue)*.065+h.wheels.filter(w=>w.released).length*2;
 s.result={success,physicalSuccess:true,levelCleared:success&&!h.glideLanding&&!s.mission.practice,
  title,detail,score:success&&!h.glideLanding?Math.round(100-clamp(penalty,0,74)):undefined,
  thermalOutcome,disposition:h.glideLanding?'glide':'historical',brakeTemp:h.brakeTemp,
  peakBrakeTemp:h.peakBrakeTemp,remainingM:h.remainingM,damage:{...damage,impact:h.impactDamage}};
}

export function advanceCx780(s,dt,{checkpoint,emit=()=>{}}){
 const h=s.cx780,d=aircraftDefinition(s),locate=pavement(s);
 const main=d.geometry.contacts.main.map(p=>probePosition(s,p));
 const wheels=s.noseWheelDown?[...main,...d.geometry.contacts.nose.map(p=>probePosition(s,p))]:main;
 const onRunway=main.some(p=>locate(p).inside);
 const hSupport=wheelSupportHeight(s);
 const groundSpeed=s.airData.groundSpeed;
 const dualCut=s.engines.every(e=>!e.master&&e.fuelFlow===0);
 if(s.airborne&&!h.touchCount){
  h.dualCutSeconds=dualCut?h.dualCutSeconds+dt:0;
  if(h.dualCutSeconds>=3-1e-6)h.glideLanding=true;
 }
 h.brakeTemp=Math.max(...h.wheels.map(w=>w.temperature));
 if(h.touchCount)h.peakBrakeTemp=Math.max(h.peakBrakeTemp,h.brakeTemp);
 h.remainingM=s.z<1000?Math.min(...wheels.map(p=>locate(p).remaining)):null;

 if(s.airborne&&s.y>hSupport&&h.stage==='rollout'&&s.goAround){
  h.stage='approach';s.touchdown=null;
 }
 const body=onRunway&&bodyGroundContact(s);
 if(body&&!h.bodyContact){
  h.bodyContact=body.part;
  h.impactDamage+=clamp(.17+Math.abs(s.verticalSpeed)*.055,0,.75);
  if(!body.part.startsWith('engine-')||h.impactDamage>=.8)return fail(s,'body-contact','机体触地','机体接触造成严重损伤。');
 }
 if(s.airborne&&s.y<=hSupport&&onRunway){
  if(s.gearPosition<.98)return fail(s,'gear','起落架未锁定','飞机带未锁定的起落架接触跑道。');
  const sink=Math.max(0,wheelSupportVelocity(s)-s.velocity.y);
  const headingError=angleFromRunway(s.yaw),lateralSpeed=s.velocity.x;
  const impulse=s.weight*1000*sink;
  if(sink>7||Math.abs(headingError)>10*RAD||Math.abs(lateralSpeed)>8||Math.abs(s.roll)>.2)return fail(s,'impact','接地失控','接地载荷、侧滑或坡度超出可承受范围。');
  if(!h.touchCount&&dualCut)h.glideLanding=true;
  h.touchCount++;
  h.impactDamage+=Math.max(0,sink-2.4)*.043+Math.max(0,groundSpeed*KT-195)*.0014;
  s.touchdown??={time:s.time,z:s.z,offset:Math.abs(s.x),headingError,lateralSpeed,descent:sink,impulse,pitch:s.pitch,roll:s.roll,
   speed:s.speed,ias:s.speed*KT,groundKt:groundSpeed*KT,n1:s.engines.map(e=>e.n1),thrustN:s.engines.map(e=>e.thrustN),
   remainingM:h.remainingM,gearPosition:s.gearPosition,flapPosition:s.flapPosition};
  s.y=hSupport;
  s.autoPilot=false;
  // Positive separation velocity comes from the measured contact impulse.
  const rebound=sink*clamp((sink-2.3)/8,0,.33);
  s.airborne=rebound>.17;
  s.landed=!s.airborne;
  s.velocity.y=s.airborne?wheelSupportVelocity(s)+rebound:0;
  h.speedBrake=false;
  h.stage='rollout';
  s.phase='rollout';
  refreshAirData(s);
  if(s.landed&&s.goAround)s.goAround=false;
 }

 if(s.airborne){
  h.stoppedSeconds=0;
  for(const wheel of h.wheels){wheel.loadN=0;wheel.forceN=0;wheel.wheelSpeed=0;}
  stepBrakeHeat(h.wheels,dt,groundSpeed);
  h.brakeTemp=Math.max(...h.wheels.map(w=>w.temperature));
  if(h.stage==='intercept'&&s.z>0&&s.z<6500&&Math.abs(s.x)<100&&Math.abs(angleFromRunway(s.airData.groundTrack))<4*RAD){
   h.stage='approach';s.phase='final';checkpoint(s,'07L 紧急进近');
  }
  if(!s.radio.fired['cx780-fault']&&s.engines[1].master&&s.engines[1].n1<24)queueCx780(s,'fault');
  if(s.engines.some(e=>e.contamination>.87)&&s.time>5){
   queueCx780(s,'mayday');queueCx780(s,'clearance');
  }
  if(h.stage==='approach')queueCx780(s,'cabin-ready');
  if(s.weather.approach&&h.stage==='approach'&&!s.goAround&&s.z>0&&(s.y-hSupport)*FT>=50){
   // The report gives a 158 kt VLS and a 240 kt Vmax before CONF 2.
   // Flap relief retains the CONF 1 warning limit while CONF 2 is selected.
   const configuration=s.flaps===2&&h.flapRelief?1:Math.ceil(configurationPosition(s));
   const deviations=approachDeviations(s,[158,cx780FlapLimit(s,configuration)]);
   deviations.lateral||=Math.abs(wrap(s.airData.groundTrack))>=4*RAD;
   monitorApproach(s,dt,deviations,emit);
  }else resetApproachMonitor(s);
  s.warning=approachDeviationWarning(s);
  return;
 }

 resetApproachMonitor(s);s.warning='';
 if(s.landed&&wheels.some(p=>!locate(p).inside)){
  return h.remainingM<0?fail(s,'overrun','冲出跑道','飞机在历史07L铺面结束前未能停稳。')
   :fail(s,'veer-off','滑出跑道','机轮越出历史07L铺面。');
 }
 if(h.impactDamage>=.8)return fail(s,'gear-damage','着陆损伤过重','接地及反弹累积的载荷造成严重损伤。');

 h.stoppedSeconds=s.landed&&groundSpeed<.12?h.stoppedSeconds+dt:0;
 if(h.stoppedSeconds>=2-1e-6)finishStop(s);
}
