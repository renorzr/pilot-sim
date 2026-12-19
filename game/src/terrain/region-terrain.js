import packs from './data/regions-v1.json' with {type:'json'};
import {terrainConfig} from './near-terrain.js';
import {airportOf,seaAt} from '../airports/registry.js';
import {sceneryFrame} from '../regions/scenery-frame.js';

// Packed uint16 MSL metres + permanent-water bit. Keep one synchronous array
// per visited source, independent of the lifetime/visibility of GPU tiles.
export const TILE_SIZE=10000;
const grids=new Map(),frames=new WeakMap();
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
  const pin=(x,z)=>{surface[(z+halfDepth)/step*stride+(x+halfWidth)/step]=Number(seaAt(source,x,z));};
  const edge=near.width/2;
  for(const side of [-edge,edge])for(let t=-edge;t<edge;t+=step){
   for(let d=0;d<=step;d+=25){
    if(seaAt(source,side,t+d)){pin(side,t);pin(side,t+step);}
    if(seaAt(source,t+d,side)){pin(t,side);pin(t+step,side);}
   }
  }
 }
 const grid={source,near,halfWidth,halfDepth,step,stride,
  margin:(x,z)=>Math.min(halfWidth-Math.abs(x),halfDepth-Math.abs(z)),
  sample(x,z){
   if(!(Math.abs(x)<=halfWidth&&Math.abs(z)<=halfDepth))return null;
   const gx=(x+halfWidth)/step,gz=(z+halfDepth)/step;
   const i=Math.min(columns-1,Math.floor(gx)),j=Math.min(rows-1,Math.floor(gz)),k=j*stride+i;
   const u=gx-i,v=gz-j,a=surface[k],b=surface[k+stride],c=surface[k+stride+1],d=surface[k+1];
   // Same diagonal as PlaneGeometry, not bilinear height or nearest water.
   const triangle=(a,b,c,d)=>u+v<=1?a+(d-a)*u+(b-a)*v:c+(b-c)*(1-u)+(d-c)*(1-v);
   return {msl:triangle(a>>1,b>>1,c>>1,d>>1),water:triangle(a&1,b&1,c&1,d&1)>=.5};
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

// Use regional samples before the native DEM ends (including rotated corners).
// Fade the last fine rows onto the same coarse edge used by the adjoining tile.
export function regionalWeight(airport,x,z,config){
 const {longitude,latitude}=airport.unproject(x,z),[s,w,n,e]=airport.data.dem.bounds;
 const native=Math.min(latitude-s,n-latitude,(longitude-w)*Math.cos(latitude*Math.PI/180),(e-longitude)*Math.cos(latitude*Math.PI/180))*111319;
 const edge=airport.mountainous?Infinity:Math.min(config.width/2-Math.abs(x),config.depth/2-Math.abs(z));
 const t=Math.min(1,Math.max(0,1-Math.min(native,edge)/1500));
 return t*t*(3-2*t);
}
