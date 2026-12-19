import {vehicleRange} from './city-light-profile.js';
import {Box3} from 'three';
import {lightRange} from './city-night-lighting.js';
import {trafficHash,trafficRandom,sampleRoadPath} from './road-data.js';
import {driver,drive} from './traffic-driver.js';
import {VEHICLE_TYPES,TRAFFIC_STEP,signalGreen} from './road-traffic.js';
import {REGION_ACTIVE_RADIUS,REGION_MINOR_RADIUS} from './regional-traffic-data.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),colors=[0xe7e5dd,0x989e9e,0x30383e,0x536e85,0x9b413b,0xccc4b3,0xd5d6d2,0x50585d,0x77877a];
// Each lane owns one ordered ring. Open ways recycle behind their endpoint
// fades. The last gap is split across the seam so both ends start clear.
function populate(lane,route,time){
 const n=lane.length*lane.density*.85,count=Math.min(Math.floor(lane.length/18),Math.floor(n)+(trafficRandom(lane.key,91)<n%1?1:0));
 const cars=lane.cars=[];
 if(!count)return;
 const p=lane.positions;
 lane.closed=Math.hypot(p[0]-p[p.length-3],p[2]-p[p.length-1])<3;
 lane.bounds=route.bounds;
 lane.start=time;
 lane.dt=0;
 lane.groupSpeed=lane.speed*(.78+.16*trafficRandom(lane.key,92));
 let free=lane.length,total=0;
 for(let i=0;i<count;i++){
  const seed=trafficHash(lane.key+':'+i),r=trafficRandom(seed,2),type=r<.55?0:r<.82?1:r<.93||!lane.major?2:r<.98?3:4;
  const weight=.06+trafficRandom(seed,27)**2;
  const car={id:'regional/'+lane.key+'/'+i,seed,type,...VEHICLE_TYPES[type],...driver(seed),
   color:trafficRandom(seed,4)<.08?0xc8a83d:colors[seed%colors.length],lane,major:lane.major,
   weight,s:0,move:0,previousBrake:0,previousSpeed:0,speed:0};
  car.speed=lane.speed*car.speedFactor;
  free-=car.length+car.clearance;
  total+=weight;
  cars.push(car);
 }
 const last=cars[count-1];
 let cursor=(last.clearance+free*last.weight/total)*(.12+.76*trafficRandom(lane.key,93));
 for(const v of cars){
  v.s=cursor+v.length/2;
  cursor+=v.length+v.clearance+free*v.weight/total;
 }
}

function stepSize(lane,focus){
 const b=lane.bounds;
 const d=b?Math.max(b[0]-focus.x,focus.x-b[2],b[1]-focus.z,focus.z-b[3]):0;
 if(d<(lane.dt===TRAFFIC_STEP?1650:1400))return TRAFFIC_STEP;
 return d<(lane.dt===1?3850:4300) ? .3 : 1;
}

