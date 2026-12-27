import {rejectionPresets} from '../src/missions/rejected-takeoff.js';
import {flightReport} from '../src/missions/flight-report.js';
import {join} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {LEVELS,getLevel,nextLevel,starsFor} from '../src/missions/catalog.js';
import {trimAlpha} from '../src/sim/aerodynamics.js';
import {holdConfiguration,afterLevelPhysics,beforeLevelPhysics,levelInstruction,levelChecks} from '../src/missions/runtime.js';
import {createFlight,advanceFlight,advanceSimulation,centerStick,radioAltitude,setMotion,setDetent,setLever,stepFlaps,toggleGear,toggleAP,toggleApproach,toggleAutoThrust,toggleReverse,beginGoAround,confirmAction,restoreCheckpoint,KT} from '../src/flight.js';
import {queueRadio,updateRadio,calloutClip} from '../src/comms/radio.js';
import script from '../src/comms/script.json' with {type:'json'};
import durations from '../src/comms/durations.json' with {type:'json'};
import {loadProgress,saveProgress,normalizeProgress,recordResult,recommendedLevel} from '../src/missions/progress.js';
import {flyLevel,pilotInput} from './pilot.mjs';
function advance(s,seconds,input={}){for(let i=0;i<seconds*50&&!s.result;i++)advanceFlight(s,typeof input==='function'?input(s):input,.02);return s;}
// Prepared 900 ft unit fixture for testing a fault in isolation. Playable
// entry conditions and full preparation are separately tested for every level.
function trigger(id){
 const s=createFlight(null,{levelId:id});
 if(id==='dual-glide'){advance(s,2.2);return s;}
 s.x=0;s.y=2.8+900/3.28084;s.z=(s.y-2.8-15.24)/Math.tan(3*Math.PI/180);s.yaw=0;
 s.gear=true;s.gearPosition=1;s.flaps=s.flapPosition=id==='flap-jam'?2:s.landingConfig;s.spoilersArmed=true;s.autoBrake='MED';s.landingChecklistConfirmed=false;
 s.apprArmed=s.locCaptured=s.gsCaptured=true;s.previousRA=900;setMotion(s,{speed:(id==='flap-jam'?165:s.vapp)/KT,verticalSpeed:-3.8,yaw:0});s.pitch=trimAlpha(s)+s.airData.gamma;
 if(id==='flap-jam')stepFlaps(s,1);advance(s,.02);return s;
}

