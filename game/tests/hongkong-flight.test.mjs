import {HONGKONG_2010} from '../../ops/lib/recorded-airports.mjs';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {flySelectedAircraft} from './helpers/selected-aircraft-pilot.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
import {createFlight,advanceFlight} from '../src/flight.js';import {flyLevel,pilotInput} from './pilot.mjs';import {groundPilot} from './ground-pilot.mjs';import {groundActive} from '../src/missions/ground.js';import {HONGKONG,runwayOptions,runwayOf} from '../src/airports/registry.js';
for(const {id:runwayId} of runwayOptions(HONGKONG))for(const timeOfDay of ['day','night'])for(const levelId of ['hongkong-landing','hongkong-takeoff'])test(`${levelId}/${runwayId}/${timeOfDay}: actual control integration completes without terrain or obstacle impact`,()=>{const s=flyLevel(createFlight(null,{levelId,runwayId,timeOfDay}),1800);assert.equal(s.timeOfDay,timeOfDay);assert(s.result?.levelCleared,JSON.stringify({result:s.result,impact:s.impact,ground:s.ground,nav:s.airline?.navigation}));assert(!s.impact);assert(!s.terrain.events.some(e=>e.level>0));if(s.landed){assert(s.touchdown.z<0&&s.touchdown.z> -runwayOf(s).length);assert(Math.abs(s.touchdown.offset)<2);assert(s.touchdown.checklistConfirmed);assert(s.gates.length===2&&s.gates.every(g=>g.passed&&!g.preset));}});
for(const airport of [HONGKONG,HONGKONG_2010])test(`${airport.data.layoutId}: full N24 taxi uses forces, stops at hold, and waits for separate entry/takeoff clearances`,()=>{const s=departureState(airport,airport.runway.id);for(let i=0;i<90000&&groundActive(s)&&!s.result;i++)advanceFlight(s,groundPilot(s)||{},.02);assert.equal(s.result,null,JSON.stringify(s.impact));assert.equal(s.ground.stage,'ready');assert(!s.ground.skipped);assert(s.ground.distance>3000);assert(s.ground.heldShort&&s.ground.entryCleared&&s.ground.lineupComplete&&s.ground.takeoffCleared);assert(Math.abs(s.x)<6);});
for(const levelId of ['hkg-sin','sin-hkg'])test(`${levelId}: existing route system departs, lands and parks using real force integration`,()=>{const s=flyLevel(createFlight(null,{randomEvents:false,levelId}),3000);assert(s.result?.levelCleared,JSON.stringify({result:s.result,impact:s.impact,stage:s.ground?.stage,nav:s.airline?.navigation}));assert.equal(s.airline.phase,'complete');assert.equal(s.ground.stage,'parked');assert(s.airline.departureEvidence.takeoffCleared);assert(s.airline.landingEvidence.valid);assert(!s.terrain.events.some(e=>e.level>0));});

test('N24 Code E limits reject the A380 instead of inventing stand clearance',()=>{for(const levelId of ['hongkong-takeoff','hongkong-landing','hkg-sin','sin-hkg'])assert.throws(()=>createFlight(null,{levelId,aircraft:{model:'a380'}}),/not calibrated/);for(const model of ['a319','a320'])assert.equal(createFlight(null,{levelId:'hongkong-takeoff',aircraft:{model}}).ground.stand,'N24');});
test('sin-hkg full arrival taxi physically vacates the runway and parks at N24 without a ground cut',()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'sin-hkg'});
 for(let i=0;i<3500*50&&!s.result;i++)advanceFlight(s,s.ground?.arrival?groundPilot(s,{skip:false}):pilotInput(s),.02);
 assert(s.result?.levelCleared,JSON.stringify({result:s.result,impact:s.impact,ground:s.ground}));assert.equal(s.ground.stage,'parked');assert.equal(s.ground.stand,'N24');assert(!s.ground.skipped);assert(s.ground.distance>1000&&s.ground.runwayVacated);assert(s.airline.landingEvidence.valid);assert(!s.impact);
});

