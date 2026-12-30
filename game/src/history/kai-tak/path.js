import {RAD,clamp} from '../../sim/constants.js';

// Chart metres, +x to the pilot's right and +z back towards Kowloon.
// d is distance along the inbound path, measured backwards from THR 13.
export function approachPoint({radius,tangent,turnDeg},d){
 const turn=turnDeg*Math.PI/180;
 const a=Math.min(turn,Math.max(0,d-tangent)/radius);
 const straight=Math.max(0,d-tangent-radius*turn);
 return {x:radius*(1-Math.cos(a))+straight*Math.sin(a),
  z:Math.min(d,tangent)+radius*Math.sin(a)+straight*Math.cos(a),yaw:-a};
}

// Heading in the airport frame is TRUE. Keep the chart's rounded light
// arc, but anchor the magnetic beam exactly at the upstream tangent.
export function procedure(airport){
 const {radius,tangent,turnDeg}=airport.data.approach;
 const turn=tangent+radius*turnDeg*RAD;
 const {x,z}=approachPoint(airport.data.approach,turn);
 const course=airport.runway.navigation.igsMagneticDeg;
 const variation=airport.data.magneticVariationDeg;
 const yaw=(course+variation-airport.runway.heading)*RAD;
 return {turn,x,z,radius,tangent,course,variation,yaw};
}

export function beamPoint(p,d,cross=0){
 return {x:p.x-(d-p.turn)*Math.sin(p.yaw)+cross*Math.cos(p.yaw),
  z:p.z+(d-p.turn)*Math.cos(p.yaw)+cross*Math.sin(p.yaw)};
}

export function relativePath(p,{x,z},visual=false){
 const dx=x-p.x,dz=z-p.z,c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 const distance=p.turn-dx*s+dz*c;
 if(!visual||distance>=p.turn)return {distance,cross:dx*c+dz*s,yaw:p.yaw};
 if(z<=p.tangent)return {distance:z,cross:x,yaw:0};
 const angle=clamp(Math.atan2(z-p.tangent,p.radius-x),0,(p.turn-p.tangent)/p.radius);
 return {distance:p.tangent+p.radius*angle,cross:p.radius-Math.hypot(p.radius-x,z-p.tangent),yaw:-angle};
}
