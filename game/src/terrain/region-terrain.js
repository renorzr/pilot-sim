import {globalSample,surface as vote,TRANSITION} from './global-terrain.js';
import packs from './data/regions-v1.json' with {type:'json'};
import {terrainConfig} from './near-terrain.js';
import {airportOf,seaAt} from '../airports/registry.js';
import {sceneryFrame} from '../regions/scenery-frame.js';
import {geoDistance} from '../missions/route-geography.js';

// Packed uint16 MSL metres + sea and permanent-water bits. Keep one synchronous array
// per visited source, independent of the lifetime/visibility of GPU tiles.
export const TILE_SIZE=10000;
const grids=new Map(),frames=new WeakMap();
// Same winding and diagonal as splitCoast. Rotate the odd vertex to a.
// With one dry corner only its half-triangle rises above sea level.
// Two dry corners form a quad split from b to the midpoint of ca.
function shore(w,u,v,a,b,c,sea){
 if(!sea)return (2*w-1)*a;
 return v>=w?u*b+(v-w)*c:(1-2*w)*b;
}
function triangle(u,v,a,b,c,wa,wb,wc,sa,sb,sc){
 const w=1-u-v,wet=w*wa+u*wb+v*wc;
 if(sa===sb&&sa===sc)return vote(w*a+u*b+v*c,wet,!!sa);
 if(w*sa+u*sb+v*sc>=.5)return vote(0,wet,true);
 const h=sb===sc?shore(w,u,v,a,b,c,sa):sa===sc?shore(u,v,w,b,c,a,sb):shore(v,w,u,c,a,b,sc);
 return vote(h,wet);
}

