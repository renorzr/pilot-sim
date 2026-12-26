import{canvasDocument}from'./canvas-fixture.mjs';
import{updateFlightEnvelope}from'../src/sim/flight-envelope.js';
import{updateFlightAlerts,acknowledgeAlerts}from'../src/sim/alerts.js';
import{workMask}from'./helpers/sichuan-mask.mjs';
import test from'node:test';import assert from'node:assert/strict';
import{readFile}from'node:fs/promises';import * as THREE from'three';import{GLTFLoader}from'three/addons/loaders/GLTFLoader.js';
import{createFlight,advanceFlight,restoreCheckpoint,toggleReverse,cycleAutoBrake,setMotion,KT}from'../src/flight.js';
import{breakWindshield,sichuanMask,requestSichuanSkip,commitSichuanSkip,canSichuanSkip,sichuanSkipConditions,sichuanCrew}from'../src/history/sichuan/runtime.js';
import{SICHUAN_ARRIVAL_ENTRY}from'../src/history/sichuan/geometry.js';
import{updateOxygen,exteriorAllowed,maskOpacity,maskAction,maskHold,releaseMask}from'../src/history/sichuan/oxygen.js';
import{SHUANGLIU}from'../src/airports/registry.js';import{terrainConfig,terrainHeight,vertexHeight,surfaceHeight}from'../src/terrain/heightfield.js';
import{aircraftDefinition}from'../src/aircraft/registry.js';import{createAircraftVisual}from'../src/aircraft/visual.js';
import{FlightRecording}from'../src/replay/flight-recording.js';import{recordHistoricalResult,normalizeHistoricalProgress}from'../src/history/progress.js';
import{createFailurePrelude,failureKind,switchFailureLanguage}from'../src/failure/presentation.js';
import{createAirportPresentation,advanceAirportPresentation}from'../src/views/airport-presentation.js';
import{sichuanMediaReady}from'../src/history/sichuan/media.js';import{stepEngines}from'../src/sim/engines.js';
import{flySichuan}from'./helpers/sichuan-flight.mjs';import{t}from'../src/i18n/index.js';
const start=(options={})=>createFlight(null,{levelId:'history-sichuan8633',sichuan:options}),tick=(s,n)=>{for(let i=0;i<Math.round(n*100);i++)advanceFlight(s,{},.01);};
test('A319 is a separately authored short body with preserved wing span, matching contacts, eye and removable right pane',async()=>{
 const s=start(),d=aircraftDefinition(s),b=await readFile(new URL('../../public/'+d.visual.assetVersions[s.aircraft.assetVersion].path,import.meta.url)),g=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
 const bounds=new THREE.Box3().setFromObject(g.scene),size=bounds.getSize(new THREE.Vector3());assert(Math.abs(size.z-33.84)<.02);assert(Math.abs(size.x-35.8)<.02);assert.equal(d.geometry.contacts.nose[0].z,-10.450000000000001);assert.equal(d.geometry.cockpitEye.z,-11.55);assert.equal(s.aircraft.livery,'sichuan-b6419-2018');
 const v=createAircraftVisual({THREE,scene:g.scene,appearance:s.aircraft}),pane=g.scene.getObjectByName('Sichuan_right_windshield');assert(pane);v.update(s);assert(pane.visible);const before=structuredClone(s);breakWindshield(s);v.update(s);assert(!pane.visible);assert.equal(s.x,before.x);assert.equal(s.y,before.y);v.dispose();
});
test('mountain mesh and contact field share the sampled terrain and 02R is the sourced runway',()=>{
 assert.equal(SHUANGLIU.runway.id,'02R');assert(SHUANGLIU.runway.length>3500);assert.equal(terrainHeight(0,0,'shuangliu'),0);const c=terrainConfig('shuangliu');
 for(const[i,j]of[[50,150],[160,220],[250,200]]){const x=-c.width/2+i*c.width/c.columns,z=-c.depth/2+j*c.depth/c.rows;assert(Math.abs(terrainHeight(x,z,'shuangliu')-vertexHeight(x,z,'shuangliu'))<.1);}
 assert(Math.max(...SHUANGLIU.data.dem.heights)>5500);
});
test('normal opening advances the same physical aircraft, ends at cracks and never jumps to the loss position',()=>{
 const s=start(),r=structuredClone(s),p=createAirportPresentation(s);for(let i=0;i<800;i++){advanceAirportPresentation(p,.01,true);advanceFlight(r,{},.01);}assert(!p.active);for(const k of['x','y','z','speed'])assert(Math.abs(s[k]-r[k])<1e-7,k);assert(s.sichuan.cracked&&!s.sichuan.broken);
});
test('mask requires explicit ordered holds, path and buckles; mistakes reset the entire attempt',()=>{
 const s=start();tick(s,14);assert(!exteriorAllowed(s));assert(sichuanMask(s));assert(!maskAction(s,'take'));maskHold(s,true);tick(s,.3);releaseMask(s);assert.equal(s.sichuan.maskTask.step,'release');assert.equal(s.sichuan.maskFailures,1);
 for(let i=0;i<9000&&!s.sichuan.maskFitted;i++){workMask(s,{stabilize:true});advanceFlight(s,{},.01);}assert(s.sichuan.maskFitted&&s.sichuan.maskEffective);assert(exteriorAllowed(s));assert(!s.result);
});
test('unconscious failure remains a non-crash and black radio uses Sichuan identity only',async()=>{
 const{beginIncapacitation}=await import('../src/history/sichuan/incapacitation.js');const s=start();breakWindshield(s);beginIncapacitation(s,'hypoxia',()=>.99);tick(s,10);assert.equal(s.result?.reason,'hypoxia');assert(!s.impact);assert.equal(failureKind(s),'procedural');const p=createFailurePrelude(s);assert(p&&p.family==='sichuan');assert(p.asset.events.every(e=>!e.text.includes('坠毁')&&!e.text.includes('1549')));assert(switchFailureLanguage(p,'en'));assert(p.asset.events[0].text.includes('Sichuan'));
});
test('effective oxygen protects at high altitude, small descent alone does not clear hypoxia, low cabin altitude recovers',()=>{
 const s=start();breakWindshield(s);Object.assign(s.sichuan,{maskFitted:true,cabinAltitude:9800,hypoxia:.4});for(let i=0;i<2000;i++)updateOxygen(s,.01);assert.equal(s.sichuan.hypoxia,0);assert(s.sichuan.oxygenSeconds<5400);
 Object.assign(s.sichuan,{maskFitted:false,cabinAltitude:7200,hypoxia:.3});s.y=7200-SHUANGLIU.elevationM+2.8;for(let i=0;i<1000;i++)updateOxygen(s,.01);assert(s.sichuan.hypoxia>.3);s.y=2000-SHUANGLIU.elevationM+2.8;for(let i=0;i<3000;i++)updateOxygen(s,.01);assert.equal(s.sichuan.hypoxia,0);assert(exteriorAllowed(s,{replay:true}));
});
test('electrical faults keep AP, autobrake and reverse unavailable even through direct input attempts',()=>{
 const s=start();breakWindshield(s);assert(!s.systems.apAvailable&&!s.systems.autoThrustAvailable);assert.equal(cycleAutoBrake(s),false);assert.equal(toggleReverse(s),false);s.landed=true;s.airborne=false;s.throttle=0;s.reverse=true;s.engines.forEach(e=>e.spool=.5);stepEngines(s,0,.1);assert(s.engines.every(e=>e.thrustN>=0));
});
test('retry preserves seed and actual checkpoint mask, exposure and irreversible damage',()=>{
 const s=start({damageMode:'random',seed:92});tick(s,60);const r=restoreCheckpoint(s);assert.equal(r.sichuan.seed,92);assert(r.sichuan.broken);assert(!r.systems.apAvailable);assert.equal(r.sichuan.maskFitted,s.checkpoint.sichuan.maskFitted);assert.equal(r.sichuan.hypoxia,s.checkpoint.sichuan.hypoxia);assert(r.mission.practice);
});
test('stable return skip is explicit, guarded and preserves failures, fuel and mask state',()=>{
 const s=start();assert(!requestSichuanSkip(s));breakWindshield(s);Object.assign(s.sichuan,{stage:'return',routeIndex:0,maskFitted:true,hypoxia:.15,coldStress:.2,cabinAltitude:2300});Object.assign(s,{x:-18000,z:28000,y:2300-SHUANGLIU.elevationM+2.8,pitch:0,roll:0});setMotion(s,{speed:200/KT,verticalSpeed:0});assert(requestSichuanSkip(s));assert(!commitSichuanSkip(s));s.time+=.6;const mass=s.weight;assert(commitSichuanSkip(s));assert.equal(s.sichuan.stage,'approach');assert.equal(s.weight,mass);assert(s.sichuan.maskFitted&&s.sichuan.broken&&!s.systems.apAvailable);assert(s.mission.events.some(e=>e.type==='sichuan-explicit-return-skip'));
});
function safeReturn(){const s=start();breakWindshield(s);Object.assign(s.sichuan,{stage:'return',routeIndex:0,maskFitted:true,hypoxia:.15,coldStress:.2,cabinAltitude:2300});Object.assign(s,{x:-18000,z:28000,y:2300-SHUANGLIU.elevationM+2.8,pitch:0,roll:0});setMotion(s,{speed:210/KT,verticalSpeed:0});return s;}
test('return skip uses expanded altitude limits and alarms rather than private speed or attitude gates',()=>{
 const s=safeReturn();assert(canSichuanSkip(s),'no compulsory route-point wait over the actual plain');
 for(const patch of[{speed:165},{speed:280},{y:4500-SHUANGLIU.elevationM+2.8},{roll:.5},{pitch:.3},{verticalSpeed:-15}]){
  const q=structuredClone(s);if(patch.speed)setMotion(q,{speed:patch.speed/KT});else if(patch.verticalSpeed)setMotion(q,{verticalSpeed:patch.verticalSpeed});else Object.assign(q,patch);assert(canSichuanSkip(q),JSON.stringify(patch));
 }
 const high=structuredClone(s);high.y=5001-SHUANGLIU.elevationM+2.8;assert(!canSichuanSkip(high));
 const low=structuredClone(s);low.y=surfaceHeight(low.x,low.z,low)+199+2.8;assert(!canSichuanSkip(low));low.y+=51;assert(canSichuanSkip(low),'low safe flight over the plain has no separate absolute altitude floor');
 const mountain=structuredClone(s);Object.assign(mountain,SHUANGLIU.project(103.25,30.65));mountain.sichuan.routeIndex=4;assert(!canSichuanSkip(mountain));
 const unsafe=structuredClone(s);unsafe.sichuan.maskFitted=false;unsafe.sichuan.cabinAltitude=3500;unsafe.y=3500-SHUANGLIU.elevationM+2.8;assert(!canSichuanSkip(unsafe));unsafe.sichuan.cabinAltitude=2300;unsafe.y=2300-SHUANGLIU.elevationM+2.8;assert(canSichuanSkip(unsafe),'safe low-altitude no-mask route can also skip');
});
test('return skip enters off axis and keeps actual configuration, damage and physiological burden',()=>{
 const s=safeReturn();s.flightEnvelope.damage.structure=.2;const before={mass:s.weight,flaps:s.flapPosition,gear:s.gearPosition,hypoxia:s.sichuan.hypoxia,cold:s.sichuan.coldStress,damage:structuredClone(s.flightEnvelope.damage)};
 assert(requestSichuanSkip(s));s.time+=.6;assert(commitSichuanSkip(s));assert.equal(s.x,SICHUAN_ARRIVAL_ENTRY.x);assert(Math.abs(s.x)>6000&&Math.abs(s.yaw)>.3);assert.equal(s.z,28000);assert(Math.abs(s.speed*KT-210)<1e-6);
 assert.deepEqual({mass:s.weight,flaps:s.flapPosition,gear:s.gearPosition,hypoxia:s.sichuan.hypoxia,cold:s.sichuan.coldStress,damage:s.flightEnvelope.damage},before);assert(!s.autoPilot&&!s.landed&&!s.touchdown);assert.equal(s.gates.length,0);
});
test('an active alert during the fade cancels the skip without moving the aircraft',()=>{
 const s=safeReturn();assert(requestSichuanSkip(s));s.time+=.6;s.terrain.level=1;const position=[s.x,s.y,s.z];assert(!commitSichuanSkip(s));assert.equal(s.sichuan.skipAt,null);assert.deepEqual([s.x,s.y,s.z],position);
});
test('Chengdu low-altitude environment keeps city visibility clear while independent cold symptoms remain',async()=>{
 const{updateSichuanEnvironment,sichuanSymptoms}=await import('../src/history/sichuan/environment.js'),s=safeReturn();s.y=800;s.sichuan.coldStress=.5;s.sichuan.cabinTemperature=-10;updateSichuanEnvironment(s,.02);assert(s.weather.visibility>=80000);assert.equal(s.weather.overcast,0);assert(sichuanSymptoms(s).cold>0);
});
test('a control-driven mountain escape can skip the return route, then manually intercept and land',()=>{
 let skipped=false;const random=Math.random;let s;try{Math.random=()=>.3;s=flySichuan({onStep(s){if(!skipped&&s.airData.ias*KT<240&&canSichuanSkip(s)&&s.sichuan.skipAt==null)requestSichuanSkip(s);if(s.sichuan.skipAt!=null&&s.time-s.sichuan.skipAt>=.5)skipped=commitSichuanSkip(s);}});}finally{Math.random=random;}
 assert(skipped);assert(s.result?.success,JSON.stringify(s.result));assert(s.touchdown.offset<20&&s.touchdown.descent<6.5);assert.equal(s.sichuan.skipCount,1);
});
test('replay samples actual cracks, loss, oxygen, cold and aircraft identity without player view restrictions',()=>{
 const s=start(),r=new FlightRecording();r.observe(s);for(let i=0;i<10000;i++){const q=s.sichuan;if(s.time>15&&!q.maskFitted){if(!q.maskTask)sichuanMask(s);else workMask(s,{stabilize:true});}advanceFlight(s,{},.01);r.observe(s);}assert(!r.sample(0,5).sichuan.cracked);assert(r.sample(0,9).sichuan.cracked);assert(!r.sample(0,10).sichuan.broken);const damaged=r.sample(0,14);assert(damaged.sichuan.broken);assert(!damaged.sichuan.maskFitted);assert(exteriorAllowed(damaged,{replay:true}));const masked=r.sample(0,75);assert(masked.sichuan.maskEffective);assert(masked.systems.reverseUnavailable);assert.equal(masked.aircraft.model,'a319');assert(masked.sichuan.cabinTemperature<20);assert.equal(r.sample(0,50).sichuan.copilotState,'injured');
});
test('four scenario records stay isolated and challenge cannot delegate flying',()=>{
 let p=normalizeHistoricalProgress(null);for(const damageMode of['historical','random'])for(const mode of['guided','challenge']){const s=start({damageMode,mode});s.result={levelCleared:true,physicalSuccess:true,score:90};p=recordHistoricalResult(p,s);}assert.equal(Object.keys(p.records).length,4);assert.deepEqual(normalizeHistoricalProgress(p),p);const s=start({mode:'challenge'});breakWindshield(s);assert(!sichuanCrew(s));tick(s,25);assert(!sichuanCrew(s));assert(!s.sichuan.crewFly&&!s.sichuan.crewThrust);assert(!s.mission.practice);
});
test('all original recordings and Sichuan interface text are available in both languages',async()=>{
 assert(sichuanMediaReady());const dict=JSON.parse(await readFile(new URL('../src/history/sichuan/text.json',import.meta.url)));for(const k of Object.keys(dict))assert(!/\p{Script=Han}/u.test(t(k,'en')),k);
});
for(const options of[{}, {damageMode:'random',seed:192}])test('complete integrated Sichuan flight and safe disembarkation '+JSON.stringify(options),()=>{// Pick a recoverable physiological sample in this integration fixture; the
// live game and dedicated blackout tests keep their independent randomness.
const original=Math.random;let s;try{Math.random=()=>.3;s=flySichuan(options);}finally{Math.random=original;}assert(s.result?.success,JSON.stringify(s.result));assert(s.touchdown.descent<6.5);assert(s.sichuan.stopRemaining>0);assert(s.sichuan.medical&&s.sichuan.groundReady);assert(s.time>1000);assert(s.sichuan.maskFitted&&!s.sichuan.crewFly&&!s.sichuan.crewThrust);assert(!s.terrain.events.some(e=>e.level>0&&e.z>0&&e.z<4000&&Math.abs(e.x)<30),'stabilized runway final must not trigger flat-ground GPWS');});

