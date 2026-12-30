import {staticProviders,obstacleProviders,approachFacilities} from '../airports/obstacle-providers.js';
import {structureCandidates} from '../airports/city-structures.js';
import {airportOf,LAX} from '../airports/registry.js';
import {sceneryFrame,transformObstacle} from '../regions/scenery-frame.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {footprintEntry}from '../airports/dense-city-data.js';
import {convexEntry} from '../airports/convex-obstacle.js';
import {probePosition} from '../sim/water-contact.js';
import {approachPoint,beamPoint} from '../history/kai-tak/path.js';
import {runwayArrival} from './runway-flight.js';
const staticFrames=new WeakMap(),size=400;
const denseCities=new Map();
const woodlands=new Map();
const roadTraffic=new Map();
export function installDenseCity(index,airportId=index.manifest?.airportId||LAX.id){denseCities.set(airportId,index);return()=>{if(denseCities.get(airportId)===index)denseCities.delete(airportId);};}
export function installWoodlands(index,airportId=index.airportId){woodlands.set(airportId,index);return()=>{if(woodlands.get(airportId)===index)woodlands.delete(airportId);};}
export function installRoadTraffic(index,airportId=index.airportId){const owner={index};roadTraffic.set(airportId,owner);return()=>{if(roadTraffic.get(airportId)===owner)roadTraffic.delete(airportId);};}
const airportIdOf=s=>typeof s==='string'?s:s?.airportId??s?.id;
function supportsCity(s){
 const {data,scenery}=airportOf(s),id=airportIdOf(s);
 return data?.structures||scenery?.staticObstacles||scenery?.obstacleProviders?.length||
  scenery?.approachFacility||denseCities.has(id)||woodlands.has(id)||roadTraffic.has(id);
}
function staticIndex(airport){
 if(staticFrames.has(airport))return staticFrames.get(airport);
 const base=airport.baseAirportId?airportOf(airport.baseAirportId):airport;
 const frame=base===airport?null:sceneryFrame(base,airport),cells=new Map();
 for(const record of staticProviders[airport.scenery.staticObstacles](base)){
  const b=frame?transformObstacle(record,frame):record;
  const co=Math.abs(Math.cos(b.angle)),si=Math.abs(Math.sin(b.angle)),rx=(co*b.width+si*b.depth)/2,rz=(si*b.width+co*b.depth)/2;
  for(let x=Math.floor((b.cx-rx)/size);x<=Math.floor((b.cx+rx)/size);x++)
   for(let z=Math.floor((b.cz-rz)/size);z<=Math.floor((b.cz+rz)/size);z++){
    const key=x+':'+z;
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(b);
   }
 }
 staticFrames.set(airport,cells);
 return cells;
}
function* candidates(a,b,margin,vertical,airportId,time){
 const airport=airportOf(airportId),{scenery}=airport,dense=denseCities.get(airportId);
 const minX=Math.min(a.x,b.x)-margin,maxX=Math.max(a.x,b.x)+margin;
 const minZ=Math.min(a.z,b.z)-margin,maxZ=Math.max(a.z,b.z)+margin;
 if(scenery.staticObstacles){
  const cells=staticIndex(airport),result=new Set();
  for(let x=Math.floor(minX/size);x<=Math.floor(maxX/size);x++)
   for(let z=Math.floor(minZ/size);z<=Math.floor(maxZ/size);z++)
    for(const o of cells.get(x+':'+z)||[])if(!dense||!scenery.denseReplacesBlocks||o.kind==='landmark')result.add(o);
  yield*result;
 }
 if(airport.data?.structures)yield*structureCandidates(airport,a,b,margin,vertical);
 const lighting=approachFacilities[scenery.approachFacility]?.layout(airport);
 for(const o of lighting?.pieces||[])if(o.solid&&o.maxX>=minX&&o.minX<=maxX&&o.maxZ>=minZ&&o.minZ<=maxZ)yield o;
 for(const key of scenery.obstacleProviders||[])yield*obstacleProviders[key](airport,a,b,margin,vertical);
 for(const index of [dense,woodlands.get(airportId)])
  if(index)yield*index.candidates(a,b,margin,vertical);
 const roads=roadTraffic.get(airportId)?.index;
 if(roads)yield*roads.candidates(a,b,margin,vertical,time);
}
function intersect(a,b,o,horizontal=0,vertical=0){
 const co=Math.cos(o.angle),si=Math.sin(o.angle),local=p=>[(p.x-o.cx)*co+(p.z-o.cz)*si,p.y,-(p.x-o.cx)*si+(p.z-o.cz)*co],p=local(a),q=local(b);
 const low=[-o.width/2-horizontal,o.baseY-vertical,-o.depth/2-horizontal],high=[o.width/2+horizontal,o.topY+vertical,o.depth/2+horizontal];let lo=0,hi=1;
 for(let i=0;i<3;i++){const d=q[i]-p[i];if(Math.abs(d)<1e-10){if(p[i]<low[i]||p[i]>high[i])return null;continue;}let u=(low[i]-p[i])/d,v=(high[i]-p[i])/d;if(u>v)[u,v]=[v,u];lo=Math.max(lo,u);hi=Math.min(hi,v);if(lo>hi)return null;}
 return o.planes?convexEntry(a,b,o.planes,horizontal,vertical):o.rings?footprintEntry(a,b,o.rings,lo,hi,horizontal):lo;
}
export function cityRay(origin,destination,airport=LAX.id,{horizontal=0,vertical=0}={}){
 if(!supportsCity(airport))return null;let hit=null;
 for(const o of candidates(origin,destination,horizontal,vertical,airportIdOf(airport),origin.time)){const t=intersect(origin,destination,o,horizontal,vertical);if(t!==null&&(!hit||t<hit.t))hit={t,obstacle:o};}
 if(!hit)return null;return{...hit,distance:Math.hypot(destination.x-origin.x,destination.y-origin.y,destination.z-origin.z)*hit.t,top:hit.obstacle.topY};
}
function probes(p,historical=false,source=p){
 const g=aircraftDefinition(source).geometry.cityEnvelope;
 if(historical)return[...aircraftContacts(source).water.filter(q=>!q.gear||p.gearPosition>=.5),...g.historicalExtra].map(q=>({...probePosition(p,q),margin:.1}));
 const co=Math.cos(p.yaw),si=Math.sin(p.yaw),out=[{x:p.x,y:p.y,z:p.z,margin:g.centerMargin}];
 for(const t of g.wingStations)out.push({x:p.x+t*co,y:p.y-t*Math.sin(p.roll),z:p.z+t*si,margin:g.wingMargin});
 for(const t of g.longitudinalStations)out.push({x:p.x+t*si,y:p.y+t*Math.sin(p.pitch),z:p.z-t*co,margin:g.longitudinalMargin});
 return out;
}
export function sweptCityContact(previous,current){
 if(!supportsCity(current))return null;
 const margin=aircraftDefinition(current).geometry.cityEnvelope.margin;
 return sweptObstacleContact(previous,current,candidates(previous,current,margin,margin,airportIdOf(current),current.time),!!airportOf(current).scenery?.eventContacts);
}
export function sweptObstacleContact(previous,current,near,historical=false){
 const from=probes(previous,historical,current),to=probes(current,historical);let first=null;
 for(const o of near)for(let i=0;i<from.length;i++){const t=intersect(from[i],to[i],o,from[i].margin,from[i].margin);if(t!==null&&(!first||t<first.t))first={t,o};}
 if(!first)return null;const p={};for(const key of['x','y','z','pitch','roll'])p[key]=previous[key]+(current[key]-previous[key])*first.t;
 p.yaw=previous.yaw+Math.atan2(Math.sin(current.yaw-previous.yaw),Math.cos(current.yaw-previous.yaw))*first.t;
 return{...p,fraction:first.t,surface:first.o.topY,type:'building',obstacleKind:['tree','vehicle','bridge','ship'].includes(first.o.kind)?first.o.kind:'building',obstacleId:first.o.id,obstacleName:first.o.name||first.o.id};
}
export function predictCityObstacles(s){
 if(!supportsCity(s))return null;const speed=s.airData.groundSpeed,heading=s.airData.groundTrack;let earliest=Infinity,peak=0,obstacleId=null;
 // This is an obstacle closure envelope, independent of the terrain landing
 // exemption. Roofs stay out of the DEM and cannot change runway radio heights.
 // On a validated final, project the measured track with the aircraft's full
 // clearance envelope. Hypothetical +/-3 degree tracks can hit a house 100 m
 // beside an otherwise clear approach and must not command an escape climb.
 // Keep a straight ahead check for immediate danger. Beyond that,
 // a 30 second straight ray points into Kowloon during the turn. Sweep
 // the remaining light arc from the measured position, including drift.
 const arrival=runwayArrival(s),curved=arrival&&s.kaiTak?.nav.distance>900;
 if(curved){
  const {nav,path}=s.kaiTak,arc=airportOf(s).data.approach;
  const point=d=>d>path.turn?beamPoint(path,d):approachPoint(arc,d);
  const start=point(nav.distance),g=aircraftDefinition(s).geometry.cityEnvelope;
  let prev=s;
  for(let t=2;t<=30;t+=2){
   const p=point(nav.distance-speed*t);
   // Beyond the immediate ray, project a stable descent along the
   // published slope. Keep excess sink in the short-term forecast.
   const gradient=Math.tan(airportOf(s).runway.navigation.glideSlopeDeg*Math.PI/180);
   const descent=s.velocity.y*Math.min(t,6)-gradient*speed*Math.max(0,t-6);
   const end={x:s.x+p.x-start.x,y:s.y+descent,z:s.z+p.z-start.z};
   const hit=cityRay(prev,end,s,{horizontal:g.predictionHorizontal,vertical:g.predictionVertical});
   if(hit){earliest=t-2+hit.t*2;peak=hit.top;obstacleId=hit.obstacle.id;break;}
   prev=end;
  }
 }
 const horizon=curved?10:30;
 for(const angle of arrival?[0]:[-.05,0,.05]){const h=heading+angle,end={x:s.x+Math.sin(h)*speed*horizon,y:s.y+s.velocity.y*horizon,z:s.z-Math.cos(h)*speed*horizon},hit=cityRay(s,end,s,{horizontal:aircraftDefinition(s).geometry.cityEnvelope.predictionHorizontal,vertical:aircraftDefinition(s).geometry.cityEnvelope.predictionVertical});
  if(hit&&hit.t*horizon<earliest){earliest=hit.t*horizon;peak=hit.top;obstacleId=hit.obstacle.id;}}
 return Number.isFinite(earliest)?{level:earliest<=15?2:1,timeToImpact:earliest,peakHeight:peak,obstacleId}:null;
}
