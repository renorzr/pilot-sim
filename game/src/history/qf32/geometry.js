import {CHANGI}from'../../airports/registry.js';
import {RAD}from'../../sim/constants.js';
const source=CHANGI.data.runways.find(r=>r.ends.some(e=>e.id==='20C'));
if(!source)throw new Error('QF32 requires source runway 20C');
const end=source.ends.find(e=>e.id==='20C'),other=source.ends.find(e=>e.id!=='20C'),a=CHANGI.project(end.longitude,end.latitude),b=CHANGI.project(other.longitude,other.latitude),length=Math.hypot(b.x-a.x,b.z-a.z),forward={x:(b.x-a.x)/length,z:(b.z-a.z)/length},right={x:-forward.z,z:forward.x};
export const QF32_RUNWAY={id:'20C',a,b,forward,right,length,width:source.widthM,yaw:Math.atan2(forward.x,-forward.z),elevationM:end.elevationM??CHANGI.elevationM};
export const qf32Point=(along,cross=0)=>({x:a.x+forward.x*along+right.x*cross,z:a.z+forward.z*along+right.z*cross});
export function qf32Navigation(s){const dx=s.x-a.x,dz=s.z-a.z;return{along:dx*forward.x+dz*forward.z,cross:dx*right.x+dz*right.z,distance:Math.hypot(dx,dz),headingError:Math.atan2(Math.sin(s.yaw-QF32_RUNWAY.yaw),Math.cos(s.yaw-QF32_RUNWAY.yaw)),height:s.y-6};}
export const holdingPoints=[[22000,-8500],[22000,-16000],[7000,-16000],[7000,-8500]].map(v=>qf32Point(...v));
export const returnPoints=[[18000,-19000],[-10000,-19000],[-30000,-12000],[-37000,0],[-19000,0]].map(v=>qf32Point(...v));
export const finalAltitude=along=>Math.max(0,-along)*Math.tan(3*RAD)+15.24;