test('final practice starts with trimmed manual flight and inherited loss, without a fresh explosion or formal score',()=>{const s=start({finalApproach:true});assert(s.mission.practice&&!s.autoPilot);assert(s.sichuan.brokenAt<0);assert(s.sichuan.maskFitted&&s.sichuan.maskEffective);assert(!createAirportPresentation(s));assert(s.radio.pending.every(l=>!l.clip.includes('opening')&&!l.clip.includes('burst')));assert(s.engines.every(e=>Math.abs(e.spool-s.throttle)<.01));tick(s,3);assert.equal(s.sichuan.stage,'approach');assert.equal(s.sichuan.routeIndex,5);assert(s.guidance.pitch<.15);});

test('Shuangliu scene and contact use the same terminal outlines and heights',async()=>{const{shuangliuBuildings}=await import('../src/airports/shuangliu-buildings.js'),{buildShuangliuScenery}=await import('../src/airports/shuangliu-scene.js'),{cityRay}=await import('../src/terrain/city-obstacles.js');const group=new THREE.Group();const built=buildShuangliuScenery({THREE,group});assert(built.excludeFeatureIds.length>=8);for(const b of shuangliuBuildings()){const mesh=group.getObjectByName('Shuangliu-source-terminal-'+b.id);assert(mesh);const bounds=new THREE.Box3().setFromObject(mesh);assert(Math.abs(bounds.max.y-b.topY)<.1);const hit=cityRay({x:b.minX-10,y:b.height/2,z:b.cz},{x:b.maxX+10,y:b.height/2,z:b.cz},'shuangliu');assert(hit,b.id);}});

