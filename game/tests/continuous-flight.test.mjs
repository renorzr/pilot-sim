import test from'node:test';import assert from'node:assert/strict';import * as THREE from'three';
import{createFlight,advanceFlight,selectArrivalClearance,restoreCheckpoint,saveCheckpoint,skipCruise,FT,KT}from'../src/flight.js';
import{refreshAirData}from'../src/sim/aerodynamics.js';
import{sampleWeather}from'../src/sim/weather.js';
import{airportOf,runwayOf}from'../src/airports/registry.js';
import{canSkipCruise,beforeAirlinePhysics}from'../src/missions/airline.js';
import{geoDistance,geoBearing,geoMove,geoTrack,rotateFlightVector}from'../src/missions/route-geography.js';
import{startContinuousRoute,observeContinuousMotion,rebaseContinuousArrival}from'../src/missions/continuous-route.js';
import{arrivalNavigation,navigationTerrainFloor}from'../src/missions/airline-navigation.js';
import{createCruiseTransition,advanceCruiseTransition,commitCruiseTransition}from'../src/views/cruise-transition.js';
import{FlightCameraRig}from'../src/views/camera-rig.js';
import{createViewState}from'../src/views/view-state.js';
import{FlightRecording}from'../src/replay/flight-recording.js';
import {regionTerrain} from '../src/terrain/region-terrain.js';
import{terrainConfig,surfaceHeight,waterAt,terrainRadioAltitude}from'../src/terrain/heightfield.js';
import{createRadio,queueRadio,updateRadio}from'../src/comms/radio.js';
import{pilotInput}from'./pilot.mjs';
import{IntegratedFixtures}from'./helpers/integrated-fixtures.mjs';
const prefixes=new IntegratedFixtures();
const prefixSpec=id=>({scenario:'continuous-short-skip-v1',aircraft:'a320',runway:'mission-default',levelId:id,dt:.02,driver:'pilotInput/skip-false',weather:'mission-default',seed:'mission-default',faults:'none',pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g'});
const start=id=>createFlight(null,{randomEvents:false,levelId:id,pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g'});
const shortPrefix=id=>prefixes.get(prefixSpec(id),()=>fly(start(id),canSkipCruise,1200));
const enrouteSpec=()=>({...prefixSpec('pkx-hgh'),scenario:'continuous-enroute-50km-v1'});
const fly=(s,predicate,max=9000)=>{
 let shortCaptured=false,enrouteCaptured=false;
 for(let i=0;i<max*50&&!predicate(s)&&!s.result;i++){
  if(!shortCaptured&&s.levelId==='lga-jfk'&&canSkipCruise(s)){prefixes.remember(prefixSpec('lga-jfk'),s);shortCaptured=true;}
  if(!enrouteCaptured&&s.levelId==='pkx-hgh'&&s.airline.navigation.kind==='enroute'&&s.airline.navigation.travelled>50000&&canSkipCruise(s)){prefixes.remember(enrouteSpec(),s);enrouteCaptured=true;}
  advanceFlight(s,pilotInput(s,{skip:false}),.02);
 }
 assert(predicate(s),JSON.stringify({result:s.result,time:s.time,phase:s.airline.phase,nav:s.airline.navigation}));return s;
};
for(const id of['lga-jfk','jfk-lga','pkx-hgh'])test(id+': physical takeoff, uninterrupted flight, genuine approach gates, landing and parking require no cruise skip',()=>{
 const s=start(id);fly(s,s=>!!s.result);assert(s.result.levelCleared,JSON.stringify(s.result));assert.equal(s.airline.cruiseSkipped,false);assert.equal(s.airline.arrivalMode,'continuous');assert(s.airline.departureRouteEvidence.endPassed);assert.equal(s.gates.length,2);assert(s.gates.every(g=>g.passed&&!g.preset));assert.equal(s.ground.stage,'parked');assert(s.airline.landingEvidence.valid);assert(!s.terrain.events.some(e=>e.level>0));
 if(s.airline.profile.short){assert(!s.radio.fired['cruise-climb']);assert(s.maxAltitude*FT<6000);}else{assert(s.radio.fired['cruise-climb']);assert(s.maxAltitude*FT>32000);assert(s.airline.enrouteEvidence.travelled>900000);}
});
test('Pudong 16L short clearance produces a high-side join and longer vectors restore stable gates',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'sha-pvg',runways:{hongqiao:'36R',pudong:'16L'}});
 fly(s,s=>s.airline.phase==='arrival'&&!!s.airline.approachClearance,2000);
 const nav=s.airline.navigation,originalDistance=nav.pathPerformance.length+nav.joinDistance;
 const restricted=structuredClone(s),fix=restricted.airline.navigation.points.at(-1);
 Object.assign(fix,{id:'TEST FIX',minMSL:3000,speedLimit:220});
 assert(!selectArrivalClearance(restricted,'short'));assert.equal(fix.minMSL,3000);assert.equal(fix.speedLimit,220);
 const terrain=structuredClone(s);terrain.atc.terrainFloorFt=4000;
 assert(!selectArrivalClearance(terrain,'short'));assert(/地形/.test(terrain.airline.approachClearance.reason));
 const originalMotion={x:s.x,z:s.z,y:s.y,velocity:{...s.velocity}};
 assert(selectArrivalClearance(s,'short'),s.airline.approachClearance.reason);
 const readback=restoreCheckpoint(s);
 assert.equal(readback.airline.approachClearance.status,'short');
 assert.deepEqual({x:s.x,z:s.z,y:s.y,velocity:s.velocity},originalMotion);
 assert(s.airline.approachClearance.distance+1000<originalDistance);
 fly(s,s=>s.mode==='landing'&&s.locCaptured,900);
 assert(!s.gsCaptured&&s.glideDeviation>.14&&/高于下滑道/.test(s.ilsCapture.reason));
 const visits=structuredClone(nav.captures);
 assert(selectArrivalClearance(s,'extended'),s.airline.approachClearance.reason);
 assert.deepEqual(nav.captures,visits);assert.equal(nav.reclearanceOrigin.index,visits.length);
 assert.equal(nav.points.at(-1).z,24500);
 assert(nav.points.at(-1).alt>=navigationTerrainFloor(s.airportId,nav.points.at(-1),{x:0,z:6500}));
 assert(!s.locCaptured&&!s.gsCaptured);
 fly(s,s=>s.gates.length===2,1000);
 assert(s.locCaptured&&s.gsCaptured);assert(s.gates.every(g=>g.passed&&!g.preset));
 assert(!s.routeProtection.warning&&!s.terrain.events.some(e=>e.level>0));
});
test('an en-route player-requested skip uses remaining distance and preserves actual departures, mass, health and the selected cast',()=>{
 const s=prefixes.get(enrouteSpec(),()=>fly(start('pkx-hgh'),s=>s.airline.navigation.kind==='enroute'&&s.airline.navigation.travelled>50000&&canSkipCruise(s)));const before={weight:s.weight,health:s.engines.map(e=>e.health),pilot:s.radio.pilotVoice,departure:structuredClone(s.airline.departureRouteEvidence)},p=createCruiseTransition(s);assert(p);assert(p.radio.pending.every(l=>l.event!=='cruise-climb'));for(let i=0;i<1000&&(p.phase!=='black'||p.radio.active||p.radio.pending.length||p.source.time+p.elapsed<p.radio.readyAt);i++)advanceCruiseTransition(p,.1);assert(commitCruiseTransition(p,s));assert(s.airline.skippedCruiseSeconds<s.airline.distanceKm/830*3600);assert.equal(s.airline.arrivalMode,'skipped');assert.equal(s.weight,before.weight);assert.deepEqual(s.engines.map(e=>e.health),before.health);assert.equal(s.radio.pilotVoice,before.pilot);assert.deepEqual(s.airline.departureRouteEvidence,before.departure);
});
test('short skip dialogue uses terminal routing phrases and contains no FL330 clearance',()=>{
 const s=shortPrefix('lga-jfk'),p=createCruiseTransition(s);assert(p);const lines=[p.radio.active,...p.radio.pending].filter(Boolean);assert(lines.length>=2);assert(lines.every(l=>l.event==='enroute-continue'&&!/三万|three three zero/.test(l.text)));
});
test('arrival waits for accepted scenery readiness without teleporting or silently skipping',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'lga-jfk'});for(let i=0;i<1200*50&&!s.airline.waitingForArrival&&!s.result;i++)advanceFlight(s,pilotInput(s,{skip:false}),.02,{canEnterArrival:()=>false});assert(s.airline.waitingForArrival);assert.equal(s.airportId,'lga');const before={x:s.x,y:s.y,z:s.z,time:s.time};for(let i=0;i<300*50&&!s.result;i++)advanceFlight(s,pilotInput(s,{skip:false}),.02,{canEnterArrival:()=>false});assert(!s.result,JSON.stringify(s.result));assert(s.airline.navigation.holding);assert(s.time>before.time&&Math.hypot(s.x-before.x,s.z-before.z)>50);assert(!s.airline.cruiseSkipped);advanceFlight(s,pilotInput(s,{skip:false}),.02,{canEnterArrival:()=>true});assert.equal(s.airportId,'jfk');assert.equal(s.airline.arrivalMode,'continuous');
});
test('spherical navigation crosses the date line by the short route and observed displacement cannot grant free distance',()=>{
 const a={longitude:179.9,latitude:35},b=geoMove(a,90,40000);assert(b.longitude<0);assert(Math.abs(geoDistance(a,b)-40000)<1e-5);assert(geoBearing(a,b)>89&&geoBearing(a,b)<91);const mid=geoMove(a,geoBearing(a,b),20000),track=geoTrack(a,b,mid);assert(Math.abs(track.cross)<.01);assert(Math.abs(track.along-20000)<.01);
 const s=createFlight(null,{randomEvents:false,levelId:'lax-kix'});startContinuousRoute(s,arrivalNavigation('lax','kansai'));s.airline.navigation.geo={...a};const p={x:s.x,y:s.y,z:s.z};observeContinuousMotion(s,p);assert.deepEqual(s.airline.navigation.geo,a);s.x+=100;observeContinuousMotion(s,p);assert(Math.abs(geoDistance(a,s.airline.navigation.geo)-100)<1e-4);assert(Math.abs(s.airline.navigation.travelled-100)<1e-8);
});
// Isolated frame/camera fixtures below, not evidence of completed flights.
test('runway-frame handoff preserves geography, MSL, velocity, airspeed, attitude, physical controls, time and failures',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'lga-jfk'});s.airborne=true;s.x=12000;s.z=-18000;s.y=runwayOf(s).ground+5000/FT;s.yaw=.74;s.pitch=.05;s.roll=.08;s.velocity={x:80,y:-.7,z:-65};s.engines[0].health=.7;s.systems.ils.glideSlope=false;refreshAirData(s);const ap=airportOf(s),geo=ap.unproject(s.x,s.z),msl=s.y+ap.elevationM,old=structuredClone(s),wind=sampleWeather(s.weather,s,s.time).wind;rebaseContinuousArrival(s);refreshAirData(s);const now=airportOf(s).unproject(s.x,s.z);assert(geoDistance(geo,now)<.001);assert(Math.abs(s.y+airportOf(s).elevationM-msl)<1e-9);assert(Math.abs(Math.hypot(...Object.values(old.velocity))-Math.hypot(...Object.values(s.velocity)))<1e-9);assert(Math.abs(s.speed-old.speed)<1e-8);assert.equal(s.pitch,old.pitch);assert.equal(s.roll,old.roll);assert.equal(s.time,old.time);assert.deepEqual(s.engines,old.engines);assert.deepEqual(s.controls,old.controls);assert.deepEqual(s.systems,old.systems);const transformed=rotateFlightVector(wind,s.airline.frameHandoff.angle),actual=sampleWeather(s.weather,s,s.time).wind;assert(Math.hypot(transformed.x-actual.x,transformed.y-actual.y,transformed.z-actual.z)<1e-9);
});
test('exterior camera is transformed into the new frame rather than restarted',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'lga-jfk'});s.x=12000;s.z=-18000;s.y=1500;s.airborne=true;const view=createViewState('exterior'),old=new FlightCameraRig(new THREE.PerspectiveCamera(43,1.6,.7,90000),{heightAt:()=>0});old.update(s,view,.016);const pose=old.relativePose();rebaseContinuousArrival(s);const rig=new FlightCameraRig(new THREE.PerspectiveCamera(43,1.6,.7,90000),{heightAt:()=>0});rig.seedRelative(pose,s,s.airline.frameHandoff.angle,view);const expected=rotateFlightVector(pose.offset,s.airline.frameHandoff.angle);assert(rig.camera.position.distanceTo(new THREE.Vector3(s.x+expected.x,s.y+expected.y,s.z+expected.z))<1e-9);const before=rig.camera.position.clone();rig.update(s,view,0);assert(rig.camera.position.distanceTo(before)<1e-8);
});
test('controller handoff preserves the speaker of in-flight transmissions and gives new lines the destination controller',()=>{
 const s={time:0,airline:{},radio:createRadio({pilotVoice:'h',towerVoice:'e'})};queueRadio(s,'cruise-ready');updateRadio(s);assert.equal(s.radio.active.speakerVoice,'e');s.radio.towerVoice='j';queueRadio(s,'destination-established');assert.equal(s.radio.active.speakerVoice,'e');assert(s.radio.pending.filter(l=>l.event==='destination-established'&&l.role==='tower').every(l=>l.speakerVoice==='j'));
});
test('full-flight recording retains continuous geography across the date line without changing old trajectory strides',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'lax-kix'}),r=new FlightRecording();s.time=1;s.airline.continuous=true;s.airline.phase='enroute';s.airline.navigation={kind:'enroute',geo:{longitude:179.9,latitude:35}};r.observe(s);s.time=1.1;s.airline.navigation.geo.longitude=180.1;r.observe(s);const mid=r.sample(0,1.05);assert.equal(mid.airline.navigation.kind,'enroute');assert(Math.abs(mid.airline.navigation.geo.longitude-180)<1e-9);assert(mid.airline.continuous);assert(r.stats().bytes>=r.segments[0].chunks[0].route.byteLength);
});
test('far continuous scenery and contact heights share the same global relief',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'pkx-hgh'}),region=regionTerrain(s),msl=-airportOf(s).elevationM;
 s.airline.continuous=true;s.z=0;
 // The old 70 km fallback probe now lies inside Daxing's regional DEM.
 s.x=terrainConfig(s).width+10000;
 assert.equal(region.sample(s.x,s.z).msl,62);
 assert.equal(surfaceHeight(s.x,s.z,s),msl+62);
 s.x=region.grid.halfWidth+1;
 assert.equal(region.sample(s.x,s.z),null);
 assert.equal(surfaceHeight(s.x,s.z,s),msl+region.grid.extended(s.x,s.z).msl);
});

