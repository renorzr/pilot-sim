import {dispatchedPlan} from '../traffic/dispatch.js';
import {guideBeacon,guidePose,guideRoute} from '../traffic/follow-me.js';
import {towTrack} from '../traffic/arrival-tow.js';
import {offset,pushPose,taxiPose} from '../traffic/routes.js';
import {gearMotion} from '../traffic/tractors.js';
import {departureTeam,playerService,playerTug} from '../traffic/service.js';

// Times are absolute simulation seconds, except within a dispatch block,
// where the independent 10 Hz tick is authoritative. Lists are right-
// continuous: a grant (including removal) owns its exact observation time.
function indexAt(list,time){
 let lo=0,hi=list.length;
 while(lo<hi){
  const mid=(lo+hi)>>>1;
  if(list[mid][0]<=time)lo=mid+1;else hi=mid;
 }
 return lo-1;
}
function at(list,time){return list[indexAt(list,time)]?.[1];}

// Online piecewise-linear distance fitting. Keep the intersection of all
// slopes that satisfy the error bound back to the last fixed point. The
// movable endpoint is always a real observation. No sample history, even
// for a long pause. Fitting state is never part of the recording.
const fits=new WeakMap();
function add(points,time,value,tolerance=1e-8){
 if(!Number.isFinite(value))return;
 const last=points.at(-1);
 if(!last){points.push([time,value]);return;}
 if(time===last[0]){last[1]=value;return;}
 let fit=fits.get(points);
 if(!fit||value<fit.y+fit.min*(time-fit.x)||value>fit.y+fit.max*(time-fit.x)){
  fit={x:last[0],y:last[1],min:-Infinity,max:Infinity};
  fits.set(points,fit);
  points.push([time,value]);
 }else{
  last[0]=time;last[1]=value;
 }
 const dt=time-fit.x;
 fit.min=Math.max(fit.min,(value-fit.y-tolerance)/dt);
 fit.max=Math.min(fit.max,(value-fit.y+tolerance)/dt);
}
function read(points,time){
 const i=indexAt(points,time),a=points[i],b=points[i+1];
 if(!a||!b||a[0]===time)return a?.[1];
 return a[1]+(b[1]-a[1])*((time-a[0])/(b[0]-a[0]));
}

const groundKeys=['stage','since','stand','standReleased','arrival','tractor','skipped','towSkipped',
 'entryCleared','lineupComplete','takeoffCleared','towIssue','exit','runwayVacated'];
const blockKeys=['owner','action','trip','queued','tractor','wait','taxiHeld'];
const changed=(keys,a,b)=>keys.some(k=>a[k]!==b[k]);
const select=(keys,value)=>Object.fromEntries(keys.map(k=>[k,value[k]]));
const jobs=new WeakMap();
function recordGround(channel,s){
 const g=s.ground,list=channel.ground;
 let event=list.at(-1)?.[1];
 if(!g){
  if(event)list.push([s.time,null]);
  return;
 }
 const job=g.tow;
 if(!event||changed(groundKeys,event.fields,g)||event.coupled!==!!g.coupling||
    jobs.get(event)!==job||job?.reverse!==event.job?.reverse){
  // A job replacement (even at the same stand) owns a new approach curve.
  event={fields:select(groundKeys,g),coupled:!!g.coupling,job:job&&structuredClone(job),
   elapsed:[],left:[],speed:[]};
  if(!g.arrival&&g.tractor){
   const previous=list.at(-1)?.[1];
   event.team=previous?.fields.tractor===g.tractor&&previous.fields.stand===g.stand?
    previous.team:departureTeam(s);
  }
  if(g.towIssue)event.steering=g.steering;
  jobs.set(event,job);
  list.push([s.time,event]);
 }
 if(job?.start){
  add(event.elapsed,s.time,job.elapsed);
  add(event.left,s.time,job.left,.0005);
  add(event.speed,s.time,job.speed,.005);
 }
}
function readGround(channel,s,interpolating){
 const event=at(channel.ground,s.time);
 if(!event){delete s.ground;return;}
 const g=s.ground={...s.ground,...event.fields};
 if(event.job){
  g.tow=structuredClone(event.job);
  for(const key of ['elapsed','left','speed']){
   if(event[key].length)g.tow[key]=read(event[key],s.time);
  }
 }
 // The push curve can change direction inside one 50 ms player interval.
 // Preserve every measured endpoint and keep the hitch on the same curve.
 const route=event.team?.route;
 if(interpolating&&route&&event.coupled&&g.stage==='leaving')
  Object.assign(s,pushPose(route,s.time-g.since,route.wide));
 // A held tow must not interpolate toward the first resumed player
 // sample. Its position and nose steering stay at the blocked station.
 if(interpolating&&g.stage==='tow-in'&&g.towIssue&&event.job?.start){
  Object.assign(s,taxiPose(towTrack(event.job),g.tow.left));
  g.steering=event.steering;
 }
 // The loaded nose wheel uses the interpolated double-precision player
 // position. Use the stable job as the geometry cache key across seeks.
 const night=channel.night;
 const tow=playerTug(s,night,event);
 if(event.coupled&&tow)g.coupling=gearMotion(tow);
 s.recordedTraffic.tow=tow;
 s.recordedTraffic.crew=playerService(s,night,event.team);
}

