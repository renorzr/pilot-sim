import {advanceFlight,createFlight,setDetent,stepFlaps,toggleAutoThrust,toggleGear,toggleReverse} from '../../src/flight.js';
import {selectEngineMaster} from '../../src/history/cx780/propulsion.js';
import {requestCx780Evacuation,toggleCx780Park} from '../../src/history/cx780/runtime.js';

export const newCx780=()=>createFlight('landing',{levelId:'history-cx780'});

// Deterministic integration pilot. The browser QA runs the same controls
// through DOM keyboard and pointer events independently.
export function flyCx780({brakeDelay=0,reverseDelay=0,noBrakes=false,stopOnly=false,interrupt=false,
 cutRight=false,suppressGear=false,wind,observe=()=>{}}={}){
 const s=newCx780();
 if(wind)Object.assign(s.weather.wind,wind);
 if(!suppressGear)toggleGear(s);
 if(!noBrakes)s.spoilersArmed=true;
 else s.autoBrake='OFF';
 let idle=false,flaps=false,cut=false,manual=false,landedAt=null,stop=null;
 const evidence={maxTemp:25,releaseAt:[],stoppedAt:null,reverseAt:null,warning:false};
 for(let i=0;i<37000&&!s.result;i++){
  if(!manual&&s.time>2){toggleAutoThrust(s);manual=true;}
  if(cutRight&&!cut&&s.time>9){selectEngineMaster(s,1);cut=true;}
  if(!idle&&s.z<1450){setDetent(s,'IDLE');idle=true;}
  if(!flaps&&s.z<1050){stepFlaps(s);flaps=true;}
  if(s.landed)landedAt??=s.time;
  const rolling=landedAt===null?0:s.time-landedAt;
  if(s.landed&&!noBrakes&&!s.reverse&&rolling>=reverseDelay&&s.airData.groundSpeed>3)toggleReverse(s);
  if(s.cx780.stage==='stopped'&&!stop){
   stop={z:s.z,remainingM:s.cx780.remainingM,time:s.time};
   evidence.stoppedAt=s.time;
   if(stopOnly)break;
   toggleCx780Park(s);
   s.engines.forEach((e,i)=>{if(e.master)selectEngineMaster(s,i);});
  }
  if(s.cx780.stage==='evac-ready')requestCx780Evacuation(s);
  if(interrupt&&s.cx780.evacuation>.06)toggleCx780Park(s);
  const steer=s.landed?Math.max(-.7,Math.min(.7,-s.x*.07-s.yaw*6-s.velocity.x*.17)):0;
  const inputs={stick:s.landed?{pitch:0,roll:steer}:null,brake:s.landed&&!noBrakes&&rolling>=brakeDelay};
  advanceFlight(s,inputs,.01);
  if(s.engines[0].reversePosition>.95)evidence.reverseAt??=s.time;
  evidence.maxTemp=Math.max(evidence.maxTemp,s.cx780.brakeTemp);
  evidence.warning||=s.alerts.items.some(a=>a.key==='envelope-overspeed');
  s.cx780.wheels.forEach((w,j)=>{if(w.released)evidence.releaseAt[j]??=s.time;});
  observe(s,inputs);
 }
 return {s,stop,evidence};
}
