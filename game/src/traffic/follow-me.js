import {is747} from '../aircraft/b747-controls.js';
import {guideSUV} from './guide-suv.js';
import {pushTractor} from './service.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';
import inventory from '../airports/data/airport-operations.json' with {type:'json'};
import {footprintEntry} from '../airports/dense-city-data.js';
import {sceneryFrame} from '../regions/scenery-frame.js';
import {airportBaseId,airportOf,runwayOf} from '../airports/registry.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {pavement} from '../airports/pavement.js';
import {runwayStrips} from '../terrain/runway-surface.js';
import {departureOf,departureProgress,departureTaxiDistance,FOLLOW_ME_EXEMPT_DISTANCE_M,groundRoute} from '../missions/ground.js';
import {offset,pushPose,pushProfile,taxiPose,towVehicle} from './routes.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const plans=new WeakMap();
// The recorder needs the actual lane, including an old lane retained after
// an exit change. Do not run pickup/withdrawal planning during a seek.
const drivers=new WeakMap();
export function guideRoute(car){return drivers.get(car);}
export function guideBeacon(time){return time%.84<.45;}
const surfaces=new WeakMap();
const {length}=guideSUV;
export const GUIDE_MAX_SPEED=50/3.6;

// A withdrawn van still occupies its bay after active guidance ends.
export function guideEligible(s){
 const g=s.ground;
 return !!g&&!g.skipped&&!s.goAround&&!s.airborne&&!s.historical&&!s.ural178&&
  (g.arrival||departureTaxiDistance(s)>FOLLOW_ME_EXEMPT_DISTANCE_M);
}

// Waiting and repositioning are physical traffic, even without a lead.
export function guideOnDuty(s){
 const g=s.ground;
 return !s.result&&guideEligible(s)&&(g.arrival?
  g.stage==='runway-exit'||g.stage==='taxi-in'||g.stage==='tow-stop'&&!!s.traffic?.guide:
  g.stage==='gate'||g.stage==='leaving'||g.stage==='taxi'&&g.standReleased);
}

export function guiding(s){
 const g=s.ground;
 const car=s.traffic?.guide;
 return guideOnDuty(s)&&(!g.arrival||g.runwayVacated&&!!car&&car.d>=(car.join??0));
}

export function clearIneligibleGuides(s){
 const t=s.traffic;
 if(!t||guideEligible(s)&&!s.result)return;
 delete t.guide;
 delete t.withdrawn;
 delete t.parkedGuides;
}

// Keep the whole van, including intermediate headings, outside the painted
// shoulders and end extensions of *all* strips in the selected runway frame.
export function protectedArea(strips,p){
 return strips.some(r=>{
  const x=p.x-r.a.x,z=p.z-r.a.z,d=x*r.dx+z*r.dz;
  return d>=-44&&d<=r.length+44&&Math.abs(x*r.dz-z*r.dx)<=r.width/2+13;
 });
}

function project(p,a,b){
 const x=b.x-a.x,z=b.z-a.z;
 const t=clamp(((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1),0,1);
 return {d:a.d+(b.d-a.d)*t,error:Math.hypot(p.x-a.x-x*t,p.z-a.z-z*t)};
}

// Keep distances in the mission's frame. Smooth only the driver's position,
// so the pilot can cut a corner without sending the escort to another lane.
function centre(track,d){
 const a=taxiPose(track,d-4),b=taxiPose(track,d+4),p=taxiPose(track,d);
 return {x:(a.x+b.x+2*p.x)/4,z:(a.z+b.z+2*p.z)/4,yaw:Math.atan2(b.x-a.x,a.z-b.z)};
}
const radius=8;
export function guidePose(track,leg,d){
 if(d<=leg.turn)return centre(track,d);
 const u=d-leg.turn,arc=Math.min(u,radius*Math.abs(leg.angle));
 const angle=Math.sign(leg.angle)*arc/radius;
 const bend=offset(leg.origin,Math.sign(angle)*radius*(1-Math.cos(angle)),-radius*Math.abs(Math.sin(angle)),angle);
 return offset(bend,0,arc-u);
}

function parkingArea(airport){
 const base=airportBaseId(airport),frame=sceneryFrame(airportOf(base),airport);
 const stands=inventory[base].stands.map(frame.point);
 const buildings=[];
 for(const f of airport.data.osm.features){
  if(!f.tags?.building||f.tags.building==='no'||f.geometry.length<3)continue;
  const points=f.geometry.map(q=>airport.project(...q));
  const xs=points.map(p=>p.x),zs=points.map(p=>p.z);
  buildings.push({left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...zs),bottom:Math.max(...zs),
   rings:[points.flatMap(p=>[p.x,p.z])]});
 }
 const d=departureOf(airport.id);
 return {surface:pavement(airport,d?.handoff,d?.stand),stands,buildings};
}