test('historical-only Shuangliu constructs the complete airport without an operational departure plan',async()=>{const{buildRealAirportWorld}=await import('../src/airports/real-airport-world.js'),original=globalThis.document;globalThis.document=canvasDocument();try{const scene=new THREE.Scene(),r=buildRealAirportWorld({scene,airport:SHUANGLIU,departurePlan:null,asphalt:new THREE.Texture(),grass:new THREE.Texture(),mat:(color,options={})=>new THREE.MeshStandardMaterial({color,...options})});assert(r.terrain&&r.runwayMat);assert.equal(r.terrain.material.map,null);const pos=r.terrain.geometry.attributes.position,col=r.terrain.geometry.attributes.color;let snowy=0;for(let i=0;i<pos.count;i++)if(pos.getY(i)+SHUANGLIU.elevationM>4700&&col.getX(i)>.8&&col.getZ(i)>.8)snowy++;assert(snowy>10,'high terrain has white snow rather than grass tint');assert(scene.getObjectByName('Shuangliu-source-terminal-way/854222293'));scene.traverse(o=>{o.geometry?.dispose();for(const m of o.material?Array.isArray(o.material)?o.material:[o.material]:[])m.dispose();});}finally{globalThis.document=original;}});


test('windshield loss immediately buffets the aircraft; injured first officer never recovers and relief captain cannot fly',async()=>{const{sampleCabinMotion}=await import('../src/sim/cabin-motion.js'),s=start();tick(s,13.05);assert(s.sichuan.broken);assert.equal(s.sichuan.copilotState,'injured');assert(!s.sichuan.secondJoined);assert(!sichuanCrew(s));const m=sampleCabinMotion(s);assert(m.sources.windshield>0);assert(!s.radio.pending.some(l=>l.speaker==='second'));assert(s.systems.pitchBuffetRate||s.systems.rollBuffetRate);tick(s,4);assert(s.sichuan.hypoxia>.035&&s.sichuan.hypoxia<.2);const{trimAlpha}=await import('../src/sim/aerodynamics.js'),hold=n=>{for(let i=0;i<n*100&&!s.result;i++){const bound=v=>Math.max(-1,Math.min(1,v));advanceFlight(s,{stick:{pitch:bound((trimAlpha(s)-s.pitch)*5-s.pitchRate*2),roll:bound(-s.roll*3-s.rollRate)}},.01);}};hold(10);assert.equal(s.sichuan.copilotState,'injured');hold(12);assert(s.sichuan.secondJoined);hold(11);assert.equal(s.sichuan.copilotState,'injured');});
test('cold is independent of oxygen, develops rapidly at high altitude and recovers gradually after descent',async()=>{const{updateSichuanEnvironment}=await import('../src/history/sichuan/environment.js'),s=start();breakWindshield(s);s.y+=9800-6000;s.sichuan.maskFitted=true;for(let i=0;i<6000;i++){s.time+=.01;updateSichuanEnvironment(s,.01);updateOxygen(s,.01);}assert.equal(s.sichuan.hypoxia,0);assert(s.sichuan.coldStress>.25&&s.sichuan.coldStress<.5);assert(s.sichuan.cabinTemperature< -20);for(let i=0;i<100000;i++){s.time+=.01;updateSichuanEnvironment(s,.01);}assert(s.sichuan.coldStress>=1);s.y=1000-SHUANGLIU.elevationM+2.8;const before=s.sichuan.coldStress;updateSichuanEnvironment(s,.01);assert(s.sichuan.coldStress>=before);for(let i=0;i<6000;i++){s.time+=.01;updateSichuanEnvironment(s,.01);}assert(s.sichuan.coldStress<before);assert.equal(s.weather.rain,0);assert.equal(s.weather.visibility,80000);});


