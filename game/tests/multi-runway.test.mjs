import{AIRLINE_AIRCRAFT,missionSupportsAircraft}from'../src/missions/aircraft-selection.js';
import{taxiHandoff}from'../../ops/lib/runway-ground.mjs';
import{readRunwayChoices,saveRunwayChoices}from'../src/airports/runway-selection.js';
import{test}from'node:test';import assert from'node:assert/strict';
import{AIRPORTS,airportOf,airportRunwayId,airportBaseId,runwayOptions,runwayOf}from'../src/airports/registry.js';
import{createFlight,restoreCheckpoint,skipCruise,advanceFlight,setLever,saveCheckpoint}from'../src/flight.js';
import{departureOf,afterGroundPhysics,groundTarget,skipTaxi,taxiPoints}from'../src/missions/ground.js';
import{ARRIVAL_TAXI}from'../src/missions/taxi-in.js';
import{surfaceHeight}from'../src/terrain/heightfield.js';
import{AIRLINE_ROUTES,getLevel}from'../src/missions/catalog.js';
import{initialDeparture}from'../src/missions/departure-procedures.js';
import{sceneryFrame}from'../src/regions/scenery-frame.js';
const all=AIRPORTS.flatMap(base=>runwayOptions(base.id).map(option=>({base,option,id:airportRunwayId(base.id,option.id)})));
test('all eleven airports expose both ends of every source runway without changing default frames',()=>{assert.equal(all.length,66);for(const base of AIRPORTS){assert(runwayOptions(base.id).length>=4);assert.equal(airportOf(airportRunwayId(base.id,base.runway.id)),base);}for(const{base,option,id}of all){const airport=airportOf(id),source=base.data.runways.find(r=>r.ends.some(e=>e.id===option.id)),thresholdEnd=source.ends.find(e=>e.id===option.id),otherEnd=source.ends.find(e=>e.id!==option.id),threshold={...thresholdEnd,...thresholdEnd.threshold},other={...otherEnd,...otherEnd.threshold},a=airport.project(threshold.longitude,threshold.latitude),b=airport.project(other.longitude,other.latitude);assert(Math.hypot(a.x,a.z)<.001,id);assert(Math.abs(b.x)<.001,id);if(thresholdEnd.declaredDistances)assert.equal(airport.runway.length,thresholdEnd.declaredDistances.lda);else assert(Math.abs(b.z+airport.runway.length)<.001,id);assert.equal(airportBaseId(id),base.id);assert.equal(airportOf(id),airport);const frame=sceneryFrame(airport,base),back=sceneryFrame(base,airport),p=back.point(frame.point({x:137,z:942}));assert(Math.hypot(p.x-137,p.z-942)<.001,id);}});
test('sixty-six approach presets and checkpoints retain their selected runway, datum and weather heading',()=>{for(const{base,option,id}of all){const s=createFlight(null,{levelId:base.id+'-landing',runwayId:option.id});assert.equal(s.airportId,id);assert.equal(runwayOf(s).id,option.id);assert.equal(s.weather.referenceHeading,runwayOf(s).heading);assert.equal(restoreCheckpoint(s).airportId,id);assert.equal(surfaceHeight(0,-300,s),.06);assert.equal(s.locCaptured,false);}});
test('all available takeoff directions share source navigation, entry geometry and protected holding anchors',()=>{let count=0;for(const{base,option,id}of all){const d=departureOf(id);if(!d)continue;count++;const s=createFlight(null,{levelId:base.id+'-takeoff',runwayId:option.id});assert.equal(s.ground.stage,'gate',id);assert.equal(d.runwayId,option.id);assert.equal(d.airportId,id);assert(Math.abs(surfaceHeight(s.x,s.z,s))<.2,id);assert(Math.hypot(d.taxiPoints.at(-1).x-d.hold.x,d.taxiPoints.at(-1).z-d.hold.z)<.2,id);assert(Math.hypot(d.entryPoints[0].x-d.hold.x,d.entryPoints[0].z-d.hold.z)<.2,id);assert(Math.abs(d.lineup.x)<.01);assert(d.lineup.remainingRunwayM>1100);assert(d.entryPoints.length>3);if(id.includes('@'))assert(d.notes.some(n=>n.includes('game estimates')));}assert.equal(count,64);});
test('driving each generated entry centreline is accepted by the same taxi deviation assessment',()=>{for(const{base,option,id}of all.filter(r=>r.id.includes('@'))){const d=departureOf(id);if(!d)continue;const s=createFlight(null,{levelId:base.id+'-takeoff',runwayId:option.id});s.ground.stage='lineup';s.ground.entryCleared=true;s.ground.entryIndex=1;s.throttle=0;s.brake=false;s.x=d.hold.x;s.z=d.hold.z;s.yaw=d.hold.yaw;for(const p of d.entryPoints.slice(1)){const old={x:s.x,z:s.z};s.x=p.x;s.z=p.z;s.yaw=Math.atan2(p.x-old.x,old.z-p.z);s.time+=.1;afterGroundPhysics(s,old,.1,{checkpoint(){}});assert.equal(s.result,null,id+': '+s.result?.title);assert.equal(s.ground.offRouteSeconds,0,id);}assert(s.ground.manualEntryDistance>120,id);}});
test('airline selection keeps independent departure and arrival frames; fixed historical missions ignore planner runway choices',()=>{const level=AIRLINE_ROUTES.find(r=>r.origin==='hongqiao'&&r.destination==='pudong'),s=createFlight(null,{randomEvents:false,levelId:level.id,runways:{hongqiao:'36R',pudong:'16L'}});assert.equal(s.airportId,'hongqiao@36R');assert.equal(s.airline.destination,'pudong@16L');assert(s.radio.towerVoices['pudong@16L']);assert(s.airline.navigation.procedure.id.includes('36R'));for(const id of['history-qf32','history-sichuan8633']){const s=createFlight(null,{randomEvents:false,levelId:id,runways:{changi:'02R',shuangliu:'20R'}});assert(!s.airportId.includes('@'));}});
test('additional runways use explicit simulator vectors rather than another runway published SID',()=>{for(const{id}of all.filter(r=>r.id.includes('@'))){const airport=airportOf(id),p=initialDeparture(airport,123);assert.equal(p.simulated,true);assert.equal(p.legs[0].headingTrue,airport.runway.heading);assert.equal(p.legs[0].kind,'altitude');assert(p.clearanceMSL>=airport.elevationM/.3048+2999);}});
test('arrival alternatives exist independently of takeoff availability',()=>{assert(ARRIVAL_TAXI['lga@22']);assert.equal(departureOf('lga@22'),undefined);assert.equal(departureOf('shuangliu@20L'),undefined);assert.throws(()=>createFlight(null,{levelId:'lga-takeoff',runwayId:'22'}),/No connected departure/);assert.throws(()=>airportRunwayId('hongqiao','99'));});