function withdrawal(track,start,end,{surface,stands,buildings},strips,clearance){
 for(let turn=end-12;turn>start+65;turn-=4){
  const origin=centre(track,turn),probe=length/2+.4;
  for(const angle of [90,-90,65,-65,115,-115,45,-45]){
   const leg={start,turn,origin,angle:angle*Math.PI/180,end:turn+clearance+14};
   let safe=true;
   for(let i=.5;i<=leg.end-turn&&safe;i+=.5){
    const p=guidePose(track,leg,turn+i);
    if(protectedArea(strips,p)){safe=false;break;}
    for(const x of [-1.6,1.6])for(const z of [-probe,0,probe]){
     const q=offset(p,x,z);
     if(!surface(q.x,q.z))safe=false;
    }
   }
   if(!safe)continue;
   const p=guidePose(track,leg,leg.end);
   if(track.line.some((b,i)=>i&&b.d>turn-80&&project(p,track.line[i-1],b).error<clearance))continue;
   const range=clearance+20;
   const nearby=buildings.filter(b=>origin.x>=b.left-range&&origin.x<=b.right+range&&
    origin.z>=b.top-range&&origin.z<=b.bottom+range);
   const bays=stands.filter(q=>distance(q,origin)<range+q.radius);
   let prev=origin;
   for(let i=1;i<=leg.end-turn&&safe;i++){
    const q=guidePose(track,leg,turn+i);
    if(bays.some(b=>distance(q,b)<b.radius+4)||
       nearby.some(b=>footprintEntry(prev,q,b.rings,0,1,3.5)!==null))safe=false;
    prev=q;
   }
   if(safe)return leg;
  }
 }
}

// Only a complete side-to-side passage on the assigned taxi line can
// confer crossing authority. Reject entries, longitudinal running and
// partial incursions (including the initial landing roll).
function crossings(track,strips){
 const spans=[];
 for(const strip of strips){
  const lateral=p=>(p.x-strip.a.x)*strip.dz-(p.z-strip.a.z)*strip.dx;
  for(let d=0;d<track.length;d+=2){
   if(!protectedArea([strip],taxiPose(track,d)))continue;
   const from=d-2;
   while(d<track.length&&protectedArea([strip],taxiPose(track,d)))d+=2;
   const a=lateral(taxiPose(track,from)),b=lateral(taxiPose(track,d));
   if(from<0||d>=track.length||a*b>=0||Math.min(Math.abs(a),Math.abs(b))<strip.width/2-6)continue;
   const sign=Math.sign(b);
   let valid=true;
   for(let u=from;u<=d;u++){
    const p=centre(track,u);
    if(Math.abs(lateral(p))<strip.width/2+3&&
      sign*(Math.sin(p.yaw)*strip.dz+Math.cos(p.yaw)*strip.dx)<.25)valid=false;
   }
   if(valid)spans.push({from,to:d,strip:strip.id});
  }
 }
 return spans.sort((a,b)=>a.from-b.from);
}
export function guideTrack(s,points=groundRoute(s)){
 const model=aircraftDefinition(s);
 if(!plans.has(points))plans.set(points,new Map());
 let track=plans.get(points).get(model.id);
 if(track)return track;
 const airport=airportOf(s),strips=runwayStrips(airport);
 if(!surfaces.has(airport))surfaces.set(airport,parkingArea(airport));
 const line=[];
 let total=0;
 for(const p of points){
  const a=line.at(-1);
  if(a)total+=distance(p,a);
  line.push({x:p.x,z:p.z,d:total,yaw:0});
 }
 track={line,length:total,legs:[]};
 track.crossings=crossings(track,strips);
 const clearance=Math.ceil(Math.max(...aircraftDefinition(s).geometry.silhouette.map(([x])=>Math.abs(x))))+6;
 // Do not ask a road vehicle to pivot on a backtracking survey vertex.
 const folds=new Set();
 for(let i=1;i<line.length-1;i++){
  const a=line[i-1],p=line[i],b=line[i+1];
  if((p.x-a.x)*(b.x-p.x)+(p.z-a.z)*(b.z-p.z)<-.45*(p.d-a.d)*(b.d-p.d))
   folds.add(Math.floor(p.d/2)*2);
 }
 let start=0;
 for(let d=0;d<total;d+=2){
  const last=d+2>=total;
  if(!last&&!folds.has(d)&&(!protectedArea(strips,taxiPose(track,d))||track.crossings.some(c=>d>=c.from&&d<=c.to)))continue;
  const end=last?total-(s.ground.arrival?45:10):d-8;
  if(end-start>40){
   const leg=withdrawal(track,start,end,surfaces.get(airport),strips,clearance);
   if(leg)track.legs.push(leg);
  }
  start=d+8;
 }
 plans.get(points).set(model.id,track);
 return track;
}