test('ND distinguishes the 24 km final entry from the actual 02R threshold and zooms to the runway on approach',async()=>{const{sichuanNavigation,sichuanNdProjection}=await import('../src/history/sichuan/navigation.js'),s=start();Object.assign(s,{x:0,z:24000});Object.assign(s.sichuan,{stage:'return',routeIndex:4});let n=sichuanNavigation(s);assert.equal(n.code,'IF02R');assert.equal(n.distance,0);assert.equal(n.airportDistance,24000);s.sichuan.stage='approach';n=sichuanNavigation(s);assert.equal(n.code,'RW02R');assert.equal(n.distance,24000);const far=sichuanNdProjection(s,340,320);s.z=2000;const near=sichuanNdProjection(s,340,320);assert(near.range<far.range);assert.equal(near.range,5000);const a=near.map(0,0),b=near.map(0,-SHUANGLIU.runway.length);assert(Math.hypot(a.x-b.x,a.y-b.y)>70);assert.equal(sichuanNavigation(s).airportDistance,2000);});
test('north-up ND and cached terrain inverse use the same real airport frame as flight and runway geometry',async()=>{const{sichuanNdProjection}=await import('../src/history/sichuan/navigation.js'),s=start();for(const[x,z]of[[s.x,s.z],[0,24000],[1000,2000],[-3000,-1000]]){Object.assign(s,{x,z});const p=sichuanNdProjection(s,340,320),own=p.map(x,z);assert.equal(own.x,p.cx);assert.equal(own.y,p.cy);for(const point of[{x:0,z:0},{x:-18000,z:28000},{x:-30000,z:12000}]){const q=p.map(point.x,point.z),back=p.unmap(q.x,q.y);assert(Math.hypot(back.x-point.x,back.z-point.z)<1e-7);}const geo=SHUANGLIU.unproject(x,z),north=SHUANGLIU.project(geo.longitude,geo.latitude+.01),pixel=p.map(north.x,north.z);assert(Math.abs(pixel.x-p.cx)<.01);assert(pixel.y<p.cy);}});


