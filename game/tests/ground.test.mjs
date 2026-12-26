import {playerPush} from "../src/traffic/service.js";
import {updateTaxiSpeed} from '../src/missions/taxi-speed.js';
import englishPilotClean from '../src/comms/english-pilot-clean.json' with {type:'json'};
import test from 'node:test';
import assert from 'node:assert/strict';
import {stat}from 'node:fs/promises';
import {createFlight,advanceFlight,advanceSimulation,setDetent,setLever,stepFlaps,skipPushback,cycleAutoBrake,toggleAutoThrust,restoreCheckpoint,setEngineStatus,KT}from '../src/flight.js';
import {afterGroundPhysics,groundTarget,remainingTaxiDistance,entryPoints,recordedDepartures,DEPARTURE,airportIntro,groundActive,groundFrozen,skipTaxi,skipAirportIntro}from '../src/missions/ground.js';
import {groundPilot}from './ground-pilot.mjs';
import {pilotInput}from './pilot.mjs';
import {holdRadioForPlayback,setRadioLanguage,clipUrl,radioClipDuration}from '../src/comms/radio.js';
import radio from '../src/comms/ground-radio.json' with{type:'json'};
import {normalizeProgress}from '../src/missions/progress.js';
import {refreshAirData}from '../src/sim/aerodynamics.js';
import {t}from '../src/i18n/index.js';
const create=()=>createFlight(null,{levelId:'daxing-takeoff'});
function until(s,condition,input=()=>({}),seconds=600){for(let i=0;i<seconds*50&&!s.result&&!condition(s);i++)advanceFlight(s,input(s),.02);assert(condition(s),JSON.stringify({result:s.result,ground:s.ground,x:s.x,z:s.z}));return s;}
const atTaxi=()=>until(create(),s=>s.ground.stage==='taxi');
const atHold=()=>{const s=atTaxi();assert(skipTaxi(s));return until(s,s=>s.ground.stage==='holding');};

