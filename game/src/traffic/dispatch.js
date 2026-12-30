import {stepRunway} from './runway-movements.js';
import {apronGear,tractors,chooseTractor} from './tractors.js';
import networks from '../airports/data/operations-network.json' with {type:'json'};
import {airportOf,airportBaseId} from '../airports/registry.js';
import {operationsPlan,serviceAt,vehicleLengths} from '../airports/airport-operations.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {towTrack,approachTrack,TOW_APPROACH,TOW_EXIT} from './arrival-tow.js';
import {guideSUV} from './guide-suv.js';
import {guideContact} from './guide-contact.js';
import {apronChecks} from './tow-apron.js';
import {clearIneligibleGuides,guideOnDuty,stepGuide} from './follow-me.js';
import {serviceEnd,servicePhase,serviceFleet,playerTug,playerService,responseFleet} from './service.js';
import {coupledBody,aircraftPose,roadPose,offset,taxiPose,towVehicle,ease} from './routes.js';
import {departureOf} from '../missions/ground.js';
import {ARRIVAL_TAXI} from '../missions/taxi-in.js';
import {aircraftArrival} from '../missions/aircraft-ground.js';

const links=new Map(Object.entries(networks).map(([id,n])=>[id,new Map(n.links.map(l=>[l.stand,l]))]));
const cache=new WeakMap();
const tick=.1;
// Park on the side opposite the aircraft turn, as far into the
// validated ten-metre road extension as the entire shuttle permits.
const inset=10-vehicleLengths.van;
function touches(p,a,b,r){
 const x=b.x-a.x,z=b.z-a.z;
 const t=Math.min(1,Math.max(0,((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1)));
 return (p.x-a.x-t*x)**2+(p.z-a.z-t*z)**2<r*r;
}

// Route ownership follows the same commitment signal as selectArrivalExit.
// Until the turn, even an unassigned later exit must stay unobstructed.
export function playerRoutes(s){
 const g=s.ground;
 if(g&&!g.arrival){
  if(g.takeoffCleared)return [];
  const d=departureOf(s);
  if(!d)return [];
  if(g.entryCleared)return [d.entryPoints.slice(g.entryIndex-1)];
  if(['gate','leaving'].includes(g.stage))return [[d.stand,d.handoff,...d.taxiPoints,...d.entryPoints]];
  return [[...d.taxiPoints.slice(g.routeIndex-1),...d.entryPoints]];
 }
 if(g?.arrival&&['parking','parked'].includes(g.stage))return [];
 if(g?.tow?.start){
  const {line}=towTrack(g.tow),spec=tractors[g.tow.tractor],reach=spec.length;
  const sweep=line.filter((_,i)=>i%40===0);
  sweep.push(line.at(-1));
  const hitches=sweep.map(p=>coupledBody(offset(p,0,g.tow.nose),p.tugYaw,p.barYaw,spec));
  const approach=g.tow.bay?[g.tow.bay,...approachTrack(g.tow).line.slice().reverse()]:[];
  if(g.stage==='tow-adjust')sweep.push(s);
  return [sweep,approach,[offset(hitches[0],0,reach+TOW_EXIT),...hitches.map(h=>offset(h,0,reach)),
   offset(hitches.at(-1),0,reach+TOW_APPROACH)]];
 }
 const bay=g?.tow?.bay?[[g.tow.bay,offset(g.tow.bay,0,tractors[g.tow.tractor].length)]]:[];
 if(g?.turnStarted||g?.runwayVacated)return [[...g.points.slice(g.routeIndex-1),g.stop],...bay];
 const pack=ARRIVAL_TAXI[s.airportId];
 if(!pack)return [];
 const {stand,exits}=aircraftArrival(pack,s);
 return [...exits.map(e=>[...e.points,stand]),...bay];
}
function reservation(s,context){
 const g=s.ground;
 const key=[g?.stage,g?.exit,g?.turnStarted,g?.routeIndex,g?.entryIndex,!!g?.tow?.start,g?.takeoffCleared,g?.stand].join('/');
 if(context.key!==key||context.points!==g?.points||context.tow!==g?.tow){
  context.tow=g?.tow;
  context.key=key;
  context.points=g?.points;
  const routes=playerRoutes(s);
  const handoff=g&&!g.arrival&&guideOnDuty(s)&&departureOf(s).handoff;
  for(const block of context.blocks){
   // Reserve the departure corridor before granting a new AI push. The
   // associated shuttle has its own crossing and can still run independently.
   const {stand}=block;
   if(stand.inbound){
    // Limit the additional reservation to jobs crossing the pickup area.
    // Drop it as the player releases those segments of the taxi route.
    if(handoff)block.approach??=[stand.outbound,stand.inbound].flatMap(track=>
     track.line.filter(p=>touches(p,handoff,handoff,80+context.radius+24)));
    block.taxiReserved=handoff&&block.approach.some(p=>routes.some(path=>
     path.some((b,i)=>touches(p,path[i-1]??b,b,context.radius+24))));
   }
   block.reserved=routes.some(path=>path.some((b,i)=>
    touches(block.stand,path[i-1]??b,b,300)&&block.samples.some(p=>
    touches(p,path[i-1]??b,b,p.r+context.radius))));
  }
 }
}
function contextFor(s,id,night){
 const identity=[s.airportId,s.airportLayout?.layoutId,s.operationsSeed,night,s.aircraft?.model].join('/');
 let context=cache.get(s);
 if(context?.identity===identity)return context;
 const plan=operationsPlan(airportOf(s),s.operationsSeed,night);
 if(!plan)return null;
 const blocks=[];
 for(const stand of plan.stands){
  const link=stand.crossing??links.get(id)?.get(stand.id);
  if(!link)continue;
  const samples=[];
  if(link.through)samples.push(...stand.outbound.line.map(p=>({...p,r:24})));
  else for(let d=0;d<link.length+4;d+=4)samples.push({...aircraftPose(stand,link,Math.min(d,link.length)),r:stand.span>36?36:24});
  for(let d=-10;d<=link.half*2+10;d+=2)samples.push({...roadPose(stand,link,d,1),r:4});
  blocks.push({stand,link,samples});
 }
 const radius=4+Math.max(...aircraftDefinition(s).geometry.silhouette.map(([x,,z])=>Math.hypot(x,z)));
 context={identity,plan,blocks,stands:plan.stands,radius};
 cache.set(s,context);
 return context;
}

// Snapshot the selected fleet and geometry once. A restored checkpoint may
// precede the first dispatch tick in this process, so recover its seeded plan.
export function dispatchedPlan(s){
 const context=cache.get(s);
 const plan=context&&context.identity===s.traffic?.identity?context.plan:
  operationsPlan(airportOf(s),s.operationsSeed,s.timeOfDay==='night');
 if(!plan)return null;
 const network=links.get(airportBaseId(s));
 return {...plan,stands:plan.stands.map(stand=>{
  const copy={...stand,crossing:stand.crossing??network?.get(stand.id)};
  // The UUBW through route starts at the stand itself. Keep only the
  // waypoint here, otherwise the stored route points back to its owner.
  if(stand.outbound?.line[0]===stand){
   const {x,z,yaw,d}=stand;
   copy.outbound={...stand.outbound,line:[{x,z,yaw,d},...stand.outbound.line.slice(1)]};
  }
  return copy;
 })};
}

// Acquire the approach, intersection AND downstream berth atomically.
// No job holds one edge while waiting for another. Queued vehicles remain
// in their depot, with alternating dispatch at the two ends of the road.
function stepBlock(block,b,blocked,clock,serviceClock){
 const {stand,link}=block;
 const due=stand.outbound&&!block.taxiReserved&&!b.queued&&clock>=b.nextPlane;
 b.taxiHeld=!!(block.taxiReserved&&!b.queued&&b.owner!=='aircraft'&&clock>=b.nextPlane);
 const idle=due&&servicePhase(stand,serviceClock)>=serviceEnd;
 // A due plane may close the next outbound trip, never the return.
 const side=b.trip%2; // One physical shuttle, reverse on the return leg.
 const queued=clock>=b.requests[b.owner==='vehicle'?1-side:side];
 if(!b.owner&&!blocked){
  if(due&&idle&&!side){
   b.owner='aircraft';
   b.action='dock';
   b.tractor=dispatchTractor(stand).id;
   b.hold=40;
   b.distance=0;
  }else if(queued&&(!due||side)){
   b.side=side;
   b.requests[side]=null;
   b.owner='vehicle';
   b.action='cross';
   b.distance=0;
  }
 }
 b.wait=blocked?'player':b.owner==='aircraft'&&queued?'aircraft':
  due&&b.owner!=='aircraft'?(b.owner??'service'):b.owner==='vehicle'&&queued?'opposing':null;
 if(blocked||!b.owner)return;
 if(b.owner==='vehicle'){
  b.distance+=4*tick;
  if(b.distance>=2*(link.half+inset)+vehicleLengths.van){
   b.trip++;
   b.owner=null;
   b.action='depot';
   b.requests[b.side]=clock+20;
  }
 }else if(b.action==='dock'){
  if(--b.hold===0)b.action='pushback';
 }else if(b.action==='pushback'){
  b.distance=Math.min(link.length,b.distance+2*tick);
  if(b.distance===link.length){b.action='disconnect';b.hold=40;}
 }else if(b.action==='disconnect'){
  if(--b.hold===0)b.action='taxi';
 }else if(b.action==='taxi'){
  const join=link.length-link.taxi;
  b.distance=Math.max(join,b.distance-4*tick);
  if(b.distance===join){b.action='outbound';b.route=0;}
 }else if(b.action==='outbound'){
  b.route=Math.min(stand.outbound.length,b.route+taxiSpeed(stand.outbound,b.route)*tick);
  if(b.route===stand.outbound.length){
   // One terminal slot. No runway grant and no further departure until
   // the scene changes. The cleared stand is now reserved for an arrival.
   b.queued=true;
   if(link.through){b.owner=null;b.action='parked';return;}
   b.action='exit';b.route=stand.inbound.length;b.hold=30;
  }
 }else if(b.action==='exit'){
  if(--b.hold===0)b.action='inbound';
 }else if(b.action==='inbound'){
  b.route=Math.max(0,b.route-taxiSpeed(stand.inbound,b.route)*tick);
  if(!b.route)b.action='enter';
 }else if(b.action==='enter'){
  b.distance=Math.max(0,b.distance-3*tick);
  if(!b.distance){
   b.owner=null;
   b.action='parked';
  }
 }
}
function crossingBlocked({stand,link},b,near){
 const direction=b.trip%2?-1:1;
 const extent=2*(link.half+inset)+vehicleLengths.van;
 const d=(direction<0?extent-b.distance:b.distance)-inset;
 // The bumper always faces the same way, including the return trip.
 for(let i=-vehicleLengths.van-1;i<=1;i++){
  if(near({...roadPose(stand,link,d+i,link.side),r:2}))return true;
 }
 return false;
}
function taxiSpeed(track,d){
 const turn=taxiPose(track,d+8).yaw-taxiPose(track,d-8).yaw;
 return Math.min(8,3+Math.min(d,track.length-d)*.15,8/(1+Math.abs(Math.sin(turn/2))*3));
}
function movingPlane(stand,link,b){
 if(b.action==='exit')return null;
 if(b.action==='outbound')return taxiPose(stand.outbound,b.route);
 if(b.action==='inbound')return taxiPose(stand.inbound,b.route,true);
 return aircraftPose(stand,link,b.distance);
}
function taxiBlocked(stand,b,near){
 const inbound=b.action!=='outbound';
 const track=inbound?stand.inbound:stand.outbound;
 // Reserve through the next crossing plus stopping space before advancing.
 for(let i=0;i<=50;i+=5){
  if(near({...taxiPose(track,b.route+(inbound?-i:i)),r:24}))return true;
 }
 return false;

}

// The guide yields to jobs already in motion. Check the same transformed
// poses used for rendering, including parked trailers and queued aircraft.
function vehicleHits(p,v,margin){
 if(!v)return false;
 const end=offset(v,0,v.length),r=margin+(v.width??2)/2;
 return touches(p,v,end,r)||v.bar>0&&touches(p,v,offset({...v,yaw:v.yaw+(v.hinge??0)},0,-v.bar),margin+.14);
}
function occupied(s,context,p,night){
 const near=(a,r)=>a&&Math.hypot(a.x-p.x,a.z-p.z)<r;
 const vehicle=v=>vehicleHits(p,v,5);
 if(vehicle(playerTug(s,night))||playerService(s,night).some(vehicle)||
    responseFleet(context.plan,s.traffic.ticks*tick,night).some(vehicle))return true;
 for(const stand of context.stands){
  if(!stand.outbound&&!near(stand,320))continue;
  const {plane,road,jobs,tug,queued,vacant}=standTraffic(stand,s,night);
  if(near(queued,30)||!vacant&&near(plane??stand,stand.span>36?38:27)||
     vehicle(road)||vehicle(tug)||jobs.some(vehicle))return true;
 }
 return false;
}

// Grant the entire manoeuvre before moving the tug out of its bay. Include
// the escort after withdrawal and vehicles already inside a reserved block.
export function towOccupied(s,job=s.ground.tow){
 if(s.traffic?.guide||s.traffic?.parkedGuides?.some(car=>car.yieldDistance))return true;
 const night=s.timeOfDay==='night';
 const vehicles=[...(s.traffic?.parkedGuides??[])],planes=[];
 if(s.traffic?.blocks){
  const context=contextFor(s,airportBaseId(s),night);
  vehicles.push(...responseFleet(context.plan,s.traffic.ticks*tick,night));
  for(const stand of context.stands){
   if(!stand.outbound&&!touches(job.stop,stand,stand,220))continue;
   const {road,tug,jobs,plane,queued}=standTraffic(stand,s,night);
   vehicles.push(road,tug,...jobs);
   if(plane)planes.push(plane);
   if(queued)planes.push(queued);
  }
 }
 return conflicts(s,job,vehicles,planes.filter(p=>touches(job.stop,p,p,160)));
}

function conflicts(s,job,vehicles,planes=[]){
 const spec=tractors[job.tractor];
 const near=vehicles.filter(v=>v&&touches(job.stop,v,v,120+v.length));
 if(!near.length&&!planes.length)return false;
 const blocked=(p,r)=>near.some(v=>vehicleHits(p,v,r))||planes.some(q=>touches(p,q,q,r+25));
 const tug=p=>{
  for(let d=-spec.bar;d<=spec.length+1;d++)if(blocked(offset(p,0,d),spec.width/2+.8))return true;
  return false;
 };
 const hull=aircraftDefinition(s).geometry.silhouette;
 if(s.ground.stage==='tow-adjust'){
  // The tug stays in the bay until the aircraft has taxied to the
  // proposed pickup and stopped. Reserve both motions before taxiing.
  const d=Math.hypot(job.start.x-s.x,job.start.z-s.z);
  for(let i=0;i<=Math.ceil(d/.25);i++){
   const p=offset(s,0,-Math.min(d,i*.25));
   if(hull.some(([x,,z])=>blocked(offset(p,x,z),3)))return true;
  }
 }
 if(['tow-stop','tow-adjust','tow-dock'].includes(s.ground.stage)){
  const path=approachTrack(job);
  // Do not hold an aircraft for traffic crossing behind the tractor.
  const v=job===s.ground.tow&&s.ground.stage==='tow-dock'?playerTug(s,false):null;
  if(!v||v.state==='reverse'){
   for(let d=v?v.travel-(job.initialTravel??0):0;d<=job.backup;d++)if(tug(offset(job.bay,0,d)))return true;
  }
  const left=v&&v.state!=='reverse'?v.travel-(job.initialTravel??0)+job.approachDistance:path.length;
  if(path.line.some(p=>p.d<=left&&tug(p)))return true;
 }
 const {line}=towTrack(job);
 for(let i=0;i<line.length&&line[i].d<=job.left+.65;i+=8){
  const p=line[i],body=coupledBody(offset(p,0,job.nose),p.tugYaw,p.barYaw,spec);
  if(tug(body)||hull.some(([x,,z])=>blocked(offset(p,x,z),3)))return true;
  if(!i)for(let d=1;d<=TOW_EXIT+1;d++)if(tug(offset(body,0,d)))return true;
 }
 return false;
}

// Preserve the reserved manoeuvring space independently of physical contact.
function guideClearance(s,car){
 return apronChecks(s,{length:car.length,width:2.6,track:2.6,front:0,rear:car.length,height:3.6,bar:0}).tug;
}

// A van stopped on a blocked withdrawal can give up its active route
// on safe apron pavement. Its body stays in the sweep checks and can
// still be directed to move by the dispatcher.
export function holdBlockedGuide(s){
 const t=s.traffic,car=t?.guide;
 if(car?.state!=='hold'||car.speed||car.reservation||!guideClearance(s,car)(car))return;
 delete car.points;
 car.state='standby';
 car.lights=car.beacon=false;
 (t.parkedGuides??=[]).push(car);
 delete t.guide;
}

// Find a straight, paved escape for a conflicting van. Check every
// half metre before granting it and recheck moving traffic live.
export function yieldForTow(s){
 const t=s.traffic,job=s.ground.tow;
 for(const car of t?.parkedGuides??[]){
  if(car.id!=='player/follow'||car.yieldDistance||!conflicts(s,job,[car]))continue;
  const clear=guideClearance(s,car);
  const night=s.timeOfDay==='night',context=contextFor(s,airportBaseId(s),night);
  let best=Infinity;
  for(const sign of [-1,1]){
   let previous=car;
   for(let d=.5;d<=30&&d<best;d+=.5){
    const q={...car,...offset(car,0,d*sign)};
    if(!clear(q)||guideContact(s,s,previous,q)||occupied(s,context,offset(q,0,car.length/2),night))break;
    if(!conflicts(s,job,[q])){
     best=d;car.yieldDistance=sign*d;break;
    }
    previous=q;
   }
  }
 }
}

function moveYieldingGuides(s,context,night,dt){
 for(const car of s.traffic.parkedGuides??[]){
  if(!car.yieldDistance)continue;
  const step=Math.sign(car.yieldDistance)*Math.min(Math.abs(car.yieldDistance),dt*3);
  const next=offset(car,0,step);
  if(occupied(s,context,offset(next,0,car.length/2),night)||guideContact(s,s,car,next)){
   delete car.yieldDistance;
  }else{
   Object.assign(car,next);
   car.yieldDistance-=step;
  }
  car.state=car.yieldDistance?'withdraw':'standby';
  car.speed=car.yieldDistance?3:0;
  car.lights=!!car.yieldDistance;
 }
}

// Do not place a guide inside a committed vehicle's clearance probe.
// With no guide yet, the owner can finish crossing the reserved route.
function stagingClear(s,context,p){
 if(!s.ground.arrival){
  const front=offset(p,0,-guideSUV.length/2),ahead=offset(front,0,-12);
  const near=q=>touches(q,front,ahead,q.r+7);
  for(const block of context.blocks){
   const b=s.traffic.blocks[block.stand.id];
   if(b.owner==='vehicle'&&crossingBlocked(block,b,near))return false;
   if((b.action==='outbound'||b.action==='inbound')&&taxiBlocked(block.stand,b,near))return false;
  }
  return true;
 }
 // Arrivals only have one staging attempt during rollout.
 for(const stand of context.stands){
  if(!stand.inbound)continue;
  for(const track of [stand.outbound,stand.inbound]){
   const line=track.line;
   for(let i=1;i<line.length;i++){
    if(touches(p,line[i-1],line[i],42))return false;
   }
  }
 }
 return true;
}

export function advanceTraffic(s,dt){
 const id=airportBaseId(s);
 const eventPlan=s.ural178&&airportOf(s).scenery.apronPlan;
 if(!links.has(id)&&!eventPlan||s.historical){delete s.traffic;return;}
 const night=s.timeOfDay==='night',context=contextFor(s,id,night);
 if(!context){delete s.traffic;return;}
 let t=s.traffic;
 if(t?.identity!==context.identity||(!eventPlan&&Math.abs(s.time-t.last-dt)>.1)){
  // A taxi skip advances the same airport's simulation clock. Preserve
  // committed runway flights across the cut while rebuilding apron jobs.
  const carry=t?.identity===context.identity&&s.time>t.last&&s.ground?.skipped?
   {runways:t.runways,runwaySerial:t.runwaySerial}:{};
  t=s.traffic={...carry,identity:context.identity,airport:s.airportId,last:s.time,elapsed:0,ticks:0,delays:{},blocks:{}};
  for(const {stand,link} of context.blocks)t.blocks[stand.id]={
   owner:null,action:'parked',requests:[0,0],nextPlane:stand.phase%12,trip:0,distance:0,
   ...(link.through?{owner:'aircraft',action:'outbound',route:0}:{}),
  };
 }
 const active=!eventPlan&&guideOnDuty(s);
 if(!active){delete t.guide;delete t.withdrawn;delete t.guideWaiting;}
 if(t.parkedGuides)clearIneligibleGuides(s);
 stepRunway(s,context,playerRoutes);
 t.last=s.time;
 t.elapsed+=dt;
 while(t.elapsed+1e-9>=tick){
  t.elapsed-=tick;
  const time=++t.ticks*tick;
  reservation(s,context);
  const target={x:s.x+4*s.velocity.x,z:s.z+4*s.velocity.z};
  const tug=!s.airborne&&s.ground&&playerTug(s,night);
  const near=p=>!s.airborne&&touches(p,s,target,p.r+context.radius+6)||
   vehicleHits(p,tug,p.r+2)||
   t.guide&&(touches(p,t.guide,offset(t.guide,0,-12),p.r+7)||
    t.guide.reservation?.path.some(q=>touches(p,q,q,p.r+7)))||
   t.parkedGuides?.some(q=>touches(p,q,q,p.r+7));
  for(const block of context.blocks){
   const b=t.blocks[block.stand.id];
   // Deny new grants on reservation. A vehicle already on a validated
   // crossing clears its tail unless a real deviation threatens the block.
   const travelling=['outbound','inbound','exit'].includes(b.action);
   // A van already inside a reserved block needs only its remaining
   // crossing clear, not every sample of the adjacent aircraft route.
   const clearing=b.owner==='vehicle'&&block.reserved&&(s.ground?.towIssue||t.guideWaiting);
   const blocked=clearing?crossingBlocked(block,b,near):travelling?taxiBlocked(block.stand,b,near):(block.reserved&&b.owner!=='vehicle')||
    ((!s.airborne&&touches(block.stand,s,target,300)||
     t.guide&&touches(block.stand,t.guide,t.guide,300)||
     tug&&touches(block.stand,tug,tug,300))&&block.samples.some(near));
   stepBlock(block,b,blocked,time,time-tick-(t.delays[block.stand.id]??0));
  }
  for(const stand of context.stands){
   const b=t.blocks[stand.id];
   const closing=stand.outbound&&!b?.taxiHeld&&!b?.queued&&time>=b?.nextPlane||b?.wait==='player'||(!s.airborne&&touches(stand,s,target,65+context.radius));
   const clock=time-(t.delays[stand.id]??0);
   if(b?.owner==='aircraft'||(closing&&servicePhase(stand,clock-tick)>=serviceEnd))
    t.delays[stand.id]=(t.delays[stand.id]??0)+tick;
  }
 }
 // Unlike the fixed-rate background jobs, the escort shares the aircraft
 // physics clock so a 100 ms dispatch tick cannot jump through the player.
 if(t.parkedGuides&&s.ground?.towIssue)moveYieldingGuides(s,context,night,dt);
 if(active&&(t.guide||s.ground.arrival||t.ticks>0))stepGuide(s,dt,p=>occupied(s,context,p,night),p=>stagingClear(s,context,p));
}

// The compiler reserves the full stand disc at every sample of the link.
const staging=3.4;
function dispatchTractor(s){
 const available=(s.span>36?36:24)+apronGear[s.type].z-staging;
 return chooseTractor(s.type,'dispatch',v=>Math.hypot(v.length+v.pin,v.width/2)<available,s.id);
}
// Legacy recordings without a dispatch snapshot retain their original jobs.
export function standTraffic(s,state,night){
 const t=state.traffic?.airport===state.airportId?state.traffic:null;
 const clock=t?t.ticks*tick-(t.delays[s.id]??0):state.ural178?0:state.time;
 const link=(t||state.ground)&&(s.crossing??links.get(airportBaseId(state))?.get(s.id));
 const b=link&&(t?.blocks[s.id]??{trip:0});
 const queued=b?.queued?taxiPose(s.outbound,s.outbound.length):null;
 if(!t&&!state.ground){
  const job=serviceAt(s,clock,night);
  return {job,jobs:job.state==='idle'?[]:[{...job,...offset(s,job.x,job.z,-job.side*Math.PI/2)}]};
 }
 const jobs=serviceFleet(s,clock,night);
 if(!b)return {jobs};
 const plane=b.owner==='aircraft'?movingPlane(s,link,b):null;
 const moving=b.owner==='vehicle',reverse=b.trip%2;
 const extent=2*(link.half+inset)+vehicleLengths.van;
 const progress=moving?Math.min(extent,b.distance):0;
 const d=(reverse?extent-progress:progress)-inset;
 const action=!moving||b.wait==='player'?'hold':reverse?'reverse':'enter';
 const road={...roadPose(s,link,d,link.side),id:s.id+'/road/van',kind:'van',length:vehicleLengths.van,
  lights:night,beacon:state.time%1.1<.48,state:action};
 const towing=['dock','pushback','disconnect'].includes(b.action);
 const dock=b.action==='dock',u=dock?40-b.hold:b.action==='disconnect'?b.hold:40;
 const gap=staging*ease(1-u/28),engaged=ease((u-28)/12);
 const gear=apronGear[s.type];
 const tug=towing?towVehicle(plane,gear.z,gap,state.time,night,s.id+'/tow',link,b.distance,tractors[b.tractor]??dispatchTractor(s),gear.r,engaged,s):null;
 return {jobs,plane,road,queued,tug,vacant:b.action==='exit'||!!(link.through&&queued)};
}
