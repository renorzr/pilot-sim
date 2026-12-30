import {echo,rainCell} from './weather.js';

// Scan a heading-up sector in world metres. No warning is inferred
// from this display, which sees precipitation far ahead of the aircraft.
export function radarReturns(s,range,plot){
 const cell=rainCell(s.weather.storm,s.time);
 for(let i=-30;i<=30;i++){
  const a=s.yaw+i*Math.PI/90,dx=Math.sin(a),dz=-Math.cos(a);
  for(let r=range/60;r<=range;r+=range/60){
   const x=s.x+r*dx,z=s.z+r*dz,v=echo(cell,x,z);
   if(v>.1)plot(x,z,v);
  }
 }
}
