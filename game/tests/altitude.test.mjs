import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,radioAltitude,FT} from '../src/flight.js';
import {AIRPORTS,airportOf,runwayOf} from '../src/airports/registry.js';
import {AIRLINE_ROUTES} from '../src/missions/catalog.js';
import {altitudeMSL,altitudeMSLFt,selectedAltitudeMSLFt} from '../src/sim/altitude.js';
import {surfaceHeight,terrainRadioAltitude} from '../src/terrain/heightfield.js';
import {airportAltitude,arrivalNavigation} from '../src/missions/airline-navigation.js';
import {rebaseContinuousArrival} from '../src/missions/continuous-route.js';
import {clearanceFor} from '../src/comms/atc.js';
import {msl} from '../src/history/sichuan/geometry.js';
const close=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} != ${b}`);

for(const airport of AIRPORTS)test(`${airport.iata}: parked ALT includes runway elevation, with independent ground clearance`,()=>{
 const route=AIRLINE_ROUTES.find(r=>r.origin===airport.id),s=createFlight(null,{levelId:route.id});
 const before=structuredClone(s);
 close(altitudeMSL(s),airport.elevationM+s.y-runwayOf(s).ground);
 close(altitudeMSLFt(s),(airport.elevationM+s.y-runwayOf(s).ground)*FT);
 assert(terrainRadioAltitude(s)<1e-6,'ground clearance allows sub-micrometre terrain interpolation error');
 close(airportAltitude(s),altitudeMSLFt(s));
 close(selectedAltitudeMSLFt(s),s.selectedAltitude+airport.elevationM*FT);
 assert.deepEqual(s,before,'readouts must not alter flight state');
 // Isolated altitude fixtures, not completed-flight evidence.
 for(const model of ['a319','a320','a380']){
  const f={...s,aircraft:{...s.aircraft,model},x:0,z:-200};
  f.y=runwayOf(f).ground;
  close(altitudeMSL(f),airport.elevationM);close(terrainRadioAltitude(f),0);
  f.y+=300;
  close(altitudeMSL(f),airport.elevationM+300);close(terrainRadioAltitude(f),300-surfaceHeight(f.x,f.z,f));
 }
});

test('ALT measures sea-level altitude while RA follows terrain rather than airport elevation',()=>{
 const s=createFlight(null,{levelId:'shuangliu-landing'});
 Object.assign(s,{x:0,z:-200,y:runwayOf(s).ground+300});
 const a=altitudeMSL(s);
 s.x=-65000;s.z=22000;
 close(altitudeMSL(s),a);
 close(terrainRadioAltitude(s),Math.max(0,a-airportOf(s).elevationM-surfaceHeight(s.x,s.z,s)));
 assert.notEqual(terrainRadioAltitude(s),radioAltitude(s)/FT);
});

test('arrival targets, clearances and FCU retain the destination MSL datum',()=>{
 for(const airport of AIRPORTS){
  const origin=AIRPORTS.find(a=>a.id!==airport.id).id;
  const s=createFlight(null,{levelId:AIRLINE_ROUTES.find(r=>r.origin===origin&&r.destination===airport.id).id});
  s.airportId=airport.id;s.mode='enroute';s.airborne=true;
  const n=arrivalNavigation(origin,airport.id);s.airline.navigation=n;
  Object.assign(s,{x:n.entry.x,z:n.entry.z,y:runwayOf(s).ground+n.entry.altitude/FT,selectedAltitude:n.points[0].alt});
  close(n.elevationFt,airport.elevationM*FT);
  const c=clearanceFor(s);
  close(c.elevationFt,airport.elevationM*FT);
  close(selectedAltitudeMSLFt(s),s.selectedAltitude+n.elevationFt);
  const before=altitudeMSLFt(s);n.kind='departure';close(altitudeMSLFt(s),before);
  n.kind='enroute';close(altitudeMSLFt(s),before);
  s.airline=null;close(altitudeMSLFt(s),before);
 }
});

test('airport-frame changes preserve displayed MSL despite a large elevation difference',()=>{
 const s=createFlight(null,{levelId:'lax-ctu'});
 s.y=runwayOf(s).ground+3000;const before=altitudeMSLFt(s);
 rebaseContinuousArrival(s);
 assert.equal(s.airportId,'shuangliu');close(altitudeMSLFt(s),before);
});

test('training and historical altitude conventions remain intact without double offsets',()=>{
 const training=createFlight('takeoff');close(altitudeMSL(training),training.y-runwayOf(training).ground);
 training.y+=100;close(altitudeMSLFt(training),radioAltitude(training));
 const hudson=createFlight(null,{levelId:'history-us1549'});close(altitudeMSL(hudson),hudson.y);
 for(const id of ['history-qf32','history-sichuan8633']){
  const s=createFlight(null,{levelId:id});
  close(altitudeMSLFt(s),id==='history-qf32'?7000:6000*FT);
  close(selectedAltitudeMSLFt(s),s.selectedAltitude);
  if(s.sichuan)close(msl(s),6000);
 }
});
