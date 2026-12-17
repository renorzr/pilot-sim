import test from'node:test';import assert from'node:assert/strict';import * as THREE from'three';
import{AIRPORTS,SHUANGLIU as a}from'../src/airports/registry.js';
import{AIRLINE_ROUTES,AIRPORT_MISSIONS}from'../src/missions/catalog.js';
import{createFlight}from'../src/flight.js';import{departureOf,taxiPoints}from'../src/missions/ground.js';import{ARRIVAL_TAXI}from'../src/missions/taxi-in.js';
import{shuangliuBuildings}from'../src/airports/shuangliu-buildings.js';import{buildShuangliuScenery}from'../src/airports/shuangliu-scene.js';
import{createShuangliuCityTerrain}from'../src/airports/shuangliu-city-world.js';import{terrainHeight}from'../src/terrain/heightfield.js';import{initialDeparture}from'../src/missions/departure-procedures.js';
test('CTU appends routes and practices, with stable prior route IDs and a normal A320',()=>{
 assert.equal(AIRPORTS.find(airport=>airport.id==='shuangliu'),a);assert.equal(a.iata,'CTU');assert.equal(AIRLINE_ROUTES.filter(r=>r.origin==='shuangliu'||r.destination==='shuangliu').length,(AIRPORTS.length-1)*2);
 assert.deepEqual(AIRLINE_ROUTES.slice(0,6).map(r=>r.id),['pkx-hgh','hgh-pkx','pkx-sin','hgh-sin','sin-pkx','sin-hgh']);
 assert.deepEqual(AIRPORT_MISSIONS.filter(r=>r.airportId==='shuangliu').map(r=>r.id),['shuangliu-takeoff','shuangliu-landing']);
 const s=createFlight(null,{randomEvents:false,levelId:'ctu-pkx'});assert.equal(s.airportId,'shuangliu');assert.equal(s.aircraft.model,'a320');assert.equal(s.ground.stage,'gate');assert.equal(s.ground.stand,'612');
 assert.equal(createFlight(null,{levelId:'history-sichuan8633'}).aircraft.model,'a319');
});
test('CTU surface clearance follows connected source taxiways and has actual return exits',()=>{
 const d=departureOf('shuangliu');assert(d.taxiDistanceM>3000&&d.taxiDistanceM<6000);assert(d.hold.x< -100);assert(d.lineup.remainingRunwayM>3000);assert(taxiPoints('shuangliu').every(p=>p.sourceId));
 const exits=ARRIVAL_TAXI.shuangliu.exits;assert(exits.length>=3);assert(exits.every(e=>e.z<0&&e.z> -a.runway.length));
});
test('CTU starts with charted fly-over UU463 and the actual 750 m MSL altitude leg',()=>{
 const p=initialDeparture(a,80);assert.equal(p.legs[0].id,'UU463');assert.equal(p.legs[0].flyOver,true);assert(Math.abs(p.legs[0].latitude-30.55213888888889)<1e-10);assert.equal(p.legs[1].headingMag,39);assert.equal(p.legs[1].altitudeMSL,750/.3048);assert.equal(p.legs[2].id,'UU412');
});
test('CTU city overlay uses exactly the same terrain triangles without replacing distant snow',()=>{
 const root=new THREE.Group(),terrain=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({vertexColors:true}));root.add(terrain);const overlay=createShuangliuCityTerrain(terrain,a);overlay.updateMatrixWorld(true);
 for(const[x,z]of[[1000,2500],[-3333,7111],[19010,-12100],[-22222,16444]]){const hit=new THREE.Raycaster(new THREE.Vector3(x,10000,z),new THREE.Vector3(0,-1,0)).intersectObject(overlay)[0];assert(hit);assert(Math.abs(hit.point.y-terrainHeight(x,z,a.id))<.025);}
 assert.equal(terrain.material.vertexColors,true);assert.equal(overlay.geometry.parameters.width,61000);overlay.geometry.dispose();overlay.material.dispose();
});
test('CTU terminal, tower and hangar visuals retain source contact envelopes and batched detail',()=>{
 const records=shuangliuBuildings(),root=new THREE.Group();assert.equal(records.filter(b=>b.terminal).length,4);assert(records.some(b=>b.tower));assert(records.some(b=>b.hangar));const built=buildShuangliuScenery({THREE,group:root});assert.equal(built.excludeFeatureIds.length,records.length);assert(root.children.some(o=>o.isInstancedMesh));
 for(const b of records){const m=root.getObjectByName('Shuangliu-source-terminal-'+b.id),box=new THREE.Box3().setFromObject(m);assert(m);assert(Math.abs(box.max.y-b.topY)<.1);}
});
for(const id of['shuangliu-takeoff','shuangliu-landing','ctu-pkx','pkx-ctu'])test(`${id}: force-integrated flight retains clearances and actual landing`,async()=>{
 const{flyLevel}=await import('./pilot.mjs');const s=flyLevel(createFlight(null,{randomEvents:false,levelId:id}),2400);assert(s.result?.levelCleared,JSON.stringify({result:s.result,airport:s.airportId,stage:s.ground?.stage,position:[s.x,s.y,s.z],route:s.airline?.navigation?.index}));if(id!=='shuangliu-takeoff')assert(s.landed&&s.gates.every(g=>g.passed&&!g.preset));if(s.airline)assert(s.ground?.stage==='parked'&&s.airline.departureEvidence.takeoffCleared);
});
