import {pavement} from '../airports/pavement.js';
import {airportOf} from '../airports/registry.js';
import {sceneryFrame} from '../regions/scenery-frame.js';
import {footprintEntry} from '../airports/dense-city-data.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {pushProfile,pushPose,offset} from '../traffic/routes.js';
import {wrap} from '../sim/constants.js';
import {arrivalGeometry} from './arrival-geometry.js';

// Immutable ground packs are already keyed by aircraft and runway. Do not
// depend on the currently streamed city, traffic or the player's last pose.
const obstacles=new WeakMap(),checked=new WeakMap(),usable=new WeakMap();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function obstaclesInFrame(ap){
 if(obstacles.has(ap))return obstacles.get(ap);
 const cells=new Map(),key=(x,z)=>Math.floor(x/80)*10000+Math.floor(z/80);
 // Only the building perimeter can be crossed by a connected path
 // from the apron. Index individual edges, not entire terminal bounds.
 for(const f of ap.data.osm.features){
  if(!f.tags?.building||f.tags.building==='no'||f.geometry.length<3)continue;
  const points=f.geometry.map(p=>ap.project(...p));
  let a=points.at(-1);
  for(const b of points){
   const left=Math.min(a.x,b.x)-45,right=Math.max(a.x,b.x)+45;
   const top=Math.min(a.z,b.z)-45,bottom=Math.max(a.z,b.z)+45;
   const edge={left,right,top,bottom,rings:[[a.x,a.z,b.x,b.z]]};
   for(let x=left;x<=right+80;x+=80)for(let z=top;z<=bottom+80;z+=80){
    const k=key(x,z);
    if(!cells.has(k))cells.set(k,[]);
    cells.get(k).push(edge);
   }
   a=b;
  }
 }
 const nearby=p=>cells.get(key(p.x,p.z));
 obstacles.set(ap,nearby);
 return nearby;
}

// Project the swept wing, fuselage, nacelles and horizontal stabilizer into
// the taxi plane. Chords include the wingtip and the four engine stations.
function envelopeClear(ap,d){
 const base=ap.baseAirportId?airportOf(ap.baseAirportId):ap;
 const frame=base===ap?null:sceneryFrame(ap,base);
 const nearby=obstaclesInFrame(base);
 const {silhouette}=d.geometry;
 const nose=Math.min(...silhouette.map(p=>p[2])),tail=Math.max(...silhouette.map(p=>p[2]));
 const chords=[[0,nose+3,0,tail-3,3.5],[-11,38,11,38,1.8]];
 for(const sign of [-1,1]){
  const stations=d.authoring.wingStations;
  for(let i=1;i<stations.length;i++){
   const [x,a,b]=stations[i-1],[y,c,e]=stations[i];
   chords.push([sign*x,(a+b)/2,sign*y,(c+e)/2,(b-a)/2+1]);
  }
 }
 for(const {x,z} of d.authoring.engineMounts)chords.push([x,z-2,x,z+3,2]);
 return pose=>{
  const p=frame?frame.point(pose):pose,buildings=nearby(p);
  if(!buildings)return true;
  if(!buildings.some(e=>p.x>=e.left&&p.x<=e.right&&p.z>=e.top&&p.z<=e.bottom))return true;
  for(const [x,z,u,v,r] of chords){
   let a=offset(pose,x,z),b=offset(pose,u,v);
   if(frame){a=frame.point(a);b=frame.point(b);}
   for(const e of buildings)if(p.x>=e.left&&p.x<=e.right&&p.z>=e.top&&p.z<=e.bottom&&
     footprintEntry(a,b,e.rings,0,1,r)!==null)return false;
  }
  return true;
 };
}

function clearPath(points,yaw,clear){
 if(points.length<2)return false;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],length=distance(a,b);
  if(length<.01)continue;
  const heading=Math.atan2(b.x-a.x,a.z-b.z),turn=wrap(heading-yaw);
  // A hairpin in the surveyed graph can't be followed by the taxi servo.
  if(Math.abs(turn)>Math.PI*2/3)return false;
  const steps=Math.ceil(Math.abs(turn)/.05);
  for(let j=0;j<steps;j++)if(!clear({...a,yaw:yaw+turn*j/steps}))return false;
  yaw=heading;
  for(let j=0;j<length;j+=2){
   if(!clear({x:a.x+(b.x-a.x)*j/length,z:a.z+(b.z-a.z)*j/length,yaw}))return false;
  }
 }
 return clear({...points.at(-1),yaw});
}

export function standFits(ap,stand,span){
 if(!stand?.ref)return false;
 const choices=ap.data.osm.features.filter(f=>f.tags?.aeroway==='parking_position'&&f.tags.ref===stand.ref);
 const feature=choices.find(f=>f.id===stand.sourceId)??(choices.length===1?choices[0]:null);
 return !!feature&&span<=Math.min(stand.maxSpanM??Infinity,feature.maxSpanM??Infinity);
}

// Dispatch needs one usable exit. Rollout may need a later one, so test
// lazily and retain the verdict for each immutable adjusted route.
export function exitClear(ap,pack,source,e){
 const d=aircraftDefinition(source);
 if(!d.airportCompatibility?.requireGroundClearance)return true;
 if(!usable.has(e)){
  usable.set(e,e.z<0&&-e.z<=ap.runway.length&&e.points.length>1&&
   distance(e.points.at(-1),pack.stand)<.1&&!!arrivalGeometry(e.points,ap.runway,pack.stand)&&
   clearPath(e.points,0,envelopeClear(ap,d)));
 }
 return usable.get(e);
}

export function groundRestriction(ap,pack,model,takeoff){
 if(checked.has(pack))return checked.get(pack);
 const d=aircraftDefinition(model),clear=envelopeClear(ap,d);
 function reason(){
  const xs=d.geometry.silhouette.map(p=>p[0]);
  if(!standFits(ap,pack.stand,Math.max(...xs)-Math.min(...xs)))return '机位缺失或翼展超过机位限制';
  if(!clear(pack.stand))return '机位周边净空不足';
  if(!takeoff)return pack.exits.some(e=>exitClear(ap,pack,model,e))?'':'没有净空和转弯条件合适的到港出口';
  const {stop}=pushProfile(pack,true);
  const paved=pavement(ap,pack.handoff,pack.stand);
  const wheels=[...d.geometry.contacts.nose,...d.geometry.contacts.main];
  for(let t=0;t<=stop+.2;t+=.2){
   const pose=pushPose(pack,t,true);
   if(!clear(pose))return '推出净空不足';
   for(const wheel of wheels){
    const p=offset(pose,wheel.x,wheel.z);
    if(!paved(p.x,p.z))return '推出路径超出可用铺面';
   }
  }
  const {taxiPoints:taxi,entryPoints:entry,handoff,hold,lineup}=pack;
  if(!taxi.length||!entry.length||distance(taxi[0],handoff)>2||distance(taxi.at(-1),hold)>2||
    distance(entry[0],hold)>2||distance(entry.at(-1),lineup)>2)return '缺少起飞滑行路线';
  if(!clear(hold)||!clear(lineup)||!clearPath(taxi,handoff.yaw,clear)||!clearPath(entry,hold.yaw,clear))return '滑行净空或转弯空间不足';
  return '';
 }
 const result=reason();
 checked.set(pack,result);
 return result;
}