function sourceGrid(source){
 if(grids.has(source.id))return grids.get(source.id);
 const pack=packs[source.id];
 if(!pack)return null;
 const {halfWidth,halfDepth,step,data,frame}=pack;
 for(const [i,p] of frame.entries()){
  const q=source.project(p.longitude,p.latitude);
  if(Math.hypot(q.x-(i===1?1000:0),q.z-(i===2?1000:0))>.01)throw Error(source.id+' terrain frame mismatch');
 }
 const columns=2*halfWidth/step,rows=2*halfDepth/step,stride=columns+1;
 const raw=atob(data),nodes=new Uint16Array(stride*(rows+1));
 if(raw.length!==2*nodes.length)throw Error(source.id+' incomplete terrain');
 for(let k=0;k<nodes.length;k++){
  nodes[k]=raw.charCodeAt(k*2)|(raw.charCodeAt(k*2+1)<<8);
  if(nodes[k]===65535)throw Error(source.id+' missing elevation '+k);
 }
 // A clipped fine coast may cut through a coarse land cell. Pin both
 // endpoints to sea level but classify them individually to preserve islands where
 // the fine mesh ends. Only the decoded runtime grid is adjusted.
 const near=terrainConfig(source),surface=nodes;
 if(source.coastal){
  const pin=(x,z)=>{surface[(z+halfDepth)/step*stride+(x+halfWidth)/step]=seaAt(source,x,z)?3:0;};
  const edge=near.width/2;
  for(const side of [-edge,edge])for(let t=-edge;t<edge;t+=step){
   for(let d=0;d<=step;d+=25){
    if(seaAt(source,side,t+d)){pin(side,t);pin(side,t+step);}
    if(seaAt(source,t+d,side)){pin(t,side);pin(t+step,side);}
   }
  }
 }
 // Resolve the outer band at vertices, then interpolate the exact triangles
 // used by PlaneGeometry. Cache separately so overlapping grids can always
 // consult each other's original observations without recursion.
 const heights=new Float32Array(nodes.length).fill(NaN),votes=new Float32Array(nodes.length);
 const margin=(x,z)=>Math.min(halfWidth-Math.abs(x),halfDepth-Math.abs(z));
 // Only skip interior blending when every other projected grid lies outside
 // this one. Rotated rectangles can share bounds without sharing samples;
 // compose() still checks the exact footprint at each vertex.
 const overlap=Object.entries(packs).some(([id,other])=>{
  if(other===pack)return false;
  const transform=sceneryFrame(airportOf(id),source);
  const center=transform.point({x:0,z:0});
  const width=transform.vector({x:other.halfWidth,z:0});
  const depth=transform.vector({x:0,z:other.halfDepth});
  return Math.abs(center.x)<=halfWidth+Math.abs(width.x)+Math.abs(depth.x)
   &&Math.abs(center.z)<=halfDepth+Math.abs(width.z)+Math.abs(depth.z);
 });
 function vertex(k){
  if(Number.isNaN(heights[k])){
   const x=k%stride*step-halfWidth,z=Math.floor(k/stride)*step-halfDepth;
   // Preserve the surveyed marine boundary in both directions. Neither
   // the atlas nor a rotated neighbour may raise the sea or erase an island.
   const nearEdge=source.coastal&&Math.max(Math.abs(x),Math.abs(z))===near.width/2;
   const blend=nodes[k]!==3&&!nearEdge&&(overlap||margin(x,z)<TRANSITION);
   const q=blend?compose(source.unproject(x,z)):null;
   if(!q||q.sea){
    heights[k]=nodes[k]>>2;votes[k]=nodes[k]&1;
   }else{
    heights[k]=q.msl;votes[k]=q.wet;
   }
  }
 }
 function interpolate(x,z,raw=false){
  if(margin(x,z)<0)return null;
  const gx=(x+halfWidth)/step,gz=(z+halfDepth)/step;
  const i=Math.min(columns-1,Math.floor(gx)),j=Math.min(rows-1,Math.floor(gz)),a=j*stride+i;
  const u=gx-i,v=gz-j,b=a+stride,c=b+1,d=a+1;
  const [r,p,q]=u+v<=1?[a,b,d]:[c,d,b];
  const du=u+v<=1?v:1-v,dv=u+v<=1?u:1-u;
  const sr=+(nodes[r]===3),sp=+(nodes[p]===3),sq=+(nodes[q]===3);
  if(raw)return triangle(du,dv,nodes[r]>>2,nodes[p]>>2,nodes[q]>>2,
   nodes[r]&1,nodes[p]&1,nodes[q]&1,sr,sp,sq);
  vertex(r);vertex(p);vertex(q);
  return triangle(du,dv,heights[r],heights[p],heights[q],votes[r],votes[p],votes[q],sr,sp,sq);
 }
 const grid={source,near,halfWidth,halfDepth,step,stride,margin,sample:interpolate,
  extended(x,z){
   if(margin(x,z)>=0)return interpolate(x,z);
   // Continue the same 500 m contact triangles through the first outside
   // row, including positions between the shared edge vertices.
   const a=Math.floor(x/step)*step,b=Math.floor(z/step)*step,u=(x-a)/step,v=(z-b)/step;
   const at=(x,z)=>interpolate(x,z)??geographicSurface(source.unproject(x,z));
   if(!u&&!v)return at(x,z);
   const p=u+v<=1?at(a,b+step):at(a+step,b),q=u+v<=1?at(a+step,b):at(a,b+step),r=u+v<=1?at(a,b):at(a+step,b+step);
   return triangle(u+v<=1?v:1-v,u+v<=1?u:1-u,r.msl,p.msl,q.msl,r.wet,p.wet,q.wet,+r.sea,+p.sea,+q.sea);
  }};
 grids.set(source.id,grid);
 return grid;
}
export function regionTerrain(value){
 const airport=airportOf(value);
 if(frames.has(airport))return frames.get(airport);
 const source=airportOf(airport.terrainFrameId||airport.id),grid=sourceGrid(source);
 if(!grid){frames.set(airport,null);return null;}
 const toSource=sceneryFrame(airport,source),toLocal=sceneryFrame(source,airport);
 const point=(x,z)=>source===airport?{x,z}:toSource.point({x,z});
 const region={grid,toSource,toLocal,point,
  margin(x,z){const q=point(x,z);return grid.margin(q.x,q.z);},
  sample(x,z){const q=point(x,z);return grid.sample(q.x,q.z);}};
 frames.set(airport,region);
 return region;
}