test('14 ordered levels include a continuous single-engine return, weather and selected failures',()=>{
 assert.equal(LEVELS.length,14);assert.equal(new Set(LEVELS.map(l=>l.id)).size,14);
 LEVELS.forEach((l,i)=>{assert.equal(l.order,i<8?i+1:i+5);if(i)assert(l.difficulty>=LEVELS[i-1].difficulty);const s=createFlight(null,{levelId:l.id});assert.equal(s.levelId,l.id);assert.equal(s.mission.kind,l.kind);assert(!s.result);});
 assert.equal(getLevel('engine-out').kind,'engine-return');assert.equal(nextLevel('dual-glide').id,'a380-takeoff');assert.equal(nextLevel('missing'),null);
});
const emergencies={
 'rejected-takeoff':[60,120,'brakes'],'athr-failure':[180,240,'athr'],'flap-jam':[180,240,'flaps'],
 windshear:[120,180,'windshear'],'engine-out':[360,540,'engine'],'dual-glide':[180,240,'dual']
};
for(const l of LEVELS)test(`whole-level flight: ${l.id}`,()=>{
 const s=flyLevel(createFlight(null,{levelId:l.id,operationsSeed:0}));assert(s.result?.levelCleared,JSON.stringify({id:l.id,result:s.result,phase:s.phase,route:s.route?.index}));
 if(emergencies[l.id]){
  const [min,max,event]=emergencies[l.id];
  console.log(l.id,Math.round(s.time),'s',s.result.score,'points');
  assert(s.time>=min&&s.time<=max);
  assert.equal(s.mission.events.filter(e=>e.type===event).length,1);
  assert(s.mission.triggered);
  if(l.requiresLanding)assert(s.landed&&s.airData.groundSpeed===0&&s.mission.acknowledged);
  if(l.id==='windshear')assert(s.mission.clear&&!s.mission.recovery&&s.airborne&&s.verticalSpeed>.5&&!s.touchdown);
  const empty=normalizeProgress(null),record=recordResult(empty,s).levels[l.id];
  assert.equal(record.bestScore,s.result.score);assert.equal(record.stars,starsFor(record.bestScore));
  const practice=restoreCheckpoint(s);
  assert(practice.mission.practice&&!practice.result&&practice.mission.triggered);
  assert.equal(practice.mission.triggerTime,s.mission.triggerTime);
  assert.equal(practice.mission.fault?.type,s.mission.fault?.type);
  assert.equal(practice.systems.flapsJammed,s.systems.flapsJammed);
  assert.equal(practice.systems.autoThrustAvailable,s.systems.autoThrustAvailable);
  assert.deepEqual(practice.engines.map(e=>e.status),s.engines.map(e=>e.status));
  advance(practice,.1,pilotInput);
  assert.equal(practice.mission.events.filter(e=>e.type===event).length,1);
  practice.result=s.result;assert.equal(recordResult(empty,practice),empty);
  const fresh=createFlight(null,{levelId:l.id,operationsSeed:s.operationsSeed});
  assert(!fresh.mission.triggered&&!fresh.mission.practice&&!fresh.result);
  assert.equal(fresh.mission.events.length,0);
  if(l.id==='flap-jam')assert.equal(fresh.landingConfig,4);
  if(l.id==='athr-failure')assert(fresh.systems.autoThrustAvailable&&!fresh.systems.thrustLocked);
  if(l.id==='rejected-takeoff')assert.equal(fresh.mission.reject.triggerKt,s.mission.reject.triggerKt);
  if(l.requiresLanding){
   s.mission.acknowledged=false;afterLevelPhysics(s,.01);
   assert(!s.result.levelCleared);assert.equal(recordResult(empty,s),empty);
   s.mission.acknowledged=true;afterLevelPhysics(s,.01);
  }
 }
 if(l.kind==='circuit'||l.kind==='engine-return'){assert.deepEqual(s.route.visited,[0,1,2,3]);assert(s.route.inFinal);assert(s.touchdown&&s.landingChecklistConfirmed);assert(s.gates.every(g=>g.passed&&!g.preset));}
 if(l.kind==='engine-return'){assert.equal(s.engines[0].status,'failed');assert.equal(s.engines[0].thrustN,0);assert.equal(s.airData.groundSpeed,0);}
 if(['takeoff','short-landing','ils-approach','goaround','circuit','crosswind','low-visibility','athr-failure','ils-loss'].includes(l.id))assert.equal(s.radio.emergency,null,`${l.id}: controllable ordinary scenario should not declare an emergency`);
 if(l.kind==='dual-glide'){assert(s.engines.every(e=>e.thrustN===0&&e.status==='failed'));assert(s.touchdown.descent<6.5);assert(s.z>=-2600);}
});
test('optional AP flies the continuous single-engine route and hands back the manual final',()=>{
 const s=createFlight(null,{levelId:'engine-out'});let enabled=false,handedBack=false;
 for(let i=0;i<40000&&!s.result;i++){let input=pilotInput(s);
  if(s.route.active&&!s.route.inFinal&&s.mission.triggered&&radioAltitude(s)>300){if(!enabled){centerStick(s);toggleAP(s);enabled=true;}input={};}
  if(enabled&&s.route.inFinal&&radioAltitude(s)<200&&!s.autoPilot)handedBack=true;
  advanceFlight(s,input,.02);
 }
 assert(enabled&&handedBack);assert(s.result?.levelCleared);assert.equal(s.engines[0].thrustN,0);assert.deepEqual(s.route.visited,[0,1,2,3]);
});
test('route stages are reached by continuous movement and gates only run in final',()=>{
 const s=createFlight(null,{levelId:'circuit'});let distance=0,maxJump=0;
 for(let i=0;i<40000&&!s.result;i++){const before={x:s.x,y:s.y,z:s.z};advanceFlight(s,pilotInput(s),.02);const d=Math.hypot(s.x-before.x,s.y-before.y,s.z-before.z);distance+=d;maxJump=Math.max(maxJump,d);if(!s.route.inFinal)assert.equal(s.gates.length,0);}
 assert(s.result?.levelCleared);assert(distance>24000);assert(maxJump<10);for(const key of ['crosswind','downwind','base','final'])assert(s.radio.fired[key]);
});
test('climbing through 1000 ft does not finish the merged single-engine lesson',()=>{
 const s=createFlight(null,{levelId:'engine-out'});
 for(let i=0;i<10000&&radioAltitude(s)<1100;i++)advanceFlight(s,pilotInput(s),.02);
 assert(radioAltitude(s)>=1100);assert.equal(s.engines[0].status,'failed');assert.equal(s.result,null);assert(!s.route.inFinal);
 const r=restoreCheckpoint(s);assert.equal(r.engines[0].status,'failed');assert(r.mission.practice);const count=r.mission.events.filter(e=>e.type==='engine').length;advance(r,.1,pilotInput);assert.equal(r.mission.events.filter(e=>e.type==='engine').length,count);
});
test('A/THR failure latches availability and holds current output until lever matching',()=>{
 const s=trigger('athr-failure'),lever=s.throttle,held=[...s.systems.heldCommands];
 assert(!s.systems.autoThrustAvailable&&s.systems.thrustLocked);assert.equal(lever,.78);assert.equal(toggleAutoThrust(s),false);
 s.autoThrust=true;advance(s,1);assert.equal(s.autoThrustActive,false);assert.equal(s.throttle,lever);s.engines.forEach((e,i)=>assert(Math.abs(e.command-held[i])<.001));
 setLever(s,held.reduce((a,b)=>a+b)/2);assert(!s.systems.thrustLocked);assert(s.mission.manualTakenOver);assert(!s.systems.autoThrustAvailable);
});
test('ILS loss removes signal capture and does not feed hidden runway truth to AP',()=>{
 const s=trigger('ils-loss');assert(!s.systems.ils.localizer&&!s.systems.ils.glideSlope);assert(!s.locCaptured&&!s.gsCaptured&&!s.flightDirector&&!s.autoPilot);
 toggleApproach(s);assert(!s.apprArmed);s.x=500;advance(s,.02);assert(Math.abs(s.guidance.roll)<.001);assert(s.locDeviation!==0);assert(!s.gsCaptured);
});
test('flap jam freezes actual position and uses the real configuration for speed/checks',()=>{
 const s=trigger('flap-jam');assert(s.systems.flapsJammed);assert.equal(s.flapPosition,2);assert.equal(s.landingConfig,2);assert.equal(s.vapp,165);
 assert.equal(stepFlaps(s,-1),false);advance(s,2);assert.equal(s.flapPosition,2);confirmAction(s);assert(s.mission.acknowledged);assert(!s.landingChecklistConfirmed);confirmAction(s);assert(s.landingChecklistConfirmed);
});
test('a jammed-flap go-around continues into a real return and landing with the actual stuck configuration',()=>{
 const s=trigger('flap-jam');confirmAction(s);beginGoAround(s);advance(s,220,pilotInput);assert.equal(s.result,null);assert.equal(s.mission.recovery.stage,'return');assert.equal(s.flapPosition,2);flyLevel(s);assert(s.result?.levelCleared);assert.equal(s.touchdown.flapPosition,2);
});
test('double failure removes thrust/AP/reverse and never repairs itself on crew commands',()=>{
 const s=trigger('dual-glide');assert(s.engines.every(e=>e.thrustN===0));assert(s.systems.emergencyPower&&!s.systems.apAvailable);assert.equal(s.throttle,.78);toggleAP(s);assert(!s.autoPilot);assert.equal(beginGoAround(s),false);
 setDetent(s,'TOGA');advance(s,2);assert(s.engines.every(e=>e.thrustN===0));assert(!s.autoThrustActive);s.landed=true;setDetent(s,'IDLE');toggleReverse(s);assert(!s.reverse);
});
test('rain/fog visual conditions and wet/crosswind forces are distinct presets',()=>{
 const fog=createFlight(null,{levelId:'low-visibility'}),wet=createFlight(null,{levelId:'crosswind'});
 assert(fog.weather.visibility<1000&&fog.weather.overcast>.5&&fog.weather.rain>0);advance(fog,.02);assert(!fog.systems.visualReferences);
 assert(wet.weather.runwayFriction<.5);assert(Math.abs(wet.airData.wind.x)>3);assert(wet.weather.visibility>10000);
});
test('late low-visibility decisions continue to landing instead of ending in the air',()=>{
 const s=trigger('low-visibility');s.y=2.8+90/3.28084;s.z=1000;setMotion(s,{speed:150/KT,verticalSpeed:-3});advance(s,.02);assert(s.mission.lateDecision);beginGoAround(s);advance(s,220,pilotInput);assert.equal(s.result,null);assert(s.mission.recovery);flyLevel(s);assert(s.result?.levelCleared);assert(s.touchdown&&s.airData.groundSpeed===0);
});
test('lowering FCU altitude cannot bypass the decision lesson climb, and circuit abort selects 3000 ft',()=>{
 const s=createFlight(null,{levelId:'low-visibility'});beginGoAround(s);s.selectedAltitude=1000;
 s.y=2.8+1000/3.28084;s.gear=false;s.gearPosition=0;s.flaps=s.flapPosition=1;setMotion(s,{speed:180/KT,verticalSpeed:0});
 advance(s,8,pilotInput);assert.equal(s.result,null);assert(s.mission.stableSeconds<3);
 const circuit=createFlight(null,{levelId:'circuit'});circuit.airborne=true;setMotion(circuit,{speed:175/KT,verticalSpeed:3});circuit.y=400;
 assert(beginGoAround(circuit));assert.equal(circuit.selectedAltitude,3000);assert(!circuit.route.active);
});
test('early low-visibility avoidance is accepted',()=>{
 const s=createFlight(null,{levelId:'low-visibility'});beginGoAround(s);advance(s,220,pilotInput);assert.equal(s.result,null);assert(s.mission.avoided);flyLevel(s);assert(s.result?.levelCleared&&s.landed);
});
test('windshear holds configuration and permits existing but not new AP during encounter',()=>{
 const s=createFlight(null,{levelId:'windshear'});s.gear=true;s.gearPosition=1;s.flaps=s.flapPosition=3;s.mission.triggered=true;s.mission.clear=false;assert(holdConfiguration(s));assert.equal(toggleGear(s),false);assert.equal(stepFlaps(s,-1),false);toggleAP(s);assert(!s.autoPilot);s.autoPilot=true;advance(s,.02);assert(s.autoPilot);
 s.mission.clear=true;assert(toggleGear(s));assert(stepFlaps(s,-1));
});
test('a safe go-around in a landing-only lesson is acknowledged without false completion',()=>{
 const s=createFlight(null,{levelId:'short-landing'});s.result={success:true,title:'复飞成功',score:95};afterLevelPhysics(s,.02);assert(!s.result.levelCleared);
});
test('whole ILS completion needs both actual gates and checklist',()=>{
 const s=createFlight(null,{levelId:'ils-approach'});s.landed=true;s.result={success:true,score:55};afterLevelPhysics(s,.02);assert(!s.result.levelCleared);
});
test('radio is event-driven, serial, one-shot and critical conversations replace stale ones',()=>{
 const s=createFlight(null,{levelId:'takeoff'});advance(s,.02);assert.equal(s.radio.active.clip,'takeoff-0');const count=s.radio.pending.length;queueRadio(s,'takeoff');assert.equal(s.radio.pending.length,count);
 queueRadio(s,'engine',true);assert.equal(s.radio.active,null);s.time+=3;updateRadio(s);assert.equal(s.radio.active.clip,'engine-0');s.time=s.radio.active.until+.1;updateRadio(s);assert.equal(s.radio.active,null);s.time+=1;updateRadio(s);assert.equal(s.radio.active.clip,'engine-1');
 assert.equal(calloutClip('Five hundred, stable'),'call-h500');assert.equal(calloutClip('Autopilot off'),'call-ap-off');
});
test('paused simulation freezes radio and phase replay preserves already-fired exchanges',()=>{
 const s=createFlight(null,{levelId:'takeoff'});advance(s,.02);const active=structuredClone(s.radio.active);advanceSimulation(s,{},0);assert.deepEqual(s.radio.active,active);
 const r=restoreCheckpoint(s);assert(r.mission.practice);assert.deepEqual(r.radio.fired,s.checkpoint.radio.fired);
});
test('all scripted dialogue and safety cues have self-hosted, nonempty audio with duration metadata',async()=>{
 const ids=Object.keys(script).flatMap(key=>script[key].map((_,i)=>`${key}-${i}`));for(const id of [...ids,'call-h1000','call-h20','call-engine-one','call-all-engines','call-wind-shear','call-stall']){assert(durations[id]>0&&durations[id]<30,id);const file=process.env.PILOT_SIM_RADIO_ASSETS?join(process.env.PILOT_SIM_RADIO_ASSETS,`${id}.mp3`):new URL(`../../public/assets/radio/${id}.mp3`,import.meta.url);assert((await stat(file)).size>1000,id);const header=await readFile(file);assert(header.length>1000);}
});
test('progress retains unchanged lessons but invalidates old climb-only engine scores',()=>{
 const p=normalizeProgress({levels:{takeoff:{bestScore:94},'engine-out':{bestScore:100},windshear:{bestScore:99}}});assert.equal(p.levels.takeoff.stars,3);assert(!p.levels['engine-out']);assert(!p.levels.windshear);assert.equal(p.version,2);
 const s=createFlight(null,{levelId:'engine-out'});s.result={success:true,levelCleared:true,score:95};const next=recordResult(p,s);assert.equal(next.levels['engine-out'].revision,2);assert.equal(next.levels['engine-out'].bestScore,95);
});
test('best records persist without decreasing and phase practice cannot overwrite them',()=>{
 const values=new Map(),store={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};let p=loadProgress(store);const s=createFlight(null,{levelId:'takeoff'});s.result={success:true,levelCleared:true,score:94};p=recordResult(p,s);assert(saveProgress(store,p));assert.deepEqual(loadProgress(store),p);assert.equal(p.levels.takeoff.stars,3);assert.equal(recommendedLevel(p).id,'short-landing');s.result.score=70;assert.equal(recordResult(p,s),p);s.mission.practice=true;s.result.score=100;assert.equal(recordResult(p,s),p);
});
test('corrupt or denied local storage never blocks flight or creates achievements',()=>{
 const bad={getItem:()=>{throw Error();},setItem:()=>{throw Error();}};assert.deepEqual(loadProgress(bad),normalizeProgress(null));assert(!saveProgress(bad,normalizeProgress(null)));assert.deepEqual(normalizeProgress({levels:{unknown:{bestScore:100},takeoff:{bestScore:NaN}}}),normalizeProgress(null));
});