function advanceLane(lane,time,focus){
 const {cars,length}=lane;
 if(time<lane.start+lane.dt)return;
 const dt=stepSize(lane,focus);
 // A settled distant group can advance by any number of whole seconds in
 // one translation. Only replay a bounded tail for inactive detailed lanes.
 if(lane.grouped){
  const steps=Math.floor(time-lane.start);
  for(const v of cars){
   v.s=(v.s+steps*v.move)%length;
   v.previousBrake=v.brake;
  }
  lane.start+=steps;
  if(dt===1)return;
  lane.dt=0;
  for(const v of cars)v.move=0;
 }else if(time-lane.start>12)lane.start=time-1;
 do{
  const initial=lane.dt===0&&!lane.grouped;
  for(const v of cars){
   v.s=(v.s+v.move)%length;
   v.previousSpeed=v.speed;
  }
  lane.start+=lane.dt;
  lane.dt=dt;
  lane.grouped=dt===1&&!lane.stops?.length;
  const group=lane.grouped;
  let minimum=lane.groupSpeed;
  if(group&&!initial)for(const v of cars)minimum=Math.min(minimum,v.speed+v.acceleration);
  if(lane.stops)for(const stop of lane.stops){
   // A coarse tick that straddles the end of green must not pass on red.
   stop.red=!signalGreen(stop.id,stop,lane.start)||!signalGreen(stop.id,stop,lane.start+dt-1e-6);
  }
  for(let i=0;i<cars.length;i++){
   const v=cars[i],leader=cars[(i+1)%cars.length];
   v.previousBrake=v.brake;
   if(group&&initial){
    v.move=lane.groupSpeed;
    v.speed=lane.groupSpeed;
    v.brake=0;
    continue;
   }
   const gap=leader.s-v.s;
   const room=cars.length===1?Infinity:(gap>0?gap:gap+length)-(leader.length+v.length)/2-v.clearance;
   let stop=Infinity;
   if(lane.stops)for(const light of lane.stops)if(light.red){
    const distance=light.line-v.s-v.length/2;
    stop=Math.min(stop,distance<-.001?distance+length:Math.max(0,distance));
   }
   if(group){
    // The slowest proposed movement is safe for every car. Only
    // spend the extra clearance when converging to group speed.
    const speed=clamp(lane.groupSpeed,v.speed-v.deceleration,v.speed+v.acceleration);
    v.move=Math.min(speed,minimum+Math.max(0,room));
    v.brake=v.move<v.speed-.35?1:0;
    v.speed=v.move;
    if(v.move!==lane.groupSpeed||v.brake)lane.grouped=false;
   }else v.move=drive(v,dt,lane.speed,room,leader.previousSpeed,stop);
  }
 }while(time>=lane.start+dt);
}

