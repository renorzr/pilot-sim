import {HONGKONG_2010,HONGKONG_2010_LEGACY,HONGKONG_LEGACY,HONGKONG_V2} from '../../ops/lib/recorded-airports.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight} from '../src/flight.js';
import {refreshAirData} from '../src/sim/aerodynamics.js';
import {initializeRunwayContact} from '../src/sim/runway-contact.js';
import {wrap,RAD} from '../src/sim/constants.js';
import {groundPilot} from './ground-pilot.mjs';
import {groundTarget,departureOf} from '../src/missions/ground.js';
import {arrivalGeometry} from '../src/missions/arrival-geometry.js';
import {ARRIVAL_TAXI,initializeTaxiIn,selectArrivalExit,afterTaxiInPhysics} from '../src/missions/taxi-in.js';
import {AIRPORTS,airportOf,airportRunwayId,runwayOptions,runwayOf} from '../src/airports/registry.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../src/missions/aircraft-selection.js';
import {aircraftArrival} from '../src/missions/aircraft-ground.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {sweptCityContact} from '../src/terrain/city-obstacles.js';
import {footprintEntry} from '../src/airports/dense-city-data.js';
import {poses,pavement,wheelCheck} from '../../ops/lib/arrival-clearance.mjs';

const id='jfk@31R';
// Isolated rollout inputs, not evidence of a completed landing or flight.
function rollout(at){
 const s=createFlight(null,{levelId:'jfk-landing',runwayId:'31R',randomEvents:false});
 Object.assign(s,{x:0,z:-at,yaw:0,roll:0,pitch:0,gear:true,gearPosition:1,airborne:false,landed:true,velocity:{x:0,y:0,z:0},speed:7,verticalSpeed:0,throttle:0,airline:{arrivalReached:true,destination:id,navigation:{kind:'arrival',inFinal:true}}});
 initializeRunwayContact(s);s.velocity.z=-7;refreshAirData(s);
 return s;
}

for(const [at,expected] of [[1028,1047],[1437,1392],[1785,1864],[2208,2283]])test('JFK 31R rollout and manual taxi near '+at+' m',()=>{
 for(const pos of [at-130,at-5,at+35,expected-5,expected+5]){
  const s=rollout(pos);
  assert(initializeTaxiIn(s,0));
  assert(s.ground.points[1].z<s.z-30);
  assert(groundTarget(s).z<s.z);
 }
 const s=rollout(at-130);
 assert(initializeTaxiIn(s,0));
 assert.equal(Math.round(-s.ground.points[1].z),expected);
 const off=wheelCheck(pavement(airportOf(id)),s.aircraft.model);
 let max=0;
 for(let i=0;i<65000&&!s.result&&s.ground.stage!=='parking';i++){
  const target=groundTarget(s);
  max=Math.max(max,target.crossTrack);
  if(off(s.x,s.z,s.yaw))assert.fail('wheel off pavement at '+s.ground.routeIndex+' '+s.x+','+s.z);
  advanceFlight(s,groundPilot(s),.02);
 }
 const g=s.ground;
 assert.equal(g.stage,'parking',JSON.stringify([s.result?.title,g.exit,g.routeIndex,g.points.length,s.x,s.z,wrap(s.yaw),max]));
 assert(g.runwayVacated&&!g.skipped);
 assert(Math.abs(wrap(s.yaw-g.stop.yaw))<12*RAD);
 assert(max<12,String(max));
});

test('JFK 31R accounts for speed, nose gear and heading and never reaches behind',()=>{
 const s=rollout(1015);
 const first=ARRIVAL_TAXI[id].exits[0];
 s.airData.groundSpeed=5;
 assert.equal(selectArrivalExit(s)?.z,first.z);
 assert(selectArrivalExit({...s,aircraft:{model:'a380'}}).z<first.z);
 assert(selectArrivalExit({...s,airData:{groundSpeed:9}}).z<first.z);
 assert(selectArrivalExit({...s,x:5,yaw:.24}).z<first.z);
 assert.equal(selectArrivalExit({...s,yaw:Math.PI}),null);
 assert.equal(selectArrivalExit({...s,z:-2900}),null);
});

