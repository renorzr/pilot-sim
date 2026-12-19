import {aircraftDefinition} from '../aircraft/registry.js';
import {airportOf,airportBaseId,LAX} from '../airports/registry.js';
import {sceneryFrame} from '../regions/scenery-frame.js';

const departures=new WeakMap(),arrivals=new WeakMap();
const setback=source=>Math.max(0,Math.max(...aircraftDefinition(source).geometry.cityEnvelope.longitudinalStations)-15);
const back=(point,extra)=>({...point,x:point.x-Math.sin(point.yaw)*extra,z:point.z+Math.cos(point.yaw)*extra});
const replace=(points,from,to)=>points.map(p=>Math.hypot(p.x-from.x,p.z-from.z)<.01?{...p,...to}:p);
function clearancePath(points,airportId,offset){
 if(!offset)return points;
 if(airportBaseId(airportId)!=='lax')return points;
 if(airportId!=='lax'){const actual=airportOf(airportId),toSource=sceneryFrame(actual,LAX),toLocal=sceneryFrame(LAX,actual);return clearancePath(points.map(toSource.point),'lax',offset).map(toLocal.point);}
 // LAX C passes service building way/413227823. A 3.5 m runway-side
 // clearance offset keeps the A380 probes clear while its wheels remain on
 // the authored 23 m taxi pavement. Source pavement/paint stays unchanged.
 const warp=p=>p.x>190&&p.x<210?{...p,x:p.x-offset*Math.max(0,Math.min(1,(p.z+1640)/60,(-1409-p.z)/56))}:p,out=[];
 for(let i=0;i<points.length;i++){
  const a=points[i];out.push(warp(a));if(i===points.length-1)continue;const b=points[i+1];
  if(a.x<190||a.x>210||b.x<190||b.x>210||a.z===b.z)continue;
  const zs=[-1580,-1465].filter(z=>z>Math.min(a.z,b.z)&&z<Math.max(a.z,b.z)).sort((x,y)=>(x-y)*Math.sign(b.z-a.z));
  for(const z of zs){const t=(z-a.z)/(b.z-a.z);out.push(warp({...a,x:a.x+(b.x-a.x)*t,z,name:'C',kind:'game-widebody-clearance'}));}
 }
 return out;
}
function cached(cache,base,source,make){
 const extra=setback(source),definition=aircraftDefinition(source),spec=source?.aircraft??source??{},key=[definition.id,definition.version,spec.assetVersion??definition.defaultAppearance.assetVersion,spec.variant??definition.visual.defaultVariant].join(':');if(!extra)return base;
 let byOffset=cache.get(base);if(!byOffset){byOffset=new Map();cache.set(base,byOffset);}
 if(!byOffset.has(key))byOffset.set(key,make(extra));return byOffset.get(key);
}
// Keep source nose/hold-line anchors fixed. Longer aircraft stop further back
// on the same lead-in, with matching navigation and physical contact geometry.
export function aircraftDeparture(base,source){return cached(departures,base,source,extra=>{
 const stand=back(base.stand,extra),hold=back(base.hold,extra);
 const taxiPoints=clearancePath(replace(replace(base.taxiPoints,base.stand,stand),base.hold,hold),base.airportId,aircraftDefinition(source).airportCompatibility?.groundClearanceOffsets?.[airportBaseId(base.airportId)]??0),entryPoints=replace(base.entryPoints,base.hold,hold);
 taxiPoints[taxiPoints.length-1]={...taxiPoints.at(-1),...hold};entryPoints[0]={...entryPoints[0],...hold};
 // Remove a near-duplicate surveyed vertex before the final stop so the
 // shared route cleaner retains the actual widebody holding anchor.
 if(taxiPoints.length>2&&Math.hypot(taxiPoints.at(-2).x-hold.x,taxiPoints.at(-2).z-hold.z)<=2)taxiPoints.splice(-2,1);
 return{...base,stand,hold,taxiPoints,entryPoints};
});}
export function aircraftArrival(base,source){return cached(arrivals,base,source,extra=>{
 // On the 2010 N24 lead the Code E right wing overlaps the east hall.
 // Move the parking line 3.5 m west within the 45 m apron strip, tapering
 // the offset before the turn from B. Keep the old departure/replay pack.
 const west=airportOf(base.airportId).arrivalOffsetM||0;
 const align=p=>({...p,x:p.x-west*Math.cos(base.stand.yaw),z:p.z-west*Math.sin(base.stand.yaw)});
 const stand=back(west?align(base.stand):base.stand,extra);
 const offset=aircraftDefinition(source).airportCompatibility?.groundClearanceOffsets?.[airportBaseId(base.airportId)]??0;
 const exits=base.exits.map(exit=>{
  const lead=west?exit.points.map(p=>p.sourceId===airportOf(base.airportId).arrivalLeadId?align(p):p):exit.points;
  const points=clearancePath(replace(lead,base.stand,stand),base.airportId,offset);
  return {...exit,points};
 });
 return {...base,stand,exits};
});}