test('logbook records genuine starts, separates practice, filters obsolete entries and keeps legacy bests',async()=>{
 const {logStart,readLogbook,bestFlights}=await import('../src/missions/logbook.js');
 const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const s=createFlight(null,{levelId:'takeoff'});
 const log=logStart(storage,readLogbook(storage),s);
 assert.equal(log.entries[0].id,'takeoff');
 assert.equal(readLogbook(storage).entries[0].practice,false);
 s.mission.practice=true;
 const denied=logStart(null,readLogbook(null),s);
 assert.equal(denied.available,false);
 assert.equal(denied.entries[0].practice,true);
 assert.equal(readLogbook(storage).entries.length,1);
 storage.setItem('pilot-sim.recent.v1',JSON.stringify([{...log.entries[0],revision:0},null,{id:'missing'}]));
 assert.equal(readLogbook(storage).entries.length,0);
 const old=normalizeProgress({version:1,levels:{takeoff:{bestScore:95}}});
 const rows=bestFlights(old,{records:{}});
 assert.equal(rows[0].stars,3);
 assert.equal(rows[0].model,'a320');
});

test('training stages are continuous, unique and keep the mission order within each stage',async()=>{
 const {TRAINING_MISSIONS}=await import('../src/missions/catalog.js');
 const {trainingStages,trainingOrder,trainingSelection}=await import('../src/missions/menu-catalog.js');
 assert.deepEqual(trainingStages.map(([name,ids])=>[name,ids[0]]),[
  ['基础操纵','takeoff'],['进阶操作','ils-approach'],['应急处置','rejected-takeoff'],['A380 机型体验','a380-takeoff']
 ]);
 assert.deepEqual(trainingStages.map(([,ids])=>ids.length),[2,6,6,3]);
 const ids=TRAINING_MISSIONS.map(l=>l.id);
 assert.deepEqual(trainingOrder,ids);
 for(const [,group] of trainingStages)assert.deepEqual(group,ids.filter(id=>group.includes(id)));
 assert.deepEqual(trainingStages[1][1],['ils-approach','goaround','circuit','crosswind','low-visibility','ils-loss']);
 for(const l of TRAINING_MISSIONS){
  assert.equal(trainingSelection(l,{selected:'removed'}),l.id);
  assert.equal(trainingSelection(TRAINING_MISSIONS[0],{selected:l.id}),l.id);
  assert.equal(trainingSelection(null,{selected:'dual-glide'},l.id),l.id);
 }
});

