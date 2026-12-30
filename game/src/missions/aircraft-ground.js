import {aircraftDefinition} from '../aircraft/registry.js';
import {airportOf} from '../airports/registry.js';
import {sceneryFrame} from '../regions/scenery-frame.js';

const departures=new WeakMap(),arrivals=new WeakMap();
const envelopeSetback=source=>Math.max(0,Math.max(...aircraftDefinition(source).geometry.cityEnvelope.longitudinalStations)-15);
const setback=source=>aircraftDefinition(source).airportCompatibility?.standSetbackM??envelopeSetback(source);
const back=(point,extra)=>({...point,x:point.x-Math.sin(point.yaw)*extra,z:point.z+Math.cos(point.yaw)*extra});
const replace=(points,from,to)=>points.map(p=>Math.hypot(p.x-from.x,p.z-from.z)<.01?{...p,...to}:p);
export function clearancePath(points,airportId,model){
 const airport=airportOf(airportId),corridors=airport.groundProfile?.corridors;
 if(!corridors)return points;
 const xs=aircraftDefinition(model).geometry.silhouette.map(p=>p[0]),span=Math.max(...xs)-Math.min(...xs);
 const applicable=corridors.filter(c=>span>=c.minSpanM);
 if(!applicable.length)return points;
 const base=airport.baseAirportId&&airportOf(airport.baseAirportId);
 let path=base?points.map(sceneryFrame(airport,base).point):points;
 for(const corridor of applicable)path=offsetPath(path,corridor);
 return base?path.map(sceneryFrame(base,airport).point):path;
}
function offsetPath(points,{name,x:[left,right],z:[start,full,end,stop],offsetX}){
 const warp=p=>p.x>left&&p.x<right?{...p,x:p.x+offsetX*Math.max(0,Math.min(1,(p.z-start)/(full-start),(stop-p.z)/(stop-end)))}:p,out=[];
 for(let i=0;i<points.length;i++){
  const a=points[i];out.push(warp(a));if(i===points.length-1)continue;const b=points[i+1];
  if(a.x<left||a.x>right||b.x<left||b.x>right||a.z===b.z)continue;
  const zs=[full,end].filter(z=>z>Math.min(a.z,b.z)&&z<Math.max(a.z,b.z)).sort((x,y)=>(x-y)*Math.sign(b.z-a.z));
  for(const z of zs){const t=(z-a.z)/(b.z-a.z);out.push(warp({...a,x:a.x+(b.x-a.x)*t,z,name,kind:'game-widebody-clearance'}));}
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
 const taxiPoints=clearancePath(replace(replace(base.taxiPoints,base.stand,stand),base.hold,hold),base.airportId,source),entryPoints=replace(base.entryPoints,base.hold,hold);
 taxiPoints[taxiPoints.length-1]={...taxiPoints.at(-1),...hold};entryPoints[0]={...entryPoints[0],...hold};
 // A widebody setback may move the hold behind several surveyed
 // vertices. Keep the inbound route monotone up to the new stop.
 if(aircraftDefinition(source).airportCompatibility?.requireGroundClearance){
  while(taxiPoints.length>2){
   const p=taxiPoints.at(-2);
   if((p.x-hold.x)*Math.sin(hold.yaw)-(p.z-hold.z)*Math.cos(hold.yaw)<-2)break;
   taxiPoints.splice(-2,1);
  }
 }
 // Remove a near-duplicate surveyed vertex before the final stop so the
 // shared route cleaner retains the actual widebody holding anchor.
 if(taxiPoints.length>2&&Math.hypot(taxiPoints.at(-2).x-hold.x,taxiPoints.at(-2).z-hold.z)<=2)taxiPoints.splice(-2,1);
 // Gate 9 needs a shallower reverse arc to keep the right wing gear paved.
 const profile=aircraftDefinition(source).airportCompatibility?.groundClearanceOffsets?.[base.airportId.split('@')[0]];
 return{...base,...profile,stand,hold,taxiPoints,entryPoints,noseReach:-aircraftDefinition(source).geometry.contacts.nose[0].z};
});}
export function aircraftArrival(base,source){return cached(arrivals,base,source,extra=>{
 // On the 2010 N24 lead the Code E right wing overlaps the east hall.
 // Move the parking line 3.5 m west within the 45 m apron strip, tapering
 // the offset before the turn from B. Keep the old departure/replay pack.
 const west=airportOf(base.airportId).arrivalOffsetM||0;
 const align=p=>({...p,x:p.x-west*Math.cos(base.stand.yaw),z:p.z-west*Math.sin(base.stand.yaw)});
 // On this offset lead the surveyed nose-wheel setback alone can leave
 // the forward fuselage inside T1. Keep the same clearance as the A320.
 const stand=west?back(align(base.stand),Math.max(extra,envelopeSetback(source))):back(base.stand,extra);
 const exits=base.exits.map(exit=>{
  const lead=west?exit.points.map(p=>p.sourceId===airportOf(base.airportId).arrivalLeadId?align(p):p):exit.points;
  const points=clearancePath(replace(lead,base.stand,stand),base.airportId,source);
  return {...exit,points};
 });
 return {...base,stand,exits};
});}