function arrivalProgress(s,{line}){
 const i=Math.min(s.ground.routeIndex,line.length-1);
 let best=project(s,line[i-1],line[i]);
 for(let j=i-1;j>0&&line[i-1].d-line[j].d<20;j--){
  const candidate=project(s,line[j-1],line[j]);
  if(candidate.error<best.error)best=candidate;
 }
 return best;
}

// Stage on the outbound centreline beyond the entire push envelope.
// Charge for the wing tips and intermediate rotation as well as the tug.
function pickupSlots(s,track,leg){
 if(track.slots)return track.slots;
 const route=departureOf(s),nose=aircraftContacts(s).nose[0].z,wide=nose< -18;
 const profile=pushProfile(route,wide),sweep=[],spec=pushTractor(s);
 const envelope=Math.max(...aircraftDefinition(s).geometry.silhouette.map(([x,,z])=>Math.hypot(x,z)))+5;
 for(let time=0;time<profile.end+.25;time+=.25){
  const plane=pushPose(route,time,wide);
  const tug=towVehicle(plane,nose,profile.gap(time),time,false,'',route,time,spec);
  sweep.push({time,plane,tug:offset(tug,0,(spec.length-spec.bar)/2)});
 }
 const airport=airportOf(s),strips=runwayStrips(airport),{surface}=surfaces.get(airport);
 const eye=aircraftDefinition(s).geometry.cockpitEye;
 const origin=offset(route.handoff,eye.x,eye.z);
 const start=project(route.handoff,track.line[0],track.line[1]).d;
 const stop=Math.min(leg.turn,(track.crossings[0]?.from??Infinity)-5);
 const slots=[];
 // Only extend beyond 60 m for a geometric obstruction (e.g. a widebody
 // wing sweep). Traffic must clear locally, never advance the search.
 const tugMargin=5+Math.hypot(spec.length+spec.bar,spec.width)/2;
 for(let gap=40;gap<=80&&start+gap<stop;gap++){
  if(gap>60&&slots.length)break;
  const d=start+gap,p=centre(track,d);
  // Some widebody push paths sweep across the taxi line early. Dispatch
  // only after the last conflicting sample, with time to appear before release.
  const last=sweep.findLast(q=>distance(q.plane,p)<=envelope||distance(q.tug,p)<=tugMargin);
  const ready=last?last.time+.25:0;
  if(ready>profile.end-2)continue;
  if(!vanClear(p,surface,strips))continue;
  const bearing=Math.atan2(p.x-origin.x,origin.z-p.z)-origin.yaw;
  // Leave room for the windscreen edges on an early bend.
  const forward=Math.cos(bearing)>Math.cos(24*Math.PI/180);
  slots.push({d,p,forward,gap,ready});
 }
 return track.slots=slots.sort((a,b)=>b.forward-a.forward||Number(!!a.ready)-Number(!!b.ready)||Math.abs(a.gap-50)-Math.abs(b.gap-50));
}

// Reserve room for the whole turning airframe up to the vacation line,
// including the van's half diagonal and the distance needed to accelerate.
function arrivalPickup(s,track,occupied,stagingClear){
 const boundary=runwayOf(s).width/2+40;
 const geometry=aircraftDefinition(s).geometry;
 const clearance=Math.max(...geometry.silhouette.map(([x,,z])=>Math.hypot(x,z)))+6;
 const airport=airportOf(s),strips=runwayStrips(airport),{surface}=surfaces.get(airport);
 const sweep=[];
 let vacated=0;
 while(vacated<track.length){
  const p=taxiPose(track,vacated);
  sweep.push(p);
  if(Math.abs(p.x)>boundary)break;
  vacated+=2;
 }
 for(const leg of track.legs){
  const first=Math.max(leg.start,vacated+48-geometry.cockpitEye.z);
  for(let d=first;d<leg.turn-12;d+=5){
   const p=centre(track,d);
   if(sweep.some(q=>distance(p,q)<clearance)||!stagingClear(p)||occupied(p))continue;
   if(track.crossings.some(c=>d>=c.from-6&&d<=c.to+10))continue;
   if(!vanClear(p,surface,strips))continue;
   return {leg,d};
  }
 }
}

