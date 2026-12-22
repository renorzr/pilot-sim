import {aircraftContacts} from '../../aircraft/contact-anchors.js';
import {probePosition} from '../../sim/water-contact.js';
import {interpolatePose} from '../../sim/body-transform.js';
import {RIVER_OFFSET} from './floodplain.js';
import {recordContact} from './contact-trail.js';
import {interval} from '../off-field-surface.js';

// Preserve chart heights at both ditch lips and road shoulders, even on
// steps spanning a complete feature. Only the large river is a water hazard.
export function landingLayout(data,scenery,record){
 const {heightAt,surfaceAt,stations,plain}=scenery;
 const bounds={minX:-14000,maxX:14000,minZ:-18000,maxZ:14000};
 const [l,r,start,end]=data.field.bounds;
 const breaks=[l,l+10,r-10,r,-3600,-3500,3500,3600];
 if(plain){
  const [a,b]=data.embankment.span,[c,d]=data.field.ditchEnds;
  breaks.push(a-100,a,b,b+100,c,c+10,d-10,d);
 }
 if(data.bridge){
  const [x,,,w]=data.bridge;
  breaks.push(x-w,x-w/2,x+w/2,x+w);
 }
 function sample(x,z){
  const height=heightAt(x,z),dx=(heightAt(x+.01,z)-heightAt(x-.01,z))*50,dz=(heightAt(x,z+.01)-heightAt(x,z-.01))*50;
  const n=Math.hypot(dx,1,dz),hit=scenery.fields?.at(x,z),id=hit?.crop??hit??surfaceAt(x,z);
  return {id,height,plotId:hit?.id,normal:{x:-dx/n,y:1/n,z:-dz/n},material:hit?.crop||id==='corn'?'farmland':'grass'};
 }
 function sweep(a,b,wet=false){
  const offset=wet?RIVER_OFFSET:0;
  const dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y;
  const gap=a.y-offset-heightAt(a.x,a.z);
  if(scenery.region&&Math.min(a.y,b.y)>7&&Math.max(Math.abs(a.x),Math.abs(b.x))<2700&&
   Math.min(a.z,b.z)>-10750&&Math.max(a.z,b.z)<2250)return null;
  if(!scenery.region&&gap>(plain?20:4)+Math.abs(dy))return null;
  const cuts=plain?[1,...(scenery.fields??plain).cuts(a,b)]:[1];
  if(scenery.riverAt)cuts.push(...plain.shoreCuts(a,b));
  if(scenery.region){
   const {step}=scenery.region;
   // DEM grid boundaries and the shared diagonal, even for long sweeps.
   for(const [p,q] of [[a.x,b.x],[a.z,b.z],[a.x+a.z,b.x+b.z]])
    for(let k=Math.floor(Math.min(p,q)/step)+1;k*step<Math.max(p,q);k++)cuts.push((k*step-p)/(q-p));
  }
  for(const s of stations)if((a.z+s)*(b.z+s)<0)cuts.push((-s-a.z)/dz);
  for(const x of breaks)if((a.x-x)*(b.x-x)<0)cuts.push((x-a.x)/dx);
  let t=0,g=gap;
  for(const u of cuts.sort((a,b)=>a-b)){
   const h=a.y-offset+dy*u-heightAt(a.x+dx*u,a.z+dz*u);
   // Shore cuts give each open interval exactly one material. A probe
   // already below the profile strikes the new material at its edge.
   const mid=(t+u)/2;
   if(u>t&&(g<=0||h<=0)&&(!scenery.riverAt||scenery.riverAt(a.x+dx*mid,a.z+dz*mid)===wet)){
    const fraction=g<=0?t:t+(u-t)*g/(g-h);
    const {normal}=sample(a.x+dx*fraction,a.z+dz*fraction);
    return {fraction,normal,gap:gap*normal.y};
   }
   t=u;g=h;
  }
  return null;
 }
 function sweepProbes(a,b,wet){
  if(wet&&(Math.max(a.x,b.x)<70||Math.min(a.y,b.y)>21))return null;
  let first=null;
  for(const p of aircraftContacts(b).water){
   if(p.gear&&b.gearPosition<.5)continue;
   const start=probePosition(a,p),end=probePosition(b,p);
   const hit=sweep(start,end,wet);
   if(!hit||first&&hit.fraction>=first.fraction)continue;
   const pose=interpolatePose(a,b,hit.fraction),point=probePosition(pose,p);
   first={...pose,fraction:hit.fraction,part:p.id,point,surface:heightAt(point.x,point.z)+RIVER_OFFSET};
  }
  return first;
 }
 // Retain the historical airborne control transition over the flight path.
 // Away from the surveyed core, allow contacts above the runway datum.
 const ceiling=scenery.region?Math.max(7,scenery.region.dm.reduce((a,b)=>Math.max(a,b),0)/10-data.runways[0].ends[0].elevationM):0;
 function ceilingAt(s,margin){
  return Math.abs(s.x)+margin<2700&&s.z+margin<0&&s.z-margin>-10750?0:ceiling;
 }
 return {id:record.layoutId,levelId:record.levelId,airportId:record.id,
  scrape:{farmland:{moisture:.25},grass:{moisture:.38}},
  strip:{...bounds,slideNormal(n,a){
   if(Math.abs(-a.z-data.field.ditchStation)>7||n.y>.9999)return n;
   const scale=.012/Math.hypot(n.x,n.z);
   return {x:n.x*scale,y:Math.sqrt(1-.012**2),z:n.z*scale};
  },coefficients:{rolling:.095,brake:.23,grip:.3,slide:.92,wear:.00035},id:'plain',material:'farmland',ceiling,...(scenery.region?{ceilingAt}:{}),sample,sweep,interval:(a,b)=>interval(bounds,a,b)},
  ...(plain?{riverCrossing:plain.crossing,recordContact}:{}),
  ...(scenery.riverAt?{sweepWater:(a,b)=>sweepProbes(a,b,true),sweepBank:(a,b)=>sweepProbes(a,b,false)}:{}),
  river:scenery.riverAt??((x,z)=>surfaceAt(x,z)==='water'&&!(x>=l&&x<=r&&-z>=start&&-z<=end))};
}
