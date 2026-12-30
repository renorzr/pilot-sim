import '../../ops/lib/recorded-airports.mjs';
import {CX780_APPEARANCE} from '../src/history/cx780/runtime.js';
import{geometryGroundContact,wheelSupportHeight,bodyGroundContact}from'../src/aircraft/ground-contact.js';
import{probePosition}from'../src/sim/water-contact.js';
import test from'node:test';import assert from'node:assert/strict';
import{AIRPORTS,runwayOf,airportOf}from'../src/airports/registry.js';import{AIRPORT_MISSIONS,AIRLINE_ROUTES,TRAINING_MISSIONS,HISTORICAL_MISSIONS,getLevel,nextLevel}from'../src/missions/catalog.js';
import{readAirlineAppearance,saveAirlineAppearance,AIRLINE_AIRCRAFT,aircraftSelectionAvailable,airlineAircraftPreset,missionSupportsAircraft,airlineSpeedRange,readAirlineAircraft,saveAirlineAircraft,aircraftMissionBriefing}from'../src/missions/aircraft-selection.js';
import{createFlight,restoreCheckpoint,KT}from'../src/flight.js';import{aircraftDefinition}from'../src/aircraft/registry.js';import{aircraftIdentity,aircraftLiveries,aircraftResources}from'../src/aircraft/catalog.js';
import{departureOf,taxiPoints,entryPoints}from'../src/missions/ground.js';import{aircraftArrival}from'../src/missions/aircraft-ground.js';import{ARRIVAL_TAXI}from'../src/missions/taxi-in.js';
import{normalizeProgress,recordResult,missionRecord,loadProgress,saveProgress}from'../src/missions/progress.js';import{FlightRecording}from'../src/replay/flight-recording.js';import{t}from'../src/i18n/index.js';
import{flySelectedAircraft}from'./helpers/selected-aircraft-pilot.mjs';
import{installDenseCity,sweptCityContact}from'../src/terrain/city-obstacles.js';import{surfaceHeight}from'../src/terrain/heightfield.js';
import{createAirportWorldManager}from'../src/views/airport-world-manager.js';
const close=(a,b)=>assert(Math.abs(a-b)<1e-7,`${a} != ${b}`);