test('runway preferences tolerate corrupt/denied storage and discard obsolete choices',()=>{for(const text of['null','[]','broken','42'])assert.deepEqual(readRunwayChoices({getItem:()=>text}),{});assert.deepEqual(readRunwayChoices({getItem:()=>JSON.stringify({hongqiao:'36R',pudong:'99',unknown:'17R'})}),{hongqiao:'36R'});assert.deepEqual(readRunwayChoices({getItem(){throw Error('denied');}}),{});assert.doesNotThrow(()=>saveRunwayChoices({setItem(){throw Error('denied');}},{hongqiao:'36R'}));});

test('source taxi routes remain outside the finite active-runway incursion strip before entry clearance',()=>{for(const{base,option,id}of all.filter(r=>r.id.includes('@'))){const d=departureOf(id);if(!d)continue;const s=createFlight(null,{levelId:base.id+'-takeoff',runwayId:option.id});s.ground.stage='taxi';s.airData.groundSpeed=0;for(let i=1;i<d.taxiPoints.length;i++){const a=d.taxiPoints[i-1],b=d.taxiPoints[i];s.yaw=Math.atan2(b.x-a.x,a.z-b.z);for(let t=0;t<=1;t+=.1){s.x=a.x+(b.x-a.x)*t;s.z=a.z+(b.z-a.z)*t;s.ground.incursionSeconds=0;s.time+=.2;afterGroundPhysics(s,{x:s.x,z:s.z},.2,{checkpoint(){}});assert.equal(s.result,null,`${id} segment ${i}: ${s.result?.title}`);}}}});

