import {tractors,apronGear} from '../src/traffic/tractors.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {AIRPORTS,airportOf,runwayOptions,airportRunwayId} from '../src/airports/registry.js';
import {sceneryFrame} from '../src/regions/scenery-frame.js';
import {runwayFootprints} from '../src/airports/ground-footprints.js';
import plans from '../src/airports/data/airport-operations.json' with {type:'json'};
import networks from '../src/airports/data/operations-network.json' with {type:'json'};
import {operationsPlan,dimensions} from '../src/airports/airport-operations.js';
import {advanceTraffic,standTraffic,playerRoutes} from '../src/traffic/dispatch.js';
import {aircraftPose,roadPose,offset} from '../src/traffic/routes.js';
import {createFlight,advanceFlight,saveCheckpoint,restoreCheckpoint} from '../src/flight.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../src/missions/aircraft-selection.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {afterGroundPhysics,departureOf} from '../src/missions/ground.js';
import {ARRIVAL_TAXI} from '../src/missions/taxi-in.js';
import {pavement} from '../../ops/lib/arrival-clearance.mjs';

function separation(p,a,b){
 const x=b.x-a.x,z=b.z-a.z;
 const u=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1)));
 return Math.hypot(p.x-a.x-x*u,p.z-a.z-z*u);
}
const step=(s,n=1)=>{for(let i=0;i<n;i++){s.time+=.1;advanceTraffic(s,.1);}};
const start=id=>createFlight('takeoff',{airportId:id,operationsSeed:11,pilotVoice:'e',towerVoice:'g'});