// The renderer and flight probes must agree on which rotated lattice owns
// the approach. Otherwise they can select opposite sides of the same coast.
export function arrivalGrid(anchor,from,grid,destinationId){
 if(!destinationId||from<=Math.hypot(grid.near.width,grid.near.depth)/2+10000)return null;
 const destination=airportOf(destinationId);
 if(!destination.data?.airport||geoDistance(anchor,destination.data.airport)>=Math.min(260000,from))return null;
 const arrival=regionTerrain(destination)?.grid;
 return arrival!==grid?arrival:null;
}

// Use regional samples before the native DEM ends (including rotated corners).
// Fade the last fine rows onto the same coarse edge used by the adjoining tile.
export function regionalWeight(airport,x,z,config){
 const {longitude,latitude}=airport.unproject(x,z),[s,w,n,e]=airport.data.dem.bounds;
 const native=Math.min(latitude-s,n-latitude,(longitude-w)*Math.cos(latitude*Math.PI/180),(e-longitude)*Math.cos(latitude*Math.PI/180))*111319;
 const edge=Math.min(config.width/2-Math.abs(x),config.depth/2-Math.abs(z));
 const t=Math.min(1,Math.max(0,1-native/1500,1-edge/(airport.mountainous?TRANSITION:1500)));
 return t*t*(3-2*t);
}


// Favour the nearer source continuously across the bisector of overlapping
// grids, regardless of which airport owns the current scene.
const centers=Object.entries(packs).map(([id,p])=>({id,...p.frame[0]}));
function candidates(geo,includeEdge=false){
 const hits=[];
 for(const center of centers){
  if(Math.abs(geo.latitude-center.latitude)>2.5||Math.abs(geo.longitude-center.longitude)>3)continue;
  const source=airportOf(center.id),p=source.project(geo.longitude,geo.latitude),pack=packs[center.id];
  const margin=Math.min(pack.halfWidth-Math.abs(p.x),pack.halfDepth-Math.abs(p.z));
  if(margin>0||(includeEdge&&margin>=-1e-6)){
   // Projection round trips at a shared boundary can overshoot by nanometres.
   const clamp=(v,h)=>Math.max(-h,Math.min(h,v));
   hits.push({grid:sourceGrid(source),x:clamp(p.x,pack.halfWidth),z:clamp(p.z,pack.halfDepth),margin,d:Math.hypot(p.x,p.z)});
  }
 }
 return hits.sort((a,b)=>a.d-b.d);
}
function smooth(t){
 t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);
}
function compose(geo,hits=candidates(geo)){
 let result=globalSample(geo);
 for(let i=hits.length-1;i>=0;i--){
  const {grid,x,z,margin,d}=hits[i],q=grid.sample(x,z,true);
  let weight=smooth(margin/TRANSITION);
  if(i===0&&hits[1])weight*=1-smooth(hits[1].margin/TRANSITION)*smooth(.5+(d-hits[1].d)/30000);
  // A coarse atlas land vote must not lift a surveyed regional sea.
  // At overlapping coasts select the dominant observation, then slope
  // to the adjoining dry vertices inside the shared triangles.
  if(q.sea!==result.sea){
   if((q.sea&&i===hits.length-1)||weight>=.5)result=q;
  }else result=vote(result.msl+(q.msl-result.msl)*weight,result.wet+(q.wet-result.wet)*weight,q.sea);
 }
 return result;
}
export function geographicSurface(geo){
 const hits=candidates(geo,true),hit=hits[0];
 if(!hit)return globalSample(geo);
 const sample=hit.grid.sample(hit.x,hit.z);
 if(hits.length===1)return sample;
 // In a rotated overlap the same point may lie on a surveyed island in
 // one lattice and between offshore nodes in another. Resolve conflicting
 // shores by distance to the observations, not distance to the airport.
 const distance=({x,z,grid:{step}})=>Math.hypot(x-step*Math.round(x/step),z-step*Math.round(z/step));
 let best=hit;
 for(const other of hits.slice(1))if(distance(other)<distance(best))best=other;
 if(best===hit)return sample;
 const nearby=best.grid.sample(best.x,best.z);
 return nearby.sea!==sample.sea?nearby:sample;
}
