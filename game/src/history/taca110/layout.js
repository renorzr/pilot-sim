import {landingStrip,surfaceAt} from '../off-field-surface.js';
import {sweptObstacleContact} from '../../terrain/city-obstacles.js';
import {sweptSurfaceContact} from '../../sim/water-contact.js';

// Local westbound frame. Dimensions, banks and industrial buildings are
// estimates, not a survey. The turf changes to rough beyond the usable reach.
export const frame='michoud-1988-v1';
export const startZ=650,endZ=-1400;
export const west=-440,east=-40;
export const waterAt=x=>x>west&&x<east;
const extent=100000;
const profile=[[east,0],[-16,5],[16,5],[40,1],[extent,1]];
const section=(id,minZ,maxZ,points)=>landingStrip({id,minZ,maxZ,profile:points,material:'grass'});
const strip=section('levee',-extent,extent,profile);
strip.faces.push(...section('marsh',-extent,extent,[[-extent,1],[west-12,1],[west,0]]).faces);
strip.minX=-extent;
export function zone({x,z}){
 if(waterAt(x))return 'water';
 if(z<endZ||z>startZ||x<east||x>40)return 'rough';
 return Math.abs(x)<=16?'crest':'slope';
}
export const height=(x,z)=>surfaceAt(strip,x,z)?.height??0;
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
 zone};
