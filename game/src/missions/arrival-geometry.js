import {RAD,wrap} from '../sim/constants.js';

// Clip the whole segment to the finite runway. A chord can cross the strip
// even if neither endpoint is inside, particularly near a runway end.
function crossesStrip(a,b,half,length){
 let lo=0,hi=1;
 for(const [start,delta,min,max] of [[a.x,b.x-a.x,-half,half],[a.z,b.z-a.z,-length,5]]){
  if(!delta){
   if(start<min||start>max)return false;
   continue;
  }
  const u=(min-start)/delta,v=(max-start)/delta;
  lo=Math.max(lo,Math.min(u,v));
  hi=Math.min(hi,Math.max(u,v));
 }
 return lo<=hi;
}

// All coordinates are relative to the selected landing threshold. Start
// with the rollout tangent, then accumulate even small deflections over
// 40 m so a densely sampled hairpin cannot hide behind short chords.
export function arrivalGeometry(points,{width,length},stand){
 const half=width/2,bends=[];
 let clear=false,yaw=0,distance=0,turns=0,exitAngle=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z;
  if(clear&&crossesStrip(a,b,half+25,length))return null;
  if(!clear&&Math.abs(b.x)>half+40){
   const t=(Math.sign(b.x)*(half+40)-a.x)/dx;
   if(a.z+t*dz>points[0].z+10)return null;
   clear=true;
  }
  const next=Math.atan2(dx,-dz),angle=wrap(next-yaw);
  if(Math.abs(angle)>60*RAD)return null;
  bends.push({at:distance,angle});
  while(bends[0].at<distance-40)bends.shift();
  let left=0,right=0;
  for(const bend of bends){
   if(bend.angle>0)right+=bend.angle;else left-=bend.angle;
  }
  if(Math.min(left,right)>42*RAD||Math.max(left,right)>125*RAD)return null;
  if(distance<width+20)exitAngle=Math.max(exitAngle,Math.abs(next));
  turns+=Math.abs(angle);distance+=Math.hypot(dx,dz);yaw=next;
 }
 if(!clear||Math.abs(wrap(yaw-stand.yaw))>10*RAD)return null;
 return {distance,turns,exitAngle};
}
