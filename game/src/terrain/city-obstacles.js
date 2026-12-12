import {hongkongObstacleCandidates} from '../airports/hongkong-buildings.js';
import {shuangliuBuildings}from'../airports/shuangliu-buildings.js';
import {shanghaiObstacleCandidates}from'../airports/shanghai-buildings.js';
import {airportOf} from '../airports/registry.js';
import {kansaiApproachLights} from '../airports/kansai-approach-lights.js';
import {sceneryFrame,transformObstacle} from '../regions/scenery-frame.js';
import {newYorkBridgeMembers} from '../regions/new-york-bridge.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {cityLayout}from '../airports/city-layout.js';
import {footprintEntry}from '../airports/dense-city-data.js';
import {convexEntry} from '../airports/convex-obstacle.js';
import {historicalObstacleCandidates} from '../history/obstacles.js';
import {probePosition} from '../sim/water-contact.js';
import {runwayArrival} from './runway-flight.js';
const cells=new Map(),size=400;
const denseCities=new Map();
const woodlands=new Map();
const roadTraffic=new Map();
export function installDenseCity(index,airportId=index.manifest?.airportId||'lax'){denseCities.set(airportId,index);return()=>{if(denseCities.get(airportId)===index)denseCities.delete(airportId);};}
export function installWoodlands(index,airportId=index.airportId){woodlands.set(airportId,index);return()=>{if(woodlands.get(airportId)===index)woodlands.delete(airportId);};}
export function installRoadTraffic(index,airportId=index.airportId){const owner={index};roadTraffic.set(airportId,owner);return()=>{if(roadTraffic.get(airportId)===owner)roadTraffic.delete(airportId);};}
let ready=false;
function initialize(){
 if(ready)return;ready=true;
 for(const b of cityLayout().all){
  const co=Math.abs(Math.cos(b.angle)),si=Math.abs(Math.sin(b.angle)),rx=(co*b.width+si*b.depth)/2,rz=(si*b.width+co*b.depth)/2;
  b.radiusX=rx;b.radiusZ=rz;
  for(let x=Math.floor((b.cx-rx)/size);x<=Math.floor((b.cx+rx)/size);x++)for(let z=Math.floor((b.cz-rz)/size);z<=Math.floor((b.cz+rz)/size);z++){const key=x+':'+z;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(b);}
 }
}
const airportIdOf=s=>typeof s==='string'?s:s?.airportId??s?.id;
const supportsCity=s=>airportOf(s).sceneryFamily==='hongkong'||['shuangliu','lax','kansai'].includes(airportOf(s).baseAirportId||airportIdOf(s))||['new-york','shanghai'].includes(airportOf(s).region?.id)||denseCities.has(airportIdOf(s))||woodlands.has(airportIdOf(s))||roadTraffic.has(airportIdOf(s));
const staticFrames=new Map();
function variantStatics(airport){
 if(staticFrames.has(airport.id))return staticFrames.get(airport.id);
 const base=airportOf(airport.baseAirportId),frame=sceneryFrame(base,airport),objects=base.id==='lax'?cityLayout().all.filter(o=>o.kind==='landmark'):shuangliuBuildings(),out=objects.map(o=>transformObstacle(o,frame));
 staticFrames.set(airport.id,out);return out;
}
function candidates(a,b,margin=0,vertical=0,airportId='lax',time=null){
 const denseCity=denseCities.get(airportId);if(airportId==='lax')initialize();const result=new Set();
 if(airportId==='lax')for(let x=Math.floor((Math.min(a.x,b.x)-margin)/size);x<=Math.floor((Math.max(a.x,b.x)+margin)/size);x++)for(let z=Math.floor((Math.min(a.z,b.z)-margin)/size);z<=Math.floor((Math.max(a.z,b.z)+margin)/size);z++)for(const o of cells.get(x+':'+z)||[])if(!denseCity||o.kind==='landmark')result.add(o);
 return(function*(){yield*result;const airport=airportOf(airportId);if(airport.sceneryFamily==='hongkong')yield*hongkongObstacleCandidates(airport,a,b,margin,vertical);for(const o of kansaiApproachLights(airport)?.pieces||[])if(o.solid&&o.maxX>=Math.min(a.x,b.x)-margin&&o.minX<=Math.max(a.x,b.x)+margin&&o.maxZ>=Math.min(a.z,b.z)-margin&&o.minZ<=Math.max(a.z,b.z)+margin)yield o;if(['lax','shuangliu'].includes(airport.baseAirportId))yield*variantStatics(airport);if(airportId==='shuangliu')yield*shuangliuBuildings();if(airport.region?.id==='shanghai')yield*shanghaiObstacleCandidates(airportId,a,b,margin,vertical);if(airportId==='us1549')yield*historicalObstacleCandidates(a,b,margin,vertical);else if(airport.region?.id==='new-york')yield*newYorkBridgeMembers(airport);if(denseCity)yield*denseCity.candidates(a,b,margin,vertical);const forest=woodlands.get(airportId);if(forest)yield*forest.candidates(a,b,margin,vertical);const roads=roadTraffic.get(airportId)?.index;if(roads)yield*roads.candidates(a,b,margin,vertical,time);})();
}
function intersect(a,b,o,horizontal=0,vertical=0){
 const co=Math.cos(o.angle),si=Math.sin(o.angle),local=p=>[(p.x-o.cx)*co+(p.z-o.cz)*si,p.y,-(p.x-o.cx)*si+(p.z-o.cz)*co],p=local(a),q=local(b);
 const low=[-o.width/2-horizontal,o.baseY-vertical,-o.depth/2-horizontal],high=[o.width/2+horizontal,o.topY+vertical,o.depth/2+horizontal];let lo=0,hi=1;
 for(let i=0;i<3;i++){const d=q[i]-p[i];if(Math.abs(d)<1e-10){if(p[i]<low[i]||p[i]>high[i])return null;continue;}let u=(low[i]-p[i])/d,v=(high[i]-p[i])/d;if(u>v)[u,v]=[v,u];lo=Math.max(lo,u);hi=Math.min(hi,v);if(lo>hi)return null;}
 return o.planes?convexEntry(a,b,o.planes,horizontal,vertical):o.rings?footprintEntry(a,b,o.rings,lo,hi,horizontal):lo;
}
export function cityRay(origin,destination,airport='lax',{horizontal=0,vertical=0}={}){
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
 const historical=airportIdOf(current)==='us1549',from=probes(previous,historical,current),to=probes(current,historical),margin=aircraftDefinition(current).geometry.cityEnvelope.margin,near=candidates(previous,current,margin,margin,airportIdOf(current),current.time);let first=null;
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
 for(const angle of runwayArrival(s)?[0]:[-.05,0,.05]){const h=heading+angle,end={x:s.x+Math.sin(h)*speed*30,y:s.y+s.velocity.y*30,z:s.z-Math.cos(h)*speed*30},hit=cityRay(s,end,s,{horizontal:aircraftDefinition(s).geometry.cityEnvelope.predictionHorizontal,vertical:aircraftDefinition(s).geometry.cityEnvelope.predictionVertical});
  if(hit&&hit.t*30<earliest){earliest=hit.t*30;peak=hit.top;obstacleId=hit.obstacle.id;}}
 return Number.isFinite(earliest)?{level:earliest<=15?2:1,timeToImpact:earliest,peakHeight:peak,obstacleId}:null;
}