test('continuing straight past the turn selects a later exit and preserves landing evidence',()=>{
 const s=rollout(940);
 assert(initializeTaxiIn(s,0));
 const first=s.ground.points[1],evidence=s.airline.landingEvidence;
 for(let i=0;i<2000&&!s.result&&s.ground.points[1]===first;i++){
  const input=groundPilot(s);
  advanceFlight(s,{...input,stick:{pitch:0,roll:0}},.02);
 }
 assert(!s.result&&s.z<first.z&&s.ground.points[1].z<s.z);
 assert.equal(s.airline.landingEvidence,evidence);
 assert(groundTarget(s).z<s.z);
});


// Index source footprints once per runway frame, including airports
// without streamed city contacts in Node. Match the in-game probe stations.
function buildings(airport){
 const grid=new Map(),cell=x=>Math.floor(x/100),key=(i,j)=>i*65536+j;
 for(const f of airport.data.osm.features){
  if(!f.tags?.building||f.tags.building==='no'||f.geometry.length<3)continue;
  const points=f.geometry.map(q=>airport.project(...q)),xs=points.map(p=>p.x),zs=points.map(p=>p.z);
  const b={id:f.id,rings:[new Float32Array(points.flatMap(p=>[p.x,p.z]))],left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...zs),bottom:Math.max(...zs)};
  for(let i=cell(b.left-50);i<=cell(b.right+50);i++)for(let j=cell(b.top-50);j<=cell(b.bottom+50);j++){
   const k=key(i,j);
   if(!grid.has(k))grid.set(k,[]);
   grid.get(k).push(b);
  }
 }
 return (p,g)=>{
  const nearby=grid.get(key(cell(p.x),cell(p.z)));
  if(!nearby)return;
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  for(const b of nearby){
   if(p.x<b.left-g.margin||p.x>b.right+g.margin||p.z<b.top-g.margin||p.z>b.bottom+g.margin)continue;
   function hit(x,z,r){
    const q={x:p.x+x*c+z*s,z:p.z+x*s-z*c};
    return footprintEntry(q,q,b.rings,0,1,r)!==null;
   }
   if(hit(0,0,g.centerMargin)||g.wingStations.some(t=>hit(t,0,g.wingMargin))||g.longitudinalStations.some(t=>hit(0,t,g.longitudinalMargin)))return b.id;
  }
 };
}

for(const base of [...AIRPORTS,HONGKONG_V2,HONGKONG_2010,HONGKONG_LEGACY,HONGKONG_2010_LEGACY]){
 for(const option of runwayOptions(base.id)){
  const airportId=airportRunwayId(base.id,option.id);
  test('arrival geometry '+airportId,()=>{
   const airport=airportOf(airportId),pack=ARRIVAL_TAXI[airportId];
   assert(pack?.exits.length&&pack.airportId===airportId&&pack.runwayId===option.id);
   const surface=pavement(airport,departureOf(airportId)?.handoff),contact=buildings(airport);
   const sources=new Set(airport.data.osm.features.map(f=>f.id));
   for(const {model} of AIRLINE_AIRCRAFT){
    if(!airportSupportsAircraft(airportId,model))continue;
    const aircraft={model},s={airportId,aircraft,x:0,z:-850,yaw:0,airData:{groundSpeed:7}};
    const {stand,exits}=aircraftArrival(pack,s),off=wheelCheck(surface,model),g=aircraftDefinition(s).geometry.cityEnvelope;
    const {width,length,ground:y}=runwayOf(s);
    assert(selectArrivalExit(s),model+' no forward route');
    for(const e of exits){
     const ps=e.points,label=model+' '+e.ref+' '+Math.round(-e.z);
     assert(arrivalGeometry(ps,airport.runway,stand),label+' geometry');
     assert(ps.every(p=>sources.has(p.sourceId)||p.sourceId==='game-2010-apron-N24'),label+' source');
     assert(sources.has(e.sourceId)&&Math.abs(ps[0].x)<.1&&Math.abs(ps[0].z-e.z)<.001,label);
     let yaw=0,prev=null,clear=false;
     for(let i=1;i<ps.length;i++){
      const a=ps[i-1],b=ps[i],dir=Math.atan2(b.x-a.x,a.z-b.z);
      assert(Math.abs(wrap(dir-yaw))<26*RAD,label+' bend '+i);
      assert(Math.hypot(b.x-a.x,b.z-a.z)>.1,label+' duplicate '+i);
      yaw=dir;
     }
     assert(Math.abs(wrap(yaw-stand.yaw))<6*RAD&&Math.hypot(stand.x-ps.at(-1).x,stand.z-ps.at(-1).z)<.01,label+' stand');
     for(const {x,z,yaw,i} of poses(ps)){
      const pose={aircraft,airportId,x,z,y,yaw,pitch:0,roll:0};
      if(clear&&Math.abs(x)<width/2+25&&z<=5&&z>=-length)assert.fail(label+' re-entry '+i);
      if(Math.abs(x)>width/2+40)clear=true;
      const obstacle=contact(pose,g)||sweptCityContact(prev||pose,pose)?.obstacleId;
      if(obstacle)assert.fail(label+' building '+i+' '+obstacle);
      if(off(x,z,yaw))assert.fail(label+' wheel '+i);
      prev=pose;
     }
     assert(clear,label);
    }
   }
  });
 }
}

