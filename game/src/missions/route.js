import {arc} from './navigation-arrival.js';
import {returnPoint} from './return-legs.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {resetIls} from '../sim/ils.js';
import {lateralPerformance} from '../sim/lateral-guidance.js';
import {G,FT,RAD,RUNWAY,clamp} from '../sim/constants.js';
import {pathSolution} from './navigation-path.js';
import {advanceNavigationPath,navigationTerrainFloor} from './airline-navigation.js';
const points=[{x:0,z:-10000,alt:1500,name:'一边 · 起飞爬升'},{x:-6500,z:-10000,alt:1500,name:'二边 · 侧风边'},{x:-6500,z:9500,alt:1500,name:'三边 · 下风边'},{x:0,z:9500,alt:1250,name:'四边 · 基地边'},{x:0,z:0,alt:50,name:'五边 · 最后进近'}];
export function createRoute(compact=false){
 const legs=structuredClone(points);
 if(compact){
  const radius=2300;
  legs[0].z=legs[1].z=-4480;
  legs[1].x=legs[2].x=-2*radius;
  legs[2].z=legs[3].z=6980;
  legs[1].arc=arc({...legs[0]},{...legs[1]},{x:-radius,z:legs[0].z},0,-Math.PI,-1,radius);
  legs[3].arc=arc({...legs[2]},{...legs[3]},{x:-radius,z:legs[2].z},-Math.PI,-2*Math.PI,-1,radius);
 }
 return{kind:'training',active:true,index:0,points:legs,origin:{x:0,z:-130},visited:[],inFinal:false,targetAltitude:1500,crossTrack:0};}
// Two tangent left turns connected by a short downwind. The first circle
// starts at the actual climb exit, the second rolls out on the centreline.
function weatherReturn(s){
 const r=createRoute(),start={x:s.x,z:s.z},radius=1750,mid=-Math.PI/2;
 const center={x:start.x-radius,z:start.z},quarter={x:center.x,z:center.z-radius};
 const downwind={x:center.x-radius,z:start.z},base={x:downwind.x,z:3650},final={x:0,z:base.z};
 const lastRadius=-base.x/2;
 const turn=(entry,exit,c,from,to,size)=>({...exit,arc:arc(entry,exit,c,from,to,-1,size)});
 r.recovery=true;r.compact=true;r.targetAltitude=1200;r.origin=start;
 r.points=[
  returnPoint('turn','coast',turn(start,quarter,center,0,mid,radius),1200),
  returnPoint('descent','coast',turn(quarter,downwind,center,mid,-Math.PI,radius),1200),
  returnPoint('downwind','coast',base,1100),
  returnPoint('intercept','coast',turn(base,final,{x:-lastRadius,z:base.z},-Math.PI,-2*Math.PI,lastRadius),680),
  returnPoint('approach','coast',{x:0,z:0},50),
 ];
 return r;
}
export function createRecoveryRoute(s){
 if(s.mission?.kind==='low-visibility'&&Math.abs(s.x)<220&&s.z<3000&&Math.cos(s.yaw)>.97)return weatherReturn(s);
 const r=createRoute(),far=s.scenario==='full'?14000:10000,baseAlt=s.scenario==='full'?1500:1750,performance=lateralPerformance(s),speed=Math.max(60,s.airData.groundSpeed,s.airData.horizontal+Math.hypot(s.airData.wind.x,s.airData.wind.z)),radius=speed**2/(G*Math.tan(Math.max(performance.bank,.05)))+speed*(performance.bank/performance.rollRate+performance.rollLag),space=Math.max(4500,radius*1.6),westbound=Math.sin(s.yaw)<-.5;
 r.recovery=true;r.origin={x:s.x,z:s.z};
 // Continue the actual recovery heading before turning. A westbound coastal
 // climb must not be sent back to an already-behind, fixed short first leg.
 const first={x:s.x+Math.sin(s.yaw)*space,z:s.z-Math.cos(s.yaw)*space},second=westbound?{x:first.x,z:first.z+space*1.75}:{x:first.x-space*1.75,z:first.z};
 const side=s.airportId==='training'?'coast':'left',downwindEnd=Math.max(far,second.z+space*1.75);
 r.points=[
  returnPoint('turn',side,first,3000),
  returnPoint('descent',side,second,2500),
  returnPoint('downwind',side,{x:second.x,z:downwindEnd},2200),
  returnPoint('intercept',side,{x:0,z:downwindEnd},baseAlt),
  returnPoint('approach',side,{x:0,z:0},50),
 ];
 r.points.forEach((p,i)=>{if(i===r.points.length-1)return;const from=i?r.points[i-1]:r.origin;p.terrainFloorFt=navigationTerrainFloor(s.airportId,from,p);p.alt=Math.max(p.alt,p.terrainFloorFt);});
 return r;
}
export function routeTarget(s){
 const r=s.route,t=pathSolution(s,r),altitude=Math.max(r.inFinal?(15.24+Math.tan(3*RAD)*Math.max(s.z,0))*FT:r.points[r.index].alt,s.atc?.terrainFloorFt||0);
 return{...t,track:r.inFinal?-Math.atan2(s.x,Math.max(s.z*.35,600)):t.track,altitude};
}

export function advanceRoute(s,{emit,checkpoint,radio}){
 const r=s.route;if(!r?.active||s.goAround||s.landed)return;
 const t=routeTarget(s);r.crossTrack=t.cross;r.targetAltitude=t.altitude;if(r.inFinal)return;
 if(r.index===0&&((s.y-RUNWAY.ground)*FT<1100||!s.airborne))return;
 const previousIndex=r.index,dt=Math.min(.05,Math.max(.001,s.time-(r.observedAt??s.time-.01)));r.observedAt=s.time;
 advanceNavigationPath(s,r,dt);if(r.index===previousIndex)return;r.inFinal=r.index===4;
 if(r.inFinal){s.mode='landing';if(s.scenario==='full')s.selectedAltitude=r.points[r.index-1].alt;s.previousRA=(s.y-RUNWAY.ground)*FT;s.gates=[];s.unstableSeconds=0;s.spokenHeights=[];resetIls(s);if(!s.systems.ils.localizer){s.autoPilot=false;s.flightDirector=false;}}
 else s.mode='enroute';
 s.phase=['departure','crosswind','downwind','base','final'][r.index];
 emit(s,`进入${r.points[r.index].name} · 按航线指引飞行`,'','info');
 if(!r.recovery||r.inFinal)radio(s,['departure','crosswind','downwind','base','final'][r.index]);checkpoint(s,r.points[r.index].name);
}
export function routeSpeed(s){
 if(s.route.compact)return s.route.index<3?155:s.vapp;
 if(s.route.index<=1)return 175;
 const steps=aircraftDefinition(s).flaps.approachSteps;
 if(s.route.index===2)return s.flaps>=(steps?Math.min(steps[0],s.landingConfig):2)?160:175;
 if(s.route.index===3)return s.flaps>=(steps?Math.min(steps[1],s.landingConfig):3)?s.vapp:160;
 return s.vapp;
}
