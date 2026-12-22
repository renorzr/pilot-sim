import {frame,strip,waterAt,height,zone,deviation} from './surface.js';
import {layout as legacy} from './legacy-layout.js';
import {sweptObstacleContact} from '../../terrain/city-obstacles.js';
import {sweptSurfaceContact} from '../../sim/water-contact.js';
export {frame,startZ,endZ,waterAt,zone,height} from './surface.js';

// x,z,width,depth,roof,plan angle (radians). Local metres, grouped by site.
const buildings=[
 [1428,598,355,506,17,-.55],[1260,411,79,65,54,-.55],
 [1510,1052,194,104,19,.22],[1105,317,155,72,14,-.55],
 [1143,-124,138,255,16,-.28],[1046,-76,45,41,24,-.28],
 [890,142,60,91,11,-.28],[661,542,60,148,15,-.45],
 [763,367,89,84,10,-.45],[149,794,36,62,8,.01],
 [135,876,29,32,10,.01],[76,-938,23,39,7,.04],
 [1288,-710,62,186,13,.17],[1071,-774,95,120,11,.17],
 [797,-1552,190,245,16,.18],[252,-1570,53,119,13,.21],
 [1339,2050,69,253,17,.23],[1020,1965,112,87,9,.23],
 [591,1928,198,72,14,.21],[318,2112,73,185,10,-.09],
 [141,-1942,92,198,12,.18],[563,-2170,168,253,18,.2]
];
export const roads=[
 [[65,-974],[69,836],[97,856],[711,1012],[1340,1146],[1602,983]],
 [[66,-967],[344,-904],[342,-498],[1009,895],[1297,1100]],
 [[344,-904],[874,-1264],[1354,35],[1794,755]],
 [[1354,35],[973,201],[860,275],[766,409],[729,593],[834,786]],
 [[991,-1034],[971,-282],[974,202]],[[998,874],[1126,730],[1401,952]],
 [[221,-2400],[398,-1421],[1143,-1399]],[[211,1853],[801,1754],[1722,1960]]
];
const obstacles=buildings.map(([cx,cz,width,depth,topY,angle],i)=>
 ({id:'maf-'+i,cx,cz,width,depth,angle,baseY:height(cx,cz),topY}));
export const layout={levelId:legacy.levelId,airportId:frame,id:frame,strip,obstacles,zone,height,waterAt,deviation,
 scrape:{grass:{moisture:.65}},
 onLoad(s,loaded,time,dt,speed){
  if(speed<1||!s.taca110?.tracks)return;
  const {tracks}=s.taca110;
  for(const {id,group,point:{x,z},fraction} of loaded){
   if(!group)continue;
   const last=tracks.findLast(p=>p.id===id);
   if(last&&Math.hypot(last.x-x,last.z-z)<1.5)continue;
   const slip=Math.abs(s.velocity.x*Math.cos(s.yaw)+s.velocity.z*Math.sin(s.yaw));
   tracks.push({id,x,z,time:time+fraction*dt,strength:Math.min(1,.32+speed/180+slip*.13+(s.brake?.22:0))});
  }
 },
 sweepObstacles(a,b){
  const near=obstacles.filter(o=>{
   const r=Math.hypot(o.width,o.depth)/2+22;
   return Math.abs(o.cx-a.x)<r+Math.abs(b.x-a.x)&&Math.abs(o.cz-a.z)<r+Math.abs(b.z-a.z);
  });
  return near.length?sweptObstacleContact(a,b,near):null;
 },
 sweepWater(a,b){
  // A 22 m enclosure fits inside this dry part of every crest section.
  if(Math.min(a.y,b.y)>22||Math.min(a.z,b.z)>-978&&Math.max(a.z,b.z)<858&&
     Math.min(a.x,b.x)>-18&&Math.max(a.x,b.x)<100)return null;
  return sweptSurfaceContact(a,b,{waterAt,surfaceAt:()=>-Infinity});
 }};
export const layoutFor=id=>id===legacy.id?legacy:layout;
