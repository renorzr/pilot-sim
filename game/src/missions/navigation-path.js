// Local runway tangent frame: x right/east, z aft/south; angles clockwise
// from runway north, radians TRUE. Published magnetic values are labels only.
import {planIntercept} from './navigation-intercept.js';
import {runwayOf} from '../airports/registry.js';
import {RAD,clamp,wrap} from '../sim/constants.js';
export const CAPTURE=Object.freeze({cross:300,track:5*RAD,seconds:2,stableSeconds:20});
export const pathMode=p=>p.pathMode||(['altitude','vector'].includes(p.kind)?'HDG':'TRACK');
export const legOrigin=(n,index=n.index)=>n.reclearanceOrigin?.index===index?n.reclearanceOrigin:index?n.points[index-1]:n.origin;
export function lineSolution(p,a,b,{ray=false}={}){
 const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),safe=Math.max(length,1),along=((p.x-a.x)*dx+(p.z-a.z)*dz)/(safe*safe),cross=((p.x-a.x)*dz-(p.z-a.z)*dx)/safe;
 const t=clamp(along,0,ray?Infinity:1),closest={x:a.x+dx*t,z:a.z+dz*t};
 return{a,b,length,along,cross,tangent:Math.atan2(dx,-dz),distance:Math.hypot(p.x-b.x,p.z-b.z),pathDistance:Math.hypot(p.x-closest.x,p.z-closest.z),closest,curvature:0};
}
export function arcSolution(p,turn){
 const {center,radius,inbound,angle,direction}=turn,theta=Math.atan2(p.z-center.z,p.x-center.x),start=inbound-(direction>0?Math.PI:0);
 let travelled=wrap(theta-start)*direction;if(travelled<-.2)travelled+=Math.PI*2;
 const progress=clamp(travelled/angle,0,1),tangent=inbound+direction*angle*progress,closest={x:center.x-direction*radius*Math.cos(tangent),z:center.z-direction*radius*Math.sin(tangent)};
 return{a:turn.entry,b:turn.exit,length:radius*angle,along:travelled/angle,cross:-((p.x-closest.x)*Math.cos(tangent)+(p.z-closest.z)*Math.sin(tangent)),tangent,curvature:direction/radius,closest,distance:Math.hypot(p.x-turn.exit.x,p.z-turn.exit.z),pathDistance:Math.hypot(p.x-closest.x,p.z-closest.z)};
}
export function legContract(n,index=n.index){
 const p=n.points[index];return{id:`${n.kind}:${index}:${p.id||p.kind||'leg'}`,mode:pathMode(p),frame:'runway-true-radians',source:p.simulated?'simulated-clearance':n.procedure?.source||'synthetic-arrival',synthetic:!!p.simulated||n.kind!=='departure',turn:p.turn||null,flyOver:!!p.flyOver,
  termination:p.kind==='altitude'?{kind:'altitude',msl:p.altitudeMSL}:pathMode(p)==='HDG'?{kind:'distance',metres:p.distance}:{kind:'forward-gate'},constraints:{minMSL:p.minMSL,maxMSL:p.maxMSL,speedLimit:p.speedLimit??n.speedLimit}};
}
// Pure reader. No capture, timer, origin or course updates during map/FD queries.
export function pathSolution(s,n){
 const b=n.points[n.index],contract=legContract(n),runtime=n.runtime?.index===n.index?n.runtime:null,headingMode=contract.mode==='HDG';
 const a=(contract.mode==='DIRECT'||headingMode)?runtime?.origin||legOrigin(n):legOrigin(n);
 let geometry;
 if(headingMode){const track=wrap((b.headingTrue-runwayOf(s).heading)*RAD),distance=b.distance||Math.hypot(b.x-a.x,b.z-a.z)||1;geometry=lineSolution(s,a,{x:a.x+Math.sin(track)*distance,z:a.z-Math.cos(track)*distance},{ray:true});geometry.tangent=track;geometry.cross=0;geometry.pathDistance=0;}
 else if(runtime?.recovery){const recovery=runtime.recovery,p=recovery.points[recovery.index],from=recovery.index?recovery.points[recovery.index-1]:recovery.origin;geometry=p.arc?arcSolution(s,p.arc):lineSolution(s,from,p);}
 else if(runtime?.directToFix)geometry=lineSolution(s,runtime.directToFix.origin,b,{ray:!!n.endPassed});
 else geometry=n.transition?.index===n.index?arcSolution(s,n.transition.plan):b.arc?arcSolution(s,b.arc):lineSolution(s,a,b,{ray:!!n.endPassed});
 const lookahead=clamp((s.airData?.groundSpeed||80)*12,600,4500),track=headingMode?geometry.tangent:wrap(geometry.tangent+Math.atan2(geometry.cross,lookahead));
 const altitude=n.kind==='arrival'?Math.max(b.alt,Math.min(a.alt??n.altitude,b.alt+Math.max(0,geometry.length*(1-geometry.along))*Math.tan(2.6*RAD)*3.28084)):b.alt;
 return{...geometry,track,altitude,name:b.name,headingMode,mode:headingMode?'HDG':runtime?.mode||'INTERCEPT',contract,turn:b.turn,turnEstablished:runtime?.turnEstablished??n.legEstablished,minMSL:b.minMSL,maxMSL:b.maxMSL,speedLimit:b.speedLimit??(n.kind==='departure'?n.speedLimit:null),transition:!!n.transition,recovery:!!runtime?.recovery,directToFix:!!runtime?.directToFix,unflyable:n.unflyable||null};
}
export function navigationEvent(s,n,type,extra={}){
 (n.events??=[]).push({time:s.time,index:n.index,x:s.x,z:s.z,...extra,type});
}
export function activateLeg(s,n){
 if(n.runtime?.index===n.index)return;
 const contract=legContract(n),origin=n.index===0&&contract.mode==='HDG'?{...n.origin}:{x:s.x,z:s.z};
 n.runtime={index:n.index,origin,mode:contract.mode==='HDG'?'HDG':'INTERCEPT',activatedAt:s.time,captureSeconds:0,stableSeconds:0,turnEstablished:false,previous:null};
 if(contract.mode!=='HDG'&&!n.points[n.index].arc){n.runtime.intercept=planIntercept(s,contract.mode==='DIRECT'?origin:legOrigin(n),n.points[n.index],{turn:n.points[n.index].turn});}
 n.legIndex=n.index;n.legCaptureSeconds=0;n.legEstablished=false;n.legPassed=false;n.previousAlong=null;
 navigationEvent(s,n,'leg-activated',{contract,mode:n.runtime.mode});
 if(contract.mode!=='HDG')navigationEvent(s,n,'clearance',{clearance:'intercept-then-nav',target:contract.id,source:'simulated radar / navigation clearance'});
}
export function observePath(s,n,t,dt){
 const r=n.runtime,error=Math.abs(wrap((s.airData?.groundTrack??s.yaw??0)-t.tangent));
 if(t.headingMode){const established=Math.abs(wrap(s.yaw-t.track))<10*RAD;r.captureSeconds=established?r.captureSeconds+dt:0;if(r.captureSeconds>=2){r.turnEstablished=true;n.legEstablished=true;}}
 else{
  if(!r.turnEstablished&&Math.abs(wrap((s.airData?.groundTrack??s.yaw)-t.track))<15*RAD)r.turnEstablished=true;
  const captured=!r.recovery&&Math.abs(t.cross)<=CAPTURE.cross&&error<=CAPTURE.track&&t.along>=0&&(t.along<=1.05||n.endPassed);
  r.captureSeconds=captured?r.captureSeconds+dt:0;r.stableSeconds=captured?r.stableSeconds+dt:0;
  if(r.mode==='INTERCEPT'&&r.captureSeconds>=CAPTURE.seconds){r.mode='NAV';r.turnEstablished=true;n.legEstablished=true;navigationEvent(s,n,'nav-captured',{cross:t.cross,trackError:error,captureSeconds:s.time-r.activatedAt});}
  // Recovery on the SAME clearance; never resets monitor violation history.
  if(r.mode==='NAV'&&!r.recovery&&(Math.abs(t.cross)>900||error>45*RAD)&&!n.transition){r.mode='INTERCEPT';r.captureSeconds=0;r.intercept=planIntercept(s,t.a,t.b);navigationEvent(s,n,'reintercept',{cross:t.cross});}
 }
 n.crossTrack=t.cross;n.solution={...t,mode:r.mode,trackError:error,time:s.time};
 return r;
}
// Forward plane + swept lateral proximity, usable at accelerated physical steps.
export function sweptGate(previous,current,a,b,width=500,fraction=1){
 const q=lineSolution(current,a,b),p=previous?lineSolution(previous,a,b):null;
 if(!p||p.along>=fraction||q.along<fraction)return null;
 const f=(fraction-p.along)/(q.along-p.along),cross=p.cross+(q.cross-p.cross)*f;
 return Math.abs(cross)<=width?{fraction:f,cross,x:previous.x+(current.x-previous.x)*f,z:previous.z+(current.z-previous.z)*f}:null;
}
export function effectivePathPoints(s,n){
 const t=pathSolution(s,n);
 if(n.runtime?.recovery){const r=n.runtime.recovery,p=r.points[r.index];return p.arc?p.arc.path:[r.index?r.points[r.index-1]:r.origin,p];}
 if(n.transition)return n.transition.plan.path;
 if(n.runtime?.directToFix)return[t.a,t.b];
 if(n.points[n.index].arc)return n.points[n.index].arc.path;
 if(n.runtime?.mode==='INTERCEPT'&&n.runtime.intercept)return n.runtime.intercept.path;
 if(t.headingMode){const speed=s.airData?.horizontal||80,wind=s.airData?.wind||{x:0,z:0},seconds=(n.points[n.index].distance||8000)/Math.max(speed,20);return[t.a,{x:t.a.x+(Math.sin(t.track)*speed+wind.x)*seconds,z:t.a.z+(-Math.cos(t.track)*speed+wind.z)*seconds}];}
 return[t.a,t.b];
}