test('all airport practices and flights select only a supported registered aircraft; training and history stay fixed',()=>{
 for(const level of [...AIRPORT_MISSIONS,...AIRLINE_ROUTES])for(const preset of AIRLINE_AIRCRAFT){
  if(!missionSupportsAircraft(level,preset.model)){assert.throws(()=>createFlight(null,{levelId:level.id,aircraft:{model:preset.model}}));continue;}
  const s=createFlight(null,{randomEvents:false,levelId:level.id,aircraft:{model:preset.model}}),d=aircraftDefinition(s);
  assert.equal(s.aircraft.model,preset.model);assert.equal(s.weight,preset.massTonnes);assert.equal(s.engines.length,d.engines.length);assert.equal(s.vapp,d.flaps.vappKt[s.landingConfig]);
  if(level.mode==='takeoff'){assert.equal(s.flaps,0);assert.equal(s.flapPosition,0);assert.equal(s.autoThrust,false);if(geometryGroundContact(s)){assert.equal(s.runwayContact,undefined);close(s.y,wheelSupportHeight(s));const wheels=[...d.geometry.contacts.main,...d.geometry.contacts.nose].map(p=>probePosition(s,p));assert(wheels.every(p=>p.y>=-.01));assert(Math.min(...wheels.map(p=>p.y))<.01);assert.equal(bodyGroundContact(s),null);}else{assert(s.runwayContact.supported);assert(s.runwayContact.wheels.every(w=>w.gap===null||w.gap>=-.01));}}else assert.equal(s.arrival.speed,d.operations.arrivalSpeedKt);
  assert(!/\p{Script=Han}/u.test(t(aircraftMissionBriefing(s,level),'en')));
 }
 for(const level of [...TRAINING_MISSIONS,...HISTORICAL_MISSIONS]){
  assert(!aircraftSelectionAvailable(level));
  for(const {model} of AIRLINE_AIRCRAFT){
   if(model===level.aircraftModel)continue;
   const create=()=>createFlight(null,{randomEvents:false,levelId:level.id,aircraft:{model}});
   // These missions pin the historical aircraft even with a saved preference.
   if(level.id==='history-ci605'||level.scenario==='kai-tak'){
    assert.equal(aircraftIdentity(create().aircraft),'b747-400:1:1:winglets:china-airlines-b165-1993:1:b747-400-uv1');
   }else if(level.id==='history-cx780'){
    const {aircraft}=create();
    assert.equal(aircraftIdentity(aircraft),aircraftIdentity(CX780_APPEARANCE));
    assert.equal(aircraft.model,'a330-342');
    assert.equal(aircraft.livery,'cathay-bhll-2010');
   }else if(level.id==='history-taca110'){
    const {aircraft}=create();
    assert.equal(aircraftIdentity(aircraft),'737-300:2:2:classic:taca-n75356:2:737-300-uv1');
   }else if(level.id==='history-ural178'){
    const {aircraft}=create();
    assert.equal(aircraft.model,'a321-211');
    assert.equal(aircraft.livery,'ural-vq-boz-2019');
   }else assert.throws(create);
  }
 }
});
for(const model of ['a380','a321-211'])test(model+' longer aircraft keep source nose and hold-line anchors fixed, with consistent taxi/entry/arrival endpoints',()=>{
 for(const airport of AIRPORTS.filter(a=>missionSupportsAircraft(getLevel(a.id+'-takeoff'),model))){
  const s=createFlight(null,{levelId:airport.id+'-takeoff',aircraft:{model}}),base=departureOf(airport.id),adapted=departureOf(s),extra=model==='a380'?22:2.97;
  assert.equal(departureOf(s),adapted,'navigation reuses stable derived arrays');
  for(const name of['stand','hold']){
   close(adapted[name].x+Math.sin(adapted[name].yaw)*extra,base[name].x);close(adapted[name].z-Math.cos(adapted[name].yaw)*extra,base[name].z);
  }
  close(taxiPoints(s).at(-1).x,adapted.hold.x);close(taxiPoints(s).at(-1).z,adapted.hold.z);close(entryPoints(s)[0].x,adapted.hold.x);close(entryPoints(s)[0].z,adapted.hold.z);
  const arrivalBase=ARRIVAL_TAXI[airport.id],arrival=aircraftArrival(arrivalBase,s);close(arrival.stand.x+Math.sin(arrival.stand.yaw)*extra,arrivalBase.stand.x);close(arrival.stand.z-Math.cos(arrival.stand.yaw)*extra,arrivalBase.stand.z);
  for(const exit of arrival.exits){close(exit.points.at(-1).x,arrival.stand.x);close(exit.points.at(-1).z,arrival.stand.z);}
  assert.equal(departureOf({...s,aircraft:{model:'a320'}}),base);assert.equal(departureOf({...s,aircraft:{model:'a319'}}),base);
 }
});
test('model preferences survive storage denial and route changes without silently replacing an incompatible aircraft',()=>{
 const values=new Map(),store={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 assert.equal(readAirlineAircraft(store),'a320');saveAirlineAircraft(store,'a380');assert.equal(readAirlineAircraft(store),'a380');
 assert(!missionSupportsAircraft(getLevel('lga-jfk'),'a380'));assert(missionSupportsAircraft(getLevel('lga-jfk'),'a319'));
 const deny={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};assert.equal(readAirlineAircraft(deny,'a319'),'a319');assert.doesNotThrow(()=>saveAirlineAircraft(deny,'a380'));assert.equal(readAirlineAircraft(store,'missing'),'a380');
});
test('A320 records retain their keys while selected-aircraft records stay separate and round-trip safely',()=>{
 let p=normalizeProgress({levels:{'pkx-hgh':{bestScore:88},takeoff:{bestScore:90}}});const old=structuredClone(p.levels);
 // Isolated score fixtures, separate from integrated completion checks below.
 for(const[model,score]of[['a319',94],['a380',91]]){const s=createFlight(null,{levelId:'pkx-hgh',aircraft:{model}});s.result={success:true,levelCleared:true,score};p=recordResult(p,s);assert.equal(missionRecord(p,'pkx-hgh',model).bestScore,score);}
 assert.deepEqual(p.levels,old);assert.equal(missionRecord(p,'pkx-hgh','a320').bestScore,88);
 const values=new Map(),store={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};assert(saveProgress(store,p));assert.deepEqual(loadProgress(store),p);
 const bad=normalizeProgress({...p,aircraftRecords:{...p.aircraftRecords,'lga-jfk:a380':{bestScore:100},'pkx-hgh:unknown':{bestScore:100}}});assert(!bad.aircraftRecords['lga-jfk:a380']);assert(!bad.aircraftRecords['pkx-hgh:unknown']);
 for(const level of AIRLINE_ROUTES){const next=nextLevel(level.id,'a380');if(next)assert(missionSupportsAircraft(next,'a380'));}
});

function sourceBuildings(airport){return airport.data.osm.features.filter(f=>f.tags?.building&&f.tags.building!=='no'&&f.geometry?.length>2).map(f=>{
 const ps=f.geometry.map(p=>airport.project(...p)),minX=Math.min(...ps.map(p=>p.x)),maxX=Math.max(...ps.map(p=>p.x)),minZ=Math.min(...ps.map(p=>p.z)),maxZ=Math.max(...ps.map(p=>p.z)),cx=(minX+maxX)/2,cz=(minZ+maxZ)/2,baseY=surfaceHeight(cx,cz,airport.id);
 return{id:f.id,cx,cz,width:maxX-minX,depth:maxZ-minZ,baseY,topY:baseY+(parseFloat(f.tags.height)||parseFloat(f.tags['building:levels'])*3.1||12),angle:0,rings:[new Float32Array(ps.flatMap(p=>[p.x,p.z]))]};
});}
function installSourceBuildings(airport){const buildings=sourceBuildings(airport);return installDenseCity({candidates(a,b,margin){return buildings.filter(o=>Math.abs(o.cx-a.x)<o.width/2+margin+10&&Math.abs(o.cz-a.z)<o.depth/2+margin+10);}},airport.id);}
for(const model of ['a380','a321-211'])test(model+' stands, taxi paths and arrival leads clear source airport buildings with the actual aircraft envelope',()=>{
 for(const airport of AIRPORTS.filter(a=>missionSupportsAircraft(getLevel(a.id+'-takeoff'),model))){
  const remove=installSourceBuildings(airport);try{
   const s=createFlight(null,{levelId:airport.id+'-takeoff',aircraft:{model}}),d=departureOf(s),arrival=aircraftArrival(ARRIVAL_TAXI[airport.id],s);
   const probe=p=>{const pose={...s,...p};assert.equal(sweptCityContact(pose,pose),null,`${airport.id}: ${JSON.stringify(p)}`);};
   for(const p of[d.stand,d.handoff,d.hold,d.lineup,arrival.stand])probe(p);
   for(const points of[taxiPoints(s),entryPoints(s),...arrival.exits.map(e=>e.points)])for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],steps=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/5),yaw=Math.atan2(b.x-a.x,a.z-b.z);
    for(let j=0;j<=steps;j++)probe({x:a.x+(b.x-a.x)*j/steps,z:a.z+(b.z-a.z)*j/steps,yaw});
   }
  }finally{remove();}
 }
});
test('A380 completes manual LAX taxi and departure with source building contacts active',()=>{
 const remove=installSourceBuildings(airportOf('lax'));try{const s=flySelectedAircraft(createFlight(null,{levelId:'lax-takeoff',aircraft:{model:'a380'}}),{taxiSkip:false});assert(s.result?.levelCleared,JSON.stringify(s.result));assert(!s.ground.skipped);assert(s.ground.distance>1000);}finally{remove();}
});
test('destination preparation loads the selected model and waits for that model before promotion is ready',async()=>{
 const document={createElement(){return{ownerDocument:document,style:{},setAttribute(){},appendChild(){},remove(){}};}},records=[];let aircraft={model:'a380',definitionVersion:1},modelReady=false;
 const manager=createAirportWorldManager({host:document.createElement(),aircraftForAirport:()=>aircraft,createWorld(node,ready,error,id,progress,options){records.push({ready,options});return{aircraftReady:()=>modelReady,update(){},settled:()=>Promise.resolve(),activate(){},dispose(){}};}});
 try{manager.useAirport('jfk');manager.prefetch('lax');assert.equal(records[1].options.aircraft,aircraft);assert.equal(records[1].options.activate,false);records[1].ready();await manager.warmPrepared({airportId:'lax',aircraft},{});
  aircraft={model:'a319',definitionVersion:1};manager.prefetch('lax');assert.equal(records.length,3);assert.equal(records[2].options.aircraft,aircraft);assert(!manager.prepared().ready&&!manager.prepared().warmed);records[1].ready();assert(!manager.prepared().ready,'late old-model completion cannot accept the replacement');records[2].ready();await manager.warmPrepared({airportId:'lax',aircraft},{});manager.useAirport('lax');assert(!manager.ready());modelReady=true;assert(manager.ready());
 }finally{manager.dispose();}
});

