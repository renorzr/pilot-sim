import {frame,strip,height,waterAt,west,east,zone} from './legacy-surface.js';
import {sweptObstacleContact} from '../../terrain/city-obstacles.js';
import {sweptSurfaceContact} from '../../sim/water-contact.js';
export {frame,startZ,endZ,west,east,waterAt,zone,height} from './legacy-surface.js';

const obstacles=[];
for(let row=0;row<4;row++)for(let i=0;i<14;i++){
 const cx=99+row*175,cz=1350-i*260+row*67;
 obstacles.push({id:'bay-'+row+'-'+i,cx,cz,width:54+row*22,depth:105+i%4*20,
  angle:0,baseY:1,topY:7+(i*7+row)%11});
}
export const layout={levelId:'history-taca110',airportId:frame,id:frame,strip,obstacles,
 sweepObstacles(a,b){
  // 22 m encloses all 737 probe arms at any attitude.
  const near=obstacles.filter(o=>Math.abs(o.cx-a.x)<o.width/2+22+Math.abs(b.x-a.x)&&
   Math.abs(o.cz-a.z)<o.depth/2+22+Math.abs(b.z-a.z));
  return near.length?sweptObstacleContact(a,b,near):null;
 },
 sweepWater:(a,b)=>Math.max(a.x,b.x)>west-22&&Math.min(a.x,b.x)<east+22&&sweptSurfaceContact(a,b,{waterAt,surfaceAt:()=>-Infinity}),
 height,waterAt,zone};
