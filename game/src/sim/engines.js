import {stepRestart,updateBus} from './restart.js';
import {meteredAuthority,stepMeteredEngine} from '../history/cx780/propulsion.js';
import {G,SEA_LEVEL_DENSITY,clamp,moveToward,smooth,massOf} from './constants.js';
import {aircraftDefinition} from '../aircraft/registry.js';

export const createEngines=(initial=0,source)=>{
 const d=aircraftDefinition(source),p=d.propulsion;
 return d.engines.map(({id,side,maxThrustN})=>({...(p.restart?{restartable:false,start:'running',startProgress:0}:{}),id,side,...(p.reverseTravelSeconds?{reversePosition:0}:{}),status:'running',health:1,lever:null,command:initial,spool:initial,n1:p.idleN1+initial*p.n1Range,thrustN:0,maxThrustN}));
};
export const engineCapacity=(s,e,d=aircraftDefinition(s))=>e.status==='running'&&!e.irrecoverable?d.engines[e.id??0].maxThrustN*clamp(e.health,0,1)*(s.systems?.thrustLimit??1)*Math.pow(s.airData.density/SEA_LEVEL_DENSITY,d.propulsion.densityExponent):0;
export const availableThrust=(s,d=aircraftDefinition(s))=>s.engines.reduce((sum,e)=>sum+engineCapacity(s,e,d),0);
const nominal=d=>d.engines.reduce((sum,e)=>sum+e.maxThrustN,0);
// Group equal arms so the original twin's (left-right)*arm arithmetic is
// retained. This also supports centreline, rear-mounted and multi-engine layouts.
const moments=new WeakMap();
export function engineYawMoment(engines,layout){
 let groups=moments.get(layout);
 if(!groups){const map=new Map();for(const e of layout){const arm=Math.abs(e.yawArmM);if(!map.has(arm))map.set(arm,{arm,positive:[],negative:[]});map.get(arm)[e.yawArmM>=0?'positive':'negative'].push(e.id);}groups=[...map.values()];moments.set(layout,groups);}
 return groups.reduce((sum,g)=>sum+(g.positive.reduce((n,i)=>n+(engines[i]?.thrustN||0),0)-g.negative.reduce((n,i)=>n+(engines[i]?.thrustN||0),0))*g.arm,0);
}
export function commandableThrust(s){
 if(s.cx780)return meteredAuthority(s);
 const d=aircraftDefinition(s),t=d.thrust;
 const authority=s.autoThrust&&s.systems.autoThrustAvailable&&s.throttle>t.idleThreshold&&s.throttle<=t.autoLeverMax?clamp(s.throttle/t.climbLever*t.autoCommandMax,0,t.autoCommandMax):s.throttle;
 return s.engines.reduce((sum,e)=>sum+engineCapacity(s,e,d)*clamp(e.lever??authority,0,1),0);
}
export function setEngineStatus(s,index,status){
 if(!['running','off','failed'].includes(status))throw new Error('Invalid engine status');
 const engine=s.engines[index];if(!engine)throw new Error('Invalid engine index');
 if(engine.irrecoverable&&status==='running')return false;
 if(s.systems?.power){
  if(status==='running'&&engine.status!=='running')return false;
  engine.restartable=status==='off'&&engine.status!=='failed'&&!engine.irrecoverable;
  if(engine.status==='failed')return false;
  engine.start=status;engine.startProgress=0;
  if(status!=='running')engine.maxThrustN=0;
 }
 engine.status=status;
 if(status!=='running'){engine.command=0;engine.thrustN=0;}
 if(s.systems?.power){
  updateBus(s);
  s.totalThrustN=s.engines.reduce((n,e)=>n+e.thrustN,0);
  s.thrust=Math.max(0,s.totalThrustN/nominal(aircraftDefinition(s)));
  s.propulsion.availableThrustN=availableThrust(s);
 }
}
export function stepEngines(s,targetSpeed,dt,d=aircraftDefinition(s)){
 if(d.propulsion.restart)stepRestart(s,d.propulsion.restart,dt);
 const p=d.propulsion,t=d.thrust,capacity=availableThrust(s,d),a=s.airData,totalCapacity=nominal(d);
 s.autoThrustActive=s.autoThrust&&s.systems.autoThrustAvailable&&s.throttle>t.idleThreshold&&s.throttle<=t.autoLeverMax&&s.airborne&&!s.landed&&capacity>0;
 const ceiling=clamp(s.throttle/t.climbLever*t.autoCommandMax,0,t.autoCommandMax);
 const pathForce=massOf(s,d)*G*Math.sin(a.gamma);
 const acceleration=clamp((targetSpeed-a.ias)*.24,-1.5,1.5);
 const demand=s.autoThrustActive?clamp((a.drag+pathForce+massOf(s,d)*acceleration)/Math.max(capacity,1),0,ceiling):s.throttle;
 const weightOnMain=!p.reverseTravelSeconds||(!s.airborne&&!s.goAround&&s.runwayContact?.supported&&
  s.runwayContact.wheels?.some(w=>w.kind==='main'&&w.normalN>0));
 const reverse=weightOnMain&&s.reverse&&s.landed&&(s.cx780?s.engines.every(e=>(e.lever??s.throttle)<t.idleThreshold):s.throttle<t.idleThreshold);
 for(const e of s.engines){
  if(s.cx780){
   const engineCapacityN=d.engines[e.id].maxThrustN*Math.pow(a.density/SEA_LEVEL_DENSITY,p.densityExponent);
   stepMeteredEngine(s,e,{demand,reverse,capacity:engineCapacityN,dt,p});
   continue;
  }
  const running=e.status==='running',lever=e.lever??(s.systems.thrustLocked?s.systems.heldCommands[e.id]:demand),reversing=reverse&&!s.systems.reverseUnavailable&&d.engines[e.id].reverseAvailable!==false;
  let command=reverse?(reversing?p.reverseCommand:0):lever;
  let factor=reversing?p.reverseFactor:1;
  let spoolTime=running?p.runningTimeConstant:p.failedTimeConstant;
  if(p.reverseTravelSeconds){
   // Hold idle while the sleeve travels. Residual reverse spool cannot
   // immediately become forward thrust when a pilot cancels reverse.
   const position=e.reversePosition??0;
   const deploy=running&&reversing&&lever<t.idleThreshold&&(position>0||e.spool<=p.reverseIdleSpool);
   if(position>0&&!deploy&&running)spoolTime=p.reverseRunDownSeconds;
   e.reversePosition=moveToward(position,deploy?1:0,dt/p.reverseTravelSeconds);
   if(e.reversePosition>0||reverse){
    const active=deploy&&e.reversePosition===1;
    command=active?p.reverseCommand:0;
    factor=active?p.reverseFactor:e.reversePosition>0?0:1;
   }
  }
  e.command=running?clamp(command,0,s.ground&&!s.ground.takeoffCleared?t.taxiLeverMax:1):0;
  e.spool+=(e.command-e.spool)*smooth(dt,spoolTime);
  e.maxThrustN=engineCapacity(s,e,d);
  e.thrustN=running?e.spool*e.maxThrustN*factor:0;
  e.n1=running?p.idleN1+e.spool*p.n1Range:Math.max(e.start==='hung'?p.idleN1*.9:e.start==='cranking'?e.startProgress*p.idleN1*(s.taca110?.9:1):0,e.spool*p.n1Range,Math.min(a.tas*p.windmillGain,p.windmillMaxN1));
  if(s.ural178&&running&&e.damageCause==='bird-strike')e.n1=p.idleN1+e.spool*p.n1Range*Math.sqrt(e.health);
 }
 s.totalThrustN=s.engines.reduce((sum,e)=>sum+e.thrustN,0);
 s.thrust=Math.max(0,s.totalThrustN/totalCapacity);
 s.propulsion={availableThrustN:s.cx780?meteredAuthority(s):capacity,asymmetricMoment:engineYawMoment(s.engines,d.engines),limited:s.autoThrust&&s.systems.autoThrustAvailable&&s.throttle>t.idleThreshold&&capacity<totalCapacity*p.limitedCapacityRatio};
}
