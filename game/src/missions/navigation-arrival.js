import {G,RAD,KT} from '../sim/constants.js';
import {aircraftDefinition} from '../aircraft/registry.js';
const tau=2*Math.PI,positive=a=>(a%tau+tau)%tau,right=h=>({x:Math.cos(h),z:Math.sin(h)}),offset=(p,v,k)=>({x:p.x+v.x*k,z:p.z+v.z*k});
export function arc(entry,exit,center,inbound,outbound,direction,radius){
 const angle=positive((outbound-inbound)*direction),count=Math.max(2,Math.ceil(angle/(3*RAD))),path=[];
 for(let i=0;i<=count;i++)path.push(offset(center,right(inbound+direction*angle*i/count),-direction*radius));
 return{entry,exit,center,inbound,outbound,direction,radius,angle,path,seconds:radius*angle};
}
// Tangent-circle CSC candidates (same and opposite turn). All endpoints and
// inbound/outbound tangents are exact. These are authored simulator arrivals,
// never replacements for charted fixes. Radius reserves bank and roll margin.
export function syntheticArrivalPath(entry,end,{heading=0,endHeading=0,aircraft=null,altitude=5000,windSpeed=20,airspeed=null,bank=18*RAD,rollRate=null}={}){
 const d=aircraftDefinition(aircraft||'a320'),ias=d.operations.arrivalSpeedKt/KT,tas=airspeed??ias*Math.exp(Math.max(0,altitude)/FT_METRES/20000),speed=tas+windSpeed,rollSeconds=24*RAD/(rollRate??d.controls.rollCommandRate)+d.controls.rollTimeConstant+1/d.controls.apRollGain,radius=speed**2/(G*Math.tan(Math.max(bank,1*RAD)))+speed*rollSeconds;
 const candidates=[];
 for(const first of [-1,1])for(const second of [-1,1]){
  const ca=offset(entry,right(heading),first*radius),cb=offset(end,right(endHeading),second*radius),dx=cb.x-ca.x,dz=cb.z-ca.z,distance=Math.hypot(dx,dz),difference=(first-second)*radius;
  if(distance<Math.abs(difference)+.01)continue;
  const tangent=Math.atan2(dx,-dz)+Math.asin(difference/distance),a=offset(ca,right(tangent),-first*radius),b=offset(cb,right(tangent),-second*radius),one=arc(entry,a,ca,heading,tangent,first,radius),two=arc(b,end,cb,tangent,endHeading,second,radius),straight=Math.hypot(b.x-a.x,b.z-a.z),length=(one.angle+two.angle)*radius+straight;
  candidates.push({one,two,a,b,straight,length,radius,speed,rollSeconds});
 }
 const plan=candidates.sort((a,b)=>a.length-b.length)[0];if(!plan)throw Error('No bounded-curvature synthetic arrival');
 plan.one.seconds/=speed;plan.two.seconds/=speed;
 const points=[];
 if(plan.one.angle>.001)points.push({...plan.a,kind:'arc',arc:plan.one,simulated:true,name:'到港转弯'});
 if(plan.straight>1)points.push({...plan.b,kind:'track',simulated:true,name:'最后进近接入'});
 if(plan.two.angle>.001)points.push({...end,kind:'arc',arc:plan.two,simulated:true,name:'对正最后进近'});
 if(!points.length)points.push({...end,kind:'track',simulated:true,name:'对正最后进近'});
 return{points,performance:{radius,speed,rollSeconds,length:plan.length,bank,windAllowance:windSpeed,feasible:true}};
}
const FT_METRES=3.28084;