for(const model of ['a319','a380'])for(const airport of AIRPORTS.filter(a=>missionSupportsAircraft(getLevel(a.id+'-takeoff'),model)))for(const mode of ['takeoff','landing'])test(`${model}: ${airport.id} ${mode} completes with actual controls and model-specific mass/speeds`,()=>{
 const s=flySelectedAircraft(createFlight(null,{levelId:airport.id+'-'+mode,aircraft:{model}}));
 assert(s.result?.levelCleared,JSON.stringify({result:s.result,ground:s.ground,model,airport:airport.id}));assert.equal(s.aircraft.model,model);assert.equal(s.weight,airlineAircraftPreset(s).massTonnes);assert.deepEqual(s.flightEnvelope.damage,{structure:0,flaps:0,gear:0});
 if(mode==='landing')assert(s.gates.length===2&&s.gates.every(g=>g.passed&&!g.preset));
});
const circuit=['pkx-hgh','hgh-sin','sin-kix','kix-jfk','jfk-lax','lax-ctu','ctu-pkx'];
for(const model of ['a319','a380'])for(const levelId of circuit)test(`${model}: ${levelId} preserves identity across full departure, explicit cruise cut, landing and parking`,()=>{
 const s=createFlight(null,{randomEvents:false,levelId,aircraft:{model}}),identity=aircraftIdentity(s.aircraft),mass=s.weight;let frames=0;flySelectedAircraft(s,{onStep(f){assert.equal(aircraftIdentity(f.aircraft),identity);assert.equal(f.engines.length,model==='a380'?4:2);frames++;}});
 assert(frames>1000);assert(s.result?.levelCleared,JSON.stringify({result:s.result,ground:s.ground,airline:s.airline}));assert(s.airline.cruiseSkipped&&s.airline.phase==='complete');assert.equal(s.weight,mass);assert.equal(s.ground.stage,'parked');assert(s.touchdown.gearPosition>.98&&s.touchdown.checklistConfirmed);assert(s.gates.every(g=>g.passed&&!g.preset));
 const restored=restoreCheckpoint(s);assert.equal(aircraftIdentity(restored.aircraft),identity);const r=new FlightRecording();r.observe(s);assert.equal(aircraftIdentity(r.sample(0,s.time).aircraft),identity);
});
for(const levelId of ['lga-jfk','jfk-lga'])test(`A319 continuous ${levelId} retains the selected model through a live runway-frame handoff`,()=>{
 const s=flySelectedAircraft(createFlight(null,{randomEvents:false,levelId,aircraft:{model:'a319'}}),{skip:false,max:2400});assert(s.result?.levelCleared,JSON.stringify(s.result));assert.equal(s.aircraft.model,'a319');assert.equal(s.airline.arrivalMode,'continuous');assert(!s.airline.cruiseSkipped);assert.equal(s.airportId,getLevel(levelId).destination);
});

