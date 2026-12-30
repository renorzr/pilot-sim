import {recordedEventAirport} from '../../airports/registry.js';
import {createPolygonMask} from '../../airports/polygon-mask.js';
import {buildWorld} from './world.js';
import {populate} from './structures.js';

// Chart metres, +x to the pilot's right and +z back towards Kowloon.
// d is distance along the inbound path, measured backwards from THR 13.
export function approachPoint({radius,tangent,turnDeg},d){
 const turn=turnDeg*Math.PI/180;
 const a=Math.min(turn,Math.max(0,d-tangent)/radius);
 const straight=Math.max(0,d-tangent-radius*turn);
 return {x:radius*(1-Math.cos(a))+straight*Math.sin(a),
  z:Math.min(d,tangent)+radius*Math.sin(a)+straight*Math.cos(a),yaw:-a};
}

function field(data){
 const stands=[];
 for(const [first,x,z,step,count,leadX,leadZ] of data.standRows){
  for(let i=0;i<count;i++)stands.push({id:first+i,x:x+i*step,z,leadX:leadX+i*step,leadZ});
 }
 const [first,s,x,step,count,leadX]=data.southStands;
 for(let i=0;i<count;i++)stands.push({id:first+i,x,z:-s-step*i,leadX,leadZ:-s-step*i});
 const {parallel,aprons}=data,taxi=[];
 for(const path of [[[parallel,493],[parallel,-2755]],...data.taxiways]){
  for(let i=1;i<path.length;i++){
   const [x,z]=path[i-1],[u,v]=path[i],length=Math.hypot(u-x,v-z);
   taxi.push({x,z,u,v,length,dx:(u-x)/length,dz:(v-z)/length,width:25});
  }
 }
 const apronAt=(x,z)=>aprons.some(([a,b,l,r])=>x>=l&&x<=r&&z>=-b&&z<=-a);
 const taxiAt=(x,z)=>taxi.some(t=>{
  const along=Math.max(0,Math.min(t.length,(x-t.x)*t.dx+(z-t.z)*t.dz));
  return (x-t.x-along*t.dx)**2+(z-t.z-along*t.dz)**2<=(t.width/2)**2;
 });
 return {stands,taxi,apronAt,taxiAt};
}

// Piecewise linear relief. Use the very same diagonal for collision and GPU.
function ridge([cx,cz,rx,rz,h],steps=32,mesa=0){
 const values=[],vertices=[],indices=[];
 const stepX=2*rx/steps,stepZ=2*rz/steps;
 for(let i=0;i<=steps;i++)for(let j=0;j<=steps;j++){
  const x=cx-rx+j*stepX,z=cz-rz+i*stepZ,r=Math.hypot((x-cx)/rx,(z-cz)/rz);
  const f=Math.min(1,Math.max(0,(1-r)/(1-mesa)));
  const y=h*f*(mesa?1:1+.14*Math.sin(x/104)*Math.cos(z/91)+.07*Math.sin(z/43));
  const k=values.push(y)-1;
  vertices.push(x,y,z);
  if(i&&j&&y+values[k-1]+values[k-steps-1]+values[k-steps-2]>0)
   indices.push(k-steps-2,k-1,k-steps-1,k-1,k,k-steps-1);
 }
 function height(x,z){
  const u=(x-cx+rx)/stepX,v=(z-cz+rz)/stepZ;
  if(u<0||v<0||u>=steps||v>=steps)return 0;
  const a=Math.floor(u),b=Math.floor(v),i=b*(steps+1)+a,p=u-a,q=v-b;
  return p+q<1?values[i]*(1-p-q)+values[i+1]*p+values[i+steps+1]*q:
   values[i+steps+2]*(p+q-1)+values[i+1]*(1-q)+values[i+steps+1]*(1-p);
 }
 return {vertices,indices,height};
}

export function installKaiTak(data,record){
 if(data.airportId!==record.id||data.layoutId!==record.layoutId||data.revision!==1)throw Error('Incorrect Kai Tak layout');
 const sea=-data.airport.elevationM;
 const ring=points=>points.map(([x,z])=>({x,z}));
 const dry=createPolygonMask(data.coast.map((points,i)=>({outer:ring(points),holes:i?[]:[ring(data.lagoon)]})));
 const waterAt=(x,z)=>!dry(x,z);
 const scenery={waterAt,seaAt:waterAt,buildWorld,staticObstacles:'recordedSolids',eventContacts:true,
  logarithmicDepthBuffer:true,shadows:true,lighting:{sun:3.25,ambient:1.68,environment:.36},runwaySlope:0};
 const airport=recordedEventAirport({...data,manifestHash:record.sha256,semanticHash:record.sha256},{
  name:'香港启德机场 · 1993',english:'HONG KONG KAI TAK · 1993',shortName:'启德',scenery,coastal:true,
  terrainConfig:{width:32000,depth:32000,columns:320,rows:320,waterLevel:sea}
 });
 const {hill,paint,msl}=data.checker,center=airport.project(...hill),board=airport.project(...paint);
 const hills=data.relief.map(record=>ridge(record));
 hills.push(ridge([center.x,center.z,204,204,msl+sea],48,.28));
 const heightAt=(x,z)=>waterAt(x,z)?sea:hills.reduce((h,r)=>Math.max(h,r.height(x,z)),0);
 const {stands,taxi,apronAt,taxiAt}=field(data);
 const {width,length,displacedThresholdM}=airport.runway;
 function surfaceAt(x,z){
  if(waterAt(x,z))return 'water';
  if(Math.abs(x)<=width/2&&z>=-length&&z<=displacedThresholdM)return 'runway';
  return taxiAt(x,z)?'taxiway':apronAt(x,z)?'apron':'land';
 }
 const {approach}=data,lights=approach.distances.map(d=>{
  const p=approachPoint(approach,d),base=heightAt(p.x,p.z);
  return {...p,d,y:base+.35+Math.max(0,d-600)*.019,bar:approach.bars.includes(d)};
 });
 Object.assign(scenery,{hills,heightAt,lights,board,center,stands,taxi,surfaceAt,
  apronAt:(x,z)=>!waterAt(x,z)&&(apronAt(x,z)||taxiAt(x,z))});
 populate(airport);
 return airport;
}
