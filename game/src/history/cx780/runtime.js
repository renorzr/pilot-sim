import {aircraftDefinition} from '../../aircraft/registry.js';
import {bodyGroundContact,wheelSupportHeight,wheelSupportVelocity} from '../../aircraft/ground-contact.js';
import {runwayOf} from '../../airports/registry.js';
import {probePosition} from '../../sim/water-contact.js';
import {clamp,FT,KT,RAD} from '../../sim/constants.js';
import {setWeather} from '../../sim/weather.js';
import {refreshAirData,setMotion,trimAlpha} from '../../sim/aerodynamics.js';
import {stepEngines} from '../../sim/engines.js';
import {createWheelBrakes,stepBrakeHeat} from '../../sim/ground-brakes.js';
import {runwayStrips} from '../../terrain/runway-surface.js';
import {queueCx780} from './media.js';
import {initializeMetering} from './propulsion.js';

export const CX780_ID='history-cx780';
export const CX780_APPEARANCE=Object.freeze({
 model:'a330-342',definitionVersion:1,assetVersion:2,uvLayout:'a330-342-uv1',
 variant:'winglet',livery:'cathay-bhll-2010',liveryVersion:1,
});

export function initializeCx780(s){
 if(s.airportLayout?.layoutId!=='vhhh/2010-v2'||runwayOf(s).id!=='07L')throw Error('CX780 requires historical 07L');
 delete s.arrival;
 const y0=wheelSupportHeight(s),z=6450,speed=218/KT;
 Object.assign(s,{x:0,y:y0+z*Math.tan(3*RAD)+15,z,speed,verticalSpeed:-5.8,roll:0,
  flaps:1,flapPosition:1,gear:false,gearPosition:0,throttle:.78,autoPilot:true,
  apprArmed:true,locCaptured:true,gsCaptured:true,gsCaptureEligible:true,autoBrake:'LOW',
  phase:'descent',selectedSpeed:222,speedMode:'selected',spoilersArmed:false,gates:[],
  landingChecklistConfirmed:false,checkpointLabel:'抵港下降'});
 s.cx780={id:CX780_ID,revision:1,mode:'challenge',stage:'descent',wheels:createWheelBrakes(),
  parkBrake:false,speedBrake:false,speedBrakePosition:0,flapRelief:false,brakeTemp:25,remainingM:null,stoppedSeconds:0,
  rescueSeconds:0,cabinReady:false,rescueReady:false,cooling:false,smoke:0,usableExits:0,
  evacuation:0,evacStarted:false,touchCount:0,impactDamage:0,bodyContact:null,failure:null};
 setWeather(s,{ambientTurbulence:0,runwayFriction:.68,wind:{speedKt:14,directionDeg:143}});
 refreshAirData(s);
 const wind=s.airData.wind;
 const yaw=Math.asin(clamp(-wind.x/(speed/Math.sqrt(s.airData.density/1.225)),-.3,.3));
 setMotion(s,{speed,verticalSpeed:-5.8,yaw});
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
export function cx780FlapTarget(s){
 // Report CONF 2 selected with trailing-edge flaps at 8° instead of 14°.
 const relief=s.flaps===2&&(s.speed*KT>204||(s.cx780.flapRelief&&s.speed*KT>199));
 s.cx780.flapRelief=relief;
 return relief?1.38:s.flaps;
}
export function requestCx780Evacuation(s){
 const h=s.cx780;
 if(!h||s.result||h.evacStarted||h.stage!=='evac-ready')return false;
 h.evacStarted=true;
 h.stage='evacuation';
 queueCx780(s,'evacuate');
 queueCx780(s,'leave-bags');
 return true;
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

export function advanceCx780(s,dt,{checkpoint}){
 const h=s.cx780,d=aircraftDefinition(s),locate=pavement(s);
 const main=d.geometry.contacts.main.map(p=>probePosition(s,p));
 const wheels=s.noseWheelDown?[...main,...d.geometry.contacts.nose.map(p=>probePosition(s,p))]:main;
 const onRunway=main.some(p=>locate(p).inside);
 const hSupport=wheelSupportHeight(s);
 const groundSpeed=s.airData.groundSpeed;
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
  const yaw=Math.abs(s.airData.groundTrack-s.yaw);
  const impulse=s.weight*1000*sink;
  if(sink>7||yaw>18*RAD||Math.abs(s.roll)>.2)return fail(s,'impact','接地失控','接地载荷、侧滑或坡度超出可承受范围。');
  h.touchCount++;
  h.impactDamage+=Math.max(0,sink-2.4)*.043+Math.max(0,groundSpeed*KT-195)*.0014;
  s.touchdown??={time:s.time,z:s.z,offset:Math.abs(s.x),descent:sink,impulse,pitch:s.pitch,roll:s.roll,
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
  h.cooling=false;
  for(const wheel of h.wheels){wheel.loadN=0;wheel.forceN=0;wheel.wheelSpeed=0;}
  stepBrakeHeat(h.wheels,dt,groundSpeed);
  h.brakeTemp=Math.max(...h.wheels.map(w=>w.temperature));
  if(h.stage==='descent'&&s.z<4200){h.stage='approach';s.phase='final';checkpoint(s,'07L 紧急进近');}
  if(!s.radio.fired['cx780-fault']&&s.engines[1].master&&s.engines[1].n1<24)queueCx780(s,'fault');
  if(s.engines.some(e=>e.contamination>.87)&&s.time>5){
   queueCx780(s,'mayday');queueCx780(s,'clearance');
  }
  if((!s.autoPilot&&s.z<3000)||s.time>24){
   h.cabinReady=true;queueCx780(s,'cabin-ready');
  }
  return;
 }

 if(s.landed&&wheels.some(p=>!locate(p).inside)){
  return h.remainingM<0?fail(s,'overrun','冲出跑道','飞机在历史07L铺面结束前未能停稳。')
   :fail(s,'veer-off','滑出跑道','机轮越出历史07L铺面。');
 }
 if(h.impactDamage>=.8)return fail(s,'gear-damage','着陆损伤过重','接地及反弹累积的载荷造成严重损伤。');

 h.brakeTemp=Math.max(...h.wheels.map(w=>w.temperature));
 h.stoppedSeconds=groundSpeed<.12?h.stoppedSeconds+dt:0;
 if(h.stoppedSeconds<2){
  if(h.evacStarted)return fail(s,'movement','撤离中飞机移动','撤离中失去地面固定。');
  h.stage='rollout';
  return;
 }
 if(h.stage==='rollout'){h.stage='stopped';checkpoint(s,'跑道停稳');}
 h.rescueSeconds+=dt;
 if(h.rescueSeconds>=4){h.rescueReady=true;queueCx780(s,'rescue');}
 h.cooling=h.rescueReady&&h.brakeTemp>410;
 const left=Math.max(...h.wheels.slice(0,4).map(w=>w.temperature));
 const right=Math.max(...h.wheels.slice(4).map(w=>w.temperature));
 h.smoke+=((clamp((h.brakeTemp-480)/400,0,1))-(h.cooling ? .08 : 0)-h.smoke)*dt*.13;
 if(h.smoke>.14&&h.rescueReady)queueCx780(s,'hot-brakes');
 h.usableExits=h.rescueReady?8-(left>740?2:0)-(right>740?2:0):0;
 const isolated=s.engines.every(e=>!e.master&&e.fuelFlow===0&&e.n1<10);
 const ready=h.parkBrake&&isolated&&h.cabinReady&&h.usableExits>0;
 if(h.evacStarted){
  if(!ready)return fail(s,'evac-interrupted','撤离中断','发动机隔离或跑道固定条件已失效。');
  h.evacuation=clamp(h.evacuation+dt*h.usableExits/(8*135),0,1);
  if(h.evacuation>=1){
   h.stage='complete';
   s.result={success:true,physicalSuccess:true,levelCleared:!s.mission.practice,
    title:'撤离完成',detail:'飞机在历史07L跑道内停稳，机上人员已撤离。',
    score:Math.round(100-clamp(h.impactDamage*36+s.flightEnvelope.damage.structure*28+
     s.flightEnvelope.damage.gear*21+h.wheels.filter(w=>w.released).length*2,0,74))};
  }
 }else if(ready){
  if(h.stage!=='evac-ready'){h.stage='evac-ready';checkpoint(s,'撤离准备就绪');}
 }else{
  h.stage='stopped';
  if(h.rescueSeconds>250)return fail(s,'evac-timeout','地面处置超时','持续停稳后仍未建立安全撤离条件。');
 }
}