test('history filters keep the selection visible and explicit logbook targets take priority',async()=>{
 const {HISTORICAL_MISSIONS:list,TRAINING_MISSIONS}=await import('../src/missions/catalog.js');
 const {historyCategories:categories,catalogSelection}=await import('../src/missions/menu-catalog.js');
 assert.equal(list.filter(categories[0][1]).length,list.length);
 for(const [category,[,matches]] of categories.entries()){
  assert(list.some(matches));
  for(const selected of ['removed',...list.map(l=>l.id)]){
   const view=catalogSelection(list,categories,TRAINING_MISSIONS[0],{category,selected});
   assert(list.some(l=>matches(l)&&l.id===view.selected));
   if(list.some(l=>matches(l)&&l.id===selected))assert.equal(view.selected,selected);
  }
  for(const target of list){
   const view=catalogSelection(list,categories,null,{category,selected:'removed'},target.id);
   assert.equal(view.selected,target.id);
   assert.equal(view.category,matches(target)?category:0);
  }
 }
});

test('training covers and historical dates are available for the menu',async()=>{
 const {TRAINING_MISSIONS,HISTORICAL_MISSIONS}=await import('../src/missions/catalog.js');
 const {trainingCovers}=await import('../src/missions/menu-catalog.js');
 for(const l of TRAINING_MISSIONS){
  assert(trainingCovers[l.id],l.id);
  assert((await stat(new URL('../../public/assets/brand/'+trainingCovers[l.id]+'.webp',import.meta.url))).size>0);
  assert([1,2,3].includes(l.difficulty));
 }
 for(const l of HISTORICAL_MISSIONS)assert.equal(new Date(l.eventDate).toISOString().slice(0,10),l.eventDate);
});