test('Sichuan indicated altitude uses the same MSL datum as ND, route references and the actual Shuangliu runway',async()=>{const{sichuanAltitudeFt,sichuanNavigation}=await import('../src/history/sichuan/navigation.js'),s=start({finalApproach:true}),before=structuredClone(s);assert(Math.abs(sichuanAltitudeFt(s)/3.28084-(s.y+SHUANGLIU.elevationM-2.8))<.001);s.y=2.8;assert(Math.abs(sichuanAltitudeFt(s)/3.28084-SHUANGLIU.elevationM)<.001);assert.equal(sichuanNavigation(s).altitudeAboveAirport,0);assert(before.y>900);});

test('actual stop automatically requests medical help and completes all ground work without player actions',()=>{
 const s=start({finalApproach:true});Object.assign(s,{airborne:false,landed:true,x:0,y:2.8,z:-700,velocity:{x:0,y:0,z:0},verticalSpeed:0,throttle:0});s.sichuan.stage='rollout';s.touchdown={descent:1.5,offset:2,along:700};s.radio.active=null;s.radio.pending=[];
 s.sichuan.maskTask={step:'release',progress:0,held:false,inside:false,started:s.time,lastAction:s.time,attempt:0};
 for(let i=0;i<25000&&!s.result;i++)advanceFlight(s,{},.01);
 assert(s.result?.success,JSON.stringify(s.result));assert(s.sichuan.medical&&s.sichuan.groundReady&&s.sichuan.parkBrake);assert.equal(s.sichuan.maskTask,null);assert(s.radio.fired['sichuan-medical']&&s.radio.fired['sichuan-exits']&&s.radio.fired['sichuan-complete']);
});
test('ground dialogue skip cannot substitute for braking or a real stop',async()=>{
 const{skipSichuanGround}=await import('../src/history/sichuan/runtime.js');const s=start({finalApproach:true});assert(!skipSichuanGround(s));Object.assign(s,{airborne:false,landed:true,x:0,y:2.8,z:-700,velocity:{x:0,y:0,z:-25},throttle:0});s.sichuan.stage='rollout';s.touchdown={descent:1.5,offset:2,along:700};assert(!skipSichuanGround(s));
 for(let i=0;i<500&&!s.sichuan.medical;i++)advanceFlight(s,{brake:true},.02);assert(s.sichuan.medical);assert(skipSichuanGround(s));assert(s.result?.success&&s.result.physicalSuccess);
});