test('real stand 107 starts stopped, unpowered and with no runway permission; training remains on runway',()=>{
 const s=create();assert.equal(s.x,DEPARTURE.stand.x);assert.equal(s.z,DEPARTURE.stand.z);assert(s.engines.every(e=>e.status==='off'&&e.thrustN===0));assert.equal(s.flapPosition,0);assert(!s.ground.entryCleared&&!s.ground.takeoffCleared);assert(!createFlight(null,{levelId:'takeoff'}).ground);
 for(let i=0;i<150;i++){setDetent(s,'TOGA');advanceFlight(s,{throttle:1,pitch:1,steer:1},.02);}
 assert.equal(s.x,DEPARTURE.stand.x);assert.equal(s.throttle,0);assert.equal(s.stickRoll,0);assert(!skipTaxi(s));
});
test('airport view can be skipped independently of automatic preparation and permission',()=>{
 const s=create();assert(skipAirportIntro(s));assert(s.ground.introSkipped);assert.equal(s.ground.stage,'gate');assert(!s.ground.entryCleared);const before=structuredClone(s);advanceSimulation(s,{},0);assert.deepEqual(s,before);
 until(s,s=>s.ground.stage==='taxi');assert.equal(s.x,DEPARTURE.handoff.x);assert.equal(s.flaps,0);assert.equal(s.flapPosition,0);assert(s.engines.every(e=>e.status==='running'));assert.equal(s.throttle,0);assert(!s.radio.fired.takeoff);
});
test('skip transfers only to a stationary external hold, preserves failures and requires manual entry',()=>{
 const s=atTaxi();setEngineStatus(s,0,'failed');setEngineStatus(s,1,'off');setLever(s,.1);advanceFlight(s,{steer:.7},.02);assert(skipTaxi(s));assert(groundFrozen(s));until(s,s=>s.ground.stage==='holding');
 assert.equal(s.x,DEPARTURE.hold.x);assert.equal(s.z,DEPARTURE.hold.z);assert.equal(s.airData.groundSpeed,0);assert.equal(s.throttle,0);assert.equal(s.stickRoll,0);assert(s.ground.heldShort);assert(!s.ground.entryCleared&&!s.ground.lineupComplete&&!s.ground.takeoffCleared);assert(!s.radio.fired.takeoff);assert(s.ground.skippedSeconds>200);assert.equal(s.engines[0].status,'failed');assert.equal(s.engines[1].status,'off');
 const restored=restoreCheckpoint(s);assert.equal(restored.x,s.x);assert.equal(restored.ground.stage,'holding');assert(!restored.ground.entryCleared);assert.equal(restored.engines[0].status,'failed');
});
test('taxi limits actual engine demand, keeps wheels down, and accepts manual flap selection',()=>{
 const s=atTaxi();assert(stepFlaps(s));setDetent(s,'TOGA');assert.equal(s.throttle,0);setLever(s,1);assert.equal(s.throttle,.18);
 for(let i=0;i<300;i++)advanceFlight(s,{pitch:1},.02);
 assert(s.engines.every(e=>e.command<=.18));assert(Math.abs(s.pitch)<.01);assert(s.noseWheelDown&&s.runwayContact.supportN>0);assert(s.runwayContact.wheels.every(w=>w.gap===null||w.gap>=-.01));assert(!s.airborne);assert.equal(s.flaps,1);assert.equal(s.flapPosition,1);
});
for(const skip of[false,true])test(`${skip?'skipped':'complete'} taxi, stopped hold, manual lineup, separate clearances and takeoff complete through controls`,()=>{
 const s=create();if(skip)assert(stepFlaps(s));let stages=new Set();until(s,s=>s.ground.takeoffCleared,s=>{stages.add(s.ground.stage);return groundPilot(s,{skip})||{};},600);
 assert(stages.has('holding')&&stages.has('lineup')&&stages.has('takeoff-clearance'));assert(s.ground.manualEntryDistance>200);assert(s.ground.heldShort&&s.ground.lineupComplete);assert(Math.abs(s.x)<6&&Math.abs(s.yaw)<5*Math.PI/180);assert(s.airData.groundSpeed<1/KT);
 assert.equal(s.flaps,Number(skip));assert.equal(s.flapPosition,Number(skip));assert.equal(s.slatAngle,skip?18:0);assert.equal(s.ground.skipped,skip);if(!skip)assert(s.ground.distance>1500);
 until(s,s=>!!s.result,pilotInput,150);assert(s.result.levelCleared);assert(s.airborne&&s.gearPosition<.02);assert(!s.terrain.events.some(e=>e.level));
});
test('entry clearance alone never authorizes TOGA or grants lineup completion',()=>{
 const s=atHold();until(s,s=>s.ground.entryCleared);setDetent(s,'TOGA');assert.equal(s.throttle,0);assert(!s.ground.takeoffCleared&&!s.ground.lineupComplete);assert(!s.radio.fired.takeoff);
 for(let i=0;i<500;i++)advanceFlight(s,{brake:true},.02);assert.equal(s.ground.stage,'lineup');assert(!s.ground.lineupComplete);assert(!skipTaxi(s));
});
test('surface departure detects off-route driving and unauthorized runway entry before mission completion',()=>{
 const warned=atTaxi();Object.assign(warned,{x:-105,z:-100,yaw:Math.PI/2,velocity:{x:5,y:0,z:0}});refreshAirData(warned);advanceFlight(warned,{},.02);assert(warned.radio.active?.event==='ground-stop'||warned.radio.pending.some(l=>l.event==='ground-stop'));assert(!warned.result);
 for(const type of['route','incursion']){const s=atTaxi();if(type==='route'){s.x-=80;}else{s.x=-88;s.z=-100;s.yaw=Math.PI/2;}
  until(s,s=>!!s.result,()=>({brake:true}),4);assert.equal(s.result.success,false);assert.equal(s.result.title,type==='route'?'偏离滑行道':'未经许可进入跑道');assert(!s.result.levelCleared);
 }
});
test('taxi speeding warns and deducts points without ending the attempt',()=>{
 const s=atTaxi();s.airData.groundSpeed=34/KT;
 // Isolated monitor samples keep route/acceleration failures independent.
 for(let i=0;i<420;i++){s.time+=.01;updateTaxiSpeed(s,.01);}
 assert(!s.result);assert.equal(s.taxiAssessment.penalty,5);assert.equal(s.taxiAssessment.events.length,1);
 assert(s.radio.pending.some(l=>l.event==='ground-speed')||s.radio.active?.event==='ground-speed');
 for(let i=0;i<1800;i++){s.time+=.01;updateTaxiSpeed(s,.01);}
 assert.equal(s.taxiAssessment.penalty,5,'no per-frame deductions');
 for(let i=0;i<300;i++){s.time+=.01;updateTaxiSpeed(s,.01);}
 assert.equal(s.taxiAssessment.penalty,10);assert(!s.result);
});
test('ground radio uses bilingual recordings, measured timing and the normal radio DSP URLs',async()=>{
 for(const lang of['zh','en'])for(const[key,lines]of Object.entries(radio[lang]))for(let i=0;i<lines.length;i++){const id=`ground-${key}-${i}`;assert((await stat(new URL(`../../public/assets/radio/${lang==='en'?'en/':''}${id}.mp3`,import.meta.url))).size>1000);assert(radio.durations[lang][id]>0);assert(!/\p{Script=Han}/u.test(t(lines[i][1],'en')));assert(clipUrl(id,lang).includes(radio.version));}
 const s=create();advanceFlight(s,{},.02);assert.equal(s.radio.active.clip,'ground-preparation-0');setRadioLanguage(s,'en');assert(Math.abs(s.radio.active.until-(s.time+radioClipDuration(s.radio.active.clip,'en')))<1e-8);
 // Time the actual English exchange, including the inter-line gap and
 // handoff. A fixed wall-clock floor misses truncated or reordered clips.
 const firstEnd=s.radio.active.until;
 until(s,s=>s.ground.stage==='taxi');
 const lines=s.radio.history.filter(l=>l.event==='preparation');
 assert.equal(lines.length,2);
 assert.equal(lines[0].clip,'ground-preparation-0');
 assert.equal(lines[1].clip,'ground-preparation-1');
 assert(lines[1].started>=firstEnd+.55);
 const lastEnd=lines[1].started+radioClipDuration(lines[1].clip,'en',lines[1].speakerVoice);
 assert.equal(lines[1].until,lastEnd);
 const handoff=Math.max(8,lastEnd)+playerPush(s).end;
 assert(s.time>=handoff&&s.time<handoff+.09);
});
test('old runway-only Daxing scores expire without affecting training or landing records',()=>{
 const p=normalizeProgress({levels:{takeoff:{bestScore:90},'daxing-takeoff':{bestScore:95},'daxing-landing':{bestScore:92}}});assert(!p.levels['daxing-takeoff']);assert.equal(p.levels.takeoff.bestScore,90);assert.equal(p.levels['daxing-landing'].bestScore,92);
});