export function createRegionalFlow({clock,manifest,contains=()=>true,range=vehicleRange,maxVehicles=3600}){
 const vehicles=[],routes=new Map(),focus={x:0,z:0};let revision=0,lastTick=-1,lastX=Infinity,lastZ=Infinity;
 const recent=new Map();
 function remember(road){
  if(!road?.carsReady||!road.lanes.some(l=>l.cars.length)||routes.has(road.id)||nightRoutes.has(road.id))return;
  recent.set(road.id,road);
  if(recent.size>2048)recent.delete(recent.keys().next().value);
 }
 function ensureCars(route){
  if(route.carsReady)return;
  route.ensureLanes?.();
  route.carsReady=true;
  for(const lane of route.lanes)populate(lane,route,clock());
 }
 function add(route){
  if(routes.has(route.id))return;
  routes.set(route.id,nightRoutes.get(route.id)?.road??recent.get(route.id)??route);
  recent.delete(route.id);
  revision++;lastTick=-1;
 }
 function pose(v,out={},night=false){
  const lane=v.lane,time=clock();
  advanceLane(lane,time,focus);
  const alpha=clamp((time-lane.start)/lane.dt,0,1);
  const distance=(v.s+v.move*alpha)%lane.length;
  sampleRoadPath(lane,distance,out);
  out.brake=v.previousBrake+(v.brake-v.previousBrake)*alpha;
  out.fade=clamp((Math.hypot(out.x-manifest.center[0],out.z-manifest.center[1])-manifest.innerRadiusM)/150,0,1);
  if(!night){
   const d=Math.hypot(out.x-focus.x,out.z-focus.z),radius=v.major?REGION_ACTIVE_RADIUS:REGION_MINOR_RADIUS;
   out.fade*=clamp((radius-d)/(v.major?900:450),0,1);
  }
  if(!lane.closed)out.fade*=clamp(Math.min(distance,v.lane.length-distance)/Math.min(15,v.lane.length*.15),0,1);
  return out;
 }
 // Lamp tiles reference complete routes. A tile cut is never a new vehicle
 // origin. Keep the surface fleet and its collision grid independent.
 const nightRoutes=new Map(),owners=new Map(),populated=new Set();
 // Presentation only. Do not advance the lane or contact clock while
 // compensating for a delayed frame or a newly decoded light batch.
 let warming=false,now=0,lastFrame=performance.now();
 function retain(id,roads,initial=false){
  let ids=owners.get(id);
  if(!ids)owners.set(id,ids=new Set());
  for(const source of roads){
   const road=routes.get(source.id)??recent.get(source.id)??source;
   recent.delete(source.id);
   if(road.tunnel||ids.has(road.id))continue;
   ids.add(road.id);
   const existing=nightRoutes.get(road.id);
   if(existing){existing.refs++;continue;}
   ensureCars(road);
   const start=initial?-Infinity:now;
   const entry={road,refs:1,all:[],distant:[],bounds:new Box3()};
   nightRoutes.set(road.id,entry);
   for(const lane of road.lanes)for(const v of lane.cars){
    v.lightStart=start;
    entry.all.push(v);
    if(lightRange(v.major,v.seed,range)===range.arterial[1])entry.distant.push(v);
   }
   if(entry.all.length){
    for(const lane of road.lanes)entry.bounds.union(new Box3().setFromArray(lane.positions));
    entry.bounds.expandByScalar(12);
    populated.add(entry);
   }
   revision++;
  }
 }
 function release(id){
  for(const key of owners.get(id)??[]){
   const entry=nightRoutes.get(key);
   if(--entry.refs)continue;
   populated.delete(entry);
   nightRoutes.delete(key);
   remember(entry.road);
   revision++;
  }
  owners.delete(id);
 }
 const night={
  retain,release,prepare:ensureCars,lookup:id=>nightRoutes.get(id)?.road,
  reusable:id=>nightRoutes.get(id)?.road??recent.get(id),
  *candidates(camera,frustum){
   for(const {bounds,all,distant} of populated){
    if(!frustum.intersectsBox(bounds))continue;
    const distance=bounds.distanceToPoint(camera);
    if(distance<range.arterial[1])yield* distance>=range.local[1]?distant:all;
   }
  },
  advance(){
   const frame=performance.now();
   now+=clamp(frame-lastFrame,0,100);
   lastFrame=frame;
   if(warming)revision++;
   warming=false;
  },
  pose(v,out={}){
   pose(v,out,true);
   const weight=clamp((now-v.lightStart)/900,0,1);
   if(weight<1)warming=true;
   out.fade*=weight;
   return out;
  }
 };
 const point={};
 function update(position,force=false){
  focus.x=position.x;focus.z=position.z;const tick=Math.floor(clock()*10);
  if(!force&&tick===lastTick&&Math.hypot(lastX-focus.x,lastZ-focus.z)<15)return false;lastTick=tick;lastX=focus.x;lastZ=focus.z;
  const selected=[];
  for(const route of routes.values()){
   const b=route.bounds,radius=route.major?REGION_ACTIVE_RADIUS:REGION_MINOR_RADIUS;if(b&&Math.hypot(Math.max(b[0]-focus.x,0,focus.x-b[2]),Math.max(b[1]-focus.z,0,focus.z-b[3]))>radius)continue;
   ensureCars(route);for(const lane of route.lanes)for(const car of lane.cars){
   pose(car,point);if(point.fade<.015||!contains(point.x,point.z,car))continue;
   selected.push({car,score:Math.hypot(point.x-focus.x,point.z-focus.z)/(car.major?1.2:1)});
   }
  }
  selected.sort((a,b)=>a.score-b.score||a.car.seed-b.car.seed);vehicles.length=0;for(let i=0;i<Math.min(maxVehicles,selected.length);i++)vehicles.push(selected[i].car);revision++;return true;
 }
 function tiers(){
  const counts={near:0,medium:0,far:0};
  for(const v of vehicles)counts[v.lane.dt===1?'far':v.lane.dt===TRAFFIC_STEP?'near':'medium']++;
  return counts;
 }
 return{vehicles,night,routes,add,remove(id){const road=routes.get(id);if(routes.delete(id)){remember(road);revision++;lastTick=-1;}},pose,update,sync(){},get clock(){return clock();},get ticks(){return Math.floor(clock()*10)+revision;},get revision(){return revision;},stats:()=>({tiers:tiers(),vehicles:vehicles.length,routes:routes.size,focus:{...focus},maxVehicles,clock:clock()})};
}
