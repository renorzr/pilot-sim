import {runwaySurfaceAt} from '../terrain/runway-surface.js';
import {aircraftDefinition} from '../aircraft/registry.js';

// Local metres, X right and Z aft. The same four corners define the two
// render triangles and the plane clipped by the contact solver.
export function landingStrip({id,material,minZ,maxZ,grade=0,profile}){
 if(!id||!['farmland','grass'].includes(material)||!Number.isFinite(grade)||
    !Number.isFinite(minZ)||!Number.isFinite(maxZ)||minZ>=maxZ||profile.length<2||
    profile.some(([x,y],i)=>!Number.isFinite(x)||!Number.isFinite(y)||(i&&x<=profile[i-1][0])))
  throw Error('Invalid landing strip geometry or material');
 const faces=[];
 for(let i=1;i<profile.length;i++){
  const [minX,y]=profile[i-1],[maxX,end]=profile[i];
  const slope=(end-y)/(maxX-minX),length=Math.hypot(slope,1,grade);
  const normal={x:-slope/length,y:1/length,z:-grade/length};
  const height=(x,z)=>y+(x-minX)*slope+z*grade;
  const corners=[[minX,minZ],[minX,maxZ],[maxX,maxZ],[maxX,minZ]]
   .map(([x,z])=>({x,y:height(x,z),z}));
  faces.push({id,material,minX,maxX,minZ,maxZ,normal,height,corners});
 }
 const ceiling=Math.max(...faces.flatMap(face=>face.corners.map(p=>p.y)));
 return {id,material,faces,ceiling,minX:profile[0][0],maxX:profile.at(-1)[0],minZ,maxZ};
}

export function surfaceAt(strip,x,z){
 if(strip.sample)return strip.sample(x,z);
 if(z<strip.minZ||z>strip.maxZ)return null;
 const face=strip.faces.find(f=>x>=f.minX&&x<=f.maxX);
 return face?{id:face.id,height:face.height(x,z),normal:face.normal,material:face.material}:null;
}

// Segment clipping includes both edges even if neither endpoint lies inside.
export function interval(bounds,a,b){
 if(bounds.interval)return bounds.interval(a,b);
 let enter=0,exit=1;
 for(const [axis,min,max] of [['x',bounds.minX,bounds.maxX],['z',bounds.minZ,bounds.maxZ]]){
  const v=b[axis]-a[axis];
  if(!v){if(a[axis]<min||a[axis]>max)return null;continue;}
  const start=(min-a[axis])/v,end=(max-a[axis])/v;
  enter=Math.max(enter,Math.min(start,end));
  exit=Math.min(exit,Math.max(start,end));
  if(enter>exit)return null;
 }
 return {enter,exit};
}

export function sweepStrip(strip,a,b){
 if(strip.sweep)return strip.sweep(a,b);
 let first=null;
 for(const f of strip.faces){
  const gap=(a.y-f.height(a.x,a.z))*f.normal.y;
  const end=(b.y-f.height(b.x,b.z))*f.normal.y;
  if(gap>0&&end>0)continue;
  const span=interval(f,a,b);
  if(!span)continue;
  const fraction=Math.max(span.enter,gap>0?gap/(gap-end):0);
  if(fraction>span.exit||gap+(end-gap)*fraction>1e-8)continue;
  if(!first||fraction<first.fraction)first={fraction,gap,normal:f.normal};
 }
 return first;
}

// Only a historical mission that explicitly bound this revision may use it.
// Boundaries are swept in case the entire centre track crosses a narrow strip.
export function activeOffField(s,layout,dt){
 if(!layout||s.mission?.kind!=='off-field'||!s.levelId||s.levelId!==layout.levelId||
    !layout.id||s.mission.layoutId!==layout.id||s.airportId!==layout.airportId||
    s.historical||s.water||s.cx780||s.qf32||s.sichuan||s.af447)return false;
 if(s.airportLayout&&s.airportLayout.layoutId!==layout.id)return false;
 if(runwaySurfaceAt(s.x,s.z,s,true))return false;
 const spec=aircraftDefinition(s).geometry.runwayContact;
 if(!spec)return false;
 // Keep the airborne control law above the swept aircraft envelope.
 const radius=Math.max(...spec.body.map(p=>Math.hypot(p.x,p.y,p.z)));
 const ceiling=layout.strip.ceilingAt?.(s,radius+dt*Math.hypot(s.velocity.x,s.velocity.z))??layout.strip.ceiling;
 if(s.y+Math.min(0,s.velocity.y*dt)>ceiling+radius+2)return false;
 const end={x:s.x+s.velocity.x*dt,z:s.z+s.velocity.z*dt};
 return !!interval(layout.strip,s,end);
}