test('late preparation playback spans the overhead cut and releases pushback in order',()=>{
 for(const skip of [false,true]){
  const s=create();
  advanceFlight(s,{},.02);
  const pilot=s.radio.active;
  if(skip)assert(skipAirportIntro(s));
  for(let n=0;n<300;n++){
   holdRadioForPlayback(s,{...pilot,language:s.radio.language,elapsed:n*.01},.02,n*20);
   advanceFlight(s,{},.02);
  }
  assert(!airportIntro(s));
  assert.equal(s.radio.active,pilot);
  assert.equal(s.ground.stage,'gate');
  holdRadioForPlayback(s,{...pilot,language:s.radio.language,elapsed:4,ended:true},.02,6000);
  until(s,s=>s.radio.active?.role==='tower',undefined,1);
  assert(s.radio.active.started>=6.55);
  until(s,s=>s.ground.stage==='leaving',undefined,30);
  assert.deepEqual(s.radio.history.map(l=>l.role),['pilot','tower']);
 }
});

for(const skipPush of [false,true])for(const skip of [false,true])for(const manual of [false,true]){
 test(`airline configuration through runway clearance: skipPush=${skipPush}, skipTaxi=${skip}, manual=${manual}`,()=>{
  const s=createFlight(null,{levelId:'pkx-hgh',randomEvents:false,operationsSeed:17});
  assert.equal(s.flaps,0);assert.equal(s.flapPosition,0);
  if(manual){
   assert.ok(stepFlaps(s)&&stepFlaps(s));s.spoilersArmed=true;cycleAutoBrake(s);toggleAutoThrust(s);
  }
  const brake=s.autoBrake,stages=new Set();
  assert.equal(brake!=='OFF',manual);
  const check=f=>{
   assert.equal(f.flaps,manual?2:0);assert.equal(f.spoilersArmed,manual);assert.equal(f.autoBrake,brake);
   assert.equal(f.autoThrust,manual);assert.ok(!f.autoThrustActive&&!f.autoBrakeActive&&!f.spoilersDeployed);
   assert.ok(f.gear&&f.gearPosition===1);
   if(!manual)assert.equal(f.flapPosition,0);
  };
  until(s,f=>f.ground.takeoffCleared,f=>{
   const stage=f.ground.stage;
   if(!stages.has(stage)){
    stages.add(stage);check(f);
    if(stage==='leaving'&&skipPush)assert.ok(skipPushback(f));
    if(stage!=='gate'&&stage!=='leaving'&&stage!=='skip'){
     const r=restoreCheckpoint(f);check(r);advanceFlight(r,{brake:true},.02);check(r);
    }
   }
   return groundPilot(f,{skip})||{};
  });
  for(const stage of ['gate','leaving','taxi','holding','lineup','takeoff-clearance'])assert.ok(stages.has(stage),stage);
  assert.equal(stages.has('skip'),skip);assert.ok(s.ground.heldShort&&s.ground.entryCleared&&s.ground.lineupComplete);
  assert.ok(s.ground.manualEntryDistance>120);assert.equal(s.flapPosition,s.flaps);check(s);
  const ready=restoreCheckpoint(s);check(ready);setDetent(ready,'TOGA');assert.equal(ready.throttle,1);
 });
}

