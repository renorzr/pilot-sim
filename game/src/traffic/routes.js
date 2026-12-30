import {coupling} from './tractors.js';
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
function curve({stand,handoff,airportId,noseReach=0,pushBend},parameter,wide){
 const id=airportId.split("@")[0],profile=bends[id];
 const [length,aft=0,side=0,duration=1,lead=0]=pushBend??profile?.[+wide]??profile?.[0]??[24];
 const dx=handoff.x-stand.x,dz=handoff.z-stand.z;
 const c=Math.cos(stand.yaw),t=Math.sin(stand.yaw);
 const delta=handoff.yaw-stand.yaw;
 const mirror=(id==='changi'&&Math.sin(delta)<0||id==='lga'&&Math.sin(delta)>0)?-1:1;
 // The tighter 125-degree LAX turn passes the adjacent narrow-body stand.
 const lateral=id==='lax'&&wide&&Math.cos(delta)<-.5?side+1:mirror*side;
 const turn=ease((parameter-5)/4),bow=Math.sin(turn*Math.PI);
 const depth=dz*c-dx*t,straight=Math.max(0,depth-length);
 const u=Math.min(1,turn/duration);
 const path=offset(stand,(dx*c+dz*t)*turn+lateral*bow+lead*ease((parameter-2)/3)*(1-turn),
  straight*ease(parameter/5)+(depth-straight)*turn+aft*bow,
  Math.atan2(Math.sin(delta),Math.cos(delta))*u*u*(3-2*u));
 // Keep the longer narrow-body nose on the same lead through the bend.
 const extension=wide?0:Math.max(0,noseReach-12.3);
 return extension?offset(path,0,extension*bow):path;
}

// Reparameterise the surveyed curve by travel, charging for angular
// motion too. A 5 m/s cruise slows down through tight turns. Ramp speed
// linearly for two seconds at either end without stopping at the join.
const profiles=new WeakMap();
const samples=3600;
export function pushProfile(route,wide=false){
 let pair=profiles.get(route);
 if(!pair)profiles.set(route,pair=[]);
 if(pair[+wide])return pair[+wide];
 const times=new Float64Array(samples+1);
 let prev=route.stand;
 for(let i=1;i<=samples;i++){
  const p=curve(route,9*i/samples,wide);
  times[i]=times[i-1]+Math.hypot(p.x-prev.x,p.z-prev.z,22*(p.yaw-prev.yaw))/5;
  prev=p;
 }
 const stop=times[samples]+2;
 const detach=stop+.9;
 const distance=wide?(route.airportId.split('@')[0]==='jfk'?57:53):30;
 const end=detach+distance/5+2;
 function parameter(seconds){
  if(seconds<=0)return 0;
  if(seconds>=stop)return 9;
  const t=rampTime(seconds,stop);
  let lo=0,hi=samples;
  while(hi-lo>1){
   const m=(lo+hi)>>1;
   if(times[m]<t)lo=m;else hi=m;
  }
  return 9*(lo+(t-times[lo])/(times[hi]-times[lo]))/samples;
 }
 return pair[+wide]={stop,detach,end,parameter,
  gap:t=>5*rampTime(Math.max(0,Math.min(t,end)-detach),end-detach)};
}
function rampTime(t,total){
 return t<2?t*t/4:t>total-2?total-2-(total-t)**2/4:t-1;
}
export function pushPose(route,elapsed,wide=false){
 return curve(route,pushProfile(route,wide).parameter(elapsed),wide);
}

// The track starts at the aircraft axle. Positive pin offsets include
// a hinged bar. Cache by immutable route so seeking and retries give
// the same steering as continuous playback, independent of render rate.
const towTracks=new WeakMap();

