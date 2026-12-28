import {KT} from '../sim/constants.js';
import {airportOf} from '../airports/registry.js';
import {pavement} from '../airports/pavement.js';
import {vehicleLengths} from '../airports/airport-operations.js';
import {departureOf,taxiCutSeconds,taxiPoints} from '../missions/ground.js';
import {runwayStrips} from '../terrain/runway-surface.js';
import {offset,ease} from './routes.js';
import {towClearance} from './tow-clearance.js';

// All clocks are simulation seconds, including explicit taxi cuts. Planning
// never requests a lock or issues a clearance on the player's network.
const margin=6,rollTime=21,climbTime=6,approachTime=9;
const launchSpeed=68,landingSpeed=65,exitSpeed=12,radius=48;
const touchdown=230,stopTime=5;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const ramp=u=>ease(Math.max(0,Math.min(1,u)));

function near(p,a,b,r){
 const x=b.x-a.x,z=b.z-a.z;
 const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1)));
 return (p.x-a.x-t*x)**2+(p.z-a.z-t*z)**2<=r*r;
}
const nearPath=(p,path,r)=>path.some((b,i)=>near(p,path[i-1]??b,b,r));

// Integrate maximum acceleration first, then maximum sustained speed. Use
// ground velocity (including wind), never the commanded speed or NAV length.
function earliest(metres,speed,acceleration,limit=Infinity){
 const v=Math.max(0,speed),top=Math.max(limit,v);
 const seconds=(Math.min(top,Math.sqrt(v*v+2*acceleration*metres))-v)/acceleration;
 return seconds+Math.max(0,metres-(v+acceleration*seconds/2)*seconds)/top;
}
export function runwayWindow(s){
 const v=Math.max(s.airData.groundSpeed,Math.hypot(s.velocity.x,s.velocity.z));
 if(s.airborne){
  // Allow a direct turn, descent and full thrust even on a go-around.
  return earliest(Math.max(0,Math.hypot(s.x,s.z)-150),v,8,250);
 }
 const d=departureOf(s),g=s.ground;
 if(!d||!g||g.arrival||g.heldShort)return 0;
 if(g.stage==='skip')return taxiCutSeconds(s);
 const taxi=g.stage==='taxi',from=taxi?s:d.handoff;
 // 1.3 m/s² exceeds the fleet's taxi-limited thrust/mass. Do not
 // depend on speed reminders, braking, or pilots following the bends.
 const direct=earliest(Math.max(0,Math.min(distance(from,d.hold),distance(from,{x:0,z:0}))-45),taxi?v:0,1.3);
 // Even a future cut from the handoff must charge at least the chord.
 const cut=taxi?taxiCutSeconds(s):distance(from,d.hold)*KT/12;
 return Math.min(direct,cut);
}
export const hasRunwayWindow=(seconds,remaining)=>seconds>remaining+margin;

