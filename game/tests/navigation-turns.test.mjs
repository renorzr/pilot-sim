import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,setDetent,FT,KT} from '../src/flight.js';
import {refreshAirData} from '../src/sim/aerodynamics.js';
import {navigationTurn} from '../src/missions/navigation-turns.js';
import {airlineTarget,advanceAirlineNavigation} from '../src/missions/airline-navigation.js';
import {navigationLegDistance} from '../src/missions/route-protection.js';

function fixture(model='a320',angle=120){
 const s=createFlight(null,{levelId:'sha-pvg',aircraft:{model}}),b={x:0,z:-10000,alt:3000,name:'到港转弯'},c={x:12000*Math.sin(angle*Math.PI/180),z:b.z-12000*Math.cos(angle*Math.PI/180),alt:3000,name:'下一航点'};
 // Isolated physical turn, not evidence for a completed flight or gate capture.
 delete s.ground;Object.assign(s,{airborne:true,landed:false,mode:'enroute',phase:'enroute',autoPilot:true,autoThrust:true,x:0,z:-4000,y:2.8+3000/FT,pitch:.04,yaw:0,roll:0,velocity:{x:0,y:0,z:-230/KT},gear:false,gearPosition:0,flaps:0,flapPosition:0,selectedAltitude:3000});
 s.engines.forEach(e=>{e.status='running';e.spool=.8;e.n1=80;});setDetent(s,'CL');
 s.airline.phase='arrival';s.airline.arrivalReached=true;s.airline.navigation={kind:'arrival',origin:{x:0,z:0,alt:3000},index:0,points:[b,c,{x:c.x+10000,z:c.z,alt:3000,name:'末点'}],altitude:3000,elevationFt:0,complete:false};refreshAirData(s);return s;
}
test('turn lead grows with speed, respects fly-over fixes and remains bounded by both legs',()=>{
 const s=fixture(),n=s.airline.navigation;s.airData.groundSpeed=60;const slow=navigationTurn(s,n);s.airData.groundSpeed=120;const fast=navigationTurn(s,n);
 assert(fast.lead>slow.lead);assert(fast.lead<=3500);assert(fast.seconds>=slow.seconds);assert(fast.seconds<=120);n.points[0].flyOver=true;assert.equal(navigationTurn(s,n).lead,0);
});
test('arrival anticipation cannot capture a future leg from abeam or bypass a fly-over waypoint',()=>{
 const s=fixture(),n=s.airline.navigation;s.x=1800;s.z=-8000;advanceAirlineNavigation(s);assert.equal(n.index,0);
 s.x=0;n.points[0].flyOver=true;advanceAirlineNavigation(s);assert.equal(n.index,0);
 n.points[0].flyOver=false;advanceAirlineNavigation(s);assert.equal(n.index,1);assert(n.turnTransition);assert.equal(navigationLegDistance(s,n,true),0);assert(Math.abs(airlineTarget(s).cross)>1000);
});
for(const model of ['a320','a380'])for(const angle of [90,120])test(`${model}: AP physically captures a ${angle}-degree arrival turn without route warnings`,()=>{
 const s=fixture(model,angle);for(let i=0;i<12000&&!s.result;i++)advanceFlight(s,{},.01);
 assert(!s.result,JSON.stringify(s.result));assert(s.autoPilot);assert.equal(s.airline.navigation.index,1);assert(Math.abs(s.airline.navigation.crossTrack)<1200);
 assert(!s.atc.violations.some(v=>v.type==='route'),JSON.stringify(s.atc.violations));assert(!s.routeProtection.warning);assert.equal(s.routeProtection.timers[0],0);
});