for(const a of AIRPORTS){
 const network=networks[a.id];
 test(a.id+' ground graph: every sweep, source, runway frame and stand',()=>{
  assert.equal(network.version,1);
  assert.equal(network.frame,a.runway.id);
  assert(network.links.length);
  const {stands,reserved}=plans[a.id];
  const zones=new Set();
  const paved=pavement(a);
  const paths=[];
  for(const link of network.links){
   assert(!zones.has(link.zone));zones.add(link.zone);
   const s=stands.find(p=>p.id===link.stand);
   assert(s&&!reserved.includes(s.id)&&link.span===s.maxSpan);
   const lane=a.data.osm.features.find(f=>f.id===link.lane);
   assert(['taxiway','taxilane'].includes(lane.tags.aeroway));
   assert(!lane.tags.bridge&&!lane.tags.tunnel&&!Number(lane.tags.layer));
   const points=lane.geometry.map(p=>a.project(...p));
   assert(link.taxi>0&&link.straight>0);
   const turn=aircraftPose(s,link,link.length-link.taxi);
   assert(points.some((p,i)=>i&&separation(turn,points[i-1],p)<6));
   const samples=[];
   for(let i=0;i<=Math.ceil(link.length);i++){
    const p=aircraftPose(s,link,Math.min(i,link.length));
    samples.push({...p,r:s.maxSpan>36?35:23});
    // The van waits five metres beyond the opposite stop line. At its
    // roof height only the fuselage, engines and gear can reach it.
    // Bound those parts for both fleet sizes, with a metre for sampling.
    for(const [width,length] of [[4,30],[12,7]]){
     for(const x of [-width,width])for(const z of [-length,length]){
      const q=offset(p,x,z);
      const lateral=((q.x-s.x)*Math.cos(s.yaw)+(q.z-s.z)*Math.sin(s.yaw))*link.side;
      assert(lateral> -link.half-4,s.id+' road standby');
     }
    }
    for(const [type,[span,length]] of Object.entries(dimensions)){
     if(span>s.maxSpan)continue;
     for(const [x,z] of [[0,apronGear[type].z*38/length],[-3,2.3],[3,2.3]]){
      const q=offset(p,x*span/36,z*length/38);
      assert(paved(q.x,q.z)||(a.id==='hongkong'&&s.bridge&&q.x< -385&&q.x> -1175&&
       (q.z> -2210&&q.z< -2050||q.z> -2470&&q.z< -2340)),s.id+' gear '+i);
     }
    }
   }
   for(const side of [-1,1])for(let d=-10;d<=link.half*2+10;d++){
    const p=roadPose(s,link,d,side);
    samples.push({...p,r:2});
    assert(Math.hypot(p.x-s.x,p.z-s.z)>=(s.maxSpan>36?33:24));
   }
   paths.push({s,link,samples});
  }
  for(const option of runwayOptions(a)){
   const airportId=airportRunwayId(a,option.id),variant=airportOf(airportId);
   const frame=sceneryFrame(a,variant),runways=runwayFootprints(variant);
   const corridors=[];
   for(const {model} of AIRLINE_AIRCRAFT){
    if(!airportSupportsAircraft(airportId,model))continue;
    const state={airportId,aircraft:{model}};
    const radius=Math.max(...aircraftDefinition(state).geometry.silhouette.map(([x,,z])=>Math.hypot(x,z)));
    const routes=playerRoutes(state);
    assert.equal(routes.length,ARRIVAL_TAXI[airportId].exits.length);
    if(departureOf(state))routes.push(...playerRoutes({...state,ground:{stage:'gate'}}));
    for(const ps of routes)for(let i=1;i<ps.length;i++)corridors.push({a:ps[i-1],b:ps[i],radius});
   }
   for(const {s,link,samples} of paths){
    const v=frame.vector({x:Math.sin(s.yaw),z:-Math.cos(s.yaw)});
    const projected={...frame.point(s),yaw:Math.atan2(v.x,-v.z)};
    const end=aircraftPose(projected,link,link.length),q=frame.point(aircraftPose(s,link,link.length));
    assert(Math.hypot(q.x-end.x,q.z-end.z)<.5);
    const nearby=corridors.filter(({a,b})=>separation(projected,a,b)<300);
    for(const sample of samples){
     const p=frame.point(sample);
     for(const {a,b,radius} of nearby)assert(separation(p,a,b)>sample.r+radius+1,airportId+' player '+s.id);
     for(const ring of runways)for(let i=0;i<4;i++)
      assert(separation(p,ring[i],ring[(i+1)%4])>sample.r+84,airportId+' runway '+s.id);
    }
   }
   for(const night of [true,false]){
    const plan=operationsPlan(variant,4,night);
    assert(plan.stands.some(s=>network.links.some(l=>l.stand===s.id)));
   }
  }
 });

 test(a.id+' conflict: opposite approaches, aircraft priority, player sweep, resume',()=>{
  const s=start(a.id),plan=operationsPlan(a,11);
  step(s);
  const id=network.taxi.stand,b=s.traffic.blocks[id];
  const stand=plan.stands.find(st=>st.id===id);
  const link=network.links.find(l=>l.stand===id);
  // On shared lanes a stationary player retains the pickup corridor.
  // Verify that the aircraft waits, then release the corridor for the
  // normal round-trip, opposing traffic and deviation checks below.
  if(['kansai','changi'].includes(a.id)){
   const guide=s.traffic.guide;
   for(let i=0;i<600;i++){
    step(s);
    assert(b.owner!=='aircraft'&&s.traffic.guide===guide);
   }
   assert(b.taxiHeld&&b.trip>0&&guide.state==='hold');
   Object.assign(s.ground,{stage:'taxi',standReleased:true});
   assert(skipTaxi(s));
   step(s);
   assert(!s.traffic.guide&&!b.taxiHeld);
  }
  const home={x:s.x,z:s.z};
  const seen=new Set();
  let interrupted=false,returned=false,previousTow,previous;
  for(let i=0;i<30000;i++){
   seen.add(b.action);seen.add(b.wait);
   const {jobs,plane,road,queued,tug}=standTraffic(stand,s,true);
   if(tug){
    assert(tug.lights);
    // The dispatched aircraft disc must contain the tug even when detached.
    for(const x of [-tug.width/2,tug.width/2])for(const z of [0,tug.length]){
     const corner=offset(tug,x,z);
     assert(Math.hypot(corner.x-plane.x,corner.z-plane.z)<(stand.span>36?36:24));
    }
    const spec=tractors[tug.tractor],hitch=offset(plane,0,apronGear[stand.type].z),axle=offset(tug,0,-spec.pin);
    if(b.action==='pushback')assert(Math.hypot(axle.x-hitch.x,axle.z-hitch.z)<1e-7);
    if(previousTow){
     const from=offset(previousTow,0,spec.rear),to=offset(tug,0,spec.rear);
     const mid=(previousTow.yaw+tug.yaw)/2;
     assert(Math.abs((to.x-from.x)*Math.cos(mid)+(to.z-from.z)*Math.sin(mid))<.002);
    }
   }
   previousTow=tug;
   if(queued&&plane)assert(Math.hypot(plane.x-queued.x,plane.z-queued.z)>48);
   if(['outbound','inbound'].includes(b.action)&&!seen.has('blocked-'+b.action)){
    const d=b.route;
    s.x=plane.x;s.z=plane.z;
    step(s,15);
    assert.equal(b.route,d);assert.equal(b.wait,'player');
    Object.assign(s,home);
    step(s);assert.notEqual(b.route,d);
    seen.add('blocked-'+b.action);
   }
   assert(road);
   if(previous){
    assert.equal(previous.id,road.id);
    assert(Math.hypot(previous.x-road.x,previous.z-road.z)<=.401);
   }
   previous=road;
   if(plane){
    assert(jobs.every(v=>v.state==='standby'));
    assert.equal(road.state,'hold');
    assert.equal(b.trip%2,0);
   }
   if(b.action==='pushback'&&b.distance>4&&!interrupted){
    // Approach from outside, then occupy the intersection for 30 s.
    const p=roadPose(stand,link,link.half,1),d=b.distance;
    s.x=p.x+180;s.z=p.z;s.velocity.x=-45;
    step(s);assert.equal(b.wait,'player');
    s.velocity.x=0;s.x=p.x;
    step(s,300);assert.equal(b.distance,d);
    Object.assign(s,home);
    step(s);assert(b.distance>d);
    interrupted=true;
   }
   if(interrupted&&b.owner==='vehicle'){returned=true;break;}
   step(s);
  }
  for(const action of ['opposing','aircraft','dock','pushback','disconnect','taxi','outbound','exit','inbound','enter','blocked-outbound','blocked-inbound'])assert(seen.has(action),action);
  assert(interrupted&&returned&&b.queued);
  const p=roadPose(stand,link,link.half,1),d=b.distance;
  Object.assign(s,{x:p.x,z:p.z});
  step(s,30);assert.equal(b.distance,d);assert.equal(b.wait,'player');
  Object.assign(s,home);
  const trip=b.trip;
  step(s,280);
  assert(b.trip>trip);
 });
}