// Constant-radius turn tangent to the roll and to the straight exit stub.
// Store only these few parameters in checkpoints and the recording.
function exitPose(m,d){
 const angle=Math.min(m.angle,d/radius),along=d-radius*angle;
 const c=Math.cos(angle),u=Math.sin(angle);
 return {x:m.side*(radius*(1-c)+along*u),z:-m.station-radius*u-along*c,yaw:m.side*angle};
}
export function runwayPose(m,time){
 const p=localPose(m,time);
 return m.frame?{...p,...offset(m.frame,p.x,p.z,p.yaw)}:p;
}
function localPose(m,time){
 const t=m.start==null?0:Math.max(0,(time-m.start)+(m.advance??0));
 const pose={x:0,yaw:0,height:0,pitch:0};
 if(m.kind==='departure'){
  const u=Math.min(t,rollTime),air=t-u;
  const phase=m.start==null?'staged':air?'climb':t>rollTime-3?'rotate':'roll';
  return {...pose,phase,z:-m.station-launchSpeed*(u*u/(2*rollTime)+air)-.5*air*air,
   speed:launchSpeed*u/rollTime+air,pitch:.17*ramp((t-rollTime+3)/4),
   height:air<3?2*air*air:12*air-18};
 }
 const roll=t-approachTime,turn=roll-m.roll;
 if(roll<0)return {...pose,phase:'final',speed:landingSpeed,z:-touchdown-landingSpeed*roll,
  pitch:.035+.035*ramp(1+roll/3),height:roll< -2?(-roll-1)*3.4:.85*roll*roll};
 if(turn<0){
  const braking=Math.max(0,roll-m.coast);
  return {...pose,phase:'rollout',pitch:.07*(1-ramp(roll/3)),speed:landingSpeed-m.brake*braking,
   z:-touchdown-landingSpeed*roll+m.brake*braking*braking/2};
 }
 const left=Math.max(0,m.clear-t),slow=Math.min(stopTime,left);
 const d=m.length-exitSpeed*(left-slow+slow*slow/(2*stopTime));
 return {...pose,...exitPose(m,d),phase:left?'exit':'clear',speed:exitSpeed*slow/stopTime};
}

// Include the entire possible sweep of every job, even jobs that have
// not yet been dispatched. A runway movement can never block their locks.
function trafficFree(context,strip){
 const within=(p,r)=>near(p,strip.a,strip.b,r);
 const low=Math.min(strip.a.x,strip.b.x)-250,high=Math.max(strip.a.x,strip.b.x)+250;
 // Limit broad phase to the strip and its exit stubs. Keep the long
 // through-taxi chords even if both endpoints are outside the band.
 const lanes=[],routes=[],discs=[];
 function lane(base,l){
  const a=offset(base,l.side*l.dock,l.z),b=offset(base,l.side*(l.home+vehicleLengths[l.kind]),l.z);
  // Include the parallel service road and cab swing between the two.
  const bend=Math.abs(l.route??0);
  if(Math.min(a.x,b.x)<high+bend&&Math.max(a.x,b.x)>low-bend)lanes.push([a,b,bend]);
 }
 for(const s of context.stands){
  if(within(s,250))discs.push({p:s,r:Math.max(s.radius,40)});
  for(const l of s.bays)lane(s,l);
  if(s.outbound)for(const track of [s.outbound,s.inbound]){
   const line=track.line;
   for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i];
    if(Math.min(a.x,b.x)<high&&Math.max(a.x,b.x)>low)routes.push([a,b]);
   }
  }
 }
 for(const {base,lane:l} of context.plan.response)lane(base,l);
 for(const block of context.blocks)for(const q of block.samples)if(within(q,250))discs.push({p:q,r:q.r+10});
 return (p,r)=>!discs.some(q=>near(p,q.p,q.p,q.r+r))&&
  !lanes.some(([a,b,bend])=>near(p,a,b,r+4+bend))&&!routes.some(([a,b])=>near(p,a,b,r+27));
}

function stripFrame(strip){
 // Select the end closest to the crossing for perpendicular runways.
 const reverse=Math.abs(strip.dz)<.1?Math.abs(strip.b.x)<Math.abs(strip.a.x):strip.dz>0;
 return {...(reverse?strip.b:strip.a),
  yaw:Math.atan2(reverse?-strip.dx:strip.dx,reverse?strip.dz:-strip.dz)};
}
function departurePlan(s,context,strip,frame,taxi,free){
 const d=taxi&&departureOf(s);
 const station=!frame&&d?-d.lineup.z:140,end=station+launchSpeed*rollTime/2;
 if(station<24||end>strip.length-80||strip.width<20)return;
 const m={kind:'departure',station,clear:rollTime+climbTime,start:null,frame};
 const start=runwayPose(m,0),finish=runwayPose({...m,start:0},m.clear);
 if(!towClearance(s,start,finish).segment(start,finish,25))return;
 for(let z=-station;z>=-end-440;z-=10){
  const p=frame?offset(frame,0,z):{x:0,z};
  if(!free(p,30)||d&&nearPath(p,d.taxiPoints,context.radius+48))return;
 }
 return m;
}

