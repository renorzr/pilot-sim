import {surfaceFor} from '../history/taca110/surface.js';
import {terrainGeo,navigationAnchor} from './global-terrain.js';
import {regionTerrain,regionalWeight,geographicSurface,arrivalGrid} from './region-terrain.js';
import {geoDistance} from '../missions/route-geography.js';
import {runwaySurfaceAt} from './runway-surface.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {patchContains,mountainSurfaceHeight} from './mountain-surface.js';
// Shared terrain geometry: render vertices and physical sampling use the same
// triangles, including the coast. Heights are metres in the flight world.
import {clamp,RUNWAY} from '../sim/constants.js';
import {runwayOf,airportOf,isRealAirport,sampleAirportElevation,seaAt,terrainSource,sourcePoint} from '../airports/registry.js';
import {terrainConfig as nearTerrainConfig,TERRAIN} from './near-terrain.js';
export {TERRAIN};
export function terrainConfig(value){
 const a=airportOf(value),config=nearTerrainConfig(a),level=a.scenery?.seaLevelMSL;
 if(!level||a.terrainConfig||(!a.region&&(a.event||!a.data||!a.coastal)))return config;
 return {...config,waterLevel:level-a.elevationM};
}
export const coastline=z=>-650+Math.sin(z/1050)*130+Math.sin(z/290)*30;
export function vertexHeight(x,z,airport){
 const info=airportOf(airport),source=terrainSource(info);
 if(info.offField)return surfaceFor(info.id).height(x,z);
 if(info.scenery.heightAt)return info.scenery.heightAt(x,z);
 if(info!==source){
  const p=sourcePoint(info,source,x,z);
  return vertexHeight(p.x,p.z,source)+source.elevationM-info.elevationM;
 }
 const region=regionTerrain(info);
 if(region&&!patchContains(x,z,info.scenery?.mountainPatch)){
  const weight=regionalWeight(source,x,z,terrainConfig(source));
  if(weight){
   const sample=region.grid.extended(x,z);
   // A dry regional corner must not pierce the surveyed near water
   // polygon in the blend band. Keep the submerged DEM below the face.
   if(info.coastal&&weight<1&&seaAt(info,x,z))return nativeVertex(x,z,airport);
   const h=sample.msl-info.elevationM;
   return Math.fround(weight===1?h:h*weight+nativeVertex(x,z,airport)*(1-weight));
  }
 }
 return nativeVertex(x,z,airport);
}
function nativeVertex(x,z,airport){
 if(airportOf(airport).oceanic)return -1;
 if(isRealAirport(airport)){
  const info=airportOf(airport);
  // Grade the underlying grid through the shoreline. The dated sea mask
  // clips both the mesh and surfaceHeight, including the channel to the port.
  const link=info.data?.link;
  if(link){
   const {longitude,latitude}=info.unproject(x,z);
   for(const [w,s,e,n,h] of link.grades)if(longitude>=w&&longitude<e&&latitude>=s&&latitude<n)return Math.fround(h-info.elevationM);
  }
  if(seaAt(airport,x,z))return Math.fround(terrainConfig(info).waterLevel-1);
  let outside=Infinity,base=0;
  const patch=info.scenery?.mountainPatch;
  if(patchContains(x,z,patch))return Math.fround(mountainSurfaceHeight(x,z,patch));
  for(const zone of info.regionAirports||[info.id]){const ap=airportOf(zone),geo=info.unproject(x,z),q=info.id===ap.id?{x,z}:ap.project(geo.longitude,geo.latitude),b=ap.regionGrading?.bounds||ap.grading,d=Math.hypot(Math.max(0,b.minX-q.x,q.x-b.maxX),Math.max(0,b.minZ-q.z,q.z-b.maxZ));if(d<outside){outside=d;base=(ap.regionGrading?.baseMSL??ap.elevationM)-info.elevationM;}}
  const t=clamp(outside/800,0,1),blend=t*t*(3-2*t);
  return Math.fround(sampleAirportElevation(airport,x,z)*blend+base*(1-blend));
 }
 const coast=x-coastline(z),foothill=Math.max(0,Math.abs(z+1200)-3200)/4500+Math.max(0,x-1700)/1800;
 let y=Math.pow(foothill,1.5)*140*(1+.30*Math.sin(x/920)*Math.cos(z/1060)+.07*Math.sin(z/350));
 if(coast<0)y=-8-Math.min(70,-coast*.09);
 else if(coast<90)y=-2.5+coast/90*2.4;
 else if(Math.abs(x)<1400&&z>-3800&&z<24000)y=-.1;
 return Math.fround(y);
}
const grid=new Float32Array((TERRAIN.columns+1)*(TERRAIN.rows+1));
for(let j=0;j<=TERRAIN.rows;j++)for(let i=0;i<=TERRAIN.columns;i++)grid[j*(TERRAIN.columns+1)+i]=vertexHeight(Math.fround(-8000+i*100),Math.fround(-25000+j*TERRAIN.depth/TERRAIN.rows));
export const onRunway=(x,z,airport)=>!!runwaySurfaceAt(x,z,airport,true);
const airportGrids=new WeakMap();
function realAirportHeight(x,z,airport){
 const info=airportOf(airport),id=info.id,patch=info.scenery?.mountainPatch;let airportGrid=airportGrids.get(info);
 if(patchContains(x,z,patch))return mountainSurfaceHeight(x,z,patch);
 const t=terrainConfig(airport),dx=t.width/t.columns,dz=t.depth/t.rows;
 if(Math.abs(x)>t.width/2||Math.abs(z)>t.depth/2){
  const region=regionTerrain(info);
  return region?region.grid.extended(x,z).msl-info.elevationM:vertexHeight(x,z,id);
 }
 if(!airportGrid){airportGrid=new Float32Array((t.columns+1)*(t.rows+1));for(let j=0;j<=t.rows;j++)for(let i=0;i<=t.columns;i++)airportGrid[j*(t.columns+1)+i]=vertexHeight(Math.fround(-t.width/2+i*dx),Math.fround(-t.depth/2+j*dz),id);airportGrids.set(info,airportGrid);}
 const gx=clamp((x+t.width/2)/dx,0,t.columns-1e-9),gz=clamp((z+t.depth/2)/dz,0,t.rows-1e-9),i=Math.floor(gx),j=Math.floor(gz),u=gx-i,v=gz-j,k=j*(t.columns+1)+i;
 const a=airportGrid[k],b=airportGrid[k+t.columns+1],c=airportGrid[k+t.columns+2],d=airportGrid[k+1];
 return u+v<=1?a+(d-a)*u+(b-a)*v:c+(b-c)*(1-u)+(d-c)*(1-v);
}
export function terrainHeight(x,z,airport){
 if(navigationAnchor(airport))return flightSurface(terrainGeo(airport,x,z),airport).msl-airportOf(airport).elevationM;
 if(airportOf(airport).oceanic)return -1;
 const info=airportOf(airport);
 if(info.offField)return surfaceFor(info.id).height(x,z);
 if(info.scenery.heightAt)return info.scenery.heightAt(x,z);
 if(info.terrainFrameId){const source=terrainSource(info),q=sourcePoint(info,source,x,z);return realAirportHeight(q.x,q.z,source.id)+source.elevationM-info.elevationM;}
 if(isRealAirport(airport))return realAirportHeight(x,z,airport);
 if(Math.abs(x)>8000||Math.abs(z)>25000)return vertexHeight(x,z);
 const gx=clamp((x+8000)/100,0,TERRAIN.columns-1e-9),gz=clamp((z+25000)/(TERRAIN.depth/TERRAIN.rows),0,TERRAIN.rows-1e-9);
 const i=Math.floor(gx),j=Math.floor(gz),u=gx-i,v=gz-j,k=j*(TERRAIN.columns+1)+i;
 const a=grid[k],b=grid[k+TERRAIN.columns+1],c=grid[k+TERRAIN.columns+2],d=grid[k+1];
 return u+v<=1?a+(d-a)*u+(b-a)*v:c+(b-c)*(1-u)+(d-c)*(1-v);
}
// Navigation integrates displacement independently of the departure tangent
// plane. Sample probes around the live WGS84 position, including the exact
// receiving near mesh when a short route hands over inside that mesh.
export function flightSurface(geo,state){
 for(const id of [state.airline.destination,state.airportId]){
  if(!id)continue;
  const airport=airportOf(id),center=airport.data?.airport;
  if(!center||Math.abs(center.latitude-geo.latitude)>2.5||Math.abs(center.longitude-geo.longitude)>3)continue;
  const region=regionTerrain(airport);
  if(!region)continue;
  const p=airport.project(geo.longitude,geo.latitude),q=region.point(p.x,p.z),{grid}=region;
  if(Math.abs(q.x)<=grid.near.width/2&&Math.abs(q.z)<=grid.near.depth/2){
   const h=surfaceHeight(p.x,p.z,airport),water=waterAt(p.x,p.z,airport,h);
   return {msl:h+airport.elevationM,water,wet:+water,sea:water&&seaAt(airport,p.x,p.z)};
  }
  // The arrival handoff is 65 km from the airport. Use its exact lattice
  // even when the track passes through a neighbouring region.
  if(Math.hypot(p.x,p.z)<80000)return grid.extended(q.x,q.z);
 }
 // Follow the displayed departure/arrival triangles through the outer
 // shared row, even when another airport is geographically closer.
 const anchor=navigationAnchor(state),home=anchor&&regionTerrain(state)?.grid;
 if(home){
  const from=geoDistance(anchor,airportOf(state).data.airport);
  const grid=arrivalGrid(anchor,from,home,state.airline.destination)??home;
  const p=grid.source.project(geo.longitude,geo.latitude);
  if(grid.margin(p.x,p.z)>=-grid.step)return grid.extended(p.x,p.z);
 }
 return geographicSurface(geo);
}
export function continuousCoarseSurface(x,z,state){
 if(!state?.airline?.continuous||state.airline.arrivalMode==='skipped')return null;
 const region=regionTerrain(state);
 if(!region){
  const airport=airportOf(state),source=terrainSource(airport),p=sourcePoint(airport,source,x,z),t=terrainConfig(source);
  return Math.abs(p.x)>t.width/2||Math.abs(p.z)>t.depth/2?-airport.elevationM:null;
 }
 if(navigationAnchor(state))return flightSurface(terrainGeo(state,x,z),state).msl-airportOf(state).elevationM;
 return region.margin(x,z)<0?outerSurface(x,z,state).msl-airportOf(state).elevationM:null;
}
// A water classification cannot be inferred from height alone: inland lakes
// may be above MSL and dry ground may be at MSL.
export function outerSurface(x,z,airport){
 const region=regionTerrain(airport);
 if(!region)return null;
 const q=region.point(x,z),t=region.grid.near;
 if(Math.abs(q.x)<=t.width/2&&Math.abs(q.z)<=t.depth/2)return null;
 return region.grid.extended(q.x,q.z);
}
export function waterAt(x,z,airport,height){
 if(airportOf(airport).offField)return surfaceFor(airportOf(airport).id).waterAt(x,z);
 if(navigationAnchor(airport))return flightSurface(terrainGeo(airport,x,z),airport).water;
 const water=airportOf(airport).scenery.waterAt;
 if(water)return water(x,z);
 const region=regionTerrain(airport),sample=outerSurface(x,z,airport);
 if(sample)return sample.water;
 if(region?.grid.source.mountainous){
  const q=region.point(x,z);
  if(Math.max(Math.abs(q.x),Math.abs(q.z))>30000)return region.grid.sample(q.x,q.z)?.water??false;
 }
 return seaAt(airport,x,z)||height===terrainConfig(airport).waterLevel;
}
export function surfaceHeight(x,z,airport){
 if(airportOf(airport).offField)return surfaceFor(airportOf(airport).id).height(x,z);
 // Enroute coordinates no longer describe the departure runway frame.
 const runway=!navigationAnchor(airport)&&runwaySurfaceAt(x,z,airport,true);
 if(runway)return runway.height;
 const coarse=continuousCoarseSurface(x,z,airport);
 if(coarse!==null)return coarse;
 const info=airportOf(airport),sample=outerSurface(x,z,info);
 if(sample)return sample.msl-info.elevationM;
 const level=terrainConfig(info).waterLevel;
 if(info.coastal&&seaAt(info,x,z))return level;
 return Math.max(level,terrainHeight(x,z,info));
}
export const terrainRadioAltitude=s=>Math.max(0,(s.y-surfaceHeight(s.x,s.z,s)-(airportOf(s).event?0:runwayOf(s).ground)));
function contactAt(p,airport,definition){
 if(airportOf(airport).oceanic){
  const cp=Math.cos(p.pitch),sp=Math.sin(p.pitch),cr=Math.cos(p.roll),sr=Math.sin(p.roll);
  for(const q of [...definition.geometry.contacts.water,...definition.geometry.contacts.wing]){const y=p.y+q.y*cr*cp-q.x*sr*cp-q.z*sp;if(y<=0)return{...p,surface:0,type:'water'};}
  return null;
 }
 const g=definition.geometry.terrainEnvelope;
 const right={x:Math.cos(p.yaw),z:Math.sin(p.yaw)},forward={x:Math.sin(p.yaw),z:-Math.cos(p.yaw)};
 const probes=[{x:p.x,y:p.y,z:p.z,margin:g.centerMargin},...g.wingStations.map(t=>({x:p.x+t*right.x,y:p.y-t*Math.sin(p.roll),z:p.z+t*right.z,margin:g.wingMargin})),{x:p.x+g.forwardStation*forward.x,y:p.y+g.forwardStation*Math.sin(p.pitch),z:p.z+g.forwardStation*forward.z,margin:g.forwardMargin}];
 for(const q of probes){if(onRunway(q.x,q.z,airport))continue;const ground=surfaceHeight(q.x,q.z,airport);if(q.y<=ground+q.margin)return{...p,surface:ground,type:waterAt(q.x,q.z,airport,ground)?'water':'terrain'};}
 return null;
}
export function sweptContact(previous,current){
 const airport=current,definition=aircraftDefinition(current);
 const steps=Math.max(1,Math.ceil(Math.hypot(current.x-previous.x,current.y-previous.y,current.z-previous.z)/8));
 for(let i=0;i<=steps;i++){
  const t=i/steps,p={};for(const key of ['x','y','z','yaw','pitch','roll'])p[key]=previous[key]+(current[key]-previous[key])*t;
  if(!contactAt(p,airport,definition))continue;
  let lo=Math.max(0,(i-1)/steps),hi=t;
  for(let j=0;j<10;j++){const mid=(lo+hi)/2,q={};for(const key of ['x','y','z','yaw','pitch','roll'])q[key]=previous[key]+(current[key]-previous[key])*mid;contactAt(q,airport,definition)?hi=mid:lo=mid;}
  for(const key of ['x','y','z','yaw','pitch','roll'])p[key]=previous[key]+(current[key]-previous[key])*hi;
  return contactAt(p,airport,definition)||{...p,surface:surfaceHeight(p.x,p.z,airport),type:'terrain'};
 }
 return null;
}