test('checkpoint restores locks, timers and deterministic tie order, cuts drop stale leases',()=>{
 const s=start('hongkong');
 for(let i=0;i<150;i++)advanceFlight(s,{},.02);
 saveCheckpoint(s,'traffic');
 const recovered=restoreCheckpoint(s);
 step(s,100);step(recovered,100);
 assert(isDeepStrictEqual(recovered.traffic,s.traffic));
 const original=s.traffic;
 s.time+=350;
 step(s);
 assert.notEqual(original,s.traffic);
 assert.equal(s.traffic.ticks,1);
 const destination=start('jfk');
 destination.traffic=s.traffic;
 step(destination);
 assert.equal(destination.traffic.airport,'jfk');
 assert(!Object.keys(destination.traffic.blocks).some(id=>id.startsWith('G')));
});
test('JFK 31R protects every candidate until committed and then follows the new exit',()=>{
 const airportId='jfk@31R',pack=ARRIVAL_TAXI[airportId],s={airportId,aircraft:{model:'a320'}};
 const g=s.ground={arrival:true,points:pack.exits[0].points,routeIndex:1,stop:pack.stand};
 assert.equal(playerRoutes(s).length,pack.exits.length);
 g.points=pack.exits[1].points;
 assert.equal(playerRoutes(s).length,pack.exits.length);
 g.turnStarted=true;
 assert.equal(playerRoutes(s).length,1);
 assert.equal(playerRoutes(s)[0][0],g.points[0]);
});

import {crewClear,pushTractor,playerTug,playerPush,playerService,responseFleet,serviceFleet} from '../src/traffic/service.js';
import {vehicleLengths} from '../src/airports/airport-operations.js';
import {serviceTrack,servicePose} from '../src/traffic/service-tracks.js';
import {skipAirportIntro,skipTaxi} from '../src/missions/ground.js';