function recordBlocks(epoch,t){
 const tick=t.ticks;
 for(const [id,b] of Object.entries(t.blocks??{})){
  const list=epoch.blocks[id]??=[];
  let move=list.at(-1)?.[1];
  if(!move||changed(blockKeys,move.fields,b)){
   move={fields:select(blockKeys,b),distance:[],route:[],hold:[]};
   list.push([tick,move]);
  }
  add(move.distance,tick,b.distance);
  add(move.route,tick,b.route,.002);
  add(move.hold,tick,b.hold);
 }
 for(const [id,delay] of Object.entries(t.delays??{})){
  const points=epoch.delays[id]??=[];
  if(!points.length&&tick>epoch.start)points.push([tick-1,0]);
  add(points,tick,delay);
 }
}
function readBlocks(epoch,t){
 for(const [id,list] of Object.entries(epoch.blocks)){
  const move=at(list,t.ticks);
  if(!move)continue;
  t.blocks[id]={...move.fields,distance:read(move.distance,t.ticks),
   route:read(move.route,t.ticks),hold:read(move.hold,t.ticks)};
 }
 for(const [id,points] of Object.entries(epoch.delays)){
  const delay=read(points,t.ticks);
  if(delay)t.delays[id]=delay;
 }
}

function recordRunways(list,time,movements=[]){
 const last=list.at(-1)?.[1]??[];
 const same=(m,i)=>last[i]?.id===m.id&&last[i].start===m.start&&last[i].cleared===m.cleared;
 if(last.length!==movements.length||!movements.every(same))
  list.push([time,movements.map((m,i)=>same(m,i)?last[i]:structuredClone(m))]);
}

