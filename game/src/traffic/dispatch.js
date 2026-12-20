import networks from '../airports/data/operations-network.json' with {type:'json'};
import {airportOf,airportBaseId} from '../airports/registry.js';
import {operationsPlan,serviceAt,vehicleLengths} from '../airports/airport-operations.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {servicePhase,serviceFleet} from './service.js';
import {aircraftPose,roadPose,offset} from './routes.js';
import {departureOf} from '../missions/ground.js';
import {ARRIVAL_TAXI} from '../missions/taxi-in.js';
import {aircraftArrival} from '../missions/aircraft-ground.js';

const links=new Map(Object.entries(networks).map(([id,n])=>[id,new Map(n.links.map(l=>[l.stand,l]))]));
const cache=new WeakMap();
const tick=.1;
const kinds=['baggage','patrol','van','bus'];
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
 if(g?.turnStarted||g?.runwayVacated)return [[...g.points.slice(g.routeIndex-1),g.stop]];
 const pack=ARRIVAL_TAXI[s.airportId];
 if(!pack)return [];
 const {stand,exits}=aircraftArrival(pack,s);
 return exits.map(e=>[...e.points,stand]);
}
function reservation(s,context){
 const g=s.ground;
 const key=[g?.stage,g?.exit,g?.turnStarted,g?.routeIndex,g?.entryIndex,g?.takeoffCleared,g?.stand].join('/');
 if(context.key!==key||context.points!==g?.points){
  context.key=key;
  context.points=g?.points;
  const routes=playerRoutes(s);
  for(const block of context.blocks){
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
  const link=links.get(id).get(stand.id);
  if(!link)continue;
  const samples=[];
  for(let d=0;d<link.length+4;d+=4)samples.push({...aircraftPose(stand,link,Math.min(d,link.length)),r:stand.span>36?36:24});
  for(let d=-10;d<=link.half*2+10;d+=2)samples.push({...roadPose(stand,link,d,1),r:4});
  blocks.push({stand,link,samples});
 }
 const radius=4+Math.max(...aircraftDefinition(s).geometry.silhouette.map(([x,,z])=>Math.hypot(x,z)));
 context={identity,blocks,stands:plan.stands,radius};
 cache.set(s,context);
 return context;
}

// Acquire the approach, intersection AND downstream berth atomically.
// No job holds one edge while waiting for another. Queued vehicles remain
// in their depot, with alternating dispatch at the two ends of the road.
function stepBlock(block,b,blocked,clock,serviceClock){
 const {stand,link}=block;
 const due=clock>=b.nextPlane;
 const idle=due&&servicePhase(stand,serviceClock)>=.85;
 // Both approaches can queue while the single track is closed. Reconsider
 // the oldest request on every tick, never evict an occupied crossing.
 const side=(b.requests[0]??Infinity)<=(b.requests[1]??Infinity)?0:1;
 const queued=clock>=b.requests[side];
 if(!b.owner&&!blocked){
  if(due&&idle){
   b.owner='aircraft';
   b.action='pushback';
   b.distance=0;
  }else if(queued&&!due){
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
  if(b.distance>=2*link.half+vehicleLengths[kinds[b.trip%kinds.length]]){
   b.trip++;
   b.owner=null;
   b.action='depot';
   b.requests[b.side]=clock+20;
  }
 }else if(b.action==='pushback'){
  b.distance=Math.min(link.length,b.distance+2*tick);
  if(b.distance===link.length){b.action='hold';b.hold=40;}
 }else if(b.action==='hold'){
  if(--b.hold===0)b.action='taxi';
 }else{
  b.distance=Math.max(0,b.distance-3*tick);
  if(b.distance<link.length-link.taxi)b.action='enter';
  if(!b.distance){
   b.owner=null;
   b.action='parked';
   b.nextPlane=clock+stand.period*2;
  }
 }
}

export function advanceTraffic(s,dt){
 const id=airportBaseId(s);
 if(!links.has(id)||s.historical){delete s.traffic;return;}
 const night=s.timeOfDay==='night',context=contextFor(s,id,night);
 if(!context){delete s.traffic;return;}
 let t=s.traffic;
 if(t?.identity!==context.identity||Math.abs(s.time-t.last-dt)>.1){
  t=s.traffic={identity:context.identity,airport:s.airportId,last:s.time,elapsed:0,ticks:0,delays:{},blocks:{}};
  for(const {stand} of context.blocks)t.blocks[stand.id]={
   owner:null,action:'parked',requests:[0,0],nextPlane:stand.phase%12,trip:0,distance:0,
  };
 }
 t.last=s.time;
 t.elapsed+=dt;
 while(t.elapsed+1e-9>=tick){
  t.elapsed-=tick;
  const time=++t.ticks*tick;
  reservation(s,context);
  const target={x:s.x+4*s.velocity.x,z:s.z+4*s.velocity.z};
  const near=p=>!s.airborne&&touches(p,s,target,p.r+context.radius+6);
  for(const block of context.blocks){
   const b=t.blocks[block.stand.id];
   // Deny new grants on reservation. A vehicle already on a validated
   // crossing clears its tail unless a real deviation threatens the block.
   const blocked=(block.reserved&&b.owner!=='vehicle')||
    (!s.airborne&&touches(block.stand,s,target,300)&&block.samples.some(near));
   stepBlock(block,b,blocked,time,time-(t.delays[block.stand.id]??0));
  }
  for(const stand of context.stands){
   const b=t.blocks[stand.id];
   const closing=time>=b?.nextPlane||b?.wait==='player'||(!s.airborne&&touches(stand,s,target,65+context.radius));
   const clock=time-(t.delays[stand.id]??0);
   if(b?.owner==='aircraft'||(closing&&servicePhase(stand,clock-tick)>=.85))
    t.delays[stand.id]=(t.delays[stand.id]??0)+tick;
  }
 }
}

// Legacy recordings without a dispatch snapshot retain their original jobs.
export function standTraffic(s,state,night){
 const t=state.traffic?.airport===state.airportId?state.traffic:null;
 const clock=t?t.ticks*tick-(t.delays[s.id]??0):state.time;
 const b=t?.blocks[s.id];
 const link=b&&links.get(airportBaseId(state)).get(s.id);
 if(b?.owner==='aircraft'){
  const plane=aircraftPose(s,link,b.distance);
  // Only stage a physical vehicle when its complete train fits beside
  // the sweep. Shorter spurs keep requests in the depot until granted.
  const side=b.requests[0]<=b.requests[1]?1:-1;
  if(b.wait!=='aircraft'||side!==link.side||link.half<s.radius+4)return {plane};
  return {plane,road:vehicle(s,link,b,side,0,state,night,'hold')};
 }
 if(!t){
  const job=serviceAt(s,clock,night);
  return {job,jobs:job.state==='idle'?[]:[{...job,...offset(s,job.x,job.z,-job.side*Math.PI/2)}]};
 }
 const jobs=serviceFleet(s,clock,night);
 if(b?.owner!=='vehicle')return {jobs};
 return {jobs,road:vehicle(s,link,b,b.side?-1:1,b.distance,state,night,b.wait==='player'?'hold':'enter')};
}
function vehicle(s,link,b,side,d,state,night,action){
 const kind=kinds[b.trip%kinds.length];
 return {...roadPose(s,link,d,side),id:s.id+'/road/'+kind,kind,length:vehicleLengths[kind],
  lights:night,beacon:state.time%1.1<.48,state:action};
}
