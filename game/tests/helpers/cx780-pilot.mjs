import {advanceFlight,createFlight,setDetent,stepFlaps,toggleAutoThrust,toggleGear,toggleReverse} from '../../src/flight.js';
import {wheelSupportHeight} from '../../src/aircraft/ground-contact.js';
import {selectEngineMaster} from '../../src/history/cx780/propulsion.js';
import {clamp} from '../../src/sim/constants.js';

export const newCx780=()=>createFlight('landing',{levelId:'history-cx780'});

export function cx780PilotInput(s){
 if(s.landed){
  const roll=s.airData.groundSpeed<1?0:clamp(-s.x*.027-s.yaw*2.8-s.velocity.x*.13,-.65,.65);
  return {stick:{pitch:0,roll},rudder:0};
 }
 const agl=s.y-wheelSupportHeight(s);
 const lookahead=clamp((s.z+420)*.4,340,4100);
 const track=Math.atan2(-s.x,lookahead);
 const trackError=track-s.airData.groundTrack;
 const bank=clamp(trackError*2.1,-.34,.34);
 const roll=clamp((bank-s.roll)*2.8-s.rollRate*.9,-.8,.8);
 const slope=.050;
 const pathHeight=Math.max(0,(s.z+420)*slope);
 const glide=-Math.max(0,-s.velocity.z)*slope+clamp((pathHeight-agl)*.15,-3,3);
 const sink=Math.min(-1.55,Math.max(glide,-1.55-agl*.18));
 const pitch=clamp((sink-s.velocity.y)*.095-s.pitchRate*1.1,-.75,.75);
 const rudder=agl<14&&s.gearPosition>.98&&s.yaw>.018?-1:0;
 return {stick:{pitch,roll},rudder};
}

// This pilot commands rates through the production stick and rudder inputs.
export function flyCx780({brakeDelay=0,reverseDelay=0,noBrakes=false,
 cycleRight=false,suppressGear=false,wind,cutAt=Infinity,observe=()=>{}}={}){
 const s=newCx780();
 if(wind)Object.assign(s.weather.wind,wind);
 toggleAutoThrust(s);
 s.spoilersArmed=!noBrakes;
 if(noBrakes)s.autoBrake='OFF';
 let idle=false,flaps=false,cut=false,landedAt=null,rightStep=0;
 const evidence={reverseAt:null,warning:false,minClearance:Infinity};
 for(let i=0;i<22000&&!s.result;i++){
  if(cycleRight&&rightStep===0&&s.time>12){selectEngineMaster(s,1);rightStep++;}
  if(cycleRight&&rightStep===1&&s.time>17){selectEngineMaster(s,1);rightStep++;}
  if(!cut&&s.z<cutAt&&cutAt!==Infinity){s.engines.forEach((e,i)=>{if(e.master)selectEngineMaster(s,i);});cut=true;}
  if(!suppressGear&&!s.gear&&s.z<10400)toggleGear(s);
  if(!idle&&s.z<1850){setDetent(s,'IDLE');idle=true;}
  if(!flaps&&s.z<1400){stepFlaps(s);flaps=true;}
  if(s.landed)landedAt??=s.time;
  const rolling=landedAt===null?0:s.time-landedAt;
  if(s.landed&&!noBrakes&&!s.reverse&&rolling>=reverseDelay&&s.airData.groundSpeed>3)toggleReverse(s);
  const inputs={...cx780PilotInput(s),brake:s.landed&&!noBrakes&&rolling>=brakeDelay};
  advanceFlight(s,inputs,.01);
  if(s.engines[0].reversePosition>.95)evidence.reverseAt??=s.time;
  evidence.warning||=s.alerts.items.some(a=>a.key==='envelope-overspeed');
  if(s.z>0&&s.airborne)evidence.minClearance=Math.min(evidence.minClearance,s.terrain.clearanceFt);
  observe(s,inputs);
 }
 const stop=s.result?.physicalSuccess?{z:s.z,remainingM:s.cx780.remainingM,time:s.time}:null;
 return {s,stop,evidence};
}