export function rollTug(yaw,previous,hitch,{rear,wheelbase,pin}){
 // Require zero lateral rear-axle travel at the midpoint heading.
 // Solve the half-angle equation for the known hitch displacement.
 const dx=hitch.x-previous.x,dz=hitch.z-previous.z;
 const across=dx*Math.cos(yaw)+dz*Math.sin(yaw);
 const forward=dx*Math.sin(yaw)-dz*Math.cos(yaw);
 const turn=2*Math.atan2(across,2*(rear+pin)+forward);
 const travel=forward*Math.cos(turn/2)+across*Math.sin(turn/2);
 return {yaw:yaw+turn,steer:Math.atan2(2*wheelbase*Math.sin(turn/2),travel)};
}
// Solve the two hinges successively. The drawbar rotates about the
// aircraft eye and the tractor rolls from the moving bumper pin.
export function rollingCoupler(spec){
 const drawbar={...spec,rear:spec.front},chassis={...spec,pin:0};
 let previous,bumper,yaw,barYaw;
 return hitch=>{
  let steer=0;
  if(!previous)barYaw=yaw=hitch.yaw+Math.PI;
  else if(spec.bar){
   barYaw=rollTug(barYaw,previous,hitch,drawbar).yaw;
   const joint=offset({...hitch,yaw:barYaw},0,spec.pin);
   ({yaw,steer}=rollTug(yaw,bumper,joint,chassis));
  }else{
   ({yaw,steer}=rollTug(yaw,previous,hitch,spec));
   barYaw=yaw;
  }
  if(spec.bar)bumper=offset({...hitch,yaw:barYaw},0,spec.pin);
  previous=hitch;
  return {yaw,barYaw,steer};
 };
}
export function coupledBody(hitch,yaw,barYaw,spec){
 return {...offset({...hitch,yaw:barYaw},0,spec.pin),yaw};
}
function towTrack(route,nose,stand,spec){
 const ai=!!stand,count=ai?Math.ceil(route.length/.05):samples;
 const step=(ai?route.length:9)/count;
 const headings=new Float64Array(count+1),steering=new Float64Array(count+1);
 const travel=new Float64Array(count+1),angles=new Float64Array(count+1),barYaw=new Float64Array(count+1);
 const roll=rollingCoupler(spec);
 let previous;
 for(let i=0;i<=count;i++){
  const pose=ai?aircraftPose(stand,route,Math.min(i*step,route.length)):curve(route,i*step,nose< -18);
  const hitch=offset(pose,0,nose);
  if(previous){
   const dx=hitch.x-previous.x,dz=hitch.z-previous.z;
   travel[i]=travel[i-1]+Math.hypot(dx,dz);
   const tangent=Math.atan2(-dx,dz)-pose.yaw;
   angles[i]=Math.atan2(Math.sin(tangent),Math.cos(tangent));
  }
  const wheel=roll(hitch);
  barYaw[i]=wheel.barYaw;
  headings[i]=wheel.yaw;
  steering[i]=wheel.steer;
  previous=hitch;
 }
 return {headings,steering,travel,angles,barYaw,step,count,exit:ai?null:route.tugExit??exitTurn(route,nose,headings[count],spec,barYaw[count])};
}
// Test the whole parked bumper segment against every taxi leg. The
// nearest turn can double back towards the natural side of the tug.
function exitTurn(route,nose,yaw,spec,barYaw){
 const {length:tugLength,pin}=spec;
 const {handoff,taxiPoints}=route,wide=nose< -18;
 const delta=yaw-handoff.yaw;
 const relative=Math.atan2(Math.sin(delta),Math.cos(delta));
 const quarter=(Math.sign(relative)||1)*Math.PI/2;
 const turn=quarter-relative;
 const start={...offset({...offset(handoff,0,nose),yaw:barYaw},0,pin),yaw};
 const profile=pushProfile(route,wide);
 function clears(angle){
  const parked=reverseArc(start,angle,profile.gap(profile.end),spec).body;
  for(let i=1;i<taxiPoints.length;i++){
   const a=taxiPoints[i-1],b=taxiPoints[i],dx=b.x-a.x,dz=b.z-a.z;
   for(const z of [0,tugLength/2,tugLength]){
    const q=offset(parked,0,z);
    const u=Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.z-a.z)*dz)/(dx*dx+dz*dz||1)));
    if(Math.hypot(q.x-a.x-dx*u,q.z-a.z-dz*u)<(wide?42:20))return false;
   }
  }
  return true;
 }
 for(const delta of [0,.08,-.08,.16,-.16,.24,-.24,.32,-.32,.48,-.48]){
  for(const candidate of [turn+delta,-quarter-relative+delta])if(clears(candidate))return candidate;
 }
 throw Error('No clear tug exit '+route.airportId+'/'+route.stand.ref+' '+spec.id);
}
function reverseArc(body,turn,gap,{rear,wheelbase,pin,limit},ai=false){
 // Withdraw the open jaws in a straight line before turning.
 const lead=Math.min(gap,Math.max(0,1-pin));
 body=offset(body,0,lead);
 gap-=lead;
 const radius=Math.max(3,wheelbase/Math.tan(limit));
 const k=ai&&Math.abs(turn)<=1.2?0:Math.sign(turn)/radius;
 const arc=ai?gap:Math.min(gap,radius*Math.abs(turn));
 const axle=offset(body,0,rear);
 const bend=k?offset(axle,(Math.cos(k*arc)-1)/k,Math.sin(k*arc)/k,k*arc):offset(axle,0,arc);
 const end=offset(bend,0,gap-arc);
 return {body:offset(end,0,-rear),steer:!gap||gap>arc?0:-Math.atan(k*wheelbase)};
}
function towGeometry(route,nose,spec,stand){
 const key=stand??route;
 let tracks=towTracks.get(key);
 if(!tracks)towTracks.set(key,tracks=new Map());
 const index=spec.id+'/'+nose;
 if(!tracks.has(index))tracks.set(index,towTrack(route,nose,stand,spec));
 return tracks.get(index);
}
export function recordedPush(route,nose,spec){
 const {stand,handoff,airportId,noseReach,pushBend}=route;
 return {stand,handoff,airportId,noseReach,pushBend,wide:nose< -18,tugExit:towGeometry(route,nose,spec).exit};
}
export function towVehicle(p,nose,gap,time,night,id,route,progress,spec,r,engaged=1,stand){
 const {headings,steering,travel,angles,barYaw,step,count,exit}=towGeometry(route,nose,spec,stand);
 const u=Math.min(count,Math.max(0,(stand?progress:pushProfile(route,nose< -18).parameter(progress))/step)),i=Math.min(count-1,Math.floor(u));
 const yaw=headings[i]+(headings[i+1]-headings[i])*(u-i);
 const hitch=offset(p,0,nose);
 let steer=u===count?0:steering[i]+(steering[i+1]-steering[i])*(u-i);
 const mix=a=>a[i]+(a[i+1]-a[i])*(u-i);
 const hinge=spec.bar?mix(barYaw)-yaw:0;
 let body=coupledBody(hitch,yaw,yaw+hinge,spec);
 if(gap){
  const angle=p.yaw+Math.PI-yaw;
  const turn=exit??Math.atan2(Math.sin(angle),Math.cos(angle));
  ({body,steer}=reverseArc(body,turn,gap,spec,!!stand));
 }
 return {...body,...coupling(spec,r,engaged),steer,hinge,travel:gap-mix(travel),noseTravel:-mix(travel),noseAngle:mix(angles)*engaged,kind:'tug',id,state:gap?'reverse':'work',
  lights:night,beacon:time%1.1<.48};
}

// Both paths are stored outward from the common release. Cut the corners
// before measuring arc length, then sample in either direction at taxi speed.
export function taxiTrack(stand,link,points){
 const start=aircraftPose(stand,link,link.length-link.taxi);
 return taxiPath(start,points);
}
export function taxiPath(start,points){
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
export function trackSegment(track,d){
 const {line}=track;
 let lo=0,hi=line.length-1;
 while(hi-lo>1){
  const m=(hi+lo)>>1;
  if(line[m].d<d)lo=m;else hi=m;
 }
 const a=line[lo],b=line[hi],t=Math.max(0,Math.min(1,(d-a.d)/(b.d-a.d||1)));
 return {a,b,t};
}
export function taxiPose(track,d,inbound=false){
 const {a,b,t}=trackSegment(track,d);
 const turn=b.yaw-a.yaw;
 return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,
  yaw:a.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*t+(inbound?Math.PI:0)};
}