function vanClear(p,surface,strips){
 // Retain the clearance margins used to select safe pickup slots.
 const probe=length/2+.3;
 for(const x of [-1.5,0,1.5])for(const z of [-probe,0,probe]){
  const q=offset(p,x,z);
  if(protectedArea(strips,q)||!surface(q.x,q.z))return false;
 }
 return true;
}

// Changing exit never changes the driver's lane. Measure the common
// approach to the stand backwards, allowing for survey rounding. If the
// lanes only meet at the stand, continue straight to the original bay.
function rendezvous(track,route,leg){
 const shift=route.length-track.length;
 let join=track.length;
 for(let d=join-2;d>=leg.start&&d+shift>=0;d-=2){
  if(distance(centre(track,d),centre(route,d+shift))>1)break;
  join=d;
 }
 return join+20<leg.turn?join+5:leg.end;
}

// From the 747 upper deck the rear sign clears the wipers at about 70 m
// forward of the eye. Ease off as the route turns across the nose, then
// open the gap again as the aircraft aligns with the outbound taxiway.
function upperDeckGap(s,car,eye,speed,gap){
 const dx=car.x-s.x,dz=car.z-s.z,c=Math.cos(s.yaw),t=Math.sin(s.yaw);
 const bearing=Math.atan2(Math.abs(dx*c+dz*t),dx*t-dz*c-eye);
 // Stay inside the taxi lesson's 95 m scoring window.
 const straight=s.levelId==='taxi'?92:eye+76+Math.min(10,speed*1.5);
 const turn=clamp((bearing-.12)/.9,0,1);
 return straight+(gap-straight)*turn;
}