for(const a of AIRPORTS){
 test(a.id+' complete bay envelopes, staged round trips and independent response crews',()=>{
  const network=networks[a.id],kinds=new Set(),sizes=new Set();
  const paths=[];
  let turns=0;
  for(const s of plans[a.id].stands){
   const bays=network.bays[s.id];
   const lanes=[];
   for(const l of bays){
    const tail=l.home+vehicleLengths[l.kind];
    const p=offset(s,l.side*l.dock,l.z),q=offset(s,l.side*tail,l.z);
    assert(l.home-l.dock>=4);
    assert(l.z<=-10&&(!s.bridge||l.side>0));
    assert(l.dock>s.maxSpan/18||-l.z>(s.maxSpan>36?31:21));
    for(const old of lanes)assert(Math.abs(l.z-old.z)>=3||l.side!==old.side);
    lanes.push(l);
    paths.push({p,q});
   }
   const stand={...s,bays,period:50,phase:0};
   for(let i=0;i<3;i++){
    stand.phase=i;
    const fleet=t=>serviceFleet(stand,t-i,true);
    const working=fleet(21);
    assert(working.length>=2&&working.length<=5);
    sizes.add(working.length);
    assert.equal(new Set(working.map(v=>v.id)).size,working.length);
    for(const v of working){
     kinds.add(v.kind);
     assert(v.work&&v.lights);
     const at=t=>fleet(t).find(w=>w.id===v.id);
     const enter=at(5),reverse=at(37.5);
     assert(enter.state==='enter'&&reverse.state==='reverse');
     assert(Math.hypot(enter.x-v.x,enter.z-v.z)>.2);
     const lane=bays.find(l=>v.id===s.id+'/'+v.kind+'/'+l.z);
     const next=at(55);
     assert.equal(next.kind,v.kind);
     if(lane.route){
      const bend=t=>Math.abs(Math.sin(at(t).yaw-v.yaw));
      assert([2,3,4,5,6,7,8,9,10,11].some(t=>Math.abs(bend(t)-bend(t+50))>.05),v.id);
      turns++;
     }
     for(const t of [0,21,42.5]){
      const p=at(t),q=at(t+50);
      assert(Math.hypot(p.x-q.x,p.z-q.z,p.yaw-q.yaw)<1e-6);
     }
    }
    for(const t of [42.51,44,49.99,50]){
     const parked=fleet(t);
     assert(parked.every(v=>v.state==='standby'));
     assert.deepEqual(parked.map(v=>v.id),working.map(v=>v.id));
    }
   }
  }
  for(const kind of ['bus','baggage','fuel','catering','tug','van','belt','stairs'])assert(kinds.has(kind),kind);
  assert(sizes.size>=2);
  if(a.id!=='hongkong')assert(turns>0,a.id);
  const plan=operationsPlan(a,11);
  for(const night of [true,false]){
   const remote=operationsPlan(a,11,night).stands[0];
   const crew=serviceFleet(remote,0,night);
   for(const kind of ['bus','catering','fuel','baggage'])assert(crew.some(v=>v.kind===kind));
  }
  const start=responseFleet(plan,0,true),later=responseFleet(plan,55,true);
  for(const [i,v] of start.entries()){
   assert.equal(later[i].id,v.id);
   assert.equal(responseFleet(plan,55,false)[i].lights,false);
   const l=network.response[i];
   paths.push({p:offset(l.base,l.side*l.dock,l.z),q:offset(l.base,l.side*(l.home+v.length),l.z)});
  }
  assert(later.some(v=>v.kind==='fire'&&v.state==='standby'));
  assert(later.some(v=>v.kind==='patrol'&&v.state==='enter'));
  // Complete train corridors. Check the interior too, where two long
  // centre lines could cross without either endpoint being close.
  for(let i=0;i<paths.length;i++){
   const {p,q}=paths[i];
   for(let j=0;j<i;j++){
    const {p:r,q:t}=paths[j];
    if(Math.abs(p.x-r.x)>140||Math.abs(p.z-r.z)>140)continue;
    const n=Math.ceil(Math.hypot(q.x-p.x,q.z-p.z));
    for(let k=0;k<=n;k++)assert(separation({x:p.x+(q.x-p.x)*k/n,z:p.z+(q.z-p.z)*k/n},r,t)>2.8,a.id+' bay '+i+'/'+j);
   }
  }
 });
 test(a.id+' departure crew clears before either normal or skipped handoff',()=>{
  let reference;
  for(const skip of [false,true]){
   const s=start(a.id);
   if(skip)skipAirportIntro(s);
   const first=playerService(s,true);
   assert(first.length>=2&&first.length<=5&&first.every(v=>v.work));
   let cleared=false;
   const starts=[],stops=[],holds=new Set();
   assert(!crewClear(s));
   while(s.ground.stage==='gate'&&s.time<60){
    const jobs=playerService(s,true);
    for(const [i,v] of jobs.entries()){
     if(v.state==='hold')holds.add(v.kind);
     if(!v.work)starts[i]??=s.time;
     if(v.state==='standby')stops[i]??=s.time;
    }
    assert.equal(crewClear(s),jobs.every(v=>v.state==='standby'));
    if(s.time>=7.5){
     assert(jobs.every((v,i)=>{
      const lane=networks[a.id].players[s.ground.stand][i];
      const margin=tractors[s.ground.tractor].width/2+.18;
      const travel=Math.hypot(v.x-first[i].x,v.z-first[i].z);
      return v.state==='standby'&&travel>0&&
       (lane.route==='exit'||travel>=lane.home-Math.max(margin,lane.dock)-1e-6);
     }));
     cleared=true;
    }
    advanceFlight(s,{},.02);
   }
   assert(cleared&&s.ground.stage==='leaving');
   const lanes=networks[a.id].players[s.ground.stand];
   if(lanes.some(l=>l.kind==='tug'&&l.home>=14))assert(holds.has('tug'));
   if(lanes.some(l=>l.route==='exit'))assert(holds.has('van'));
   assert.equal(stops.length,first.length);
   for(let i=1;i<first.length;i++){
    assert(starts[i]-starts[i-1]>1);
    for(let j=0;j<i;j++)assert(Math.abs(stops[i]-stops[j])>.35);
   }
   assert(Math.max(...stops)<7.5);
   const timing=[...starts,...stops,s.ground.since];
   if(skip)assert.deepEqual(timing,reference);
   else reference=timing;
   const parked=playerService(s,true);
   assert.equal(parked.length,first.length);
   const base=departureOf(s.airportId).stand;
   for(const [i,v] of parked.entries()){
    assert.equal(v.id,first[i].id);
    assert.equal(v.state,'standby');
    const l=networks[a.id].players[s.ground.stand][i];
    if(l.route==='exit'){
     const expected=offset(base,l.side*6.05,l.z-11.05);
     assert(Math.hypot(v.x-expected.x,v.z-expected.z,v.yaw-expected.yaw)<1e-5);
     continue;
    }
    for(const d of [0,v.length]){
     const tail=offset(v,0,d),bay=offset(base,l.side*(l.home+d),l.z);
     assert(Math.hypot(tail.x-bay.x,tail.z-bay.z)<1e-6);
    }
   }
   const last=s.radio.history.filter(l=>l.event==='preparation').at(-1);
   const ready=Math.max(8,last.until);
   assert(s.time>=ready&&s.time<ready+.08);
   const duration=playerPush(s).end;
   for(let i=0;i<duration*50+2&&s.ground.stage==='leaving';i++)advanceFlight(s,{},.02);
   assert(s.ground.stage==='taxi'&&s.time>=ready+duration&&s.time<ready+duration+.1);
   assert.equal(s.x,departureOf(s).handoff.x);
   for(const [i,v] of playerService(s,true).entries()){
    assert.equal(v.x,parked[i].x);
    assert.equal(v.z,parked[i].z);
   }
  }
 });
}