test('the frozen push and skip advance one actuator tick and preserve an in-transit hold checkpoint',()=>{
 const s=create();
 until(s,f=>f.ground.stage==='leaving');
 assert.ok(stepFlaps(s));advanceFlight(s,{},.02);assert.equal(s.flapPosition,.22*.02);
 assert.ok(skipPushback(s));assert.equal(s.flapPosition,.22*.02);
 until(s,f=>f.ground.stage==='taxi');
 assert.ok(stepFlaps(s,-1));until(s,f=>f.flapPosition===0);
 assert.ok(skipTaxi(s));assert.ok(stepFlaps(s));
 const start=s.time;
 until(s,f=>f.ground.stage==='holding');
 assert.ok(Math.abs(s.flapPosition-(s.time-s.ground.skippedSeconds-start)*.22)<1e-8);
 const r=restoreCheckpoint(s);assert.equal(r.flaps,1);assert.equal(r.flapPosition,s.flapPosition);
 advanceFlight(r,{},.02);assert.equal(r.flapPosition,s.flapPosition+.22*.02);
});

test('legacy gate snapshots keep separate targets and actual positions; taxi-in stays crew controlled',()=>{
 const s=create();
 Object.assign(s.checkpoint,{flaps:1,flapPosition:.4,autoBrake:'MED',spoilersArmed:true});
 delete s.checkpoint.aircraft.definitionVersion;
 const r=restoreCheckpoint(s);
 assert.equal(r.flaps,1);assert.equal(r.flapPosition,.4);
 advanceFlight(r,{},.02);assert.equal(r.flapPosition,.4+.22*.02);
 assert.ok(r.spoilersArmed);assert.equal(r.autoBrake,'MED');
 const arrival=createFlight('landing');
 arrival.airborne=false;arrival.landed=true;arrival.ground={arrival:true,stage:'taxi-in'};
 assert.equal(stepFlaps(arrival,-1),false);assert.equal(arrival.flaps,arrival.landingConfig);
});