test('selected-runway radio uses matching intact runway units in both languages and retains the chosen speakers',async()=>{const{queueRadio}=await import('../src/comms/radio.js'),{radioPhrasePlan,RADIO_PHRASES,radioPhrasePrefetch}=await import('../src/comms/phrases.js');for(const{base,option,id}of all.filter(r=>r.id.includes('@'))){const s=createFlight(null,{levelId:base.id+'-landing',runwayId:option.id,pilotVoice:'h',towerVoice:'e'}),label=option.id.replace(/^(\d)([LRC]?)$/,'0$1$2');for(const event of['taxi','holding','lineup','takeoff','approach','reapproach','final','base']){assert(queueRadio(s,event),`${id}:${event}`);for(const line of s.radio.pending.filter(l=>l.event===event)){assert(line.clip.startsWith('rwy-'+label.toLowerCase()+'-'));assert.equal(line.speakerVoice,line.role==='pilot'?'h':'e');for(const language of['zh','en']){const plan=radioPhrasePlan(line.clip,language,line.speakerVoice);assert(plan,`${id}:${language}:${event}`);assert.equal(plan.runwayId,label);assert.equal(plan.parts.length,3);const unit=RADIO_PHRASES[plan.parts[2]];assert.equal(unit.intonation??(/[。.!?！？]\s*$/.test(unit.text)?'end':'continue'),'end');assert.equal(plan.role,line.role);assert.equal(plan.source.kind,'assembled');}}}assert(radioPhrasePrefetch(s).some(p=>p.runwayId===label));assert(radioPhrasePrefetch(s).filter(p=>p.group==='runways').every(p=>p.runwayId===label));}});

test('continuous destination handoff preserves independent runway choice and geographic position',async()=>{const{rebaseContinuousArrival}=await import('../src/missions/continuous-route.js');const s=createFlight(null,{randomEvents:false,levelId:'sha-pvg',runways:{hongqiao:'36R',pudong:'16L'},pilotVoice:'h',towerVoice:'e'});s.x=12000;s.z=-18000;s.y=1000;s.airborne=true;const before=airportOf(s).unproject(s.x,s.z),msl=s.y+airportOf(s).elevationM;rebaseContinuousArrival(s);const after=airportOf(s).unproject(s.x,s.z);assert.equal(s.airportId,'pudong@16L');assert.equal(s.runwayId,'16L');assert.deepEqual(s.runways,{hongqiao:'36R',pudong:'16L'});assert(Math.abs(before.longitude-after.longitude)<1e-7);assert(Math.abs(before.latitude-after.latitude)<1e-7);assert(Math.abs(s.y+airportOf(s).elevationM-msl)<1e-7);assert.equal(restoreCheckpoint(s).airportId,'hongqiao@36R');});

test('alternate LAX and Shuangliu frames retain static landmark/terminal contact geography',async()=>{const{cityRay}=await import('../src/terrain/city-obstacles.js'),{cityLayout}=await import('../src/airports/city-layout.js'),{shuangliuBuildings}=await import('../src/airports/shuangliu-buildings.js');for(const[baseId,id,object]of[['lax','lax@6L',cityLayout().landmarks[0]],['shuangliu','shuangliu@02L',shuangliuBuildings().find(o=>o.terminal)]]){const base=airportOf(baseId),actual=airportOf(id),frame=sceneryFrame(base,actual),p=frame.point({x:object.cx,z:object.cz}),hit=cityRay({...p,y:object.topY+100},{...p,y:object.baseY-10},id);assert(hit,id);assert.equal(hit.obstacle.id,object.id);}});