// Find other paved exits, not just the ones leading to the player's stand.
// Intersect the surveyed taxiway with a line just outside the runway edge
// and solve for the station at which to begin the tangent turn.
function* exits(airport,strip,frame){
 const {width,length}=frame?strip:airport.runway;
 const inverse=frame&&{x:0,z:0,yaw:-frame.yaw};
 for(const f of airport.data.osm.features){
  if(f.tags.aeroway!=='taxiway')continue;
  let a;
  for(const point of f.geometry){
   const q=airport.project(...point);
   const b=frame?offset(inverse,q.x-frame.x,q.z-frame.z):q;
   if(a)for(const side of [-1,1]){
    const cross=width/2+10,u=(side*cross-a.x)/(b.x-a.x);
    if(!(u>=0&&u<=1))continue;
    const z=a.z+u*(b.z-a.z);
    if(z> -800||z< -length)continue;
    const slope=(a.z-b.z)/(side*(b.x-a.x));
    const bearing=Math.atan2(1,slope);
    for(const delta of [0,.08,-.08,.16,-.16]){
     const angle=bearing+delta;
     if(angle<.47||angle>1.75)continue;
     const station=-z-cross/Math.tan(angle)-radius*Math.tan(angle/2);
     if(station<880||station>length-60)continue;
     const straight=(width/2+84-radius*(1-Math.cos(angle)))/Math.sin(angle);
     const coast=Math.max(0,(station-touchdown-(landingSpeed**2-exitSpeed**2)/6.3)/landingSpeed);
     const roll=coast+2*(station-touchdown-coast*landingSpeed)/(landingSpeed+exitSpeed);
     const brake=(landingSpeed-exitSpeed)/(roll-coast);
     const travel=angle*radius+straight;
     yield {kind:'arrival',frame,side,angle,station,length:travel,roll,coast,brake,
      clear:approachTime+roll+travel/exitSpeed+stopTime/2};
    }
   }
   a=b;
  }
 }
}
function arrivalPlan(s,context,paths,free,strip,frame){
 if(!paths.length)return;
 const airport=airportOf(s),strips=runwayStrips(airport);
 const paved=context.surface??=pavement(airport);
 const project=p=>frame?offset(frame,p.x,p.z,p.yaw):p;
 const candidates=Array.from(exits(airport,strip,frame)).sort((a,b)=>a.clear-b.clear);
 for(const m of candidates){
  const end=project(exitPose(m,m.length));
  if(!paved(end.x,end.z)||paths.some(path=>nearPath(end,path,context.radius+61)))continue;
  const clear=towClearance(s,end);
  let safe=true;
  for(let d=m.length;d>=0;d-=1){
   const p=project(exitPose(m,d));
   for(const [x,z] of [[0,-12.3],[-3,2.3],[3,2.3]]){
    const q=offset(p,x,z);
    // Leave a tyre-width border as well as the gap between samples.
    if(!paved(q.x,q.z)||!paved(q.x+1,q.z)||!paved(q.x-1,q.z)||
       !paved(q.x,q.z+1)||!paved(q.x,q.z-1)){safe=false;break;}
   }
   if(!safe||!clear.point(p,22)||!free(p,22)||
    strips.some(r=>r!==strip&&near(p,r.a,r.b,r.width/2+37))){
    safe=false;break;
   }
  }
  if(!safe)continue;
  for(let z=-touchdown;z>=-m.station;z-=12)if(!free(project({x:0,z}),28)){safe=false;break;}
  if(!safe)continue;
  const entry=project({x:0,z:landingSpeed*approachTime-touchdown}),turn=project({x:0,z:-m.station});
  if(towClearance(s,entry,turn).segment(entry,turn,25))return m;
 }
}