test('a parallel offset does not commit the aircraft to a missed exit',()=>{
 const s=rollout(940);
 s.x=-6;
 assert(initializeTaxiIn(s,0));
 const previous={x:s.x,z:s.ground.points[1].z-10};
 s.z=previous.z-.1;
 afterTaxiInPhysics(s,previous,.02,{checkpoint:()=>{}});
 assert(s.ground.points[1].z<s.z);
});

test('a runway without a departure still has forward guidance across short exit chords',()=>{
 const airportId='lga@22',exit=ARRIVAL_TAXI[airportId].exits[0];
 const s={airportId,x:0,z:exit.z,yaw:0,airData:{groundSpeed:4},ground:{arrival:true,points:exit.points,routeIndex:1}};
 const target=groundTarget(s);
 assert(target.index>1&&Math.hypot(target.x,target.z-s.z)>10);
});

test('an adapted route cannot cross the vacated strip between two outside points',()=>{
 const runway={width:60,length:3100},stand={yaw:Math.atan2(-170,200)};
 const points=[{x:0,z:-1200},{x:80,z:-1280},{x:80,z:-1450},{x:-90,z:-1650}];
 assert.equal(arrivalGeometry(points,runway,stand),null);
 assert(arrivalGeometry(points,{...runway,length:1470},stand));
});

test('LAX widebody clears C on departure and the 86B transfer on arrival',async()=>{
 const {sceneryFrame}=await import('../src/regions/scenery-frame.js');
 const {apronTransfer}=await import('../src/airports/ground-profiles.js');
 const base=airportOf('lax'),model='a380',g=aircraftDefinition(model).geometry.cityEnvelope;
 let outbound=0;
 for(const {id} of runwayOptions(base)){
  const airportId=airportRunwayId(base,id),airport=airportOf(airportId),toSource=sceneryFrame(airport,base);
  const s={airportId,aircraft:{model}},d=departureOf(s);
  const surface=pavement(airport,d.handoff,d.stand),off=wheelCheck(surface,model),contact=buildings(airport);
  const transfer=apronTransfer(airport,d.stand,d.handoff);
  assert.equal(transfer.width,23);
  const [a,b]=transfer.points;
  for(let i=0;i<=10;i++)assert(surface(a.x+(b.x-a.x)*i/10,a.z+(b.z-a.z)*i/10));
  assert.equal(apronTransfer(airport,{ref:'other'},d.handoff),null);
  const arrival=aircraftArrival(ARRIVAL_TAXI[airportId],s);
  for(const path of [d.taxiPoints,...arrival.exits.map(e=>e.points)]){
   let checked=0;
   for(const pose of poses(path)){
    const {x,z}=toSource.point(pose);
    // Arrivals turn onto C6 before the C clearance corridor.
    if(path===d.taxiPoints){
     if(x<180||x>215||z< -1640||z> -1409)continue;
     outbound++;
    }else if(x<227||x>255||z< -1690||z> -1625)continue;
    checked++;
    assert(!off(pose.x,pose.z,pose.yaw),airportId+' wheel '+pose.i);
    assert(!contact(pose,g),airportId+' building '+pose.i);
   }
   if(path!==d.taxiPoints)assert(checked,airportId+' stand transfer');
  }
 }
 assert(outbound);
});