test('live arrival promotion preserves surface MSL, water and radio altitude at the handoff',()=>{
 const classifications=new Set();
 for(const [levelId,runways,bearing] of [['pkx-hgh',{xiaoshan:'06'},270],['lga-jfk',{jfk:'22L'},180]]){
  const s=createFlight(null,{levelId,runways,randomEvents:false});
  const a=s.airline,to=airportOf(a.destination);
  const geo=geoMove(to.data.airport,bearing,a.profile.handoffRadius-1);
  startContinuousRoute(s,arrivalNavigation(a.origin,a.destination),geo);
  Object.assign(s,{airborne:true,y:3000,velocity:{x:20,y:-1,z:-115}});
  refreshAirData(s);
  const snapshot=()=>{
   const h=surfaceHeight(s.x,s.z,s);
   return {msl:h+airportOf(s).elevationM,water:waterAt(s.x,s.z,s,h),radio:terrainRadioAltitude(s)};
  };
  const before=snapshot();
  beforeAirlinePhysics(s,{checkpoint:()=>{}});
  assert.equal(a.navigation.kind,'arrival');
  assert.equal(s.airportId,to.id);
  const after=snapshot();
  assert(Math.abs(before.msl-after.msl)<.01,levelId);
  assert(Math.abs(before.radio-after.radio)<.01,levelId);
  assert.equal(before.water,after.water,levelId);
  classifications.add(after.water);
 }
 assert.equal(classifications.size,2);
});