test('convex obstacle planes survive selected-runway transforms',async()=>{const{transformObstacle}=await import('../src/regions/scenery-frame.js'),{convexPart,convexEntry}=await import('../src/airports/convex-obstacle.js');const base=airportOf('lax'),actual=airportOf('lax@6L'),frame=sceneryFrame(base,actual),p=convexPart('box',[[-2,0,-2],[2,0,-2],[2,0,2],[-2,0,2],[-2,10,-2],[2,10,-2],[2,10,2],[-2,10,2]],[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]),o=transformObstacle({...p,cx:0,cz:0,width:4,depth:4,angle:0,baseY:0,topY:10},frame),a=frame.point({x:0,y:20,z:0}),b=frame.point({x:0,y:-10,z:0});assert(Math.abs(convexEntry(a,b,o.planes)-1/3)<1e-7);assert.equal(convexEntry(frame.point({x:20,y:20,z:0}),frame.point({x:20,y:-10,z:0}),o.planes),null);});

test('recorded airport-frame identity takes precedence over stale runway readout metadata',()=>{assert.equal(airportOf({airportId:'shuangliu',runwayId:'17L'}).id,'shuangliu');assert.equal(airportOf({airportId:'lax@6L',runwayId:'25R'}).runway.id,'6L');assert.equal(airportOf({id:'lax',runwayId:'6L'}).id,'lax@6L');});

test('LAX A380 service-building clearance remains in the same source geography on alternate runways',()=>{const id='lax@25L',source=airportOf('lax'),actual=airportOf(id),frame=sceneryFrame(actual,source),d=departureOf({airportId:id,aircraft:{model:'a380'}}),points=d.taxiPoints.map(frame.point);assert(points.some(p=>p.kind==='game-widebody-clearance'));const original=departureOf(id).taxiPoints.map(frame.point);for(const p of points.filter(p=>p.kind==='game-widebody-clearance')){const i=original.findIndex((a,i)=>i<original.length-1&&a.x>190&&a.x<210&&original[i+1].x>190&&original[i+1].x<210&&p.z>=Math.min(a.z,original[i+1].z)-.01&&p.z<=Math.max(a.z,original[i+1].z)+.01),a=original[i],b=original[i+1];assert(a&&b);const x=a.x+(b.x-a.x)*(p.z-a.z)/(b.z-a.z);assert(Math.abs(x-p.x-3.5)<.02);assert(p.z<=-1465+.02&&p.z>=-1580-.02);}});

test('a complete selected-runway airline flight retains departure evidence and lands/taxis at the independently selected destination',async()=>{const{flyLevel}=await import('./pilot.mjs'),s=flyLevel(createFlight(null,{randomEvents:false,levelId:'sha-pvg',runways:{hongqiao:'36R',pudong:'16L'},pilotVoice:'h',towerVoice:'e'}),1800);assert(s.result?.levelCleared,JSON.stringify({result:s.result,stage:s.ground?.stage,phase:s.airline.phase,airportId:s.airportId}));assert.equal(s.airline.origin,'hongqiao@36R');assert.equal(s.airline.destination,'pudong@16L');assert.equal(s.airportId,'pudong@16L');assert.equal(s.runwayId,'16L');assert(s.airline.departureEvidence.takeoffCleared);assert(s.airline.departureEvidence.manualEntryDistance>120);assert(s.landed&&s.airline.phase==='complete');assert(s.gates.every(g=>g.passed&&!g.preset));assert(!s.terrain.events.some(e=>e.level>0),JSON.stringify(s.terrain.events));assert(!s.atc.violations.some(e=>e.type==='route'),JSON.stringify(s.atc.violations));});

test('a continuous flight between independent alternate runways captures the transformed arrival and parks without a cruise cut',async()=>{
 const{flySelectedAircraft}=await import('./helpers/selected-aircraft-pilot.mjs');
 const s=flySelectedAircraft(createFlight(null,{randomEvents:false,levelId:'sha-pvg',runways:{hongqiao:'36R',pudong:'16L'}}),{skip:false,max:2400});
 assert(s.result?.levelCleared,JSON.stringify({result:s.result,phase:s.airline.phase,airport:s.airportId}));
 assert.equal(s.airline.arrivalMode,'continuous');assert(!s.airline.cruiseSkipped);assert.equal(s.airportId,'pudong@16L');
 assert.equal(s.airline.frameHandoff.kind,'continuous');assert.equal(s.airline.frameHandoff.from.airportId,'hongqiao@36R');
 assert(s.airline.departureRouteEvidence.captures.every((c,i)=>c.index===i));assert(s.landed&&s.ground.stage==='parked');
 assert(!s.atc.violations.some(e=>e.type==='route'));assert(s.gates.every(g=>g.passed&&!g.preset));
});