test('Cloudline menu preferences follow the current revision without changing historical choices',()=>{
 const saved=new Map(),storage={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)};
 for(const [model,period] of [['a319','sichuan-b6419-2018'],['a330-342','cathay-bhll-2010'],['a380','qantas-vh-oqa-2010']]){
  const fresh=readAirlineAppearance(storage,model);
  assert.equal(fresh.liveryVersion,2);
  saveAirlineAppearance(storage,{...fresh,liveryVersion:1});
  assert.deepEqual(readAirlineAppearance(storage,model),fresh);
  saveAirlineAppearance(storage,{model,livery:period});
  const stored=readAirlineAppearance(storage,model);
  assert.equal(stored.livery,period);
  assert.equal(stored.liveryVersion,1);
 }
});

test('airborne and historical landing presets remain independent of clean runway starts',()=>{
 const check=(s,setting)=>{
  assert.ok(s.airborne,s.levelId);assert.equal(s.flaps,setting,s.levelId);assert.equal(s.flapPosition,setting,s.levelId);
 };
 check(createFlight('landing'),4);
 check(createFlight('landing',{scenario:'full'}),1);
 for(const level of TRAINING_MISSIONS.filter(l=>l.mode==='takeoff')){
  const s=createFlight(null,{levelId:level.id});
  assert.equal(s.flaps,0);assert.equal(s.flapPosition,0);assert.equal(s.autoThrust,false);
 }
 for(const level of HISTORICAL_MISSIONS.filter(l=>l.id!=='history-ural178')){
  check(createFlight(null,{levelId:level.id}),level.id==='history-ci605'||level.scenario==='kai-tak'?4:level.id==='history-cx780'?1:0);
 }
 check(createFlight(null,{levelId:'history-us1549',historical:{finalApproach:true}}),2);
 check(createFlight(null,{levelId:'history-taca110',taca110:{practice:'slope'}}),7);
 check(createFlight(null,{levelId:'history-qf32',qf32:{finalApproach:true}}),3);
 check(createFlight(null,{levelId:'history-sichuan8633',sichuan:{finalApproach:true}}),3);
});