// Cache only geometry, never grants or clocks, in the per-flight context.
// Sweep centreline, turn and exit at half-second intervals. Padding by half
// the maximum travel per interval encloses the entire airframe between samples.
const sweeps=new WeakMap();
function sweep(m){
 if(sweeps.has(m))return sweeps.get(m);
 const points=[],local={...m,start:0};
 for(let i=0;i<=Math.ceil(m.clear*2);i++){
  const t=Math.min(m.clear,i/2),p=runwayPose(local,t);
  points.push({x:p.x,z:p.z,t,r:26+(p.speed+2)*.25});
 }
 sweeps.set(m,points);
 return points;
}
function interval(m,p){
 // An arrival continues occupying its parking spot after vacation.
 return [m.start+p.t-.25,m.kind==='arrival'&&p.t===m.clear?Infinity:m.start+p.t+.25];
}
const overlaps=([a,b],[c,d])=>a<d+margin&&c<b+margin;
export function runwayConflict(a,b){
 if(a.strip===b.strip){
  if(overlaps([a.start,a.start+a.clear],[b.start,b.start+b.clear]))return true;
  if(a.kind==='departure'&&b.kind==='departure')return false;
 }
 // Also protects converging exit stubs and parked tails on different strips.
 for(const p of sweep(a))for(const q of sweep(b)){
  const r=p.r+q.r+30;
  if((p.x-q.x)**2+(p.z-q.z)**2<r*r&&overlaps(interval(a,p),interval(b,q)))return true;
 }
 return false;
}

function plans(s,context,playerRoutes,taxi){
 const key=taxi?'outbound':'inbound';
 if(context[key])return context[key];
 const airport=airportOf(s),active=airport.runway.id;
 const plans=[],paths=taxi?[]:playerRoutes(s);
 for(const strip of runwayStrips(airport)){
  const primary=strip.id.split('/').includes(active);
  // A city pack can include a second airport in the same coordinate frame.
  if(!primary&&!near(airport.viewCenter,strip.a,strip.b,6000))continue;
  const free=trafficFree(context,strip),frame=primary?null:stripFrame(strip);
  const departure=departurePlan(s,context,strip,frame,taxi,free);
  const arrival=!taxi&&arrivalPlan(s,context,paths,free,strip,frame);
  if(departure||arrival)plans.push({strip:strip.id,primary,departure,arrival});
 }
 return context[key]=plans.sort((a,b)=>Number(b.primary)-Number(a.primary));
}

// Estimate the view at rotation from the remaining taxi bends, rather than
// assuming the current heading lasts through the takeoff roll. The forecast
// only ranks opportunities. The direct/skip bound alone sets the deadline.
function sight(s,m,seconds){
 const path=taxiPoints(s);
 let a=s,yaw=s.yaw,left=seconds*Math.max(3,s.airData.groundSpeed);
 for(let i=s.ground.routeIndex;i<path.length;i++){
  const b=path[i],length=distance(a,b);
  if(left<length){
   yaw=Math.atan2(b.x-a.x,a.z-b.z);
   a={x:a.x+(b.x-a.x)*left/length,z:a.z+(b.z-a.z)*left/length};
   break;
  }
  left-=length;
  a=b;
 }
 const p=runwayPose({...m,start:0},rollTime);
 return Math.cos(Math.atan2(p.x-a.x,a.z-p.z)-yaw);
}
function releaseDue(s,m,window){
 if(s.ground.stage==='skip'||window<=m.clear+margin+.5)return true;
 if(s.traffic.nextEvaluation>s.time)return false;
 if(s.ground.stage!=='taxi')return false;
 const view=sight(s,m,rollTime);
 // The 36 degree camera over the upper 61% of the stage sees about 80
 // degrees horizontally. Prefer the last well-centred view before a turn.
 if(view<.84||sight(s,m,rollTime+3)>view)return false;
 // Wait through an early glimpse when a later straight affords the same
 // view. Never extrapolate this preference into the safety calculation.
 for(let t=rollTime+6;t<rollTime+90;t+=6)if(sight(s,m,t)>.85)return false;
 return true;
}

