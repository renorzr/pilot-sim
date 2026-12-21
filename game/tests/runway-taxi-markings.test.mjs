import test from 'node:test';
import assert from 'node:assert/strict';
import {AIRPORTS} from '../src/airports/registry.js';
import {departureOf} from '../src/missions/ground.js';
import {ARRIVAL_TAXI} from '../src/missions/taxi-in.js';
import {runwayFootprints} from '../src/airports/ground-footprints.js';
import {runwayPaintPaths,runwayTaxiMarkings,TAXI_AXIS_OFFSET,TAXI_PAINT} from '../src/airports/runway-taxi-markings.js';
import {createFlight,advanceFlight,clamp} from '../src/flight.js';
import {groundPilot} from './ground-pilot.mjs';

for(const airport of AIRPORTS)test(`${airport.id}: runway lead-on/lead-off paint stays paved, clears white paint and preserves the lineup goal`,()=>{
 const d=departureOf(airport.id),markings=runwayTaxiMarkings(airport,d,ARRIVAL_TAXI[airport.id]);
 assert(markings.some(m=>m.kind==='entry'));assert(markings.some(m=>m.kind==='exit'));
 for(const m of markings){
  assert(m.points.length>=2);
  for(const p of m.points){assert(Number.isFinite(p.x)&&Number.isFinite(p.z));assert(Math.abs(p.x)<=airport.runway.width/2+9+.001);assert(p.z>=-airport.runway.length-40-.001&&p.z<=40.001);assert(Math.abs(p.x)>=TAXI_AXIS_OFFSET-.001);}
  if(m.kind==='entry'){
   const end=m.points.at(-1);assert(Math.hypot(end.x-d.lineup.x,end.z-d.lineup.z)<21);
  }else{
   const a=m.points[0];let i=0;while(i+1<m.points.length&&Math.abs(m.points[i+1].x-a.x)<.001)i++;
   assert(Math.abs(m.points[i].z-a.z)>=60,JSON.stringify({airport:airport.id,id:m.id,span:Math.abs(m.points[i].z-a.z)}));
  }
 }
 assert(Math.abs(TAXI_AXIS_OFFSET-TAXI_PAINT.width/2-TAXI_PAINT.whiteWidth/2-.9)<1e-9);
});

for(const airport of AIRPORTS)test(airport.id+': runway guides join the referenced taxiways at the surveyed shoulder',()=>{
 const markings=runwayTaxiMarkings(airport,departureOf(airport.id),ARRIVAL_TAXI[airport.id]);
 const index=(airport.data.sceneRunways||airport.data.runways).findIndex(r=>r.ends.some(e=>e.id===airport.runway.id));
 const footprint=runwayFootprints(airport)[index];
 const ways=airport.data.osm.features.filter(f=>f.tags?.aeroway==='taxiway').map(f=>({id:f.id,points:f.geometry.map(p=>airport.project(...p))}));
 const side=(p,j)=>{
  const a=footprint[j],b=footprint[j+1];
  return ((b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x))/Math.hypot(b.x-a.x,b.z-a.z);
 };
 for(const [i,{points}] of runwayPaintPaths(markings,ways,footprint).entries()){
  const [outside,hit,next]=points,m=markings[i];
  assert([0,2].some(j=>side(outside,j)<0&&Math.abs(side(hit,j))<1e-6&&side(next,j)>0),m.id);
  assert(points.every(p=>Math.abs(p.x)>=TAXI_AXIS_OFFSET-1e-6));
  assert.deepEqual(points.at(-1),m.points.at(m.kind==='entry'?-1:0));
  if(m.kind==='entry'&&Math.abs(hit.z-m.points[0].z)>TAXI_PAINT.radius){
   for(let j=2;j<points.length;j++)assert(points[j].z<=points[j-1].z,'no reversal at a displaced entry');
  }
 }
});

for(const [airportId,model] of [['pudong','a380'],['changi','a320']])test(`${airportId}: following the painted lead-on through real controls reaches the unchanged cleared lineup stop`,()=>{
 const airport=AIRPORTS.find(a=>a.id===airportId),s=createFlight(null,{levelId:airportId+'-takeoff',aircraft:{model}}),d=departureOf(s),paint=runwayTaxiMarkings(airport,d)[0],side=paint.side;
 const firstInside=d.entryPoints.findIndex(p=>side*p.x<airport.runway.width/2+9);
 const points=[...d.entryPoints.slice(0,firstInside),...paint.points];let index=1,followed=0;
 for(let i=0;i<60000&&!s.result&&!s.ground.takeoffCleared;i++){
  const input=groundPilot(s,{skip:true})||{};
  if(s.ground.stage==='lineup'){
   followed++;while(index<points.length-1&&Math.hypot(s.x-points[index].x,s.z-points[index].z)<14)index++;
   const a=points[index-1],b=points[index],dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),project=clamp(((s.x-a.x)*dx+(s.z-a.z)*dz)/(length*length),0,1),u=clamp(project+clamp(s.airData.groundSpeed*3,8,22)/length,0,1);
   const desired=Math.hypot(s.x-d.lineup.x,s.z-d.lineup.z)<12?0:Math.atan2(a.x+dx*u-s.x,s.z-a.z-dz*u),error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw));
   input.stick={pitch:0,roll:clamp(error*1.9-s.yawRate*1.2,-.85,.85)};
  }
  advanceFlight(s,input,.02);
 }
 assert(followed>100);assert(!s.result,JSON.stringify(s.result));assert(s.ground.lineupComplete&&s.ground.takeoffCleared);assert(Math.abs(s.x)<6);
});
