import test from 'node:test';import assert from 'node:assert/strict';
import {AIRPORTS,runwayOptions,airportRunwayId,airportOf} from '../src/airports/registry.js';
import {getLevel} from '../src/missions/catalog.js';
import {missionSupportsAircraft,airportAircraftAvailability} from '../src/missions/aircraft-selection.js';
import {createFlight,restoreCheckpoint,radioAltitude,KT,beginGoAround,setEngineStatus,advanceFlight,setLever} from '../src/flight.js';
import {aircraftIdentity} from '../src/aircraft/catalog.js';
import {flySelectedAircraft,selectedAircraftPilot} from './helpers/selected-aircraft-pilot.mjs';
import {normalizeProgress,recordResult,missionRecord} from '../src/missions/progress.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {departureOf,taxiPoints,entryPoints} from '../src/missions/ground.js';
import {aircraftArrival} from '../src/missions/aircraft-ground.js';import {ARRIVAL_TAXI} from '../src/missions/taxi-in.js';
import {installDenseCity,sweptCityContact} from '../src/terrain/city-obstacles.js';import {surfaceHeight} from '../src/terrain/heightfield.js';
const spec={model:'a330-342'};
for(const a of AIRPORTS)for(const mode of ['takeoff','landing'])if(missionSupportsAircraft(getLevel(a.id+'-'+mode),'a330-342'))test(`${a.id} A330-342 ${mode} completes through controls with intact geometry and envelope`,()=>{
 const s=flySelectedAircraft(createFlight(null,{levelId:a.id+'-'+mode,aircraft:spec}));assert(s.result?.levelCleared,JSON.stringify({result:s.result,pose:[s.x,s.y,s.z],gates:s.gates}));assert.equal(s.weight,173);assert.deepEqual(s.flightEnvelope.damage,{structure:0,flaps:0,gear:0});if(mode==='landing')assert(s.gates.every(g=>g.passed&&!g.preset));
});
for(const [levelId,runwayId]of [['daxing-takeoff','17R'],['daxing-landing','17R'],['pudong-takeoff','16L']])test(`non-default ${runwayId} ${levelId} completes using its actual ground frame`,()=>{
 const s=flySelectedAircraft(createFlight(null,{levelId,runwayId,aircraft:spec}));assert(s.result?.levelCleared,JSON.stringify(s.result));assert.equal(s.runwayId,runwayId);if(levelId==='pudong-takeoff'){assert(Math.abs(s.yaw)>6,'source taxi path exercises a full physical heading winding');assert(missionRecord(recordResult(normalizeProgress({}),s),levelId,'a330-342'));}
});
for(const skip of[true,false])test(`A330-342 full route with ${skip?'explicit cruise skip':'continuous flight'} preserves mass, damage, paint, checkpoints, replay and records through parking`,()=>{
 const a={...spec,livery:'cathay-bhll-2010'},s=createFlight(null,{randomEvents:false,levelId:'sha-pvg',aircraft:a}),identity=aircraftIdentity(s.aircraft);let frames=0;
 flySelectedAircraft(s,{skip,taxiSkip:false,max:3000,onStep(f){assert.equal(aircraftIdentity(f.aircraft),identity);assert.equal(f.weight,173);frames++;}});
 assert(frames>1000);assert(s.result?.levelCleared,JSON.stringify({result:s.result,airline:s.airline,ground:s.ground}));assert.equal(s.ground.stage,'parked');assert.equal(!!s.airline.cruiseSkipped,skip);assert.deepEqual(s.flightEnvelope.damage,{structure:0,flaps:0,gear:0});assert(s.gates.every(g=>g.passed&&!g.preset));assert.equal(aircraftIdentity(restoreCheckpoint(s).aircraft),identity);
 const r=new FlightRecording();r.observe(s);assert.equal(aircraftIdentity(r.sample(0,s.time).aircraft),identity);
 const p=recordResult(normalizeProgress({}),s);assert(missionRecord(p,'sha-pvg','a330-342'));assert(!missionRecord(p,'sha-pvg','a320'));s.aircraft.livery='yunji-a330-342';assert.equal(recordResult(p,s),p,'paint does not split flight score');
});
test('all admitted runway ground packs clear surveyed buildings for the actual A330-342 envelope',()=>{
 for(const a of AIRPORTS)for(const r of runwayOptions(a.id)){
  const id=airportRunwayId(a.id,r.id);if(!airportAircraftAvailability(id,'a330-342',{takeoff:true}).available)continue;
  const airport=airportOf(id),buildings=a.data.osm.features.filter(f=>f.tags?.building&&f.tags.building!=='no'&&f.geometry?.length>2).map(f=>{const ps=f.geometry.map(p=>airport.project(...p)),xs=ps.map(p=>p.x),zs=ps.map(p=>p.z),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2,baseY=surfaceHeight(cx,cz,id);return{id:f.id,cx,cz,width:Math.max(...xs)-Math.min(...xs),depth:Math.max(...zs)-Math.min(...zs),baseY,topY:baseY+(parseFloat(f.tags.height)||parseFloat(f.tags['building:levels'])*3.1||12),angle:0,rings:[new Float32Array(ps.flatMap(p=>[p.x,p.z]))]};});
  const remove=installDenseCity({candidates(a,b,margin){return buildings.filter(o=>Math.abs(o.cx-a.x)<o.width/2+margin+10&&Math.abs(o.cz-a.z)<o.depth/2+margin+10);}},id);
  try{const s=createFlight(null,{levelId:a.id+'-takeoff',runwayId:r.id,aircraft:spec}),d=departureOf(s),arrival=aircraftArrival(ARRIVAL_TAXI[id],s);const probe=p=>{const q={...s,...p};assert.equal(sweptCityContact(q,q),null,`${id} ${JSON.stringify(p)}`);};
   for(const p of[d.stand,d.hold,d.lineup,arrival.stand])probe(p);
   for(const path of[taxiPoints(s),entryPoints(s),...arrival.exits.map(e=>e.points)])for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],steps=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/5),yaw=Math.atan2(b.x-a.x,a.z-b.z);for(let j=0;j<=steps;j++)probe({x:a.x+(b.x-a.x)*j/steps,z:a.z+(b.z-a.z)*j/steps,yaw});}
  }finally{remove();}
 }
});
test('single Trent failure retains asymmetric capability and still permits a controlled normal landing',()=>{
 const s=createFlight(null,{levelId:'daxing-landing',aircraft:spec});setEngineStatus(s,0,'failed');flySelectedAircraft(s);assert(s.result?.levelCleared,JSON.stringify(s.result));assert.equal(s.engines[0].status,'failed');assert.equal(s.engines[0].thrustN,0);assert.equal(s.engines[1].status,'running');assert(s.touchdown.gearPosition>.98);assert(s.gates.every(g=>g.passed));
});
test('go-around, manual lever takeover and automatic thrust use the same real Trent state',()=>{
 const s=createFlight(null,{levelId:'daxing-landing',aircraft:spec});for(let i=0;i<20000&&!s.result&&radioAltitude(s)>600;i++)advanceFlight(s,selectedAircraftPilot(s),.02);assert(!s.result);assert(beginGoAround(s));const initial=s.y;let climbed=false;
 for(let i=0;i<20000&&!s.result;i++){advanceFlight(s,selectedAircraftPilot(s),.02);if(s.y>initial+170&&s.gearPosition<.02&&s.speed*KT>=175){climbed=true;break;}}
 assert(climbed,JSON.stringify({result:s.result,y:s.y,gear:s.gearPosition,speed:s.speed*KT}));assert(s.engines.every(e=>e.status==='running'&&e.spool>0));setLever(s,1);for(let i=0;i<50;i++)advanceFlight(s,{},.02);assert.equal(s.autoThrustActive,false);assert(s.engines.every(e=>e.thrustN>0));
});
for(const levelId of ['pkx-hgh','sin-kix'])test(`A330-342 ${levelId} completes departure, explicit skip, destination arrival and parking`,()=>{
 const s=flySelectedAircraft(createFlight(null,{randomEvents:false,levelId,aircraft:spec}));assert(s.result?.levelCleared,JSON.stringify({result:s.result,airline:s.airline,ground:s.ground}));assert.equal(s.ground.stage,'parked');assert(s.airline.cruiseSkipped);assert(s.gates.every(g=>g.passed&&!g.preset));assert.equal(s.weight,173);assert.deepEqual(s.flightEnvelope.damage,{structure:0,flaps:0,gear:0});
});
