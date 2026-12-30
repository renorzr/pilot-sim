import {trainingOrder,trainingSelection} from '../src/missions/menu-catalog.js';
import {rejectionPresets} from '../src/missions/rejected-takeoff.js';
import {flightReport} from '../src/missions/flight-report.js';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {t} from '../src/i18n/index.js';
import {stepVerticalSpeed} from '../src/aircraft/airbus-fcu.js';
import {OPTIONAL_CHALLENGES,TRAINING_MISSIONS,LEVELS,getLevel,playableLevel,nextLevel,starsFor} from '../src/missions/catalog.js';
import {trimAlpha} from '../src/sim/aerodynamics.js';
import {holdConfiguration,afterLevelPhysics,levelInstruction,levelChecks,beforeLevelPhysics} from '../src/missions/runtime.js';
import {createFlight,advanceFlight,advanceSimulation,centerStick,radioAltitude,setMotion,setDetent,setLever,stepFlaps,toggleGear,toggleAP,toggleApproach,toggleAutoThrust,toggleReverse,beginGoAround,confirmAction,restoreCheckpoint,KT,getInstruction,saveCheckpoint,FT} from '../src/flight.js';
import {queueRadio,updateRadio,calloutClip} from '../src/comms/radio.js';
import script from '../src/comms/script.json' with {type:'json'};
import durations from '../src/comms/durations.json' with {type:'json'};
import {trainingCompleted,loadTrainingSelection,saveTrainingSelection,loadProgress,saveProgress,normalizeProgress,recordResult,recommendedLevel} from '../src/missions/progress.js';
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

