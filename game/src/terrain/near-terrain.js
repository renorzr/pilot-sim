import {airportOf} from '../airports/registry.js';
// These dimensions remain the imagery/airport mesh footprint, not the
// bounds of physical terrain. Cache per canonical or selected runway.
export const TERRAIN={width:16000,depth:50000,columns:160,rows:360,waterLevel:-2.8};
const REAL_AIRPORT_TERRAIN={width:60000,depth:60000,columns:240,rows:240,waterLevel:-10000};
const configs=new WeakMap();
export function terrainConfig(value){
 const a=airportOf(value);
 if(configs.has(a))return configs.get(a);
 const extent=a.region?.extent;
 const config=a.terrainConfig??(extent?
  {width:extent*2,depth:extent*2,columns:extent/125,rows:extent/125,waterLevel:-a.elevationM}:
  a.event?{width:80000,depth:80000,columns:320,rows:320,waterLevel:0}:
  !a.data?TERRAIN:a.coastal?{...REAL_AIRPORT_TERRAIN,waterLevel:-a.elevationM}:REAL_AIRPORT_TERRAIN);
 configs.set(a,config);
 return config;
}