function reachStage(s,stage){
 for(let i=0;i<3000&&!s.result&&s.ground.stage!==stage;i++)advanceFlight(s,{},.02);
 assert.equal(s.ground.stage,stage,s.airportId);
}
function assertPose(s,p){
 for(const key of ['x','z','yaw'])assert.equal(s[key],p[key],s.airportId+' '+key);
}
function assertForward(s,p,minCos=.9999){
 const dx=p.x-s.x,dz=p.z-s.z;
 assert(dx*Math.sin(s.yaw)-dz*Math.cos(s.yaw)>minCos*Math.hypot(dx,dz),s.airportId);
}
test('departure heading ignores duplicate vertices but respects a short first leg before a bend',()=>{
 const h={x:0,z:0,yaw:Math.PI},points=[h,h,{x:1,z:0},{x:0,z:-6},{x:30,z:-6}];
 for(const rounded of [false,true])assert.equal(taxiHandoff(h,points,{rounded}).yaw,0);
 assert.equal(h.yaw,Math.PI);
});

for(const base of AIRPORTS)test(base.id+' taxi handoff and checkpoint allow forward roll on every selectable runway',()=>{
 const levelId=base.id+'-takeoff';
 for(const {id,option} of all.filter(r=>r.base===base&&departureOf(r.id))){
  const runwayId=option.id;
  for(const {model} of AIRLINE_AIRCRAFT){
   if(!missionSupportsAircraft(getLevel(levelId),model,{runwayId}))continue;
   const source={airportId:id,aircraft:{model}};
   assertForward({...departureOf(source).handoff,airportId:id},taxiPoints(source)[1]);
  }
  const s=createFlight(null,{levelId,runwayId}),d=departureOf(s);
  assert.equal(s.airportId,id);assertPose(s,d.stand);assertPose(restoreCheckpoint(s),d.stand);
  reachStage(s,'taxi');
  assertPose(s.checkpoint,d.handoff);
  for(const state of [s,restoreCheckpoint(s)]){
   assertPose(state,d.handoff);assertForward(state,groundTarget(state));
   setLever(state,.18);
   for(let i=0;i<1000&&!state.result&&state.ground.distance<5;i++){
    advanceFlight(state,{},.02);
    // The first physics tick can capture vertices within 14 m.
    if(i===0)assertForward(state,groundTarget(state),.95);
   }
   assert.equal(state.result,null,id);assert.equal(state.ground.stage,'taxi');
   assert(!state.ground.skipped&&state.ground.distance>=5,id);
   assert((state.x-d.handoff.x)*Math.sin(d.handoff.yaw)-(state.z-d.handoff.z)*Math.cos(d.handoff.yaw)>4.9,id);
  }
  assert(skipTaxi(s));reachStage(s,'holding');assertPose(s,d.hold);assertPose(restoreCheckpoint(s),d.hold);
 }
});

test('legacy taxi heading is repaired only at the untouched departure checkpoint',()=>{
 const s=createFlight(null,{levelId:'kansai-takeoff',runwayId:'24R'}),d=departureOf(s);
 reachStage(s,'taxi');s.checkpoint.yaw+=Math.PI;
 const restored=restoreCheckpoint(s);
 assertPose(restored,d.handoff);assertPose(restored.checkpoint,d.handoff);
 assert.equal(restored.airData.groundTrack,restored.yaw);
 setLever(restored,.18);
 for(let i=0;i<600;i++)advanceFlight(restored,{steer:.1},.02);
 assert(restored.ground.distance>1);saveCheckpoint(restored,'taxi');
 assertPose(restoreCheckpoint(restored),restored);
});
