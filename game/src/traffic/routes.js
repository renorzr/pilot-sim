// Distances are metres along the centre path. The same analytic curve drives
// clearance sampling, authority requests and display. Local +z is aft.
export function offset(s,x,z,yaw=0){
 const c=Math.cos(s.yaw),t=Math.sin(s.yaw);
 return {x:s.x+c*x-t*z,z:s.z+t*x+c*z,yaw:s.yaw+yaw};
}
export function aircraftPose(s,{straight,radius,side},distance){
 const bend=Math.max(0,distance-straight);
 const angle=Math.min(Math.PI/2,bend/radius);
 const along=Math.max(0,bend-radius*Math.PI/2);
 return offset(s,side*(radius*(1-Math.cos(angle))+along),
  Math.min(distance,straight)+radius*Math.sin(angle),-side*angle);
}
export function roadPose(s,{cross,half},distance,side){
 return offset(s,(distance-half)*side,cross,side*Math.PI/2);
}
