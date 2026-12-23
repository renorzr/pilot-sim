import inventory from '../airports/data/airport-operations.json' with {type:'json'};
import {footprintEntry} from '../airports/dense-city-data.js';
import {airportBaseId,airportOf} from '../airports/registry.js';
import {sceneryFrame} from '../regions/scenery-frame.js';
import {offset} from './routes.js';

// Test the full segment including the bar against occupied stand envelopes
// and local building outlines. Build the small candidate set once per job.
export function towClearance(s,origin){
 const airport=airportOf(s),id=airportBaseId(s),plan=inventory[id];
 const near=p=>Math.hypot(origin.x-p.x,origin.z-p.z)<320;
 const stands=plan?plan.stands.map(sceneryFrame(airportOf(id),airport).point).filter(near):[];
 const buildings=[];
 for(const {cx,cz,width,depth} of airport.scenery?.solids??[]){
  if(!near({x:cx,z:cz}))continue;
  const a=cx-width/2,b=cx+width/2,c=cz-depth/2,d=cz+depth/2;
  buildings.push([[a,c,b,c,b,d,a,d]]);
 }
 for(const f of airport.data?.osm?.features??[]){
  if(!f.tags.building||f.tags.building==='no'||f.geometry.length<3)continue;
  const points=f.geometry.map(p=>airport.project(...p));
  if(points.some(near))buildings.push([points.flatMap(p=>[p.x,p.z])]);
 }
 return (p,spec)=>{
  const a=offset(p,0,-spec.bar),b=offset(p,0,spec.length),r=spec.width/2+.12;
  for(const q of stands){
   const d=(q.z-a.z)*Math.cos(a.yaw)-(q.x-a.x)*Math.sin(a.yaw);
   const v=offset(a,0,Math.max(0,Math.min(d,spec.length+spec.bar)));
   if(Math.hypot(q.x-v.x,q.z-v.z)<q.radius+r)return false;
  }
  return !buildings.some(rings=>footprintEntry(a,b,rings,0,1,r)!==null);
 };
}
