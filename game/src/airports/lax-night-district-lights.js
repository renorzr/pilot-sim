import {seaAt} from './registry.js';
import {createPolygonMask} from './polygon-mask.js';

export function laxLightMask(airport,imagery,sea,coast){
 const project=ring=>ring.map(p=>airport.project(...p));
 const airfield=createPolygonMask(airport.data.osm.features
  .filter(f=>f.tags?.aeroway==='aerodrome'&&f.geometry)
  .map(f=>({outer:project(f.geometry),holes:(f.holes||[]).map(project)})));
 // Same south-up texture storage and water threshold as the terrain shader.
 function masked({longitude,latitude},record,texture){
  if(!record)return false;
  const [s,w,n,e]=record.bounds,{width,height,data}=texture.image;
  const x=Math.floor(width*(longitude-w)/(e-w)),y=Math.floor(height*(latitude-s)/(n-s));
  return x>=0&&x<width&&y>=0&&y<height&&data[y*width+x]>249;
 }
 return (x,z)=>{
  if(airfield(x,z)||seaAt(airport,x,z))return true;
  const geo=airport.unproject(x,z);
  return masked(geo,imagery.seaMask,sea)||masked(geo,imagery.coastMask,coast);
 };
}