test('service roads have tangent joins, bounded axle curvature and a continuous gear change',()=>{
 let exits=0;
 for(const {players,bays} of Object.values(networks)){
  for(const l of [...Object.values(players),...Object.values(bays)].flat()){
   if(!l.route)continue;
   const track=serviceTrack(l,l.route);
   assert(track);
   const {line,shift,length}=track;
   for(let i=1;i<line.length;i++){
    const p=line[i-1],q=line[i],mid=(p.yaw+q.yaw)/2;
    const dx=q.x-p.x,dz=q.z-p.z;
    assert(Math.abs(dx*Math.cos(mid)+dz*Math.sin(mid))<1e-6);
    assert(Math.abs(p.yaw-q.yaw)<=(q.d-p.d)/5.5+1e-6);
    assert.equal(dz*Math.cos(mid)-dx*Math.sin(mid)>0,!(shift&&p.d>=shift));
   }
   const start=servicePose(track,0),stop=servicePose(track,length);
   assert(Math.hypot(start.x-l.side*l.dock,start.z-l.z,start.yaw+l.side*Math.PI/2)<1e-6);
   if(shift){
    exits++;
    assert.equal(l.kind,'van');
    assert(stop.z<l.z-10);
   }else assert(Math.hypot(stop.x-l.side*l.home,stop.z-l.z,stop.yaw-start.yaw)<1e-6);
  }
 }
 assert(exits>0);
});

test('pausing, skipping and restoring the gate keep the crew and tractor on the same clock',()=>{
 const s=start('jfk');
 for(const t of [1,2.8,4,6,7.3]){
  while(s.time<t)advanceFlight(s,{},.02);
  const vehicles=()=>[...playerService(s,true),playerTug(s,true)];
  const before=vehicles();
  saveCheckpoint(s,'gate');
  skipAirportIntro(s);
  assert(isDeepStrictEqual(vehicles(),before));
  const copy=restoreCheckpoint(s);
  assert(isDeepStrictEqual([...playerService(copy,true),playerTug(copy,true)],before));
 }
});

test('working vans leave the tractor approach open across the fleet',()=>{
 for(const a of AIRPORTS)for(const {model} of AIRLINE_AIRCRAFT){
  if(!airportSupportsAircraft(a.id,model))continue;
  const s={airportId:a.id,aircraft:{model}},d=departureOf(s);
  if(!d)continue;
  Object.assign(s,d.stand,{time:0,ground:{stage:'gate',stand:d.stand.ref,since:0}});
  const spec=pushTractor(s);
  s.ground.tractor=spec.id;
  let previous;
  for(let i=0;i<=400;i++){
   s.time=i/50;
   const tug=playerTug(s,false),jobs=playerService(s,false);
   for(const [index,job] of jobs.entries()){
    const corners=[];
    for(const x of [-1.18,1.18])for(const z of [-.04,job.length+.04]){
     const p=offset(job,x,z);
     const dx=p.x-tug.x,dz=p.z-tug.z;
     corners.push({x:dx*Math.cos(tug.yaw)+dz*Math.sin(tug.yaw),
      z:dz*Math.cos(tug.yaw)-dx*Math.sin(tug.yaw)});
    }
    const margin=spec.width/2+.05;
    assert(corners.every(p=>p.x>margin)||corners.every(p=>p.x< -margin)||
     corners.every(p=>p.z< -spec.bar-.05)||corners.every(p=>p.z>spec.length+.05),
     [a.id,model,s.time,job.id].join(' '));
    if(previous){
     const p=previous[index];
     assert.equal(job.id,p.id);
     assert(Math.hypot(job.x-p.x,job.z-p.z)<.13&&Math.abs(p.yaw-job.yaw)<.02);
    }
   }
   previous=jobs;
  }
  assert(crewClear(s));
 }
});

