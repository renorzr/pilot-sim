import {airportOf} from '../airports/registry.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {pavement} from '../airports/pavement.js';
import {runwayStrips} from '../terrain/runway-surface.js';
import {departureOf,groundRoute} from '../missions/ground.js';
import {offset,ease,taxiPose} from './routes.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const plans=new WeakMap();
const surfaces=new WeakMap();
const length=5;

export function guiding(s){
 const g=s.ground;
 return !s.airborne&&!s.result&&!s.historical&&g&&!g.skipped&&
  (g.arrival?g.runwayVacated&&g.stage==='taxi-in':g.standReleased&&g.stage==='taxi');
}

// Keep the whole van, including intermediate headings, outside the painted
// shoulders and end extensions of *all* strips in the selected runway frame.
function protectedArea(strips,p){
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
const peel=24;
function branch(track,start,side,u){
 const p=centre(track,start+u);
 return offset(p,side*ease(u/peel),0);
}
export function guidePose(track,leg,d){
 if(d<=leg.turn)return centre(track,d);
 const u=d-leg.turn,p=branch(track,leg.turn,leg.side,u);
 const a=branch(track,leg.turn,leg.side,u-.5),b=branch(track,leg.turn,leg.side,u+.5);
 p.yaw=Math.atan2(b.x-a.x,a.z-b.z);
 return p;
}
function withdrawal(track,start,end,surface,strips){
 for(let turn=end-peel;turn>start+10;turn-=5){
  for(const side of [14,-14,9,-9,6,-6]){
   const leg={start,turn,side,end:turn+peel};
   let safe=true,previous;
   for(let i=0;i<=peel&&safe;i++){
    const p=guidePose(track,leg,turn+i);
    if(protectedArea(strips,p)){safe=false;break;}
    if(previous&&(Math.cos(previous.yaw-p.yaw)<.975||distance(previous,p)<.55)){
     safe=false;break;
    }
    previous=p;
    for(const x of [-1.4,1.4])for(const z of [-2.7,0,2.7]){
     const q=offset(p,x,z);
     if(!surface(q.x,q.z))safe=false;
    }
   }
   if(safe)return leg;
  }
 }
}

export function guideTrack(s){
 const points=groundRoute(s);
 let track=plans.get(points);
 if(track)return track;
 const airport=airportOf(s),strips=runwayStrips(airport);
 if(!surfaces.has(airport)){
  const d=departureOf(s.airportId);
  surfaces.set(airport,pavement(airport,d?.handoff,d?.stand));
 }
 const line=[];
 let total=0;
 for(const p of points){
  const a=line.at(-1);
  if(a)total+=distance(p,a);
  line.push({x:p.x,z:p.z,d:total,yaw:0});
 }
 track={line,length:total,legs:[]};
 // Some authorised aircraft paths cross a second strip. End the road
 // authority before it and offer a fresh pickup on the far side.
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
  if(!last&&!folds.has(d)&&!protectedArea(strips,taxiPose(track,d)))continue;
  const end=last?total-(s.ground.arrival?45:10):d-8;
  if(end-start>40){
   const leg=withdrawal(track,start,end,surfaces.get(airport),strips);
   if(leg)track.legs.push(leg);
  }
  start=d+8;
 }
 plans.set(points,track);
 return track;
}

function progress(s,{line}){
 // Mission advances the target up to 14 m before the vertex.
 const i=Math.min(s.ground.routeIndex,line.length-1);
 let best=project(s,line[i-1],line[i]);
 for(let j=i-1;j>0&&line[i-1].d-line[j].d<20;j--){
  const candidate=project(s,line[j-1],line[j]);
  if(candidate.error<best.error)best=candidate;
 }
 return best;
}

export function stepGuide(s,dt,occupied){
 const t=s.traffic,g=s.ground,track=guideTrack(s);
 const {d,error}=progress(s,track);
 const eye=-aircraftDefinition(s).geometry.cockpitEye.z;
 const speed=Math.hypot(s.velocity.x,s.velocity.z);
 const gap=eye+34+Math.min(14,speed*1.7);
 const key=[s.airportId,g.stand,g.exit,g.since,track.length].join('/');
 let car=t.guide;
 if(car?.key!==key)car=null;
 delete t.guide;
 if(error>24)return;
 const leg=track.legs.find(l=>d>=l.start&&d+eye+12<l.end);
 if(!leg||t.withdrawn===key+'/'+leg.start)return;
 if(!car||car.start!==leg.start){
  if(d+gap>=leg.turn)return;
  car={key,start:leg.start,d:d+gap,speed:0,id:'player/follow',kind:'follow',length};
 }
 const delta=car.d-d;
 const bend=guidePose(track,leg,car.d+12).yaw-guidePose(track,leg,car.d-4).yaw;
 const limit=13/(1+2*Math.abs(Math.sin(bend/2)));
 const leaving=car.d>=leg.turn;
 const demand=leaving?Math.max(6,speed):Math.min(limit,speed+(gap-delta)*.45);
 // A closing aircraft takes priority over the comfortable bend speed.
 const target=delta<eye+26&&speed>1?Math.max(demand,speed+2):Math.max(0,demand);
 car.speed=clamp(target,car.speed-3.5*dt,car.speed+2.8*dt);
 car.d+=car.speed*dt;
 if(car.d>=leg.end){t.withdrawn=key+'/'+leg.start;return;}
 const p=guidePose(track,leg,car.d);
 const along=(p.x-s.x)*Math.sin(s.yaw)-(p.z-s.z)*Math.cos(s.yaw);
 const cross=Math.abs((p.x-s.x)*Math.cos(s.yaw)+(p.z-s.z)*Math.sin(s.yaw));
 if(distance(p,s)<eye+10||along<eye+9&&cross<15||occupied(p))return;
 Object.assign(car,offset(p,0,-length/2),{
  state:leaving?'withdraw':car.speed<.1?'hold':'lead',
  lights:true,beacon:s.time%.84<.45,coverage:Math.min(1,(leg.end-car.d)/5),
 });
 t.guide=car;
}
