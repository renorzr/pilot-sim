import {fieldIndex} from './fields.js';
import {regionalHeight,containsStrip} from './region.js';
import {floodplain} from './floodplain.js';
import {landingLayout} from './landing.js';
import {recordedEventAirport} from '../../airports/registry.js';
import current from './manifest-v4.json' with {type:'json'};
import {apronPlan,roadFleet} from './operations.js';
import {buildWorld} from './world.js';

// Chart coordinates are [right, station]. Flight z decreases on takeoff.
export function installUral178(data,record,albedo){
 if(data.airportId!==record.id||data.layoutId!==record.layoutId)throw Error('Incorrect event layout');
 const {runways:[r],field,embankment:road,river}=data;
 const [left,right,start,end]=field.bounds,origin=r.ends[0].elevationM;
 const plain=data.revision>=2?floodplain(data):null;
 const [west,east]=field.ditchEnds??[left,right];
 const [from,to]=road.span??[-3500,3500];
 const slope=(r.ends[1].elevationM-origin)/r.lengthM,flat=field.elevationM-origin;
 const clamp=t=>Math.max(0,Math.min(1,t));
 const ditch=field.ditchStation,half=field.ditchWidth/2;
 const roadEdge=road.width/2;
 const stations=[-14000,0,r.lengthM,7900,road.station-roadEdge-road.shoulder,road.station-roadEdge,
  road.station+roadEdge,road.station+roadEdge+road.shoulder,start,ditch-half-2,ditch-half,ditch-half+1,ditch+half-1,ditch+half,end,18000];
 if(plain)stations.push(...field.sections.flatMap(([,a,b])=>[a,b]));
 function profile(x,z){
  const s=-z;
  if(data.bridge&&s<0){
   const [cx,a,b,w,h]=data.bridge;
   return h*clamp(1-Math.min(Math.abs(s-a),Math.abs(s-b))/(s>a&&s<b?10:100))*clamp(2-2*Math.abs(x-cx)/w);
  }
  if(s<=r.lengthM)return slope*Math.max(0,s);
  const base=flat+(r.lengthM*slope-flat)*clamp((7900-s)/(7900-r.lengthM));
  const bank=road.height*clamp(1-(Math.abs(s-road.station)-roadEdge)/road.shoulder)*clamp(1+Math.min(x-from,to-x)/100);
  const lip=.5*clamp((s-ditch+half+2)/2)*clamp(ditch-half+1-s);
  const channel=field.ditchDepth*clamp(half-Math.abs(s-ditch));
  return base+bank+(lip-channel)*clamp(Math.min(x-west,east-x)/10);
 }
 const region=data.revision>=3?data.region:null;
 const heightAt=region?regionalHeight(region,origin,profile):profile;
 function waterAt(x,z){
  const s=-z;
  if(x>=west+10&&x<=east-10&&Math.abs(s-ditch)<=half-1)return true;
  if(plain)return plain.inRiver(x,z);
  for(let i=1;i<river.length;i++){
   const [a,b]=river[i-1],[c,d]=river[i];
   if(s>=b&&s<=d)return Math.abs(x-a-(c-a)*(s-b)/(d-b))<=65;
  }
  return false;
 }
 function surfaceAt(x,z){
  if(fields){const hit=fields.at(x,z);return hit.crop??hit;}
  const s=-z;
  if(Math.abs(x)<=r.widthM/2&&s>=0&&s<=r.lengthM)return 'concrete';
  if(waterAt(x,z))return 'water';
  if(plain?plain.inField(x,s):x>=left&&x<=right&&s>=start&&s<=end)return x>=west&&x<=east&&Math.abs(s-ditch)<=half?'ditch':'corn';
  if(Math.abs(s-road.station)<=roadEdge&&x>=from&&x<=to)return 'road';
  if(region){
   if(containsStrip(data.pavements,x,s))return 'concrete';
   if(containsStrip(data.roads,x,s))return 'road';
  }
  return 'land';
 }
 const solids=[];
 function solid(id,cx,s,width,depth,h,kind='building'){
  if(region&&(id.startsWith('house')||kind==='tree')){
   const margin=Math.max(width,depth)/2;
   if(waterAt(cx,-s)||containsStrip(data.roads,cx,s,margin)||containsStrip(data.pavements,cx,s,margin))return;
  }
  let baseY=heightAt(cx,-s);
  // Embed the foundation down to the lowest corner on sloping sites.
  if(region&&kind==='building'&&id!=='tower'){
   const datum=baseY;
   for(const x of [cx-width/2,cx+width/2])for(const z of [-s-depth/2,-s+depth/2])
    baseY=Math.min(baseY,heightAt(x,z));
   h+=datum-baseY;
  }
  if(region&&id==='tower'){
   solids.push({id:'tower-shaft',cx,cz:-s,width:7,depth:7,angle:0,baseY,topY:baseY+h-6,kind});
   solids.push({id,cx,cz:-s,width,depth,angle:0,baseY:baseY+h-6,topY:baseY+h,kind});
  }else solids.push({id,cx,cz:-s,width,depth,angle:0,baseY,topY:baseY+h,kind});
 }
 for(const b of data.buildings)solid(...b);
 if(region){
  const [x,a,b,w,h]=data.bridge;
  stations.push(a-100,a,a+10,b-10,b,b+100);
  const deckY=h;
  solids.push({id:'bridge-deck',kind:'bridge',cx:x,cz:-(a+b)/2,width:w,depth:b-a,angle:0,baseY:deckY-1.4,topY:deckY});
  for(let s=a+14;s<b;s+=48)solid('pier-'+s,x,s,w-2,3,h-1.4,'pier');
 }
 let seed=178;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(const [x,s,cols,rows] of data.settlements){
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
   const px=x+i*38+random()*9,ps=s+j*48+random()*9;
   if(plain&&random()<.19)continue;
   if(!waterAt(px,-ps))solid('house-'+solids.length,px,ps,12+random()*10,10+random()*6,5+random()*6);
  }
 }
 for(const [x,s,u,v,rows] of data.belts){
  const count=Math.ceil(Math.hypot(u-x,v-s)/10);
  for(let i=0;i<count;i++)for(let j=0;j<rows;j++){
   const t=(i+random())/count,px=x+(u-x)*t+j*10+random()*5,ps=s+(v-s)*t+j*6;
   if(!waterAt(px,-ps))solid('tree-'+solids.length,px,ps,7+random()*6,7+random()*6,9+random()*13,'tree');
  }
 }
 const fields=data.fields?fieldIndex(data,solids,waterAt,plain):null;
 const scenery={fields,departurePavement:region?(x,z)=>surfaceAt(x,z)==='concrete':null,
  riverAt:region?plain.inRiver:null,region,plain,albedo,heightAt,surfaceAt,waterAt,stations,solids,runwaySlope:slope,buildWorld,
  staticObstacles:'recordedSolids',eventContacts:true,logarithmicDepthBuffer:true,shadows:true,
  ...(plain?{sunOffset:[-3670,1410,-2850],lighting:{dawn:true,sun:3.8,ambient:2.15,environment:.34}}:
   {lighting:{sun:2.9,ambient:2.1,environment:.35}})};
 if(record.layoutId===current.layoutId)Object.assign(scenery,{apronPlan,roadFleet});
 scenery.landing=landingLayout(data,scenery,record);
 return recordedEventAirport({...data,manifestHash:record.sha256,semanticHash:record.sha256},{
  name:'茹科夫斯基 · 2019',english:'ZHUKOVSKY · 2019',shortName:'茹科夫斯基',scenery,
  terrainConfig:{width:28000,depth:36000,columns:280,rows:360,waterLevel:-10000}
 });
}