test('flight report uses the recorded flight, landing and score after taxi, even on a runway variant',()=>{
 const s=createFlight(null,{levelId:'ctu-sha',runways:{hongqiao:'36R'},randomEvents:false});
 s.airline.landingEvidence={touchdown:{descent:0.6,offset:.83,speed:70}};
 s.result={success:true,score:96,levelCleared:true};
 const report=flightReport(s);
 assert.equal(report.route.number,s.airline.flight.number);
 assert.equal(report.route.origin.iata,'CTU');
 assert.equal(report.route.destination.iata,'SHA');
 assert.equal(report.score,96);
 assert.equal(report.stars,3);
 assert.deepEqual(report.metrics,[['接地下降率',118,'ft/min'],['中心线偏差','0.8','m'],['着陆速度',136,'kt']]);
 for(const [score,stars] of [[90,3],[89,2],[75,2],[74,1]]){
  s.result.score=score;
  assert.equal(flightReport(s).stars,stars);
 }
 s.mission.practice=true;
 assert.equal(flightReport(s).stars,0);
 assert.equal(flightReport(s).cleared,false);
});

test('flight report omits missing evidence, preserves zero and separates emergency destinations',()=>{
 const s=createFlight(null,{levelId:'ctu-sha',randomEvents:false});
 s.result={success:false,score:0};
 assert.equal(flightReport(s).score,null);
 assert.equal(flightReport(s).metrics.length,0);
 s.touchdown={offset:0,descent:NaN,speed:null};
 assert.deepEqual(flightReport(s).metrics,[['中心线偏差','0.0','m']]);
 const original=s.airline.destination;
 for(const [kind,target,code] of [['return',s.airline.origin,'CTU'],['divert','pudong','PVG']]){
  s.airline.diversion={kind,original,target};
  s.airline.destination=target;
  s.result={success:true,levelCleared:false,score:0,disposition:kind};
  const report=flightReport(s);
  assert.equal(report.route.destination.iata,code);
  assert.equal(report.route.planned.iata,'SHA');
  assert.equal(report.score,null);
  assert.equal(report.stars,0);
 }
});


