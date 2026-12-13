import {clamp,moveToward,smooth} from '../../sim/constants.js';

// Travel and fuel flow are normalized model quantities. The metering sleeve
// can seize while the separately actuated fuel shutoff still works.
const contamination=[
 {initial:.34,deposit:.44,rate:.014,seat:.54,travelRate:.25},
 {initial:.075,deposit:.88,rate:.015,seat:.043,travelRate:.18},
];
const idleFlow=.09;
const rotorForFuel=fuel=>98.4*Math.pow(fuel,.55);
const fuelForDemand=demand=>idleFlow+(1-idleFlow)*demand;

export function initializeMetering(s){
 s.engines.forEach((engine,i)=>{
  const spec=contamination[i];
  Object.assign(engine,{master:true,meterTarget:spec.initial,meterPosition:spec.initial,fuelFlow:spec.initial,
   contamination:spec.deposit,reversePosition:0,reverseFault:false,n1:rotorForFuel(spec.initial),spool:spec.initial});
 });
}
export function selectEngineMaster(s,index){
 const e=s.engines[index];
 if(!s.cx780||s.result||!e)return false;
 e.master=!e.master;
 return true;
}
export function stepMeteredEngine(s,e,{demand,reverse,capacity,dt,p}){
 const spec=contamination[e.id];
 e.contamination=clamp(e.contamination+spec.rate*dt,0,1);
 const jam=clamp((e.contamination-.28)/.72,0,1);
 const reverseRequested=reverse&&e.master;
 const reversePermitted=reverseRequested&&e.id===0;
 e.reverseFault=reverseRequested&&e.id===1;
 // The left unit remained unstowed after cancellation until fuel cutoff.
 const heldOpen=e.master&&e.id===0&&e.contamination>.85&&e.reversePosition>.9;
 e.reversePosition=moveToward(e.reversePosition,reversePermitted||heldOpen?1:0,dt/(reversePermitted?1.4:2));
 e.command=clamp(e.lever??demand,0,1);
 e.meterTarget=fuelForDemand(reverseRequested?0:e.command);
 const target=clamp(e.meterTarget,spec.seat*jam,spec.seat+(1-spec.seat)*(1-jam));
 const release=clamp((Math.abs(target-e.meterPosition)-(jam*.035))/.12,0,1);
 const loose=moveToward(e.meterPosition,target,spec.travelRate*(1-jam)*release*dt);
 // Progressive deposition narrows the available travel around the seized
 // position. Movement of either lever cannot reset the accumulated deposit.
 e.meterPosition=moveToward(loose,clamp(loose,spec.seat*jam,spec.seat+(1-spec.seat)*(1-jam)),dt*.064);
 e.status=e.master?'running':'off';
 e.fuelFlow=e.master?e.meterPosition:0;
 const windmill=Math.min(s.airData.tas*p.windmillGain,p.windmillMaxN1);
 e.n1+=((e.master?rotorForFuel(e.fuelFlow):windmill)-e.n1)*smooth(dt,e.master?3.2:2.6);
 e.spool=clamp((e.n1-p.idleN1)/p.n1Range,0,1);
 e.maxThrustN=e.master?capacity:0;
 const forward=e.master?capacity*Math.pow(Math.max(0,e.n1-14)/84,2)*.90:0;
 e.thrustN=forward*(1-e.reversePosition*(1-p.reverseFactor));
}

export function meteredAuthority(s){
 // Predict the *delivered* authority of the current metering state. The flight
 // director must not assume both engines can produce commanded TOGA thrust.
 return s.engines.reduce((sum,e)=>sum+(e.master?Math.max(0,e.thrustN):0),0);
}