test('continuous arrival and explicit route skip install the same selected-runway wind',()=>{
 const make=()=>createFlight(null,{randomEvents:false,levelId:'lga-jfk',runways:{jfk:'22L'}});
 const s=make(),a=s.airline,destination=airportOf(a.destination);
 const entry=arrivalNavigation(a.origin,a.destination).entry;
 startContinuousRoute(s,arrivalNavigation(a.origin,a.destination));
 a.navigation.geo=destination.unproject(entry.x,entry.z);
 Object.assign(s,{airborne:true,gear:false,gearPosition:0,flaps:0,flapPosition:0,y:runwayOf(s).ground+5000/FT,velocity:{x:20,y:-1,z:-115}});
 refreshAirData(s);
 a.stableSeconds=4;
 s.engines.forEach(e=>{e.status='running';e.master=true;});
 const skipped=structuredClone(s);
 const velocity={...s.velocity},ias=s.airData.ias;
 beforeAirlinePhysics(s,{checkpoint:()=>{}});
 assert.equal(s.runwayId,'22L');
 assert.equal(a.arrivalMode,'continuous');
 assert.deepEqual(s.velocity,rotateFlightVector(velocity,a.frameHandoff.angle));
 refreshAirData(s);
 assert(Math.abs(ias-s.airData.ias)<1e-9);
 assert.equal(s.airData.approachWindStrength,0);

 assert(skipCruise(skipped));
 assert.equal(skipped.weather.approach,undefined);
 for(let i=0;i<3000&&skipped.airline.phase==='arrival-preview';i++)advanceFlight(skipped,{},.025);
 assert.equal(skipped.airline.phase,'arrival');
 const profile=state=>{const {installedAt,...config}=state.weather.approach;return config;};
 assert.deepEqual(profile(skipped),profile(s));
 assert(skipped.weather.approach.installedAt>0);
 assert.equal(skipped.airData.approachWindStrength,0);
});

