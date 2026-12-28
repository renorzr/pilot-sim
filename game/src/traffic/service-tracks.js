import {offset,taxiPose} from './routes.js';
import {TMX} from './tractors.js';

// Local tracks run from the working bumper to the depot. Follow the rear
// axle so the cab swings out of a bend, including when backing up.
const chassis={
 van:{rear:5*.81,radius:5.5},
 tug:{rear:TMX.rear,radius:6},
 stairs:{rear:6*.81,radius:9},
 fuel:{rear:8*.81,radius:17},
};
export function serviceTrack({kind,side,z,dock,home},route){
 const {rear,radius}=chassis[kind];
 const line=[{x:side*(dock+rear),z,yaw:-side*Math.PI/2,d:0}];
 // Signed axle travel. The turn is measured in the stand yaw convention.
 function leg(distance,turn=0){
  const p=line.at(-1),n=turn?Math.ceil(Math.abs(distance)/.25):1;
  for(let i=1;i<=n;i++){
   const angle=turn*i/n,d=distance*i/n;
   const chord=angle?2*d*Math.sin(angle/2)/angle:d;
   line.push({...offset(p,-chord*Math.sin(angle/2),chord*Math.cos(angle/2),angle),d:p.d+Math.abs(d)});
  }
 }
 let shift;
 if(route==='exit'){
  // Stop, select forward, then turn away from the tug into the head road.
  leg(7.5-dock);
  shift=line.at(-1).d;
  leg(-radius*Math.PI/2,side*Math.PI/2);
  leg(-1.5);
 }else{
  // Two opposed pairs of tangent arcs, joined by the parallel service lane.
  const angle=Math.acos(1-Math.abs(route)/(2*radius));
  const arc=radius*angle,turn=side*Math.sign(route)*angle;
  const spare=home-Math.max(dock,3)-4*radius*Math.sin(angle);
  if(spare<1)return null;
  const lead=Math.max(dock,3)+Math.min(3,spare*.2);
  leg(lead-dock);
  leg(arc,turn);
  leg(arc,-turn);
  leg(spare-2*(lead-Math.max(dock,3)));
  leg(arc,-turn);
  leg(arc,turn);
  leg(lead-Math.max(dock,3));
 }
 return {line,rear,shift,length:line.at(-1).d};
}

export function servicePose(track,d){
 const axle=taxiPose(track,d);
 return offset(axle,0,-track.rear);
}
