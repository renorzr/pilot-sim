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

// The stand scene is time-compressed. The player never has taxi authority
// here. Keep the initial reverse aligned with the lead, ease to a complete
// stop at the surveyed handoff, then give the driver time to disconnect.
export const pushSeconds=11;
export function ease(t){
 const u=Math.max(0,Math.min(1,t));
 return u*u*(3-2*u);
}
// Last straight length, extra aft travel, lateral bow, yaw duration.
// Local metres in the stand frame, independent of assigned runway.
const bends={
 changi:[[12],[12,3,-16]],hongkong:[[12],[12,3,-16]],
 jfk:[[12],[8,9.5,-4]],lax:[[24],[12,0,-14,1,-4]],
 lga:[[24,0,4]],shuangliu:[[12,3],[12,18,-4]],
 pudong:[[12],[12,6,-16,1,5]],
};
export function pushPose({stand,handoff,airportId},elapsed,wide=false){
 const id=airportId.split("@")[0],profile=bends[id];
 const [length,aft=0,side=0,duration=1,lead=0]=profile?.[+wide]??profile?.[0]??[24];
 const dx=handoff.x-stand.x,dz=handoff.z-stand.z;
 const c=Math.cos(stand.yaw),t=Math.sin(stand.yaw);
 const delta=handoff.yaw-stand.yaw;
 const mirror=(id==='changi'&&Math.sin(delta)<0||id==='lga'&&Math.sin(delta)>0)?-1:1;
 // The tighter 125-degree LAX turn passes the adjacent narrow-body stand.
 const lateral=id==='lax'&&wide&&Math.cos(delta)<-.5?side+1:mirror*side;
 const turn=ease((elapsed-5)/4),bow=Math.sin(turn*Math.PI);
 const depth=dz*c-dx*t,straight=Math.max(0,depth-length);
 const u=Math.min(1,turn/duration);
 return offset(stand,(dx*c+dz*t)*turn+lateral*bow+lead*ease((elapsed-2)/3)*(1-turn),
  straight*ease(elapsed/5)+(depth-straight)*turn+aft*bow,
  Math.atan2(Math.sin(delta),Math.cos(delta))*u*u*(3-2*u));
}

// Vehicle meshes start at the front bumper and extend along local +Z.
export function towVehicle(p,nose,gap,time,night,id){
 return {...offset(p,0,nose-gap,Math.PI),kind:'tug',length:4,id,state:gap?'reverse':'work',
  lights:night,beacon:time%1.1<.48};
}

// Both paths are stored outward from the common release. Cut the corners
// before measuring arc length, then sample in either direction at taxi speed.
export function taxiTrack(stand,link,points){
 const start=aircraftPose(stand,link,link.length-link.taxi);
 let line=[start,offset(start,0,-6),...points];
 for(let i=0;i<3;i++){
  const next=[start];
  for(let j=1;j<line.length;j++){
   const a=line[j-1],b=line[j];
   for(const t of [.25,.75])next.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
  }
  next.push(line.at(-1));
  line=next;
 }
 let length=0;
 for(let i=0;i<line.length;i++){
  const p=line[i],a=line[i-1]??p,b=line[i+1]??p;
  length+=Math.hypot(p.x-a.x,p.z-a.z);
  p.d=length;
  p.yaw=Math.atan2(b.x-a.x,a.z-b.z);
 }
 // Hold a few metres before the access vertex for nose gear clearance.
 return {line,length:length-5};
}
export function taxiPose(track,d,inbound=false){
 const {line}=track;
 let lo=0,hi=line.length-1;
 while(hi-lo>1){
  const m=(hi+lo)>>1;
  if(line[m].d<d)lo=m;else hi=m;
 }
 const a=line[lo],b=line[hi],t=Math.max(0,Math.min(1,(d-a.d)/(b.d-a.d)));
 const turn=b.yaw-a.yaw;
 return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,
  yaw:a.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*t+(inbound?Math.PI:0)};
}