test('continuous arrival checkpoint retains faults, departure evidence and rotated local wind',()=>{
 const s=createFlight(null,{eventSeed:73,levelId:'lga-jfk',weather:{ambientTurbulence:0,gust:{seed:91,amplitude:1.3},
  shear:{base:400,depth:500,delta:{x:2,y:.1,z:1}}}});
 assert.equal(s.weather.ambientTurbulence,0);
 const a=s.airline,destination=airportOf(a.destination),navigation=arrivalNavigation(a.origin,a.destination);
 startContinuousRoute(s,navigation);
 a.navigation.geo=destination.unproject(navigation.entry.x,navigation.entry.z);
 Object.assign(s,airportOf(s).project(a.navigation.geo.longitude,a.navigation.geo.latitude));
 Object.assign(s,{airborne:true,y:runwayOf(s).ground+5000/FT,velocity:{x:20,y:-1,z:-115}});
 s.weather.disturbances.push({x:s.x,z:s.z,radiusX:400,radiusZ:800,base:1800,top:2400,wind:{x:-1,y:.2,z:.7}});
 s.systems.ils.glideSlope=false;
 s.mission.events.push({type:'fault',time:s.time});
 s.engines[0].status='failed';
 const departure=structuredClone(a.departureRouteEvidence),wind=sampleWeather(s.weather,s,s.time).wind;
 refreshAirData(s);
 beforeAirlinePhysics(s,{checkpoint:saveCheckpoint});
 const r=restoreCheckpoint(s);
 assert.equal(r.airline.arrivalMode,'continuous');
 assert.equal(r.airline.eventPlan.seed,73);
 assert.equal(r.airline.navigation.kind,'arrival');
 assert(r.radio.fired['destination-established']);
 assert.deepEqual(r.airline.departureRouteEvidence,departure);
 assert.deepEqual(r.mission.events,s.mission.events);
 assert.equal(r.engines[0].status,'failed');
 assert.equal(r.systems.ils.glideSlope,false);
 assert.equal(r.weather.gust.seed,91);
 assert.deepEqual(r.weather.approach,s.weather.approach);
 const rotated=rotateFlightVector(wind,r.airline.frameHandoff.angle),actual=sampleWeather(r.weather,r,r.time).wind;
 for(const axis of ['x','y','z'])assert(Math.abs(rotated[axis]-actual[axis])<1e-8);
});

test('continuous arrival adopts the independent destination light at handoff, never while waiting',()=>{
 const draws=[.5,0];
 const s=createFlight(null,{levelId:'pkx-sin',eventSeed:2,lightingRandom:()=>draws.shift()});
 const a=s.airline,to=airportOf(a.destination),nav=arrivalNavigation(a.origin,a.destination);
 startContinuousRoute(s,nav,to.unproject(nav.entry.x,nav.entry.z));
 beforeAirlinePhysics(s,{checkpoint:saveCheckpoint,canEnterArrival:()=>false});
 assert(a.waitingForArrival);
 assert.equal(s.timeOfDay,'night');
 beforeAirlinePhysics(s,{checkpoint:saveCheckpoint});
 assert.equal(a.arrivalMode,'continuous');
 assert.equal(s.timeOfDay,'day');
 assert.equal(restoreCheckpoint(s).timeOfDay,'day');
});