const limit=12;
// A repeat on the ground must be behind the player and outside the actual
// camera (including a held exterior orbit). Never serialize the camera.
const views=new WeakMap();
export function runwayView(state,contains){
 views.set(state,contains);
}
function hidden(s,m){
 const p=runwayPose(m,s.time);
 if(distance(s,p)>16200)return true;
 const view=views.get(s);
 return !s.airborne&&view&&!view(p)&&
  (p.x-s.x)*Math.sin(s.yaw)-(p.z-s.z)*Math.cos(s.yaw)<-100;
}

function finish(s,m){
 if(m.start==null)return;
 const age=s.time-m.start;
 if(age>=m.clear)m.cleared??=m.start+m.clear;
 // Never recycle a climbing aircraft while the player is following it.
 if(!m.cleared||m.kind!=='departure'||age<150)return;
 const p=runwayPose(m,s.time);
 return distance(s,p)>17000&&(p.height>s.y+500||p.height>4000);
}

export function stepRunway(s,context,playerRoutes){
 const t=s.traffic,a=s.airline;
 if(!a||s.historical||s.ural178||s.result)return;
 const active=t.runways??=[];
 for(let i=active.length-1;i>=0;i--)if(finish(s,active[i]))active.splice(i,1);
 const taxi=a.phase==='departure'&&a.origin===s.airportId&&!s.airborne&&!s.ground?.heldShort;
 const approach=a.phase==='approach'&&a.destination===s.airportId&&s.airborne&&!s.goAround&&
  s.z>0&&s.z<=20000&&Math.abs(s.x)<2500;
 if(!taxi&&!approach)return;
 const window=runwayWindow(s);
 for(const m of active){
  if(m.start!=null)continue;
  if(!taxi||releaseDue(s,m,window))m.start=s.time;
 }
 if(active.length>=limit||!hasRunwayWindow(window,rollTime+climbTime))return;
 if(t.nextEvaluation>s.time)return;
 t.nextEvaluation=s.time+.25;
 const initial=taxi&&s.ground.stage==='gate'&&!t.runwaySerial;
 if(taxi&&!initial&&s.ground.stage!=='taxi')return;
 for(const plan of plans(s,context,playerRoutes,taxi)){
  if(active.length>=limit)break;
  const {strip,primary,departure,arrival}=plan;
  if(active.some(m=>m.strip===strip&&(!m.cleared||s.time<m.cleared+margin)))continue;
  // A stopped arrival is not a free exit for another arrival.
  const landing=arrival&&!active.some(m=>m.strip===strip&&m.kind==='arrival')&&
   hasRunwayWindow(window,arrival.clear);
  const template=landing?arrival:departure;
  if(!template||!hasRunwayWindow(window,template.clear))continue;
  const m={...template,strip,primary,start:s.time};
  if(approach){
   // Commit beyond a fixed visual horizon. Leave space to roll out, or
   // use the shorter departure when no surveyed exit can be cleared.
   m.horizon=landing?9500:6800;
   const d=distance(s,runwayPose(m,s.time));
   if(d<m.horizon+100||d>m.horizon+2000||window>m.clear+margin+1&&d>m.horizon+200)continue;
  }else if(!initial&&!hidden(s,m))continue;
  if(active.some(other=>other.start==null?
   sweep(m).some(p=>sweep(other).some(q=>distance(p,q)<p.r+q.r+30)):
   runwayConflict(m,other)))continue;
  if(initial)m.start=null;
  m.id=s.airportId+'/'+(t.runwaySerial=(t.runwaySerial??0)+1);
  active.push(m);
 }
}
