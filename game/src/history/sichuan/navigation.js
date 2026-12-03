import{SHUANGLIU as airport}from'../../airports/registry.js';
import{escapeRoute,msl,finalY}from'./geometry.js';
import{FT,RAD}from'../../sim/constants.js';
export const sichuanAltitudeFt=s=>msl(s)*FT;
const codes=['EXIT-E','HIGHLAND','CZH','APP','IF02R'];
export function sichuanNavigation(s){const q=s.sichuan,final=q.stage==='approach'||s.landed||q.routeIndex>=escapeRoute.length,index=Math.min(q.routeIndex,escapeRoute.length-1),point=final?{x:0,z:0,name:'双流02R跑道入口'}:escapeRoute[index],airportDistance=Math.hypot(s.x,s.z),distance=Math.hypot(point.x-s.x,point.z-s.z);
 return{...point,code:final?'RW02R':codes[index],index:final?escapeRoute.length:index,distance,airportDistance,slantDistance:Math.hypot(airportDistance,s.y-2.8),referenceAltitude:s.selectedAltitude/FT,airportElevation:airport.elevationM,altitudeAboveAirport:msl(s)-airport.elevationM,aboveApproachPath:s.y-finalY(s.z)};
}
// True north up. The runway-relative flight frame is rotated for the chart only.
// Both chart and flight use the same airport threshold at (0,0).
export function sichuanNdProjection(s,w,h){const n=sichuanNavigation(s),need=Math.max(n.distance,n.airportDistance)*1.15,range=[5000,10000,20000,40000,80000,160000,320000].find(v=>v>=need)??Math.ceil(need/160000)*160000,radius=Math.min(w*.45,(h-70)*.48),cx=w/2,cy=(40+h-28)/2,scale=radius/range,a=airport.runway.heading*RAD,c=Math.cos(a),sn=Math.sin(a);
 return{range,radius,cx,cy,scale,navigation:n,map:(x,z)=>{const dx=x-s.x,dz=z-s.z;return{x:cx+(dx*c-dz*sn)*scale,y:cy+(dx*sn+dz*c)*scale};},unmap:(x,y)=>{const east=(x-cx)/scale,south=(y-cy)/scale;return{x:s.x+east*c+south*sn,z:s.z-east*sn+south*c};}};
}
