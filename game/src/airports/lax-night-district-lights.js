import {imageryWaterMask} from './city-district-lights.js';
import {seaAt} from './registry.js';
import {createPolygonMask} from './polygon-mask.js';

export function laxLightMask(airport,imagery,sea,coast){
 const project=ring=>ring.map(p=>airport.project(...p));
 const airfield=createPolygonMask(airport.data.osm.features
  .filter(f=>f.tags?.aeroway==='aerodrome'&&f.geometry)
  .map(f=>({outer:project(f.geometry),holes:(f.holes||[]).map(project)})));
 const masked=imageryWaterMask(airport,imagery,sea,coast);
 return (x,z)=>airfield(x,z)||seaAt(airport,x,z)||masked(x,z);
}