test('return readiness exposes every gate and keeps all alarms in one item, even after acknowledgement',()=>{const s=safeReturn();assert(sichuanSkipConditions(s).every(c=>c.met));assert.equal(sichuanSkipConditions(s).filter(c=>c.id==='alarms').length,1);s.roll=.9;updateFlightEnvelope(s,.31);updateFlightAlerts(s);assert(s.flightEnvelope.conditions.some(c=>c.key==='envelope-bank'));assert(!canSichuanSkip(s));assert(!sichuanSkipConditions(s).find(c=>c.id==='alarms').met);acknowledgeAlerts(s);assert(!canSichuanSkip(s));s.roll=0;updateFlightEnvelope(s,.81);updateFlightAlerts(s);assert(canSichuanSkip(s));for(const patch of[{maskTask:{step:'release'}},{hypoxia:.5},{coldStress:.8},{incapacitation:{phase:'black'}}]){const q=structuredClone(s);Object.assign(q.sichuan,patch);assert(!sichuanSkipConditions(q).find(c=>c.id==='control').met);assert(!canSichuanSkip(q));}});
test('a safe full-flap arrival speed is eligible without an impossible 176-knot minimum',async()=>{const{trimAlpha,refreshAirData}=await import('../src/sim/aerodynamics.js'),s=safeReturn();s.flaps=s.flapPosition=4;s.gear=true;s.gearPosition=1;setMotion(s,{speed:160/KT});s.pitch=trimAlpha(s);refreshAirData(s);updateFlightEnvelope(s,.4);updateFlightAlerts(s);assert.equal(s.flightEnvelope.conditions.length,0,JSON.stringify(s.flightEnvelope.conditions));assert(canSichuanSkip(s));});