import {FlightRecording} from '../src/replay/flight-recording.js';
test('dispatch checkpoint and recorded samples preserve both apron nose anchors',()=>{
 const seen=new Set();
 for(let seed=0;seed<30&&seen.size<2;seed++){
  const airportId='daxing',stand=operationsPlan(airportOf(airportId),seed).stands.find(s=>s.outbound);
  if(seen.has(stand.type))continue;
  const s=createFlight('takeoff',{airportId,operationsSeed:seed});
  const stages=new Set();
  for(let i=0;i<5000&&stages.size<3;i++){
   step(s);
   const b=s.traffic.blocks[stand.id];
   if(!['dock','pushback','disconnect'].includes(b.action)||stages.has(b.action))continue;
   if(b.action==='pushback'?b.distance<12:b.hold!==10)continue;
   const {tug}=standTraffic(stand,s,false);
   saveCheckpoint(s,'apron');
   const rec=new FlightRecording();rec.observe(s);
   for(const state of [rec.sample(0,s.time),restoreCheckpoint(s)]){
    const q=standTraffic(stand,state,false).tug;
    assert.equal(q.tractor,tug.tractor);
    for(const key of ['x','z','yaw','lift','clamp','steer'])assert.equal(q[key],tug[key]);
   }
   stages.add(b.action);
  }
  assert.equal(stages.size,3);
  seen.add(stand.type);
 }
 assert(seen.has('a320')&&seen.has('b738'));
});

test('departure keeps the old reservation until rejoin confirmation and protects the entry route',()=>{
 const s=start('daxing'),d=departureOf(s);
 Object.assign(s.ground,{stage:'taxi',standReleased:true});
 Object.assign(s,{x:-190,z:-951,yaw:Math.PI});
 s.airData.groundSpeed=5;
 const before=playerRoutes(s)[0];
 for(let i=0;i<8;i++){
  const previous={x:s.x,z:s.z};
  s.time+=.1;s.z+=.5;
  afterGroundPhysics(s,previous,.1,{});
  const path=playerRoutes(s)[0];
  if(i<4)assert.equal(path[0],before[0]);
  assert(path.includes(d.taxiPoints.at(-1))&&d.entryPoints.every(p=>path.includes(p)));
 }
 assert.equal(s.ground.routeIndex,4);
 assert(!s.ground.heldShort&&!s.ground.entryCleared);
 assert.equal(playerRoutes(s)[0][0],d.taxiPoints[3]);
});

import {runwayPose,runwayWindow,hasRunwayWindow,runwayConflict,runwayView} from '../src/traffic/runway-movements.js';
import {runwayStrips} from '../src/terrain/runway-surface.js';
import {pavement as activePavement} from '../src/airports/pavement.js';
import {taxiCutSeconds} from '../src/missions/ground.js';
import {advanceAtRate} from '../src/sim/time-acceleration.js';
import {groundPilot} from './ground-pilot.mjs';

const primary=s=>s.traffic.runways?.find(m=>m.primary);
function approachLead(s){
 while(!primary(s)&&s.z>6400){s.z-=8;step(s);}
 return primary(s);
}
function runwayFixture(airportId,arrival){
 const s={airportId,aircraft:{model:'a320'},time:1,operationsSeed:11,
  airline:{origin:airportId,destination:airportId,phase:arrival?'approach':'departure'},
  airborne:arrival,x:0,z:18400,y:950,velocity:{x:0,z:arrival?-80:0},airData:{groundSpeed:arrival?80:0}};
 if(!arrival)s.ground={stage:'gate',stand:departureOf(s).stand.ref};
 advanceTraffic(s,0);
 return s;
}
test('runway slots: strict margin, direct shortcut, faster arrival and go-around withdrawal',()=>{
 assert(!hasRunwayWindow(32.99,27));
 assert(!hasRunwayWindow(33,27));
 assert(hasRunwayWindow(33.01,27));
 const s=runwayFixture('daxing',true);
 assert(!s.traffic.runways.length);
 const initial=runwayWindow(s);
 s.velocity.z=-160;
 assert(runwayWindow(s)<initial);
 s.z=5000;
 step(s);
 assert(!s.traffic.runways.length);
 const missed=runwayFixture('daxing',true);
 missed.goAround=true;
 step(missed);
 assert(!missed.traffic.runways.length);
 missed.goAround=false;
 assert.equal(approachLead(missed).kind,'arrival');
 const practice=start('daxing');
 step(practice);
 assert(!practice.traffic.runways);
 assert(!runwayFixture('changi',false).traffic.runways.length);
});

