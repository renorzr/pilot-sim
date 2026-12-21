import {pavement} from '../../game/src/airports/pavement.js';
export {pavement};
import {arrivalGeometry} from '../../game/src/missions/arrival-geometry.js';
import {aircraftContacts} from '../../game/src/aircraft/contact-anchors.js';
import {aircraftArrival} from '../../game/src/missions/aircraft-ground.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../../game/src/missions/aircraft-selection.js';
export function wheelCheck(surface,model){
 const gear=aircraftContacts(model),wheels=[...gear.main,...gear.nose];
 return (x,z,yaw)=>{
  const c=Math.cos(yaw),s=Math.sin(yaw);
  for(const p of wheels)if(!surface(x+p.x*c-p.z*s,z+p.x*s+p.z*c))return p;
 };
}

// Nominal 5 m/s turn. The lateral grip term in dynamics.js removes
// sideways velocity at 2/s, so body yaw leads the CG track by about
// half a second. Interpolate between chord headings through each bend.
export function* poses(points){
 const segments=[];
 let length=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],p=points[i],dx=p.x-a.x,dz=p.z-a.z,d=Math.hypot(dx,dz);
  const yaw=Math.atan2(dx,-dz);
  segments.push({a,dx,dz,d,yaw,start:length,mid:length+d/2});
  length+=d;
 }
 let k=0;
 for(const [i,s] of segments.entries()){
  const steps=Math.ceil(s.d/3);
  for(let j=0;j<=steps;j++){
   const t=j/steps,at=s.start+t*s.d+2.5;
   while(k+1<segments.length&&segments[k+1].mid<at)k++;
   const a=segments[k],b=segments[k+1]||a;
   const u=Math.max(a.mid,b.start-3),v=Math.min(b.mid,b.start+3);
   const delta=b.yaw-a.yaw;
   const yaw=a===b?a.yaw:a.yaw+Math.atan2(Math.sin(delta),Math.cos(delta))*Math.max(0,Math.min(1,(at-u)/(v-u)));
   yield {i:i+1,x:s.a.x+t*s.dx,z:s.a.z+t*s.dz,yaw};
  }
 }
}

// Validate the exact derived geometry, including the model's gate setback
// and any lateral offsets, before admitting an exit to the runtime pack.
export function clearanceFor(airport,stand,handoff){
 const surface=pavement(airport,handoff,stand);
 const checks=AIRLINE_AIRCRAFT.filter(({model})=>airportSupportsAircraft(airport.id,model,stand.maxSpanM?stand.ref:undefined))
  .map(({model})=>({model,off:wheelCheck(surface,model)}));
 return exit=>{
  const base={airportId:airport.id,stand,exits:[exit]};
  for(const {model,off} of checks){
   const pack=aircraftArrival(base,{model});
   const points=pack.exits[0].points;
   if(!arrivalGeometry(points,airport.runway,pack.stand))return 'invalid geometry';
   for(const {x,z,yaw,i} of poses(points)){
    if(off(x,z,yaw))return model+' wheel '+points[i].name;
   }
  }
 };
}
