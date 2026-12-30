import {airportOf} from '../../airports/registry.js';
import {clamp,wrap,RAD} from '../../sim/constants.js';
import {takeManualThrust} from '../../aircraft/b747-controls.js';
import {startTaxi} from './story.js';

// The FO flies the ground leg. Commands below use the same spool, wheel
// loads, steering limit and brake dynamics as manual rollout.
export function beginStandTaxi(s,score){
 const {data,scenery}=airportOf(s);
 const stand=scenery.stands.find(v=>v.id===21);
 const exit=scenery.taxi.find(t=>t.u===0&&t.x<0&&t.v===t.z&&t.v<s.z-50);
 if(!exit){
  s.result={success:false,title:'错过最后出口',detail:'提前制动，给左转脱离留出空间。'};
  return;
 }
 const lane=scenery.taxi.find(t=>t.u===data.parallel&&t.z===t.v&&Math.abs(t.z-stand.leadZ)<10);
 s.ci605.taxi={stand:stand.id,score,index:0,route:[
  [0,exit.v], [data.parallel,exit.v], [data.parallel,lane.v], [stand.leadX,lane.v], [stand.x,stand.z],
 ]};
 takeManualThrust(s);
 Object.assign(s,{throttle:0,reverse:false,autoBrake:'OFF',spoilersArmed:false,phase:'runway-exit'});
 startTaxi(s);
}

export function taxiCommands(s,brake){
 if(s.splitThrust||s.autoThrust||s.engines.some(e=>e.lever!=null))takeManualThrust(s);
 s.reverse=false;
 const t=s.ci605.taxi,i=t.index,[x,z]=t.route[i],v=s.airData.groundSpeed;
 const heading=[0,-Math.PI/2,-Math.PI,-Math.PI/2,-Math.PI][i];
 const dx=x-s.x,dz=z-s.z;
 const along=dx*Math.sin(heading)-dz*Math.cos(heading);
 const lateral=dx*Math.cos(heading)+dz*Math.sin(heading);
 const error=wrap(heading-s.yaw);
 const final=i===4;
 // Turn at full tiller. With the B-165 wheelbase the radius is ~41 m.
 if(!final&&along<=43&&Math.abs(error)<.3)t.turning=true;
 let steer=clamp((error+Math.atan2(lateral,29))*4-s.yawRate*.75,-1,1);
 if(t.turning){
  const sign=i===2?1:-1;
  steer=sign;
  if(sign*error+Math.PI/2<.035){t.index++;t.turning=false;}
 }
 const target=final?Math.min(4,Math.sqrt(Math.max(0,along-1.5)*1.8)):along<110||t.turning?5:12;
 const hold=brake||v>target+.55||final&&along<2;
 s.throttle=hold?0:clamp(.051+(target-v)*.075,0,.19);
 s.phase=i<2?'runway-exit':final?'parking':'taxi-in';
 return {brake:hold,stick:{pitch:0,roll:steer}};
}

export function assessTaxi(s){
 const t=s.ci605.taxi,[x,z]=t.route.at(-1);
 const surface=airportOf(s).scenery.surfaceAt(s.x,s.z);
 if(!['runway','taxiway','apron'].includes(surface)||s.z>z+5){
  s.result={success:false,title:'滑行偏离铺面',detail:'检查滑跑方向和脱离速度。'};
  return;
 }
 t.distance=Math.hypot(x-s.x,z-s.z);
 if(t.index===4&&t.distance<=5&&Math.abs(wrap(s.yaw-Math.PI))<10*RAD&&s.airData.groundSpeed<.15&&s.runwayContact.supported){
  s.phase='parked';
  s.result={...t.score,title:'平安入位 · 启德 21',detail:'飞机已停稳在 21 号机位。'};
 }
}