test('runway slots: all runway frames, swept tyres, protected strips and every possible player exit',()=>{
 let departures=0,arrivals=0,total=0;
 for(const airport of AIRPORTS)for(const option of runwayOptions(airport)){
  const id=airportRunwayId(airport,option.id),a=airportOf(id);
  total++;
  if(departureOf(id)){
   const s=runwayFixture(id,false),m=primary(s);
   if(m){
    departures++;
    assert(hasRunwayWindow(runwayWindow(s),m.clear),id);
    const ready=runwayPose(m,1);
    assert.equal(ready.z,departureOf(id).lineup.z);
    m.start=1;
    const rotate=runwayPose(m,21),climb=runwayPose(m,1+m.clear);
    assert(rotate.pitch>0&&rotate.height===0&&rotate.speed>ready.speed,id);
    assert(-rotate.z<a.runway.length&&climb.height>50&&climb.speed>rotate.speed,id);
   }
  }
  const s=runwayFixture(id,true),m=approachLead(s);
  if(m?.kind!=='arrival')continue;
  arrivals++;
  assert(hasRunwayWindow(runwayWindow(s),m.clear),id);
  const surface=activePavement(a),paths=playerRoutes(s);
  m.start=1;
  let last=runwayPose(m,1);
  const phases=new Set();
  for(let i=1;i<=Math.ceil(m.clear*20);i++){
   const p=runwayPose(m,1+i/20);
   phases.add(p.phase);
   assert(Math.hypot(last.x-p.x,last.z-p.z)<=3.26&&Math.abs(p.yaw-last.yaw)<.02,id);
   assert(p.speed<=last.speed+.001&&p.height<=last.height,id);
   if(!p.height)for(const [x,z] of [[-3,2.3],[3,2.3],[0,-12.3]]){
    const q=offset(p,x,z);
    assert(surface(q.x,q.z),id+' gear '+i);
   }
   last=p;
  }
  assert.equal([...phases].join(','),'final,rollout,exit,clear',id);
  assert.equal(last.speed,0);
  for(const r of runwayStrips(a))assert(separation(last,r.a,r.b)>r.width/2+35,id);
  for(const path of paths)for(let i=1;i<path.length;i++)assert(separation(last,path[i-1],path[i])>80,id);
 }
 console.log({total,departures,arrivals});
 assert(departures>10&&arrivals>5);
});

test('runway slots: real taxi, 8x, mid-roll cut, checkpoint, seeking and unchanged grants',()=>{
 const s=createFlight(null,{levelId:'pkx-pvg',randomEvents:false,operationsSeed:11});
 assert.equal(primary(s).kind,'departure');
 while(s.ground.stage!=='taxi'&&s.time<160)advanceFlight(s,{},.02);
 assert.equal(s.ground.stage,'taxi');
 const baseline=structuredClone(s);
 baseline.traffic.runways=[];
 baseline.traffic.nextEvaluation=Infinity;
 const recording=new FlightRecording();
 let cutTested=false;
 for(let i=0;i<1300;i++){
  for(const flight of [s,baseline])advanceAtRate(flight,groundPilot(flight),.01,8);
  recording.observe(s);
  if(!cutTested&&primary(s).start&&s.time-primary(s).start>4){
   cutTested=true;
   const copy=structuredClone(s),before=copy.time,cut=taxiCutSeconds(copy);
   assert(hasRunwayWindow(cut,primary(copy).clear));
   assert(skipTaxi(copy));
   while(copy.ground.stage==='skip')advanceFlight(copy,{},.02);
   assert(Math.abs(copy.time-before-cut)<.021);
   assert(copy.ground.heldShort&&!copy.ground.entryCleared);
   assert(!primary(copy)||primary(copy).cleared<copy.time-6);
   const retry=restoreCheckpoint(s);
   assert.equal(retry.ground.stage,'taxi');
   assert.equal(primary(retry).start,null);
  }
 }
 assert(cutTested);
 const m=primary(s);
 assert(m.cleared&&s.ground.stage==='taxi'&&!s.result);
 assert(m.cleared-m.start<=m.clear+.02);
 for(const t of [27,20,7,22]){
  const q=recording.sample(0,m.start+t);
  assert.equal(runwayPose(q.recordedRunways.find(p=>p.id===m.id),q.time).phase,runwayPose(m,m.start+t).phase);
 }
 for(const key of ['ground','airline','atc','mission','radio','result','taxiAssessment','x','z','time'])
  assert(isDeepStrictEqual(s[key],baseline[key]),key);
 assert(isDeepStrictEqual(s.traffic.blocks,baseline.traffic.blocks));
});

test('runway slots: an accelerating direct approach consumes reserve without moving or dropping the lead',()=>{
 const s=runwayFixture('daxing',true),m=approachLead(s);
 assert(m.start>0);
 let previous=runwayPose(m,s.time);
 for(let i=0;i<540&&s.z>150;i++){
  s.velocity.z=Math.max(-250,s.velocity.z-.8);
  s.z+=s.velocity.z*.1;
  step(s);
  assert.equal(primary(s),m);
  const next=runwayPose(m,s.time);
  assert(Math.hypot(next.x-previous.x,next.z-previous.z)<7);
  previous=next;
 }
 assert(s.z<=150&&s.time-m.cleared>6);
 assert.equal(previous.phase,'clear');
});