test('emergency order, optional ILS challenge and revision migration agree with next and recommendation',()=>{
 const list=LEVELS.filter(l=>l.order>=13);
 assert.deepEqual(list.map(l=>l.id),Object.keys(emergencies));
 const levels={};
 for(const l of LEVELS){
  if(l.optional)continue;
  assert.equal(recommendedLevel(normalizeProgress({levels})).id,l.id);
  levels[l.id]={revision:l.revision,bestScore:91};
 }
 assert.equal(nextLevel('low-visibility').id,list[0].id);
 assert.equal(nextLevel('ils-loss').id,list[0].id);
 for(const [i,l] of list.entries())assert.equal(nextLevel(l.id).id,list[i+1]?.id??'a380-takeoff');
 const migrated=normalizeProgress({levels:{...levels,windshear:{revision:2,bestScore:100},'ils-loss':{revision:2,bestScore:79}}});
 assert(!migrated.levels.windshear);assert.equal(migrated.levels['ils-loss'].bestScore,79);
 assert.equal(recommendedLevel(migrated).id,'windshear');
});

function startRoll(seed){
 const s=createFlight(null,{levelId:'rejected-takeoff',operationsSeed:seed});
 assert.match(levelInstruction(s),/起飞襟翼/);
 stepFlaps(s);setDetent(s,'TOGA');assert.match(levelInstruction(s),/等待/);
 return s;
}
for(const [seed,preset] of rejectionPresets.entries())test('rejection margin at '+preset.triggerKt+' kt after two seconds of continued thrust',()=>{
 const s=startRoll(seed);
 for(let i=0;i<3000&&!s.mission.triggered;i++)advanceFlight(s,{},.01);
 const m=s.mission;
 assert(m.triggered&&s.speed*KT>=preset.triggerKt&&s.speed*KT<preset.triggerKt+.1);
 assert.equal(m.reject.triggerKt,preset.triggerKt);assert.equal(s.systems.brakeEffectiveness,preset.brakeEffectiveness);
 assert.match(levelInstruction(s),/怠速/);
 const retry=restoreCheckpoint(s);
 assert.equal(retry.mission.triggerTime,m.triggerTime);assert.equal(retry.mission.reject.triggerKt,preset.triggerKt);
 assert.equal(retry.mission.responseTime,null);
 for(let i=0;i<200;i++)advanceFlight(s,{},.01);
 setDetent(s,'IDLE');advanceFlight(s,{},.01);assert.match(levelInstruction(s),/制动/);
 assert(Math.abs(m.responseTime-m.triggerTime-2)<.02);
 for(let i=0;i<8500&&!s.result;i++)advanceFlight(s,{brake:true},.01);
 console.log('rejection',preset.triggerKt,m.triggerTime,s.time,m.reject.stop?.remaining);
 assert(s.result?.levelCleared&&s.time>=60&&s.time<=120);
 assert.equal(s.airData.groundSpeed,0);assert(m.reject.stop.remaining>150);
 assert.equal(m.events.filter(e=>e.type==='brakes').length,1);
 assert(levelChecks(s).every(c=>c.ok));
 if(seed===0){
  advance(retry,90,pilotInput);assert(retry.result?.success&&!retry.result.levelCleared);
  assert(retry.result.score>s.result.score);
 }
});
test('rejection rejects premature braking, continued takeoff, slow side and end excursions',()=>{
 const early=startRoll(0);advance(early,5);advance(early,.1,{brake:true});assert.equal(early.result?.title,'提前中断');
 const s=startRoll(2);advance(s,30);
 assert.equal(s.result?.title,'响应超时');
 const airborne=restoreCheckpoint(s);airborne.airborne=true;afterLevelPhysics(airborne,.01);
 assert.equal(airborne.result?.title,'中断起飞失败');
 for(const [x,z] of [[29,-1000],[0,-2599],[0,-2601]]){
  const r=restoreCheckpoint(s);
  r.x=x;r.z=z;r.velocity.z=-.4;setDetent(r,'IDLE');advanceFlight(r,{brake:true},.01);
  assert(r.airData.groundSpeed<1);assert.equal(r.result?.title,'中断起飞越界');
 }
 const empty=normalizeProgress(null);assert.equal(recordResult(empty,s),empty);
});