const routes=new WeakMap();
function recordGuide(epoch,time,car,active){
 const list=epoch.guides[car.id]??=[];
 const moveRoute=active&&guideRoute(car);
 if(moveRoute&&!routes.has(moveRoute)){
  const {track:{line,length},leg}=moveRoute;
  routes.set(moveRoute,structuredClone({track:{line,length},leg}));
 }
 const route=routes.get(moveRoute);
 let move=list.at(-1)?.[1];
 const end=car.reservation?.end;
 const flashing=active&&car.beacon===guideBeacon(time);
 const beacon=flashing?null:car.beacon;
 if(!move||move.active!==active||move.route!==route||move.end!==end||
    move.car.key!==car.key||move.car.state!==car.state||move.car.lights!==car.lights||
    move.car.beacon!==beacon||move.car.join!==car.join){
  const {points,reservation,...fields}=car;
  move={active,end,route,car:{...fields,beacon},distance:[],speed:[],coverage:[],yieldDistance:[]};
  list.push([time,move]);
 }
 // Parked vans may be sent along a straight escape by the dispatcher.
 // A restored checkpoint may also precede the driver's first physics tick.
 if(move.route)add(move.distance,time,car.d,.0005);
 else if(car.state!=='standby'){
  const origin=move.car;
  add(move.distance,time,(car.z-origin.z)*Math.cos(origin.yaw)-(car.x-origin.x)*Math.sin(origin.yaw));
 }
 add(move.speed,time,car.speed,.01);
 add(move.coverage,time,car.coverage);
 add(move.yieldDistance,time,car.yieldDistance);
}
function recordGuides(epoch,time,t){
 if(t.guide)recordGuide(epoch,time,t.guide,true);
 for(const car of t.parkedGuides??[])if(car.id!==t.guide?.id)recordGuide(epoch,time,car,false);
 for(const [id,list] of Object.entries(epoch.guides)){
  if(list.at(-1)[1]&&id!==t.guide?.id&&!t.parkedGuides?.some(c=>c.id===id))list.push([time,null]);
 }
}
function readGuides(epoch,time,t){
 for(const list of Object.values(epoch.guides)){
  const move=at(list,time);
  if(!move)continue;
  const car={...move.car};
  const d=read(move.distance,time);
  if(move.route){
   car.d=d;
   Object.assign(car,offset(guidePose(move.route.track,move.route.leg,d),0,-car.length/2));
  }else if(d)Object.assign(car,offset(car,0,d));
  for(const key of ['speed','coverage','yieldDistance'])if(move[key].length)car[key]=read(move[key],time);
  if(car.beacon===null)car.beacon=guideBeacon(time);
  if(move.end!=null)car.reservation={end:move.end};
  if(move.active)t.guide=car;else (t.parkedGuides??=[]).push(car);
 }
}

// Sampled frames share only frozen geometry, never mutable dispatch data.
function freezePlan(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  Object.freeze(value);
  for(const child of Object.values(value))freezePlan(child);
 }
 return value;
}

const writers=new WeakMap();
export function recordTraffic(segment,s){
 const channel=segment.trafficChannel??={version:1,airport:segment.airportId,
  layout:s.airportLayout?.layoutId,night:s.timeOfDay==='night',ground:[],epochs:[]};
 recordGround(channel,s);
 const t=s.traffic?.airport===s.airportId?s.traffic:null;
 let writer=writers.get(channel);
 if(t!==writer?.source||t&&t.ticks<writer.tick){
  const epoch=t?{start:t.ticks,clock:[],blocks:{},delays:{},guides:{},runways:[]}:null;
  if(t)channel.plan??=freezePlan(structuredClone(dispatchedPlan(s)));
  channel.epochs.push([s.time,epoch]);
  writer={source:t,epoch};
  writers.set(channel,writer);
 }
 if(!t)return;
 const {epoch}=writer;
 add(epoch.clock,s.time,t.ticks+(t.elapsed??0)*10);
 if(writer.tick!==t.ticks){
  recordBlocks(epoch,t);
  writer.tick=t.ticks;
 }
 recordRunways(epoch.runways,s.time,t.runways);
 recordGuides(epoch,s.time,t);
}

export function readTraffic(channel,s,interpolating){
 const epoch=at(channel.epochs,s.time);
 s.recordedTraffic={version:1,night:channel.night,eligible:channel.plan?.eligible,plan:epoch?freezePlan(channel.plan):null};
 s.recordedRunways=[];
 readGround(channel,s,interpolating);
 if(!epoch)return;
 const clock=read(epoch.clock,s.time),ticks=Math.floor(clock+1e-7);
 const t=s.traffic={airport:s.airportId,ticks,elapsed:Math.max(0,(clock-ticks)*.1),blocks:{},delays:{}};
 readBlocks(epoch,t);
 readGuides(epoch,s.time,t);
 s.recordedRunways=t.runways=structuredClone(at(epoch.runways,s.time)??[]);
}