export function stepGuide(s,dt,occupied,stagingClear=()=>true){
 const t=s.traffic,g=s.ground;
 let car=t.guide;
 const waiting=g.arrival&&!g.runwayVacated;
 // Never introduce a vehicle on vacation, after a cut or on a later leg.
 if(g.arrival&&!car&&(!waiting||g.turnStarted||t.withdrawn||s.time-g.since>dt+1e-6))return;
 const route=guideTrack(s),track=car?.points&&car.points!==g.points?guideTrack(s,car.points):route;
 const staging=!g.arrival&&!g.standReleased;
 const progressOnRoute=staging?{d:0,error:0}:g.arrival?arrivalProgress(s,route):departureProgress(s);
 const d=progressOnRoute.d+(track.length-route.length),error=progressOnRoute.error;
 const eye=-aircraftDefinition(s).geometry.cockpitEye.z;
 const speed=Math.hypot(s.velocity.x,s.velocity.z);
 const gap=eye+34+Math.min(14,speed*1.7);
 const key=[s.airportId,g.stand,g.exit,route.length].join('/');
 if(!car&&g.arrival){
  const slot=arrivalPickup(s,track,occupied,stagingClear);
  if(!slot)return;
  car=t.guide={key,points:g.points,start:slot.leg.start,d:slot.d,speed:0,id:'player/follow',kind:'follow',length,coverage:0};
 }
 const leg=track.legs.find(l=>car?l.start===car.start:d>=l.start&&d+eye+12<l.turn);
 if(!leg||t.withdrawn===key+'/'+leg.start)return;
 if(!car){
  if(error>24)return;
  const first=track.crossings.find(c=>c.to>d);
  let at=d+gap;
  if(staging){
   const slots=pickupSlots(s,track,leg);
   const elapsed=g.stage==='leaving'?s.time-g.since:0;
   const slot=slots.find(({p,ready})=>elapsed>=ready&&stagingClear(p)&&!occupied(p));
   if(!slot){
    t.guideWaiting=slots.length>0&&slots.every(q=>q.ready<=elapsed);
    return;
   }
   delete t.guideWaiting;
   at=slot.d;
  }
  if(first&&at>first.from-5){
   if(staging)return;
   at=first.from-5;
  }
  if(at>=leg.turn||at<d+eye+12||!staging&&occupied(centre(track,at)))return;
  const id=leg.start?'player/follow/'+leg.start:'player/follow';
  car=t.guide={key,start:leg.start,d:at,speed:0,id,kind:'follow',length};
  if(staging&&g.stage==='leaving')car.coverage=0;
 }
 if(g.arrival&&car.points&&car.key!==key){
  car.join=rendezvous(track,route,leg);
  car.key=key;
 }
 if(drivers.get(car)?.leg!==leg)drivers.set(car,{track,leg});
 const joining=car.d<car.join;
 const delta=car.d-d;
 const bend=guidePose(track,leg,car.d+12).yaw-guidePose(track,leg,car.d-4).yaw;
 const limit=GUIDE_MAX_SPEED/(1+2*Math.abs(Math.sin(bend/2)));
 const leaving=car.d>=leg.turn;
 const upperDeck=is747(s)&&!joining&&!waiting&&!leaving&&Number.isFinite(car.x)&&
  (g.arrival?g.stage==='taxi-in':g.stage==='taxi'&&g.standReleased);
 const spacing=upperDeck?upperDeckGap(s,car,eye,speed,gap):gap;
 let target=clamp(speed+(spacing-delta)*.45,0,limit);
 if(g.stage==='tow-stop')target=Math.min(8,limit);
 if(waiting)target=0;
 if(joining)target=Math.min(limit,Math.sqrt(7*(car.join-car.d)));
 if(staging||error>24||!upperDeck&&!g.arrival&&g.distance===0&&speed<.1)target=0;
 if(leaving)target=Math.min(8,Math.sqrt(7*(leg.end-car.d)));

 // Acquire the crossing and a clear downstream berth together, before
 // committing the front bumper. Once committed never wait on the strip.
 if(car.reservation&&car.d>=car.reservation.end)delete car.reservation;
 const crossing=track.crossings.find(c=>c.to+10>car.d&&c.from<leg.turn);
 let stop=Infinity;
 if(crossing&&!staging&&!car.reservation){
  stop=crossing.from-5;
  const remaining=stop-car.d;
  if(remaining<=car.speed**2/7+2&&target>0){
   const path=[];
   for(let u=stop;u<=crossing.to+24;u+=3)path.push(centre(track,u));
   if(!path.some(occupied)){
    car.reservation={end:crossing.to+10,path};
    stop=Infinity;
   }else target=Math.min(target,Math.sqrt(7*Math.max(0,remaining)));
  }
 }
 if(car.reservation)target=Math.max(7,target);
 let nextSpeed=Math.min(GUIDE_MAX_SPEED,clamp(target,Math.max(0,car.speed-3.5*dt),car.speed+2.8*dt));
 let next=Math.min(stop,leg.end,car.d+nextSpeed*dt);
 // The rendering anchor is the front bumper. On a bend it can travel
 // farther than the lane centre. Shorten the route step, never warp the pose.
 const pose=d=>offset(guidePose(track,leg,d),0,-length/2);
 const from=Number.isFinite(car.x)?car:pose(car.d);
 const budget=GUIDE_MAX_SPEED*dt;
 if(distance(from,pose(next))>budget){
  let lo=car.d,hi=next;
  for(let i=0;i<20;i++){
   const mid=(lo+hi)/2;
   if(distance(from,pose(mid))<=budget)lo=mid;else hi=mid;
  }
  next=lo;
 }
 const destination=guidePose(track,leg,next);
 // Check the full body through a changed exit's approach, including
 // intermediate headings. Only an existing crossing lease admits a strip.
 const rerouting=joining&&!leaving&&!car.reservation;
 if(next<=car.d||occupied(destination)||rerouting&&
    !vanClear(destination,surfaces.get(airportOf(s)).surface,runwayStrips(s))){
  nextSpeed=0;
  next=car.d;
 }
 Object.assign(car,pose(next),{
  d:next,speed:nextSpeed,state:nextSpeed<.1?'hold':leaving?'withdraw':joining||waiting?'join':'lead',
  // Ease into the distant scene during rollout, before the turn.
  lights:true,beacon:guideBeacon(s.time),coverage:Math.min(1,(car.coverage??1)+dt/2),
 });
 if(car.d>=leg.end){
  delete car.reservation;
  delete car.points;
  t.withdrawn=key+'/'+leg.start;
  // The job releases its lane. The body remains at the off-route bay
  // under normal scenery LOD until the scene changes or the pilot skips.
  (t.parkedGuides??=[]).push({...car,speed:0,state:'standby',lights:false,beacon:false});
  delete t.guide;
 }
}

// Read only an existing driver's plan. Diagnostics must never plan a new
// withdrawal path or project onto a different taxiway after an exit change.
export function guideStations(s){
 const g=s.ground,car=s.traffic?.guide;
 if(!g||!car||!g.routeIndex||(!g.arrival&&!g.standReleased))return null;
 const points=groundRoute(s);
 if(car.points&&car.points!==points)return null;
 const track=plans.get(points)?.get(aircraftDefinition(s).id);
 const leg=track?.legs.find(l=>l.start===car.start);
 if(!leg||car.d>=leg.turn||car.key!==[s.airportId,g.stand,g.exit,track.length].join('/'))return null;
 const {d}=g.arrival?arrivalProgress(s,track):departureProgress(s,points);
 return {aircraft:d,guide:car.d,length:track.length};
}
