import {KT} from '../sim/constants.js';
import {airportOf} from '../airports/registry.js';
import {pavement} from '../airports/pavement.js';
import {vehicleLengths} from '../airports/airport-operations.js';
import {departureOf,taxiCutSeconds} from '../missions/ground.js';
import {runwayStrips} from '../terrain/runway-surface.js';
import {offset,ease} from './routes.js';
import {towClearance} from './tow-clearance.js';

// A single, independent slot in the selected threshold frame. Times, including
// cuts, are simulation seconds. No grants or requests on the apron network.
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
function trafficFree(context){
 // Limit broad phase to the strip and its exit stubs. Keep the long
 // through-taxi chords even if both endpoints are outside the band.
 const lanes=[],routes=[],discs=[];
 function lane(base,l){
  const a=offset(base,l.side*l.dock,l.z),b=offset(base,l.side*(l.home+vehicleLengths[l.kind]),l.z);
  // Include the parallel service road and cab swing between the two.
  const bend=Math.abs(l.route??0);
  if(Math.min(a.x,b.x)<200+bend&&Math.max(a.x,b.x)>-200-bend)lanes.push([a,b,bend]);
 }
 for(const s of context.stands){
  if(Math.abs(s.x)<250)discs.push({p:s,r:Math.max(s.radius,40)});
  for(const l of s.bays)lane(s,l);
  if(s.outbound)for(const track of [s.outbound,s.inbound]){
   const line=track.line;
   for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i];
    if(Math.min(a.x,b.x)<200&&Math.max(a.x,b.x)>-200)routes.push([a,b]);
   }
  }
 }
 for(const {base,lane:l} of context.plan.response)lane(base,l);
 for(const block of context.blocks)for(const q of block.samples)if(Math.abs(q.x)<250)discs.push({p:q,r:q.r+10});
 return (p,r)=>!discs.some(q=>near(p,q.p,q.p,q.r+r))&&
  !lanes.some(([a,b,bend])=>near(p,a,b,r+4+bend))&&!routes.some(([a,b])=>near(p,a,b,r+27));
}

function departurePlan(s,context){
 const d=departureOf(s),airport=airportOf(s);
 if(!d||!hasRunwayWindow(runwayWindow(s),rollTime+climbTime))return;
 const station=-d.lineup.z,end=station+launchSpeed*rollTime/2;
 if(station<24||end>airport.runway.length-80||airport.runway.width<20)return;
 const free=trafficFree(context);
 for(let z=-station;z>=-end-250;z-=12){
  const p={x:0,z};
  if(!free(p,28)||nearPath(p,d.taxiPoints,context.radius+48))return;
 }
 return {kind:'departure',station,clear:rollTime+climbTime,start:null};
}

// Find other paved exits, not just the ones leading to the player's stand.
// Intersect the surveyed taxiway with a line just outside the runway edge
// and solve for the station at which to begin the tangent turn.
function* exits(airport){
 const {width,length}=airport.runway;
 for(const f of airport.data.osm.features){
  if(f.tags.aeroway!=='taxiway')continue;
  let a;
  for(const point of f.geometry){
   const b=airport.project(...point);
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
     yield {kind:'arrival',side,angle,station,length:travel,roll,coast,brake,
      clear:approachTime+roll+travel/exitSpeed+stopTime/2};
    }
   }
   a=b;
  }
 }
}
function arrivalPlan(s,context,paths){
 if(!paths.length)return;
 const airport=airportOf(s),strips=runwayStrips(airport);
 const paved=pavement(airport),free=trafficFree(context);
 const candidates=Array.from(exits(airport)).sort((a,b)=>a.clear-b.clear);
 for(const m of candidates){
  const end=exitPose(m,m.length);
  if(!paved(end.x,end.z)||paths.some(path=>nearPath(end,path,context.radius+61)))continue;
  const clear=towClearance(s,end);
  let safe=true;
  for(let d=m.length;d>=0;d-=1){
   const p=exitPose(m,d);
   for(const [x,z] of [[0,-12.3],[-3,2.3],[3,2.3]]){
    const q=offset(p,x,z);
    // Leave a tyre-width border as well as the gap between samples.
    if(!paved(q.x,q.z)||!paved(q.x+1,q.z)||!paved(q.x-1,q.z)||
       !paved(q.x,q.z+1)||!paved(q.x,q.z-1)){safe=false;break;}
   }
   if(!safe||!clear.point(p,22)||!free(p,22)||
    strips.some(r=>!r.id.split('/').includes(airport.runway.id)&&near(p,r.a,r.b,r.width/2+37))){
    safe=false;break;
   }
  }
  if(!safe)continue;
  for(let z=-touchdown;z>=-m.station;z-=12)if(!free({x:0,z},28)){safe=false;break;}
  if(safe)return m;
 }
}

// A staged departure is present from the very first gate frame. Arrivals
// wait beyond visual range. Once committed, fly through even if the player
// breaks off. Never restart on a second pass or sample the presentation clock.
export function stepRunway(s,context,playerRoutes,dt){
 const t=s.traffic,a=s.airline;
 if(!a||s.historical||s.ural178||s.result)return;
 let m=t.runway;
 if(!m){
  if(a.phase==='departure'&&a.origin===s.airportId&&s.ground?.stage==='gate'){
   if(t.runwayChecked)return;
   t.runwayChecked=true;
   m=departurePlan(s,context);
   if(m)t.runway=m;
   return;
  }
  if(a.phase!=='approach'||a.destination!==s.airportId||!s.airborne||s.goAround||
     s.z<9500||s.z>20000||Math.abs(s.x)>2500||t.runwayChecked)return;
  t.runwayChecked=true;
  m=arrivalPlan(s,context,playerRoutes(s));
  if(!m)return;
  t.runway=m;
 }
 if(m.cleared){
  // At 4 km above the field the departing aircraft is past the draw
  // horizon even from the runway end. Do not record it through cruise.
  if(m.kind==='departure'&&s.time-m.start>370)delete t.runway;
  return;
 }
 const window=runwayWindow(s);
 if(m.start==null){
  if(!hasRunwayWindow(window,m.clear)||s.goAround){
   delete t.runway;
   return;
  }
  if(m.kind==='departure'){
   const g=s.ground;
   if(g.stage!=='skip'&&(g.stage!=='taxi'||window>42&&distance(s,departureOf(s).hold)>1150))return;
  }else if(window>m.clear+margin+2)return;
  m.start=s.time;
  if(m.kind==='arrival')m.horizon=Math.hypot(s.x,s.z-runwayPose(m,s.time).z,s.y)-250;
 }
 const remaining=m.clear-(s.time-m.start)-(m.advance??0);
 if(remaining<=0){
  m.cleared=s.time;
  return;
 }
 // Extra headroom for a tightening prediction (e.g. wind changing on
 // approach). Only the lead speeds up, continuously, never the player.
 const target=Math.min(.15,Math.max(0,(remaining+margin+1-window)/remaining));
 m.rate=(m.rate??0)+Math.max(-dt*.05,Math.min(dt*.05,target-(m.rate??0)));
 m.advance=(m.advance??0)+dt*m.rate;
}