test('18 ordered A320 missions include a continuous single-engine return, weather and selected failures',()=>{
 assert.equal(LEVELS.length,18);assert.equal(new Set(LEVELS.map(l=>l.id)).size,18);
 assert.deepEqual(LEVELS.map(l=>l.difficulty),[1,1,1,1,1,1, 2,2,2,2,3,3, 3,3,3,3,3,3]);
 LEVELS.forEach((l,i)=>{
  assert.equal(l.order,i+1);
  assert.equal(l.order,trainingOrder.indexOf(l.id)+1);
  if(i)assert(l.difficulty>=LEVELS[i-1].difficulty);
  const s=createFlight(null,{levelId:l.id});
  assert.equal(s.levelId,l.id);assert.equal(s.mission.kind,l.kind);assert(!s.result);
 });
 assert.equal(getLevel('engine-out').kind,'engine-return');assert.equal(nextLevel('dual-glide'),null);assert.equal(nextLevel('missing'),null);
});
const emergencies={
 'rejected-takeoff':[60,120,'brakes'],'athr-failure':[180,240,'athr'],'flap-jam':[180,240,'flaps'],
 windshear:[120,180,'windshear'],'engine-out':[360,540,'engine'],'dual-glide':[180,240,'dual']
};
for(const l of [...LEVELS,...OPTIONAL_CHALLENGES,getLevel('short-landing')].filter(l=>l.kind!=='autopilot'))test(`whole-level flight: ${l.id}`,()=>{
 const s=createFlight(null,{levelId:l.id,operationsSeed:emergencies[l.id]?0:42});
 const durations={'ils-approach':[240,360],circuit:[360,480],'night-landing':[180,240],crosswind:[180,240],'low-visibility':[240,360],'ils-loss':[150,240]};
 if(durations[l.id]){
  const [min,max]=durations[l.id],hints=new Set();
  let last=s.z;
  for(let i=0;i<max*50&&!s.result;i++){
   if(i%10===0)hints.add(getInstruction(s));
   advanceFlight(s,pilotInput(s),.02);
   assert(Math.abs(s.z-last)<10);last=s.z;
  }
  assert(s.time>=min&&s.time<=max,l.id+' '+s.time);
  assert(s.landed&&s.airData.groundSpeed<.6&&s.touchdown.manual);
  const prompts={'ils-approach':[/1000 ft/,/500 ft/,/200 ft/],circuit:[/二边/,/三边/,/四边/,/五边/],'night-landing':[/进近灯/,/绿色入口/,/边灯/],crosswind:[/地面航迹/,/去蟹/,/湿跑道/],'low-visibility':[/200 ft/,/复飞/,/再次进近/],'ils-loss':[/ILS 已丢失/,/手飞/]};
  for(const re of prompts[l.id])assert([...hints].some(h=>re.test(h)),l.id+' '+re);
  for(const hint of hints)assert.doesNotMatch(t(hint,'en'),/\p{Script=Han}/u,hint);
  if(l.id==='low-visibility'){assert(s.mission.triggered&&!s.mission.lateDecision&&s.route.compact);assert(s.weather.visibility>=12000);assert(s.mission.recovery.recoveredAt>s.mission.triggerTime+30);}
  if(l.kind==='night')assert.equal(s.timeOfDay,'night');
  if(l.kind==='crosswind')assert(s.mission.rolloutOffset>=s.touchdown.offset);
  assert.equal(recordResult(normalizeProgress(null),s).levels[l.id]?.bestScore,s.result?.score);
 }else flyLevel(s);
 assert(s.result?.levelCleared,JSON.stringify({id:l.id,result:s.result,phase:s.phase,route:s.route?.index}));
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
test('current training records are validated against mission revisions',()=>{
 const p=normalizeProgress({levels:{takeoff:{bestScore:94},'engine-out':{bestScore:100},windshear:{bestScore:99}}});assert.equal(p.levels.takeoff.stars,3);assert(!p.levels['engine-out']);assert(!p.levels.windshear);assert.equal(p.version,2);
 const s=createFlight(null,{levelId:'engine-out'});s.result={success:true,levelCleared:true,score:95};const next=recordResult(p,s);assert.equal(next.levels['engine-out'].revision,2);assert.equal(next.levels['engine-out'].bestScore,95);
});
test('best records persist without decreasing and phase practice cannot overwrite them',()=>{
 const values=new Map(),store={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};let p=loadProgress(store);const s=createFlight(null,{levelId:'takeoff'});s.result={success:true,levelCleared:true,score:94};p=recordResult(p,s);assert(saveProgress(store,p));assert.deepEqual(loadProgress(store),p);assert.equal(p.levels.takeoff.stars,3);assert.equal(recommendedLevel(p).id,'taxi');s.result.score=70;assert.equal(recordResult(p,s),p);s.mission.practice=true;s.result.score=100;assert.equal(recordResult(p,s),p);
});
test('corrupt or denied local storage never blocks flight or creates achievements',()=>{
 const bad={getItem:()=>{throw Error();},setItem:()=>{throw Error();}};assert.deepEqual(loadProgress(bad),normalizeProgress(null));assert(!saveProgress(bad,normalizeProgress(null)));assert.deepEqual(normalizeProgress({levels:{unknown:{bestScore:100},takeoff:{bestScore:NaN}}}),normalizeProgress(null));
});

test('logbook records genuine starts, separates practice, filters obsolete entries and displays normalized bests',async()=>{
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
 const {trainingStages}=await import('../src/missions/menu-catalog.js');
 assert.deepEqual(trainingStages.map(([name,ids])=>[name,ids[0]]),[
  ['基础操纵','taxi'],['进阶操作','autopilot'],['应急处置','rejected-takeoff']
 ]);
 assert.deepEqual(trainingStages.map(([,ids])=>ids.length),[6,6,6]);
 const ids=TRAINING_MISSIONS.map(l=>l.id);
 assert.deepEqual(trainingOrder,ids);
 for(const [,group] of trainingStages)assert.deepEqual(group,ids.filter(id=>group.includes(id)));
 assert.deepEqual(trainingStages[1][1],['autopilot','ils-approach','circuit','night-landing','crosswind','low-visibility']);
 assert.deepEqual(trainingStages[2][1],Object.keys(emergencies));
 for(const l of TRAINING_MISSIONS){
  assert.equal(trainingSelection(l,{selected:'removed'}),l.id);
  assert.equal(trainingSelection(TRAINING_MISSIONS[0],{selected:l.id}),l.id);
  assert.equal(trainingSelection(null,{selected:'dual-glide'},l.id),l.id);
 }
});

test('history filters keep the selection visible and explicit logbook targets take priority',async()=>{
 const {HISTORICAL_MISSIONS:list,TRAINING_MISSIONS}=await import('../src/missions/catalog.js');
 const {historyCategories:categories,catalogSelection}=await import('../src/missions/menu-catalog.js');
 assert.deepEqual(categories.map(([,matches])=>list.filter(matches).length),[8,5,3]);
 assert.deepEqual(list.map(l=>l.order),[1,2,3,4,5,6,7,8]);
 assert.equal(list.at(-1).id,'history-kai-tak-1993');
 for(const [category,[,matches]] of categories.entries()){
  assert(list.some(matches));
  for(const selected of ['removed',...list.map(l=>l.id)]){
   const view=catalogSelection(list,categories,TRAINING_MISSIONS[0],{category,selected});
   assert(list.some(l=>matches(l)&&l.id===view.selected));
   assert.equal(view.selected,list.find(l=>matches(l)&&l.id===selected)?.id??list.find(matches).id);
  }
  for(const target of list){
   const view=catalogSelection(list,categories,null,{category,selected:'removed'},target.id);
   assert.equal(view.selected,target.id);
   assert.equal(view.category,matches(target)?category:0);
  }
 }
});

test('history entry artwork and accessible titles match the selected incident only',async()=>{
 const {HISTORICAL_MISSIONS,AIRLINE_ROUTES}=await import('../src/missions/catalog.js');
 const {entryBrand}=await import('../src/missions/menu-catalog.js');
 const titles={'kai-tak-1993':'CHINA AIRLINES',us1549:'US AIRWAYS',qf32:'QANTAS',sichuan8633:'四川航空 SICHUAN AIRLINES',
  af447:'AIR FRANCE',cx780:'CATHAY PACIFIC',taca110:'TACA',ural178:'URAL AIRLINES'};
 for(const level of HISTORICAL_MISSIONS){
  const {name,src}=entryBrand(level);
  assert.equal(name,titles[level.id.slice('history-'.length)]);
  const svg=await readFile(new URL('../../public'+src,import.meta.url),'utf8');
  assert(svg.includes('<title>'+name+'</title>'));
  assert.equal(entryBrand({...level,stage:'training'}),undefined);
 }
 for(const level of [...TRAINING_MISSIONS,...AIRLINE_ROUTES])assert.equal(entryBrand(level),undefined);
});

test('training and historical covers and event dates are available for the menu',async()=>{
 const {TRAINING_MISSIONS,HISTORICAL_MISSIONS}=await import('../src/missions/catalog.js');
 const {trainingCovers,historyCovers}=await import('../src/missions/menu-catalog.js');
 assert.deepEqual(Object.keys(trainingCovers),trainingOrder);
 assert.deepEqual(Object.keys(historyCovers).sort(),HISTORICAL_MISSIONS.map(l=>l.id).sort());
 const hashes=new Set();
 for(const l of [...TRAINING_MISSIONS,...HISTORICAL_MISSIONS]){
  const cover=l.stage==='history'?historyCovers[l.id]:trainingCovers[l.id];
  assert.equal(cover,l.stage==='history'?l.id.replace('history-','history/'):'training/'+l.id);
  const image=await readFile(new URL('../../public/assets/brand/'+cover+'.webp',import.meta.url));
  assert.equal(image.toString('ascii',8,12),'WEBP',l.id);
  const hash=createHash('sha256').update(image).digest('hex');
  assert(!hashes.has(hash),'Duplicate cover for '+l.id);
  hashes.add(hash);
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

test('07 validates AP, selected speed, vertical command and a continuous manual hold',()=>{
 const s=createFlight(null,{levelId:'autopilot',operationsSeed:42});
 const until=step=>{
  const start=s.time;
  while(s.mission.step<step&&!s.result&&s.time-start<120)advanceFlight(s,{},.02);
  assert.equal(s.mission.step,step,getInstruction(s));
  assert.doesNotMatch(t(getInstruction(s),'en'),/\p{Script=Han}/u);
 };
 assert.match(getInstruction(s),/AP1/);
 s.selectedHeading=250;advance(s,5);assert.equal(s.mission.step,0);
 s.selectedHeading=270;toggleAP(s);until(1);assert.match(getInstruction(s),/HDG/);
 s.selectedHeading=250;advance(s,4);assert.equal(s.mission.step,1);until(2);
 s.selectedAltitude=4000;until(3);
 s.selectedSpeed=210;advance(s,6);assert.equal(s.mission.step,3);
 s.speedMode='selected';until(4);assert.match(getInstruction(s),/V\/S/);
 for(let i=0;i<3;i++)stepVerticalSpeed(s,-1);
 advance(s,5);assert.equal(s.mission.step,4);
 s.selectedAltitude=3000;until(5);
 assert(Math.abs(s.verticalSpeed*60*3.28084+600)<100);
 until(6);advance(s,2);assert(!s.result&&s.autoPilot);
 const unstable=restoreCheckpoint(s);toggleAP(unstable);advance(unstable,4);unstable.roll=.2;advance(unstable,.2);
 assert(!unstable.result&&unstable.mission.stableSeconds===0);
 toggleAP(s);until(7);assert(s.time>=180&&s.time<=240);assert(s.result.levelCleared);assert.equal(s.result.score,100);
 assert.equal(recordResult(normalizeProgress(null),s).levels.autopilot.bestScore,100);
 const failure=restoreCheckpoint(s);failure.roll=1;advance(failure,.1);assert.equal(failure.result.success,false);
});

test('08 challenge has an independent best, never a required slot or a main pass',()=>{
 assert.equal(nextLevel('goaround').id,'autopilot');
 assert.equal(nextLevel('ils-approach').id,'circuit');assert.equal(nextLevel('ils-loss'),null);
 const levels=Object.fromEntries(LEVELS.filter(l=>l.order<8).map(l=>[l.id,{revision:l.revision,bestScore:80}]));
 let p=normalizeProgress({levels:{...levels,'ils-loss':{revision:2,bestScore:89}}});
 assert.equal(recommendedLevel(p).id,'ils-approach');
 const s=createFlight(null,{levelId:'ils-approach'});s.result={levelCleared:true,success:true,score:94};
 p=recordResult(p,s);assert.equal(recommendedLevel(p).id,'circuit');assert.equal(p.levels['ils-loss'].bestScore,89);
 const challenge=createFlight(null,{levelId:'ils-loss'});challenge.result={levelCleared:true,success:true,score:98};
 p=recordResult(p,challenge);assert.equal(p.levels['ils-loss'].bestScore,98);assert.equal(p.levels['ils-approach'].bestScore,94);
 assert.equal(recommendedLevel(normalizeProgress({levels:{...levels,'ils-approach':{bestScore:70}}})).id,'circuit');
});

for(const l of [...LEVELS.filter(l=>l.order>=7&&l.order<=12),...OPTIONAL_CHALLENGES]){
 test(l.id+' retries restore the preset and failed/practice scores are excluded',()=>{
  const start=()=>createFlight(null,{levelId:l.id,operationsSeed:42});
  const s=start(),practice=restoreCheckpoint(s),p=normalizeProgress(null);
  assert(practice.mission.practice);assert.equal(practice.timeOfDay,s.timeOfDay);
  practice.result={success:true,levelCleared:true,score:100};assert.equal(recordResult(p,practice),p);
  if(l.kind==='autopilot'){s.roll=1;advance(s,.1);}
  else{
   s.landed=true;s.touchdown={gearPosition:1,flapPosition:s.landingConfig,checklistConfirmed:true,manual:true,visualReferences:true};
   s.airData.groundSpeed=0;s.result={success:true,score:99};s.landingChecklistConfirmed=true;
   if(s.route){s.route.index=4;s.route.inFinal=true;s.route.visited=[0,2,2,3];}
   if(l.kind==='crosswind')s.yaw=.25;
   afterLevelPhysics(s,.02);
  }
  assert(!s.result.levelCleared);assert.equal(recordResult(p,s),p);
  const retry=start();assert(!retry.result&&!retry.mission.practice&&!retry.mission.triggered);assert.equal(retry.z,practice.z);
  assert.equal(retry.timeOfDay,l.kind==='night'?'night':'day');
 });
}

test('night and ILS loss require visual contact at decision height, even if the runway appears later',()=>{
 for(const id of ['night-landing','ils-loss']){
  const s=trigger(id);if(s.mission.fault){confirmAction(s);toggleAP(s);assert(!s.autoPilot);}
  s.weather.visibility=100;s.z=850;s.y=2.8+205/3.28084;
  advance(s,1);assert(s.mission.missedVisual);assert.match(getInstruction(s),/复飞/);
  s.weather.visibility=12000;advance(s,.1);assert(s.systems.visualReferences);
  assert(beginGoAround(s));assert(!s.mission.missedVisual&&!s.result);
  if(id==='ils-loss')assert(!s.systems.ils.localizer);
 }
});

test('wet runway heading and rollout drift affect score, leaving the pavement fails',()=>{
 function score(yaw,x){
  const s=createFlight(null,{levelId:'crosswind'});
  Object.assign(s,{landed:true,airborne:false,yaw,x,touchdown:{gearPosition:1,flapPosition:3,checklistConfirmed:true,descent:1,offset:1,z:-300}});
  s.airData.groundSpeed=4;afterLevelPhysics(s,.02);assert.equal(s.result,null);
  s.airData.groundSpeed=0;s.result={success:true};afterLevelPhysics(s,.02);return s.result;
 }
 assert(score(0,1).score>score(.1,8).score);assert(!score(0,31).levelCleared);
});

test('12 freezes the decision at minimum, archives it through TOGA and deducts ten for a late response',()=>{
 const s=createFlight(null,{levelId:'low-visibility',operationsSeed:42});
 while(!s.mission.triggered&&s.time<28)advanceFlight(s,pilotInput(s),.02);
 const decision=restoreCheckpoint(s);
 assert(decision.mission.triggered&&decision.mission.missedVisual&&decision.mission.decisionHeight<=200);
 assert.equal(decision.mission.lateDecision,false);
 // Withhold TOGA while following the approach all the way to touchdown.
 const blindInput=f=>pilotInput(f,{respondToMinimum:false});
 advance(decision,70,blindInput);
 assert(decision.landed&&!decision.result.levelCleared);assert.match(decision.result.detail,/目视/);
 while(radioAltitude(s)>90&&!s.result&&s.time<40)advanceFlight(s,blindInput(s),.02);
 assert(s.mission.lateDecision);assert(beginGoAround(s));
 const retry=restoreCheckpoint(s);
 assert(retry.goAround&&retry.mission.lateDecision&&retry.mission.practice);
 assert(!retry.landingChecklistConfirmed);
 flyLevel(s,450);assert(s.result?.levelCleared);assert.match(s.result.detail,/10/);
 const late=s.result.score;
 s.mission.lateDecision=false;afterLevelPhysics(s,.02);assert.equal(s.result.score,late+10);
});

test('09 preserves the ordered original circuit across a go-around and flies the return before scoring',()=>{
 const s=createFlight(null,{levelId:'circuit',operationsSeed:42});
 while(!s.result&&s.time<490&&(!s.route.inFinal||radioAltitude(s)>680))advanceFlight(s,pilotInput(s),.02);
 assert(s.route.inFinal&&beginGoAround(s));assert(s.mission.circuitCompleted&&!s.result);
 const retry=restoreCheckpoint(s);assert(retry.goAround&&retry.mission.circuitCompleted);
 flyLevel(s);assert(s.route.recovery&&s.route.inFinal);assert(s.result?.levelCleared);
 s.mission.circuitCompleted=false;afterLevelPhysics(s,.02);assert(!s.result.levelCleared);
});

test('10 loss of lights calls for a go-around and night persists through the return',()=>{
 const s=createFlight(null,{levelId:'night-landing',operationsSeed:42,weather:{visibility:350}});
 while(!s.result&&s.time<210&&!s.mission.missedVisual)advanceFlight(s,pilotInput(s),.02);
 assert(s.mission.missedVisual);assert.match(getInstruction(s),/复飞/);
 assert(beginGoAround(s));assert.equal(restoreCheckpoint(s).timeOfDay,'night');
 s.weather.visibility=18000;flyLevel(s);
 assert.equal(s.timeOfDay,'night');assert(s.result?.levelCleared&&s.touchdown.visualReferences);
});

// Isolated assessment fixtures exercise exact boundaries that a flight
// cannot reliably hit. The whole-level flights above only use pilot inputs.
import {Scene} from 'three';
import {activeGate,gateCrossing,trainingGates} from '../src/missions/basic-air.js';
import {createTrainingGate} from '../src/training-gates.js';
import {afterGroundPhysics,skipTaxi,departureOf,taxiPoints,departureTaxiDistance} from '../src/missions/ground.js';

const basicFlight=levelId=>createFlight(null,{levelId,operationsSeed:134});
const basicIds=['taxi','takeoff','handling','energy','basic-landing','goaround'];
test('basic curriculum follows menu, recommendation, revision and next actions',()=>{
 assert.deepEqual(trainingOrder.slice(0,6),basicIds);
 const old=normalizeProgress({levels:{goaround:{bestScore:100},'short-landing':{bestScore:92},circuit:{bestScore:81}}});
 assert(!old.levels.goaround);
 assert(!old.levels['short-landing']);
 assert.equal(old.levels.circuit.bestScore,81);
 let progress=normalizeProgress(null);
 for(const [i,id] of basicIds.entries()){
  assert.equal(nextLevel(id).id,trainingOrder[i+1]);
  assert.equal(recommendedLevel(progress).id,id);
  const s=basicFlight(id);
  assert.equal(s.aircraft.model,'a320');
  assert.equal(getLevel(id).order,i+1);
  assert.equal(s.mission.stableSeconds,0);
  const hint=getInstruction(s,true);
  assert(hint);assert.doesNotMatch(t(hint,'en'),/\p{Script=Han}/u);
  for(const item of levelChecks(s))assert.doesNotMatch(t(item.label,'en'),/\p{Script=Han}/u);
  s.result={success:false,score:98};
  assert.equal(recordResult(progress,s),progress);
  const practice=restoreCheckpoint(s);
  assert(practice.mission.practice&&!practice.result);
  assert.equal(getInstruction(practice,true),hint);
  practice.result={success:true,score:99,levelCleared:true};
  assert.equal(recordResult(progress,practice),progress);
  const retry=basicFlight(id);
  assert(!retry.mission.practice&&!retry.result);
  retry.result={success:true,score:91,levelCleared:true};
  progress=recordResult(progress,retry);
  assert.equal(progress.levels[id].stars,3);
  retry.result.score=72;
  assert.equal(recordResult(progress,retry),progress);
 }
 assert.equal(recommendedLevel(progress).id,'autopilot');
});

test('basic taxi needs the escort, position and continuous braking, never lineup or skip',()=>{
 const s=basicFlight('taxi');
 assert.equal(s.ground.stage,'taxi');assert(!skipTaxi(s));
 const tick=(f,dt)=>afterGroundPhysics(f,{x:f.x,z:f.z},dt,{checkpoint:saveCheckpoint});
 assert.match(getInstruction(s),/FOLLOW ME/);
 const stop=(f,offset)=>{
  const h=departureOf(f).hold;
  Object.assign(f,{x:h.x+offset,z:h.z,yaw:h.yaw,brake:true});
  f.ground.routeIndex=taxiPoints(f).length-1;
  f.ground.distance=1360;
  f.airData.groundSpeed=0;
 };
 const skipped=basicFlight('taxi');stop(skipped,-5);tick(skipped,4);
 assert(!skipped.result);assert.equal(skipped.mission.stableSeconds,0);
 assert.match(getInstruction(skipped),/跟车距离不足/);
 assert.match(t(getInstruction(skipped),'en'),/Return to the start/);
 const lost=basicFlight('taxi');lost.x-=100;tick(lost,1.6);
 assert(!lost.result);assert.match(getInstruction(lost),/偏离路线/);
 s.mission.following=departureTaxiDistance(s)*.6;
 for(const [offset,yaw] of [[30,0],[1,0],[-13,0],[-6,Math.PI]]){
  stop(s,offset);s.yaw+=yaw;tick(s,4);
  assert(!s.result);assert.equal(s.mission.stableSeconds,0);
  if(offset>0)assert.match(getInstruction(s),/越过等待点/);
  assert.doesNotMatch(t(getInstruction(s),'en'),/\p{Script=Han}/u);
 }
 stop(s,-6);tick(s,.01);
 assert.match(getInstruction(s),/空格/);
 tick(s,2.98);assert(!s.result);
 s.airData.groundSpeed=.6/KT;tick(s,.01);
 assert.equal(s.mission.stableSeconds,0);
 s.airData.groundSpeed=0;tick(s,2);s.brake=false;tick(s,.01);
 assert.equal(s.mission.stableSeconds,0);
 s.brake=true;tick(s,3);assert(s.result?.levelCleared);
 assert.equal(s.result.score,100);
 assert(!s.ground.entryCleared&&!s.ground.heldShort&&!s.radio.fired.lineup);
});

test('basic taxi counts forward escort travel above 25 kt, including after returning for a missed escort',()=>{
 const s=basicFlight('taxi'),{handoff,hold}=departureOf(s);
 const tick=()=>afterGroundPhysics(s,{x:s.x-1,z:s.z},.05,{});
 advance(s,.5);
 const van=s.traffic.guide;
 Object.assign(s,hold);s.ground.routeIndex=taxiPoints(s).length-1;
 s.traffic.parkedGuides=[{...van,...hold,state:'standby'}];
 s.traffic.withdrawn=van.key+'/'+van.start;
 delete s.traffic.guide;
 s.mission.following=42;
 s.airData.groundSpeed=35/KT;
 afterGroundPhysics(s,s,4,{});
 assert(!s.result);
 Object.assign(s,handoff);advance(s,.5,{brake:true});
 assert.equal(s.ground.routeIndex,1);assert(!s.traffic.withdrawn);
 assert(s.traffic.guide&&!s.traffic.parkedGuides);
 assert.equal(s.taxiAssessment.penalty,5);assert.equal(s.mission.following,42);
 for(const kt of [26,30,34]){
  s.airData.groundSpeed=kt/KT;s.x++;tick();
 }
 assert(s.mission.following>44.99);
 const before=s.mission.following;
 afterGroundPhysics(s,{x:s.x+1,z:s.z},.05,{});
 s.traffic.guide.d=15;tick();
 s.traffic.guide.d=130;tick();
 s.traffic.guide.d=55;s.z+=16;tick();
 assert.equal(s.mission.following,before);assert(!s.result);
 const text=getLevel('taxi').description;
 assert.match(text,/25–30 kt/);assert.match(t(text,'en'),/33 kt for 4 s/);
 assert.doesNotMatch(t(text,'en'),/\p{Script=Han}/u);
});

test('basic takeoff cues early rotation, rejects excursions and times actual gear and climb',()=>{
 const s=basicFlight('takeoff');
 assert.match(getInstruction(s),/襟翼/);
 stepFlaps(s);advance(s,6);s.stickPitch=.5;assert.match(getInstruction(s),/125/);
 assert.equal(s.flapPosition,1);
 s.airborne=true;s.speed=160/KT;s.verticalSpeed=4;s.y+=550/FT;
 afterLevelPhysics(s,3);assert(!s.result);assert.match(getInstruction(s),/收起落架/);
 s.gear=false;s.gearPosition=.03;afterLevelPhysics(s,3);assert(!s.result);
 s.gearPosition=0;afterLevelPhysics(s,2.99);assert(!s.result);
 s.speed=217/KT;afterLevelPhysics(s,.1);
 assert.equal(s.mission.stableSeconds,0);assert.match(getInstruction(s),/速度偏高/);
 assert(levelChecks(s).some(c=>c.label.includes('215 kt')&&!c.ok));
 s.speed=160/KT;afterLevelPhysics(s,2.99);assert(!s.result);
 s.yaw=.3;afterLevelPhysics(s,.1);assert.equal(s.mission.stableSeconds,0);
 s.yaw=0;afterLevelPhysics(s,3);assert(s.result?.levelCleared&&s.result.score<100);
 const out=basicFlight('takeoff');out.x=35;setMotion(out,{speed:55/KT});advance(out,.04);
 assert.equal(out.result?.success,false);
});

test('basic handling shares the gate plane with the scene and counts only ordered forward crossings',()=>{
 const s=basicFlight('handling'),scene=new Scene(),draw=createTrainingGate(scene);
 draw(s);
 const frame=scene.getObjectByName('training-gate'),gate=activeGate(s);
 assert(frame.visible&&frame.children.every(m=>m.material.transparent&&m.material.opacity<1&&m.material.color.b>m.material.color.r));
 assert(frame.renderOrder>21&&frame.children.every(m=>m.renderOrder===frame.renderOrder));
 assert.equal(frame.position.x,gate.x);assert.equal(frame.position.y,gate.y);assert.equal(frame.position.z,gate.z);
 assert(Math.abs(Math.sin(frame.rotation.y)-gate.nx)<1e-9);
 assert.equal(frame.children.at(-1).scale.x,2*gate.halfWidth);
 assert.equal(frame.children.at(-1).scale.y,2*gate.halfHeight);
 const point=(g,d,x=0,y=0)=>({x:g.x+d*g.nx+x*g.nz,y:g.y+y,z:g.z+d*g.nz-x*g.nx});
 const cross=(f,g,x=0,y=0,dir=1)=>{
  Object.assign(f,point(g,300*dir,x,y));
  afterLevelPhysics(f,.01,point(g,-300*dir,x,y),saveCheckpoint);
 };
 assert(gateCrossing(point(gate,-100,-250),point(gate,100,250),gate)<1e-8);
 cross(s,gate);assert.equal(s.mission.gateIndex,1);
 const stage=restoreCheckpoint(s);draw(stage);
 assert.equal(stage.mission.gateIndex,1);assert.equal(frame.position.z,trainingGates[1].z);
 assert.match(getInstruction(stage),/2\/6/);
 cross(s,gate);assert.equal(s.mission.gateIndex,1);
 for(const g of trainingGates.slice(1))cross(s,g);
 assert(s.result.levelCleared);assert.equal(s.result.score,100);
 for(const f of [s,basicFlight('energy'),{levelId:'handling'},basicFlight('short-landing')]){
  draw(f);assert(!frame.visible);
 }
 for(const args of [[gate,gate.halfWidth],[gate,0,gate.halfHeight],[gate,0,0,-1],[trainingGates[1]]]){
  const miss=basicFlight('handling');cross(miss,...args);
  assert.equal(miss.result?.success,false);assert.equal(miss.mission.gateIndex,0);
 }
 draw(basicFlight('handling'));assert(frame.visible&&frame.position.z===gate.z);
});

test('basic energy requires simultaneous continuous manual control and resets both timers independently',()=>{
 const s=basicFlight('energy');
 toggleAP(s);toggleAutoThrust(s);assert(!s.autoPilot&&!s.autoThrust);
 const hold=(f,kt,ft,seconds)=>{
  f.speed=kt/KT;f.y=2.8+ft/FT;
  afterLevelPhysics(f,seconds);
 };
 hold(s,200,2600,10);assert.equal(s.mission.stableSeconds,0);
 hold(s,180,3000,10);assert.equal(s.mission.stableSeconds,0);
 hold(s,210,3120,20);assert.equal(s.mission.stableSeconds,20);
 hold(s,211,3000,.01);assert.equal(s.mission.stableSeconds,0);
 hold(s,190,2880,159.99);assert(!s.result);
 hold(s,200,2879,.01);assert.equal(s.mission.stableSeconds,0);
 hold(s,200,3000,160);assert(s.result?.levelCleared&&s.result.score===94);
 const out=basicFlight('energy');
 hold(out,241,3000,14);assert(!out.result);
 hold(out,200,3000,.1);assert.equal(out.mission.excursion,0);
 hold(out,200,3601,15);assert.equal(out.result.success,false);
});

test('basic final starts on slope with actual configuration, requires a real stop and preserves impact evidence',()=>{
 for(const levelId of ['basic-landing','goaround']){
  const s=basicFlight(levelId);
  for(const f of [s,restoreCheckpoint(s)]){
   assert.equal(f.x,0);assert.equal(f.yaw,0);assert(f.verticalSpeed<0);
   assert(Math.abs(f.glideDeviation)<.001&&Math.abs(f.locDeviation)<.001);
   assert(f.gsCaptured&&f.locCaptured&&f.spoilersArmed&&f.landingChecklistConfirmed);
   assert.equal(f.gearPosition,1);assert.equal(f.flapPosition,f.landingConfig);
   assert.equal(f.autoBrake,'MED');assert.equal(f.gates.length,0);assert(!f.touchdown);
  }
 }
 const fake=basicFlight('basic-landing');
 fake.landed=true;fake.result={success:true,score:100};afterLevelPhysics(fake,.02);
 assert.equal(fake.result.levelCleared,false);
 const safe=basicFlight('basic-landing');beginGoAround(safe);
 flyLevel(safe,200);assert(safe.result?.success&&!safe.result.levelCleared);
 for(const x of [0,50]){
  const hard=basicFlight('basic-landing');
  hard.y=3.1;hard.z=-200;hard.x=x;setMotion(hard,{verticalSpeed:-10});
  assert.match(getInstruction(hard),/拉平/);advance(hard,.3);
  assert.equal(hard.result?.success,false);
  const original=hard.result;afterLevelPhysics(hard,.01);assert.equal(hard.result,original);
 }
});

test('basic go-around requires the command and timely TOGA, actual cleanup and sustained positive climb',()=>{
 const early=basicFlight('goaround');assert.match(getInstruction(early),/800/);
 beginGoAround(early);advance(early,.02);assert.equal(early.result?.title,'复飞过早');
 assert(!restoreCheckpoint(early).goAround);
 const s=basicFlight('goaround');s.y=2.8+800/FT;
 beforeLevelPhysics(s,{emit:()=>{},checkpoint:saveCheckpoint,dt:.01});
 assert(s.mission.triggered);assert.match(getInstruction(s),/TOGA/);
 const late=restoreCheckpoint(s);late.time+=10.01;afterLevelPhysics(late,.01);assert.equal(late.result.title,'复飞响应过迟');
 const landed=restoreCheckpoint(s);landed.landed=true;afterLevelPhysics(landed,.01);assert.equal(landed.result.success,false);
 const impact=restoreCheckpoint(s);impact.result={success:false,title:'接地过重'};afterLevelPhysics(impact,.01);assert.equal(impact.result.title,'接地过重');
 s.time+=5;beginGoAround(s);s.y=2.8+3000/FT;s.speed=175/KT;s.verticalSpeed=2;
 assert.match(getInstruction(s),/收起落架/);
 s.gear=false;s.flaps=1;afterLevelPhysics(s,4);assert.equal(s.mission.stableSeconds,0);
 s.gearPosition=0;afterLevelPhysics(s,4);assert.equal(s.mission.stableSeconds,0);
 s.flapPosition=1;afterLevelPhysics(s,2.99);assert(!s.result);
 s.verticalSpeed=0;afterLevelPhysics(s,.01);assert.equal(s.mission.stableSeconds,0);
 s.verticalSpeed=3;s.speed=221/KT;afterLevelPhysics(s,4);assert(!s.result);
 s.speed=180/KT;afterLevelPhysics(s,3);assert(s.result?.levelCleared&&s.result.score===91);
});

test('emergency order, optional ILS challenge and revision checks agree with next and recommendation',()=>{
 const list=LEVELS.filter(l=>l.order>=13&&l.order<=18);
 assert.deepEqual(list.map(l=>l.id),Object.keys(emergencies));
 const levels={};
 for(const l of TRAINING_MISSIONS){
  assert.equal(recommendedLevel(normalizeProgress({levels})).id,l.id);
  levels[l.id]={revision:l.revision,bestScore:91};
 }
 assert.equal(nextLevel('low-visibility').id,list[0].id);
 assert.equal(getLevel('ils-loss').optionalFor,'ils-approach');
 assert.equal(nextLevel('ils-loss'),null);
 const through12=Object.fromEntries(LEVELS.filter(l=>l.order<=12).map(l=>[l.id,levels[l.id]]));
 for(const records of [through12,{...through12,'ils-loss':{revision:2,bestScore:79}}]){
  assert.equal(recommendedLevel(normalizeProgress({levels:records})).id,list[0].id);
 }
 assert.equal(recommendedLevel(normalizeProgress({levels})),null);
 for(const [i,l] of list.entries())assert.equal(nextLevel(l.id),list[i+1]??null);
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
 s.landed=true;s.airborne=false;s.airData.groundSpeed=0;s.landingChecklistConfirmed=true;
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
 assert(!assessStop(structuredClone(s)));s.route.inFinal=true;s.route.index=4;s.route.visited=[0,2,1,3];assert(!assessStop(s));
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

test('both empty and legacy profiles start at 0/18 and round-trip independent scores and selection',()=>{
 const removed=['short-landing','a380-takeoff','a380-landing','a380-engine-out'];
 for(const id of removed)assert.equal(playableLevel(id),null);
 assert.deepEqual(OPTIONAL_CHALLENGES.map(l=>[l.id,l.optionalFor,l.order]),[['ils-loss','ils-approach',undefined]]);
 assert.equal(nextLevel('goaround').id,'autopilot');
 assert.equal(nextLevel('low-visibility').id,'rejected-takeoff');
 assert.equal(nextLevel('dual-glide'),null);
 for(const legacy of [false,true]){
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const oldKey='pilot-sim.levels.v1';
  if(legacy){
   const ids=[...removed,...trainingOrder,'ils-loss','pkx-hgh','daxing-takeoff'];
   storage.setItem(oldKey,JSON.stringify({version:2,levels:Object.fromEntries(ids.map(id=>[id,{bestScore:100,revision:getLevel(id).revision}])),
    aircraftRecords:{'pkx-hgh:a380':{bestScore:86}}}));
  }
  const old=data.get(oldKey);
  let p=loadProgress(storage);
  assert.equal(trainingCompleted(p),0);assert(!p.levels['ils-loss']);
  assert.equal(recommendedLevel(p).id,'taxi');
  if(legacy){
   assert.equal(p.levels['pkx-hgh'].stars,3);assert.equal(p.levels['daxing-takeoff'].stars,3);
   assert.equal(p.aircraftRecords['pkx-hgh:a380'].bestScore,86);
  }
  const submit=(id,score)=>{
   const updated=recordResult(p,{levelId:id,result:{levelCleared:true,success:true,score}});
   assert(saveProgress(storage,updated,id));p=loadProgress(storage);
   assert.equal(p.levels[id].bestScore,score);assert.equal(p.levels[id].stars,starsFor(score));
  };
  submit('ils-loss',83);assert.equal(trainingCompleted(p),0);
  const selected=()=>trainingSelection(recommendedLevel(p),{selected:loadTrainingSelection(storage)});
  for(const [i,id] of trainingOrder.entries()){
   assert.equal(trainingCompleted(p),i);assert.equal(recommendedLevel(p).id,id);
   assert.equal(selected(),id);
   saveTrainingSelection(storage,'dual-glide');assert.equal(selected(),'dual-glide');
   saveTrainingSelection(storage,'a380-landing');assert.equal(selected(),id);
   submit(id,71+i);
  }
  assert.equal(trainingCompleted(p),18);assert.equal(recommendedLevel(p),null);assert.equal(selected(),'taxi');
  assert.equal(p.levels['ils-loss'].bestScore,83);assert.equal(data.get(oldKey),old);
  submit('xiaoshan-landing',92);
  assert.equal(trainingCompleted(p),18);assert.equal(p.levels.takeoff.bestScore,72);
  assert.equal(JSON.parse(data.get(oldKey)).levels.takeoff?.bestScore,legacy?100:undefined);
 }
});