import {dispatchAvailability} from '../src/missions/aircraft-selection.js';
test('dispatch checks both selected runway frames and reports the failing end',()=>{
 const route=getLevel('ctu-sha'),runways={shuangliu:'02L',hongqiao:'36L'};
 for(const id of ['ctu-sha','sha-ctu']){
  const level=getLevel(id);
  assert(dispatchAvailability(level,'a319',{runways}).available);
  const s=createFlight(null,{levelId:id,aircraft:{model:'a319',livery:'sichuan-b6419-2018'},runways,randomEvents:false,timeOfDay:'night'});
  assert.equal(runwayOf(s.airline.origin).id,runways[level.origin]);
  assert.equal(runwayOf(s.airline.destination).id,runways[level.destination]);
  assert.equal(s.timeOfDay,'night');assert(!s.airline.eventPlan.enabled);
  assert.equal(s.aircraft.livery,'sichuan-b6419-2018');
  assert(dispatchAvailability(level,s.aircraft.model,s).available);
 }
 const bad=dispatchAvailability(route,'a320',{runways,runwayId:'20L'});
 assert(!bad.available);assert.equal(bad.airport,'shuangliu');assert.equal(bad.runway,'20L');assert.match(bad.reason,/起飞滑行/);
 assert(dispatchAvailability(getLevel('shuangliu-landing'),'a320',{runwayId:'20L'}).available);
 const wide=dispatchAvailability(getLevel('ctu-hkg'),'a380');
 assert(!wide.available);assert.equal(wide.iata,'HKG');assert.match(wide.reason,/翼展/);
 assert(!dispatchAvailability(null,'a319').available);
 for(const failure of [bad,wide])assert(!/\p{Script=Han}/u.test(t(failure.reason,'en')));
});

test('fleet appearance uses the valid model default when there is no Cloudline paint',()=>{
 const model='a330-203',expected=aircraftDefinition(model).defaultAppearance;
 assert.equal(expected.livery,'air-france-fgzcp-2009');
 for(const store of [null,{getItem:()=> 'obsolete'}]){
  const aircraft=readAirlineAppearance(store,model);
  assert.equal(aircraftIdentity(aircraft),aircraftIdentity(expected));
  assert(aircraftLiveries(model).some(p=>p.id===aircraft.livery&&p.version===aircraft.liveryVersion));
 }
});

test('each fleet entry starts in Cloudline, remembers only its own paint and dispatches the same identity',()=>{
 const values=new Map(),store={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 for(const {model} of AIRLINE_AIRCRAFT){
  const initial=readAirlineAppearance(store,model);
  assert.equal(initial.livery,model==='a320'?'yunji':'yunji-'+model);
  assert.deepEqual(readAirlineAppearance({getItem:()=> 'obsolete'},model),initial);
  assert.deepEqual(readAirlineAppearance({getItem(){throw Error('denied');}},model),initial);
  const paints=aircraftLiveries(model);
  assert(paints.length>=2);
  for(const paint of paints){
   saveAirlineAppearance(store,{model,livery:paint.id});
   const aircraft=readAirlineAppearance(store,model);
   assert.equal(aircraft.livery,paint.id);
   assert.equal(aircraft.liveryVersion,paint.version);
   for(const size of [2048,4096])assert.equal(aircraftResources(aircraft,size).paint.path,
    'assets/aircraft/liveries/'+paint.id+'/v'+paint.version+'/paint-'+size+'.ktx2');
   assert.equal(aircraftIdentity(createFlight(null,{levelId:'pkx-hgh',aircraft}).aircraft),aircraftIdentity(aircraft));
  }
 }
 const legacy={model:'737-300',assetVersion:1};
 assert.deepEqual(aircraftLiveries(legacy).map(p=>[p.id,p.version]),[['taca-n75356',1]]);
 assert.throws(()=>aircraftResources({...legacy,livery:'yunji-737-300'}));
});
