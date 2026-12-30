import {airportOf} from '../airports/registry.js';
import {GROUND_LAYERS} from '../airports/ground-layers.js';
export const TRAINING_RUNWAY_HEIGHT=.035;
const cache=new WeakMap();
// Every rendered source strip in the active coordinate frame, not just the
// navigation runway. Real airport pavement is authored flat at local Y=.06.
export function runwayStrips(source){
 const a=airportOf(source);if(a.offField||a.oceanic)return[];if(cache.has(a))return cache.get(a);
 const strips=a.data?(a.data.sceneRunways||a.data.runways).map(r=>{
  const [p,q]=r.ends.map(e=>a.project(e.longitude,e.latitude));
  let length=Math.hypot(q.x-p.x,q.z-p.z);
  // A calibrated strip lies exactly on -Z. Remove trig residuals at station zero.
  if(a.scenery.runwaySlope!=null){
   // Physical pavement may begin before the displaced landing threshold.
   length=r.lengthM;
   p.x=q.x=0;p.z=r.ends[0].displacedThresholdM??0;q.z=p.z-length;
  }
  return{id:r.ends.map(e=>e.id).join('/'),a:p,b:q,length,width:r.widthM,height:a.scenery?.runwayElevationMSL?(r.ends[0].elevationM??0):GROUND_LAYERS.runway};
 }):[{id:a.runway.id,a:{x:0,z:0},b:{x:0,z:-a.runway.length},length:a.runway.length,width:a.runway.width,height:TRAINING_RUNWAY_HEIGHT}];
 for(const r of strips){r.dx=(r.b.x-r.a.x)/r.length;r.dz=(r.b.z-r.a.z)/r.length;r.normal=Object.freeze({x:0,y:1,z:0});r.type='runway';
  if(a.scenery.runwaySlope!=null){
   r.heightAt=a.scenery.heightAt;
   const slope=a.scenery.runwaySlope,n=Math.hypot(1,slope);
   r.normal=Object.freeze({x:0,y:1/n,z:slope/n});
   r.height=r.heightAt(r.a.x,r.a.z);
  }
  Object.freeze(r);}
 cache.set(a,strips);return strips;
}
export function runwaySurfaceAt(x,z,source,compact=false){
 for(const r of runwayStrips(source)){
  const dx=r.dx,dz=r.dz,along=(x-r.a.x)*dx+(z-r.a.z)*dz,cross=-(x-r.a.x)*dz+(z-r.a.z)*dx;
  if(along>=0&&along<=r.length&&Math.abs(cross)<=r.width/2){
   if(r.heightAt){
    const height=r.heightAt(x,z);
    // Compact wheel/body probes only need the sampled height and normal.
    if(compact&&height===r.height)return r;
    return {...r,along,cross,height};
   }
   return compact?r:{...r,along,cross};
  }
 }return null;
}

// Conservative sphere/segment broad phase: every rotated body vertex remains
// inside radius, including intermediate rotations. Rejection cannot hide a hit.
export function runwayMayIntersect(previous,current,source,radius){
 const x=(previous.x+current.x)/2,z=(previous.z+current.z)/2,margin=radius+Math.hypot(current.x-previous.x,current.z-previous.z)/2;
 for(const r of runwayStrips(source)){const along=(x-r.a.x)*r.dx+(z-r.a.z)*r.dz,cross=-(x-r.a.x)*r.dz+(z-r.a.z)*r.dx;if(along>=-margin&&along<=r.length+margin&&Math.abs(cross)<=r.width/2+margin)return true;}
 return false;
}