// Local metre coordinates keep intersection and return-lane cases away
// from the protected runway. Feed consecutive motion samples, not indices.
function routeFixture(t,vertices){
 const s=create();
 const taxiPoints=vertices.map(([x,z])=>({x:x-500,z:z-500}));
 recordedDepartures.daxing={...DEPARTURE,taxiPoints};
 t.after(()=>delete recordedDepartures.daxing);
 s.ground.stage='taxi';
 s.airData.groundSpeed=5;
 return s;
}
function sample(s,dx,dz,n=1){
 for(let j=0;j<n;j++){
  const previous={x:s.x,z:s.z};
  s.x+=dx;s.z+=dz;s.time+=.1;
  afterGroundPhysics(s,previous,.1,{checkpoint(){}});
 }
}
for(const side of [-1,1])test('recover a missed '+(side<0?'left':'right')+' turn after parallel drift',t=>{
 const s=routeFixture(t,[[0,80],[0,0],[side*100,0]]);
 Object.assign(s,{x:-500+side*20,z:-482,yaw:side*Math.PI/2});
 sample(s,.5*side,0,10);
 assert.equal(s.ground.routeIndex,1);
 sample(s,0,-.5,36);
 sample(s,.5*side,0,3);
 assert.equal(s.ground.routeIndex,1);
 sample(s,.5*side,0,7);
 const target=groundTarget(s);
 assert.equal(target.index,2);
 assert.equal(target.crossTrack,0);
 assert.equal((target.x-s.x)*side,15);
 assert.equal(remainingTaxiDistance(s),70);
 assert(!s.ground.heldShort&&!s.ground.entryCleared&&!s.result);
 sample(s,.5*side,0,10);
 assert.equal(remainingTaxiDistance(s),65);
});

test('rejoining after short bends measures the route but skip still charges the direct leg',t=>{
 const s=routeFixture(t,[[0,80],[0,0],[6,0],[10,-4],[10,-70],[90,-70]]);
 Object.assign(s,{x:-487,z:-525,yaw:0});
 sample(s,0,-.5,10);
 const target=groundTarget(s);
 assert.equal(target.index,4);
 assert.equal(target.crossTrack,3);
 assert.equal(target.x,-490);
 assert.equal(target.z,s.z-15);
 assert(Math.abs(remainingTaxiDistance(s)-(40+80))<1e-6);
 assert(skipTaxi(s));
 assert(Math.abs(s.ground.remainingAtSkip-(Math.hypot(3,40)+80))<1e-6);
});

test('rejoin requires movement, heading and continuous forward samples',t=>{
 const s=routeFixture(t,[[0,70],[0,0],[80,0]]);
 Object.assign(s,{x:-470,z:-500,yaw:Math.PI/2});
 sample(s,0,0,20);
 sample(s,-.5,0,10);
 s.yaw=-Math.PI/2;
 sample(s,.5,0,10);
 sample(s,-.5,0,10);
 s.yaw=Math.PI/2;
 sample(s,.5,0,4);
 sample(s,0,0);
 sample(s,.5,0,4);
 assert.equal(s.ground.routeIndex,1);
 sample(s,.5,0,2);
 assert.equal(s.ground.routeIndex,2);
});

for(const [label,vertices] of [
 ['crossing',[[0,50],[0,0],[50,0],[30,25],[30,-30]]],
 ['parallel',[[0,50],[0,0],[60,0],[60,8],[0,8]]],
 ['distant loop',[[0,50],[0,0],[-120,0],[-120,90],[10,90],[10,0],[70,0]]],
])test('rejoin rejects a '+label+' within the route corridor',t=>{
 const s=routeFixture(t,vertices);
 Object.assign(s,{x:-475,z:-500,yaw:Math.PI/2});
 sample(s,.5,0,16);
 assert.equal(s.ground.routeIndex,1);
 assert(!s.result);
});

test('rejoin across short entry chords cannot grant lineup or takeoff clearance',()=>{
 const s=atHold();
 until(s,s=>s.ground.entryCleared);
 const taxi=s.ground.routeIndex;
 Object.assign(s,{x:0,z:-113,yaw:0});
 s.airData.groundSpeed=5;
 sample(s,0,-.5,10);
 assert.equal(s.ground.entryIndex,entryPoints(s).length-1);
 assert.equal(s.ground.routeIndex,taxi);
 assert(groundTarget(s).z<s.z&&Math.abs(remainingTaxiDistance(s)-57)<.1);
 sample(s,0,-.5,100);
 s.airData.groundSpeed=0;sample(s,0,0,10);
 assert.equal(s.ground.stage,'lineup');
 assert(!s.ground.lineupComplete&&!s.ground.takeoffCleared&&!s.radio.fired.takeoff);
});
