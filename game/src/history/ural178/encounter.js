import {aircraftDefinition} from '../../aircraft/registry.js';
import {airportOf} from '../../airports/registry.js';
import {bodyPoint} from '../../sim/body-transform.js';
import {G} from '../../sim/constants.js';

// Optimistic straight return: unload immediately, no flare, allow 1.5 m/s²
// of speed loss in flight. Even grant full manual braking plus rolling,
// drag and reverse from the first metre, regardless of wheel loading.
export function returnEnvelope(s,h){
 const {length,width}=airportOf(s).runway;
 const {x,z}=s.velocity,v=Math.hypot(x,z),vy=s.verticalSpeed;
 const along=z<0?(length+s.z)*v/-z:Infinity;
 const across=x?(width/2-Math.sign(x)*s.x)*v/Math.abs(x):Infinity;
 const remaining=Math.max(0,Math.min(along,across));
 const t=(vy+Math.sqrt(vy*vy+2*G*Math.max(0,h)))/G;
 const touchdown=Math.max(0,v-1.5*t);
 const air=(v+touchdown)*t/2;
 const stop=touchdown**2/(2*(aircraftDefinition(s).operations.brakingMps2.manual+2.5));
 return {remaining,air,stop,required:air+stop};
}

export const established=s=>s.airborne&&!s.landed&&s.runwayContact?.flightEstablished&&
 !s.runwayContact.supported&&!s.runwayContact.bodySupported;

const lead=2.2;
export const birdCount=64;
function predict(s){
 const {x,y,z}=s.velocity;
 return {start:s.time,time:s.time+lead,seed:s.ural178.seed,
  x:s.x+x*lead,y:s.y+y*lead,z:s.z+z*lead-5};
}

// Each bird has a constant velocity in the airport frame. Stagger the
// dense centre vertically to accommodate changing pitch during rotation.
export function birdAt(f,i,time){
 const t=time-f.time,a=i*71+f.seed,core=i<18;
 return {
  x:f.x+(core?(i%2?5.35:-5.35):Math.sin(a)*26)+(14+Math.cos(a))*t,
  y:f.y+(core?Math.floor(i/2)*1.6-6:Math.sin(7*a)*8+3)+.6*t,
  z:f.z+(core?0:Math.cos(5*a)*34)+(6+Math.sin(a))*t
 };
}

// Sweep relative motion through the intake lips and forward fuselage.
// Use the same pose convention and physics tick as engine damage and audio.
const targets=[-5.35,5.35].map(x=>({x,y:-1,z:-4.76,r:1.45}));
for(let z=-19;z<=0;z+=3)targets.push({x:0,y:0,z,r:2.1});
function crossing(f,s,previous,dt){
 let first=null;
 for(const p of targets){
  const a=bodyPoint(previous,p),b=bodyPoint(s,p);
  for(let i=0;i<birdCount;i++){
   const start=birdAt(f,i,s.time-dt),end=birdAt(f,i,s.time);
   const x=start.x-a.x,y=start.y-a.y,z=start.z-a.z;
   const dx=end.x-b.x-x,dy=end.y-b.y-y,dz=end.z-b.z-z;
   const v=dx*dx+dy*dy+dz*dz,d=x*dx+y*dy+z*dz,c=x*x+y*y+z*z-p.r*p.r;
   const disc=d*d-v*c;
   if(disc<0)continue;
   const fraction=c<=0?0:(-d-Math.sqrt(disc))/v;
   if(fraction>=0&&fraction<=1&&(!first||fraction<first.fraction)){
    first={bird:i,fraction,...birdAt(f,i,s.time-dt+fraction*dt)};
   }
  }
 }
 return first;
}

export function encounter(s,h,previous,dt){
 const u=s.ural178;
 if(u.strikeAt||!established(s)||h<30||s.verticalSpeed<=0||s.velocity.z>=0)return;
 const envelope=returnEnvelope(s,h);
 const margin=envelope.required-envelope.remaining;
 if(!u.flock||s.time-u.flock.time>3){
  if(margin>=-s.airData.groundSpeed*1.4)u.flock=predict(s);
  return;
 }
 if(margin<=0||Math.abs(s.time-u.flock.time)>.85)return;
 const hit=crossing(u.flock,s,previous,dt);
 if(hit)return {...envelope,...hit,height:h,speed:s.speed,climb:s.verticalSpeed};
}