test('a clean fast aircraft without alerts can skip and retains its actual IAS',async()=>{const{trimAlpha,refreshAirData}=await import('../src/sim/aerodynamics.js'),s=safeReturn();setMotion(s,{speed:312/KT});s.pitch=trimAlpha(s);refreshAirData(s);updateFlightEnvelope(s,.4);updateFlightAlerts(s);assert.equal(s.flightEnvelope.conditions.length,0);assert(canSichuanSkip(s));assert(requestSichuanSkip(s));s.time+=.6;assert(commitSichuanSkip(s));assert(Math.abs(s.airData.ias*KT-312)<1e-6);});

test('return checklist has four combined requirements with supply-dependent altitude limits',()=>{
 const s=safeReturn();assert.deepEqual(sichuanSkipConditions(s).map(c=>c.id),['terrain','altitude','alarms','control']);
 const altitude=()=>sichuanSkipConditions(s).find(c=>c.id==='altitude');
 s.y=5000-SHUANGLIU.elevationM+2.8;assert(altitude().met);assert(altitude().value.includes('≤5000'));
 s.y+=1;assert(!altitude().met);
 s.sichuan.maskFitted=false;s.y=3000-SHUANGLIU.elevationM+2.8;s.sichuan.cabinAltitude=2000;assert(!altitude().met,'stale cabin altitude cannot allow a high no-mask skip');assert(altitude().value.includes('<3000'));
 s.y-=1;assert(altitude().met);s.sichuan.maskFitted=true;s.sichuan.oxygenFault=true;s.y=4000-SHUANGLIU.elevationM+2.8;assert(!altitude().met,'wearing an ineffective mask cannot unlock the higher limit');s.sichuan.oxygenFault=false;assert(altitude().met);
 s.y=surfaceHeight(s.x,s.z,s)+199+2.8;assert(!sichuanSkipConditions(s).find(c=>c.id==='terrain').met);
});
test('phase stays an internal availability guard after removing its checklist row',()=>{
 for(const patch of[{airborne:false},{landed:true},{result:{success:false}},{sichuan:{stage:'approach'}},{sichuan:{stage:'cruise'}},{sichuan:{broken:false}}]){
  const s=safeReturn();if(patch.sichuan)Object.assign(s.sichuan,patch.sichuan);else Object.assign(s,patch);
  assert(!canSichuanSkip(s));assert(!requestSichuanSkip(s));
 }
});
test('stable permanent damage keeps its alerts and physical effects while allowing a return skip',()=>{
 const s=safeReturn();Object.assign(s.flightEnvelope,{damage:{structure:.2,flaps:.5,gear:.6}});updateFlightEnvelope(s,.01);updateFlightAlerts(s);
 assert.equal(s.flightEnvelope.conditions.length,3);assert(s.alerts.items.every(a=>!a.acknowledged));assert(canSichuanSkip(s),'unacknowledged stable damage is not an immediate flight hazard');
 const before=structuredClone({damage:s.flightEnvelope.damage,jams:[s.flightEnvelope.flapJam,s.flightEnvelope.gearJam],alerts:s.alerts,engines:s.engines}),systems=structuredClone(s.systems);
 assert(requestSichuanSkip(s));s.time+=.6;assert(commitSichuanSkip(s));
 assert.deepEqual({damage:s.flightEnvelope.damage,jams:[s.flightEnvelope.flapJam,s.flightEnvelope.gearJam],alerts:s.alerts,engines:s.engines},before);
 for(const[key,value]of Object.entries(systems))assert.deepEqual(s.systems[key],value,key);
 assert(s.flightEnvelope.conditions.some(c=>c.key==='damage-structure'));
});
test('acknowledging or mixing a flight hazard with permanent damage cannot bypass readiness',()=>{
 for(const kind of['overspeed','stall','terrain','new-system-fault']){
  const s=safeReturn();s.flightEnvelope.damage.structure=.2;updateFlightEnvelope(s,.01);updateFlightAlerts(s);
  if(kind==='overspeed')s.airData.ias=410/KT;
  if(kind==='stall')s.stallWarning.active=true;
  if(kind==='terrain')s.terrain.level=1;
  if(kind==='new-system-fault')s.alerts.items.push({key:'system-new-fault',acknowledged:false});
  if(kind==='overspeed'){updateFlightEnvelope(s,.4);updateFlightAlerts(s);acknowledgeAlerts(s);}
  assert(!sichuanSkipConditions(s).find(c=>c.id==='alarms').met,kind);assert(!requestSichuanSkip(s),kind);
 }
});
test('damage still increasing below the alert debounce cancels a requested skip without moving or repairing',()=>{
 const s=safeReturn();s.flightEnvelope.damage.structure=.2;updateFlightEnvelope(s,.01);updateFlightAlerts(s);assert(requestSichuanSkip(s));
 s.airData.loadFactor=2.6;s.flightEnvelope.exposure.positiveLoad=2;updateFlightEnvelope(s,.1);updateFlightAlerts(s);acknowledgeAlerts(s);
 assert(s.flightEnvelope.damageIncreasing);assert(!s.flightEnvelope.conditions.some(c=>c.key==='envelope-load'));
 const position=[s.x,s.y,s.z],damage=s.flightEnvelope.damage.structure;s.time+=.6;assert(!commitSichuanSkip(s));assert.deepEqual([s.x,s.y,s.z],position);assert.equal(s.flightEnvelope.damage.structure,damage);
 s.airData.loadFactor=1;updateFlightEnvelope(s,.1);updateFlightAlerts(s);assert(!s.flightEnvelope.damageIncreasing);assert(canSichuanSkip(s));assert.equal(s.flightEnvelope.damage.structure,damage);
});