function departureState(airport,runwayId){
 const state=airport===HONGKONG
  ?createFlight(null,{levelId:'hongkong-takeoff',runwayId})
  :createFlight('takeoff',{airportId:airport.id,runwayId,aircraft:{model:'a320'}});
 assert.equal(state.airportLayout.layoutId,airport.data.layoutId);
 assert.equal(runwayOf(state).id,runwayId);
 assert.equal(state.ground.stand,'N24');
 return state;
}

// The hold must tolerate actual tyre/suspension settling, not just a point test.
test('all ten layout/runway holding points retain nose clearance through a stopped permission wait',()=>{
 for(const base of [HONGKONG,HONGKONG_2010])for(const option of runwayOptions(base.id)){
  const s=departureState(base,option.id);
  for(let i=0;i<5000&&!s.ground.heldShort&&!s.result;i++)advanceFlight(s,groundPilot(s,{skip:true})||{},.02);
  assert(s.ground.heldShort&&!s.ground.entryCleared,base.id+'/'+option.id);
  const nose=Math.max(...aircraftDefinition(s).geometry.cityEnvelope.longitudinalStations);
  for(let i=0;i<1250&&!s.result;i++){
   advanceFlight(s,{brake:true},.02);
   const noseX=s.x+Math.sin(s.yaw)*nose;
   assert(Math.abs(noseX)>runwayOf(s).width/2+54,base.id+'/'+option.id);
  }
  assert.equal(s.result,null,base.id+'/'+option.id+': '+JSON.stringify(s.result));
  assert(s.ground.entryCleared);
 }
});

for(const levelId of ['sin-hkg','hkg-sin'])test(`${levelId}: Code E A330-342 completes the connected route and full arrival taxi`,()=>{
 const s=flySelectedAircraft(createFlight(null,{randomEvents:false,levelId,aircraft:{model:'a330-342'}}),{taxiSkip:false,max:3500});
 assert(s.result?.levelCleared,JSON.stringify({result:s.result,impact:s.impact,ground:s.ground}));
 assert.equal(s.ground.stage,'parked');assert(!s.ground.skipped);assert(!s.impact);
 assert(s.airline.landingEvidence.valid&&s.gates.every(g=>g.passed&&!g.preset));
 assert(!s.terrain.events.some(e=>e.level>0));
});

// The default end is exercised by the complete airline flights above.
// For the other ends isolate ground control after rollout, as for JFK 31R.
import {initializeTaxiIn} from '../src/missions/taxi-in.js';
import {initializeRunwayContact} from '../src/sim/runway-contact.js';
import {refreshAirData} from '../src/sim/aerodynamics.js';
for(const {id} of runwayOptions(HONGKONG)){
 if(id===HONGKONG.runway.id)continue;
 test('N24 departure taxi without a cut '+id,()=>{
  const s=departureState(HONGKONG,id);
  for(let i=0;i<90000&&groundActive(s)&&!s.result;i++)advanceFlight(s,groundPilot(s)||{},.02);
  const g=s.ground;
  assert.equal(g.stage,'ready',s.result?.title);
  assert(!g.skipped&&!s.impact&&g.heldShort&&g.entryCleared&&g.lineupComplete&&g.takeoffCleared);
  assert(Math.abs(s.x)<6);
 });
 test('N24 inbound taxi without a cut '+id,()=>{
  const s=createFlight(null,{levelId:'hongkong-landing',runwayId:id,randomEvents:false,timeOfDay:'night'});
  Object.assign(s,{x:0,z:-850,yaw:0,roll:0,pitch:0,gear:true,gearPosition:1,airborne:false,landed:true,
   velocity:{x:0,y:0,z:0},speed:7,verticalSpeed:0,throttle:0,
   airline:{arrivalReached:true,destination:s.airportId,navigation:{kind:'arrival',inFinal:true}}});
  initializeRunwayContact(s);
  s.velocity.z=-7;
  refreshAirData(s);
  assert(initializeTaxiIn(s,0));
  for(let i=0;i<90000&&!s.result&&s.ground.stage!=='parking';i++)advanceFlight(s,groundPilot(s),.02);
  const g=s.ground;
  assert.equal(g.stage,'parking',[s.result?.title,g.exit,g.routeIndex,g.points.length,s.impact?.obstacleId].join('/'));
  assert(g.runwayVacated&&!g.skipped&&!s.impact);
  assert.equal(g.stand,'N24');
 });
}
