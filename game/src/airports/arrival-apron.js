import {airportOf} from './registry.js';

// In both 2010 editions the old apron connector runs through the terminal.
// Estimate an inbound link from B parallel to A10, clear of the satellite.
// Keep the surveyed N24 nose anchor and use the later edition's stand axis.
export function arrivalApron(airport){
 if(airport.sceneryFamily!=='hongkong'||!airport.historicalLayout)return null;
 const base=airportOf(airport.baseAirportId||airport.id);
 const local=id=>base.data.osm.features.find(f=>f.id===id).geometry.map(p=>base.project(...p));
 const nose=local('stand/N24').at(-1),[a,b]=local('taxi/B');
 const elbow={x:nose.x,z:nose.z+145};
 const join={x:a.x+(b.x-a.x)*(elbow.z-a.z)/(b.z-a.z),z:elbow.z};
 const project=p=>{
  const q=base.unproject(p.x,p.z);
  return airport.project(q.longitude,q.latitude);
 };
 return {points:[join,elbow,nose].map(project),width:45,name:'APRON N24',sourceId:'game-2010-apron-N24'};
}