test('runway slots: reciprocal ownership, parallel overlap, timed crossing and persistent exit',()=>{
 const [left,right]=runwayFixture('kansai',false).traffic.runways;
 assert(left.primary&&!right.primary);
 const a={...left,start:0},b={...right,start:0};
 assert(!runwayConflict(a,b));
 const opposite=primary(runwayFixture('kansai@24L',false));
 assert.equal(a.strip,opposite.strip);
 assert(runwayConflict(a,{...opposite,start:26}));
 assert(!runwayConflict(a,{...opposite,start:34}));
 // Both centres reach the crossing at the same roll time. Moving the
 // crossing slot later allows overlapping rolls with clear intersections.
 const cross={...b,station:a.station,frame:{x:-600,z:-600,yaw:Math.PI/2}};
 assert(runwayConflict(a,cross));
 assert(!runwayConflict(a,{...cross,start:16}));
 const landing=approachLead(runwayFixture('lga',true));
 assert.equal(landing.kind,'arrival');
 assert(runwayConflict(landing,{...landing,strip:'other',start:landing.start+100}));
});

test('runway slots: repeated releases wait for an unseen origin, remain bounded and never reuse IDs',()=>{
 const s=runwayFixture('kansai',false),d=departureOf(s);
 Object.assign(s,d.handoff,{yaw:0});
 Object.assign(s.ground,{stage:'taxi',routeIndex:1});
 const first=primary(s);
 first.start=s.time;
 runwayView(s,()=>true);
 step(s,350);
 assert(first.cleared&&s.traffic.runways.filter(m=>m.primary).length===1);
 runwayView(s,()=>false);
 step(s,4);
 const pair=s.traffic.runways.filter(m=>m.primary);
 assert.equal(pair.length,2);
 assert(pair[1].start>=first.cleared+6&&pair[1].id!==first.id);
 const ids=new Set();
 for(let i=0;i<400;i++){
  step(s,10);
  const list=s.traffic.runways;
  assert(list.length<=12);
  for(const m of list)ids.add(m.id);
  assert.equal(new Set(list.map(m=>m.id)).size,list.length);
 }
 assert(ids.size>12);
 assert(!s.traffic.runways.includes(first));
});

test('runway slots: actual crossing traffic clears LaGuardia and independent departures overlap at both parallel airports',()=>{
 for(const id of ['lga','kansai','xiaoshan']){
  const s=runwayFixture(id,true);
  while(s.z>6200){s.z-=8;step(s);}
  const list=s.traffic.runways;
  const lead=primary(s),other=list.find(m=>!m.primary);
  assert(lead&&other,id);
  assert(!runwayConflict(lead,other),id);
  if(id==='lga'){
   assert.equal(other.strip,'13/31');
   const before=runwayPose(other,other.start),after=runwayPose(other,other.start+21);
   assert(before.x<0&&after.x>0);
   assert(lead.start<other.start);
  }else assert(Math.abs(lead.start-other.start)<lead.clear);
 }
});

test('runway slots: JFK rotated approach, exit and following departure keep the crossing and parking stand clear',()=>{
 const s=runwayFixture('jfk',true),seen=new Set();
 const surface=activePavement(airportOf(s));
 let previous=[];
 while(s.z>150){
  s.z-=8;
  step(s);
  const list=s.traffic.runways;
  for(const m of list){
   const p=runwayPose(m,s.time);
   if(!seen.has(m.id)){
    assert(Math.hypot(p.x-s.x,p.z-s.z)>m.horizon+90);
    assert(hasRunwayWindow(runwayWindow(s),m.clear));
    for(const other of previous)assert(!runwayConflict(m,other),m.id+' / '+other.id);
    seen.add(m.id);
   }
   if(!p.height)for(const [x,z] of [[-3,2.3],[3,2.3],[0,-12.3]]){
    const q=offset(p,x,z);
    assert(surface(q.x,q.z),m.id+' gear at '+s.time);
   }
   for(const q of list){
    if(q.id>=m.id)continue;
    const other=runwayPose(q,s.time);
    assert(Math.hypot(p.x-other.x,p.z-other.z,p.height-other.height)>52);
   }
  }
  previous=list.slice();
 }
 const list=s.traffic.runways,arrival=list.find(m=>!m.primary&&m.kind==='arrival');
 assert(arrival&&arrival.cleared);
 assert(list.some(m=>m.strip===arrival.strip&&m.kind==='departure'&&m.start>=arrival.cleared+6));
 assert(list.every(m=>s.time-m.cleared>6));
});