// Isolate assessment from the physical success flights above.
function assessStop(s){
 s.landed=true;s.airborne=false;s.landingChecklistConfirmed=true;
 s.touchdown={gearPosition:1,flapPosition:s.landingConfig,checklistConfirmed:true,descent:1,offset:0,z:-400};
 s.result={success:true,score:95};afterLevelPhysics(s,.01);
 return !!s.result.levelCleared;
}
test('A/THR matching, confirmation and ten uninterrupted seconds are separate checks',()=>{
 const s=trigger('athr-failure'),held=s.systems.heldCommands[0];
 assert.match(levelInstruction(s),/C 确认/);
 const ack=structuredClone(s);confirmAction(ack);assert.match(levelInstruction(ack),/THR LK/);
 assert(!assessStop(ack));
 const forced=structuredClone(s);confirmAction(forced);setDetent(forced,'CL');
 assert(!forced.systems.thrustLocked&&!forced.mission.leverMatched);assert(!assessStop(forced));
 setLever(s,held);assert(s.mission.leverMatched);assert(!assessStop(structuredClone(s)));
 const tick=dt=>beforeLevelPhysics(s,{dt});
 tick(12);assert.equal(s.mission.manualSeconds,0);
 confirmAction(s);tick(6);assert.match(levelInstruction(s),/6\/10/);
 s.speed+=15;tick(.01);assert.equal(s.mission.manualSeconds,0);
 s.speed-=15;tick(5);assert(!assessStop(structuredClone(s)));tick(5);assert(assessStop(s));
 const r=restoreCheckpoint(s);assert(r.systems.thrustLocked&&!r.mission.manualTakenOver&&!r.mission.acknowledged);
});
test('flap jam requires actual CONF 2, revised speed and pre-touchdown checks',()=>{
 const s=trigger('flap-jam');assert.match(levelInstruction(s),/C 确认/);confirmAction(s);
 assert.match(levelInstruction(s),/165 kt/);assert(!stepFlaps(s,1));
 const wrong=structuredClone(s);wrong.landingConfig=3;assert(!assessStop(wrong));
 assert(assessStop(s));s.touchdown.checklistConfirmed=false;afterLevelPhysics(s,.01);assert(!s.result.levelCleared);
 const r=restoreCheckpoint(s);assert(r.systems.flapsJammed&&!r.landingChecklistConfirmed);assert.equal(r.flapPosition,2);
});
test('windshear warning, escape configuration and five continuous seconds gate one airborne result',()=>{
 const s=createFlight(null,{levelId:'windshear'});
 for(let i=0;i<6500&&!s.mission.triggered;i++)advanceFlight(s,pilotInput(s),.02);
 assert.match(levelInstruction(s),/WINDSHEAR/);assert(!s.mission.clear);
 assert(!assessStop(structuredClone(s)));beginGoAround(s);assert.match(levelInstruction(s),/保持构型/);
 assert(!toggleGear(s)&&!stepFlaps(s,-1));
 for(let i=0;i<4000&&!s.result&&s.mission.stableSeconds<2;i++)advanceFlight(s,pilotInput(s),.02);
 assert(s.mission.clear&&!s.result);assert.match(levelInstruction(s),/稳定爬升/);
 for(const [key,value] of [['verticalSpeed',0],['pitch',-.1],['roll',.4],['speed',60],['gearPosition',1],['flapPosition',2]]){
  const old=s[key];s[key]=value;afterLevelPhysics(s,.01);assert.equal(s.mission.stableSeconds,0,key);
  s[key]=old;afterLevelPhysics(s,2);assert.equal(s.mission.stableSeconds,2);
 }
 afterLevelPhysics(s,2.99);assert(!s.result);afterLevelPhysics(s,.01);
 const result=s.result;assert(result.levelCleared);afterLevelPhysics(s,.01);assert.equal(s.result,result);
 assert(!levelChecks(s).some(c=>/着陆|返场/.test(c.label)));
});
test('engine return requires ordered legs, failed engine and actual landing checklist',()=>{
 const s=createFlight(null,{levelId:'engine-out'});
 for(let i=0;i<3000&&!s.mission.triggered;i++)advanceFlight(s,pilotInput(s),.02);
 assert.match(levelInstruction(s),/方向和空速/);confirmAction(s);
 assert(!assessStop(structuredClone(s)));s.route.inFinal=true;s.route.visited=[0,2,1,3];assert(!assessStop(s));
 s.route.visited=[0,1,2,3];assert(assessStop(s));s.touchdown.checklistConfirmed=false;
 afterLevelPhysics(s,.01);assert(!s.result.levelCleared);
});
test('engine return keeps the gear down on base and leads into the manual final',()=>{
 const s=createFlight(null,{levelId:'engine-out'});
 s.airborne=true;s.y=350;s.route.index=3;s.flaps=s.flapPosition=2;s.gear=false;
 assert.match(levelInstruction(s),/四边准备着陆/);
 s.gear=true;s.flaps=s.flapPosition=s.landingConfig;
 assert.match(levelInstruction(s),/着陆检查/);
 s.landingChecklistConfirmed=true;
 assert.doesNotMatch(levelInstruction(s),/收轮/);
 s.route.inFinal=true;s.route.index=4;
 assert.match(levelInstruction(s),/单发进近/);
});
test('dual glide gives energy and configuration cues and cannot clear short or off the runway',()=>{
 const s=trigger('dual-glide');assert.match(levelInstruction(s),/C 确认/);confirmAction(s);
 assert.match(levelInstruction(s),/怠速/);setDetent(s,'IDLE');assert.match(levelInstruction(s),/预计可达/);s.y=300;
 assert.match(levelInstruction(s),/能量不足/);
 s.z=2950;assert.match(levelInstruction(s),/放轮/);s.gearPosition=1;s.z=1900;assert.match(levelInstruction(s),/CONF 1/);
 const final=structuredClone(s);final.flaps=final.flapPosition=1;final.slatAngle=18;
 assert.match(levelInstruction(final),/165 kt/);
 for(const [x,z] of [[0,1800],[80,-200]]){
  const miss=structuredClone(s);miss.x=x;miss.z=z;miss.y=5;miss.gear=true;miss.pitch=0;
  setMotion(miss,{speed:160/KT,verticalSpeed:-3,yaw:0});advance(miss,3);
  assert(miss.result&&!miss.result.levelCleared,miss.result?.title);
 }
});
