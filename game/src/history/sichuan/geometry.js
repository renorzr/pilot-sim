import{SHUANGLIU as A}from'../../airports/registry.js';
import{surfaceHeight}from'../../terrain/heightfield.js';
import{RAD}from'../../sim/constants.js';
import{altitudeMSL}from'../../sim/altitude.js';
export const SICHUAN_REVISION=8;
export const msl=altitudeMSL;
// Gameplay relocation to the highland edge; not an accident/FDR position.
export const SICHUAN_START_ALTITUDE=6000;
export const incidentPoint=A.project(103.16,30.65);
export const escapeRoute=[
 {...A.project(103.29,30.65),name:'东向脱离',altitude:3200},
 {...A.project(103.40,30.65),name:'高地出口',altitude:2800},
 {...A.project(103.68699646,30.64830017),name:'CZH 崇州',altitude:3500},
 {x:-18000,z:28000,name:'进近准备',altitude:2400},
 {x:0,z:24000,name:'02R 五边入口',altitude:A.elevationM+1270},
];
export const finalY=z=>2.8+Math.max(12,z*Math.tan(3*RAD)+12);
// Explicit return skip enters from the left, still requiring a manual turn,
// configuration, centreline intercept and descent to the real runway.
export const SICHUAN_ARRIVAL_ENTRY=Object.freeze({x:-6500,z:28000,y:finalY(28000)+150,yaw:25*RAD,verticalSpeed:-3.5});
export function clearOfSichuanMountains(s){
 if(A.unproject(s.x,s.z).longitude<103.4)return false;
 for(let i=0;i<9;i++){const angle=i*Math.PI/4,r=i===8?0:3000;if(surfaceHeight(s.x+Math.cos(angle)*r,s.z+Math.sin(angle)*r,s)+A.elevationM>1400)return false;}
 return true;
}
export function terrainFloor(s){
 // Cache observational look-ahead only, never aircraft motion/contact results.
 const q=s.sichuan;if(q.floorAt!=null&&s.time-q.floorAt<.5)return q.terrainFloor;
 let max=0;const target=escapeRoute[Math.min(q.routeIndex,escapeRoute.length-1)],heading=q.stage==='approach'?0:Math.atan2(target.x-s.x,-(target.z-s.z));
 for(let d=0;d<=12000;d+=500)for(const side of[-1500,0,1500])max=Math.max(max,surfaceHeight(s.x+Math.sin(heading)*d+Math.cos(heading)*side,s.z-Math.cos(heading)*d+Math.sin(heading)*side,s)+A.elevationM);
 q.floorAt=s.time;q.terrainFloor=Math.ceil((max+650)/100)*100;return q.terrainFloor;
}
