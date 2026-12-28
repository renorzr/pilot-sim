import {offset,taxiTrack} from '../../game/src/traffic/routes.js';
import {serviceTrack,servicePose} from '../../game/src/traffic/service-tracks.js';
import {vehicleLengths} from '../../game/src/airports/airport-operations.js';

// Reserve a stand-aligned box around the complete sweep, not just the
// tyre paths. 10 cm axle samples move even the outer cab corner < 20 cm.
// Include bumper overhangs and 12 cm interpolation/sampling allowance.
export function serviceBounds(l,track){
 const length=vehicleLengths[l.kind],width=l.kind==='catering'?1.22:1.18;
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
 function include(p){
  left=Math.min(left,p.x);right=Math.max(right,p.x);
  top=Math.min(top,p.z);bottom=Math.max(bottom,p.z);
 }
 if(track){
  for(let i=0;i<=Math.ceil(track.length*10);i++){
   const p=servicePose(track,i/10);
   for(const x of [-width-.12,width+.12])for(const z of [-.15,length+.15])include(offset(p,x,z));
  }
 }else{
  include({x:l.side*(l.dock-.05),z:l.z-width});
  include({x:l.side*(l.home+length+.05),z:l.z+width});
 }
 return {left,right,top,bottom};
}

function box(s,l,track){
 const {left,right,top,bottom}=serviceBounds(l,track);
 const w=(right-left)/2,h=(bottom-top)/2;
 const p=offset(s,left+w,top+h);
 return {...p,w,h,r:Math.hypot(w,h),axes:[[Math.cos(p.yaw),Math.sin(p.yaw)],[-Math.sin(p.yaw),Math.cos(p.yaw)]]};
}
function overlaps(a,b){
 const dx=a.x-b.x,dz=a.z-b.z;
 if(Math.hypot(dx,dz)>a.r+b.r+.1)return false;
 function extent({axes:[u,v],w,h},x,z){
  return w*Math.abs(x*u[0]+z*u[1])+h*Math.abs(x*v[0]+z*v[1]);
 }
 return [...a.axes,...b.axes].every(([x,z])=>Math.abs(dx*x+dz*z)<extent(a,x,z)+extent(b,x,z)+.1);
}

// Reserve after allocating all straight jobs. Even a wave on another
// seed, a returning road van or an independent response crew can coexist.
export function addServiceRoads({stands,bays,departures,players,response,links,taxi,nearby,
 runways,structures,routes,nearest,distance,apron,surface,midfield}){
 const jobs=[],reserved=new Map();
 function add(s,lanes,player=false){
  for(const l of lanes){
   reserved.set(l,box(s,l));
   jobs.push({s,l,player});
  }
 }
 for(const s of stands)add(s,bays[s.id]);
 for(const [ref,s] of Object.entries(departures))add(s,players[ref],true);
 for(const l of response)reserved.set(l,box(l.base,l));
 const active=links.find(b=>b.stand.id===taxi.stand);
 const taxiLines=taxi.paths.map(path=>taxiTrack(active.stand,active.link,path.map(([x,z])=>({x,z}))).line);
 for(const {s,l,player} of jobs){
  const options=player?l.kind==='van'?['exit',-1]:l.kind==='tug'?[1]:[]:
   ['stairs','tug','fuel'].includes(l.kind)?[-4,-2]:[];
  if(!options.length||l.home<9)continue;
  const local=nearby(s,structures),path=nearby(s,routes);
  const taxiSegments=nearby(s,taxiLines);
  const others=stands.filter(q=>q!==s&&distance(s,q)<130);
  const blocks=links.filter(q=>distance(s,q.stand)<320).flatMap(q=>q.samples);
  function clear(b){
   for(const [other,area] of reserved)if(other!==l&&overlaps(b,area))return false;
   // Check the perimeter and interior on a <= 1 m grid. Include the
   // original stand's own road crossing and both through-taxi paths.
   const close=blocks.filter(q=>distance(q,b)<b.r+q.r+2);
   const taxi=taxiSegments.filter(line=>nearest(b,[line])<b.r+26);
   const obstacles=local.filter(line=>nearest(b,[line])<b.r+2);
   const playerPaths=path.filter(line=>nearest(b,[line])<b.r+50);
   const nx=Math.ceil(2*b.w),nz=Math.ceil(2*b.h);
   for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
    const p=offset(b,b.w*(2*i/nx-1),b.h*(2*j/nz-1));
    if(!(apron(p.x,p.z)||midfield(p.x,p.z)||player&&surface(p.x,p.z)||
       s.bridge&&distance(p,s)<s.radius-1))return false;
    if(nearest(p,runways,90)<86||nearest(p,obstacles,4)<1.5||others.some(q=>distance(p,q)<q.radius+1)||
       !player&&nearest(p,playerPaths,52)<49||
       close.some(q=>distance(p,q)<q.r+1)||nearest(p,taxi,30)<25)return false;
   }
   return true;
  }
  for(const route of options){
   const track=serviceTrack(l,route);
   if(!track)continue;
   const area=box(s,l,track);
   if(!clear(area))continue;
   l.route=route;
   // Retain the straight fallback even when the exit ends in a different bay.
   reserved.set(track,area);
   break;
  }
 }
}
