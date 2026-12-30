import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,restoreCheckpoint,saveCheckpoint,skipCruise} from '../src/flight.js';
import {getLevel,playableLevel,HISTORICAL_MISSIONS} from '../src/missions/catalog.js';
import {catalogSelection,historyCategories,trainingSelection,entryBrand} from '../src/missions/menu-catalog.js';
import {loadHistoricalProgress} from '../src/history/progress.js';
import {loadTrainingSelection,loadProgress,trainingCompleted,recommendedLevel,normalizeProgress,recordResult} from '../src/missions/progress.js';
import {bestFlights,logResult,logStart,readLogbook,recentFlight,summarizeFlights} from '../src/missions/logbook.js';
import {startContinuousRoute,rebaseContinuousArrival} from '../src/missions/continuous-route.js';
import {arrivalNavigation} from '../src/missions/airline-navigation.js';
import {refreshAirData} from '../src/sim/aerodynamics.js';
import {stepDynamics} from '../src/sim/dynamics.js';

function store(){
 const data=new Map();
 return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
}
const success=score=>({success:true,levelCleared:true,score});
function flight(levelId='takeoff',model='a320'){
 return createFlight(null,{levelId,aircraft:{model},randomEvents:false});
}

test('removed coastal landing cannot start and mixed saves retain Kai Tak, other history, training and airline progress',()=>{
 const old='history-ci605',kai='history-kai-tak-1993',storage=store();
 assert.equal(playableLevel(old),null);
 assert.equal(getLevel(old),null);
 assert.equal(entryBrand({id:old,stage:'history'}),undefined);
 assert.throws(()=>createFlight(null,{levelId:old}),/Unknown mission/);
 const view=catalogSelection(HISTORICAL_MISSIONS,historyCategories,null,{category:2,selected:old},old);
 assert.ok(historyCategories[2][1](playableLevel(view.selected)));
 storage.setItem('pilot-sim.training.selected.v1',old);
 const put=(key,value)=>storage.setItem('pilot-sim.'+key+'.v1',JSON.stringify(value));
 const scores={
  [kai+':challenge:2']:{revision:2,mode:'challenge',bestScore:83},
  'history-af447:guided:2':{revision:2,mode:'guided',bestScore:77}
 };
 put('history.us1549',{version:1,records:{[old+':challenge:1']:{revision:1,mode:'challenge',bestScore:100},...scores}});
 put('training',{version:2,levels:{takeoff:{revision:1,bestScore:81}}});
 put('levels',{version:2,levels:{'pkx-hgh':{revision:1,bestScore:84}},aircraftRecords:{'pkx-hgh:b747-400':{revision:1,bestScore:92}}});
 const rows=[{id:old,revision:1,model:'b747-400',at:3000},{id:kai,revision:2,model:'b747-400',at:2000}];
 put('recent',rows);
 put('completed',rows.map((row,i)=>({...row,session:String(i).repeat(32),score:i?83:100,seconds:i?120:500})));
 const history=loadHistoricalProgress(storage),progress=loadProgress(storage),book=readLogbook(storage);
 assert.deepEqual(history,{version:1,records:scores});
 assert.equal(progress.levels.takeoff.bestScore,81);
 assert.equal(progress.levels['pkx-hgh'].bestScore,84);
 assert.equal(progress.aircraftRecords['pkx-hgh:b747-400'].bestScore,92);
 const recommended=recommendedLevel(progress);
 assert.equal(trainingSelection(recommended,{selected:loadTrainingSelection(storage)}),recommended.id);
 assert.equal(book.available,true);
 assert.deepEqual(book.entries.map(r=>r.id),[kai]);
 assert.deepEqual(book.completed.map(r=>[r.id,r.score]),[[kai,83]]);
 assert.equal(recentFlight(book).id,kai);
 const best=bestFlights(progress,history);
 assert.equal(best.length,5);
 assert.ok(!best.some(r=>r.id===old));
 assert.equal(summarizeFlights(book.completed,best).seconds,120);
});

test('empty, legacy best scores and v1 starts never imply flight quantities or a landing',()=>{
 const storage=store(),empty=readLogbook(storage);
 assert.equal(recentFlight(empty),null);
 assert.equal(empty.entries.length+empty.completed.length,0);
 storage.setItem('pilot-sim.recent.v1',JSON.stringify([{id:'takeoff',model:'a320',at:1000,practice:true,revision:1}]));
 const book=readLogbook(storage);
 assert.equal(book.entries[0].practice,true);
 assert.equal(recentFlight(book).practice,true);
 assert.equal(recentFlight(book).number,undefined);
 const old=normalizeProgress({levels:{'pkx-hgh':{bestScore:89},'xiaoshan-landing':{bestScore:80}},
  aircraftRecords:{'pkx-hgh:a380':{bestScore:94},'hgh-pkx:a319':{bestScore:95}}});
 const scores=bestFlights(old,{records:{'history-af447:guided:2':{revision:2,bestScore:77,mode:'guided'}}});
 const stats=summarizeFlights(book.completed,scores);
 assert.deepEqual(stats.airports.sort(),['HGH','PKX']);
 assert.deepEqual(stats.routes,['PKX → HGH','HGH → PKX']);
 assert.deepEqual(stats.models.sort(),['a319','a320','a330-203','a380']);
 assert.equal(stats.seconds,null);assert.equal(stats.meters,null);assert.equal(stats.best,null);
});

test('home selects one validated event by time without combining separate flights or writing storage',()=>{
 const storage=store(),s=flight('ctu-sha');
 const start=logStart(storage,readLogbook(storage),s);
 assert.equal(recentFlight(start).number,getLevel('ctu-sha').flight.number);
 assert.equal(recentFlight(start).origin,'CTU');
 assert.equal(recentFlight(start).planned,'SHA');
 assert.equal(recentFlight(start).actual,undefined);
 s.airportId='hongqiao';s.result=success(90);
 const completed=logResult(storage,start,s).completed[0];
 storage.setItem('pilot-sim.recent.v1','[]');
 assert.equal(recentFlight(readLogbook(storage)).actual,'SHA');
 const entry={id:s.levelId,model:s.aircraft.model,revision:completed.revision,at:completed.at+1};
 const data=JSON.stringify([{...entry,id:'removed'}, {...entry,at:completed.at-1,actual:'CTU'},entry]);
 storage.setItem('pilot-sim.recent.v1',data);
 const book=readLogbook(storage);
 assert.equal(recentFlight(book).actual,undefined);
 assert.equal(recentFlight(book).at,entry.at);
 assert.equal(recentFlight({...book,entries:book.entries.slice(0,1)}).actual,'SHA');
 assert.equal(storage.getItem('pilot-sim.recent.v1'),data);
});

test('a replay or duplicate submit is idempotent, independent lower scores count beyond recent limit',()=>{
 const storage=store(),s=flight();
 let book=logStart(storage,readLogbook(storage),s);
 s.result=success(98);
 const progress=recordResult(normalizeProgress(null),s);
 const saved=logResult(storage,book,s);
 assert.equal(logResult(storage,saved,structuredClone(s)),saved);
 assert.equal(logResult(storage,book,s).completed.length,1);
 book=readLogbook(storage);
 assert.equal(logResult(storage,book,s),book);
 assert.equal(book.completed[0].score,98);
 for(let i=0;i<21;i++){
  const next=flight();
  book=logStart(storage,book,next);
  next.result=success(80);next.airborneSeconds=5;next.airborneMeters=120;
  assert.equal(recordResult(progress,next),progress);
  book=logResult(storage,book,next);
 }
 const loaded=readLogbook(storage);
 assert.equal(loaded.entries.length,20);
 assert.equal(loaded.completed.length,22);
 const stats=summarizeFlights(loaded.completed,[]);
 assert.equal(stats.timed,21);assert.equal(stats.seconds,105);assert.equal(stats.meters,2520);
 assert.deepEqual(stats.airports,['training']);
});

test('best landing uses one final contact and valid evidence from the actual aircraft and route',()=>{
 const storage=store();
 let book=readLogbook(storage);
 for(const [descent,offset,speed] of [[1,0,61],[.6,8,76],[.6,3,77],[.1,2,null]]){
  const s=flight('pkx-hgh','a319');
  book=logStart(storage,book,s);
  s.airportId='xiaoshan@07';s.landed=true;s.result=success(90);
  s.touchdown={descent:.01,offset:0,speed:10};
  s.airline.landingEvidence={valid:true,touchdown:{descent,offset,speed}};
  book=logResult(storage,book,s);
 }
 const loaded=readLogbook(storage),stats=summarizeFlights(loaded.completed,[]);
 assert.equal(loaded.completed.length,4);
 assert.equal(stats.best.number,getLevel('pkx-hgh').flight.number);
 assert.deepEqual(stats.models,['a319']);assert.deepEqual(stats.routes,['PKX → HGH']);
 assert.deepEqual(stats.best.touchdown,{descent:.6,offset:3,speed:77});
 assert.equal(stats.meters,null);
});

test('returns and diversions keep planned and actual endpoints without credit for uncleared objectives',()=>{
 const storage=store(),s=flight('pkx-hgh');
 let book=logStart(storage,readLogbook(storage),s);
 s.airportId='daxing';s.airline.diversion={kind:'return',original:'xiaoshan'};
 s.result={success:true,physicalSuccess:true,disposition:'return',levelCleared:false,score:0};
 book=logResult(storage,book,s);
 assert.equal(readLogbook(storage).entries[0].actual,'PKX');assert.equal(book.completed.length,0);
 assert.equal(recentFlight(readLogbook(storage)).actual,'PKX');
 const diverted=flight('pkx-hgh');
 book=logStart(storage,book,diverted);
 diverted.airportId='pudong';diverted.result=success(77);
 book=logResult(storage,book,diverted);
 const [entry]=readLogbook(storage).completed;
 assert.equal(entry.planned,'HGH');assert.equal(entry.destination,'PVG');
 const stats=summarizeFlights([entry],[{id:'pkx-hgh',model:'a320'}]);
 assert.deepEqual(stats.routes,['PKX → PVG']);
 assert.deepEqual(stats.airports,['PKX','PVG']);
});

test('paused, ground, retry and discarded tracks do not inflate the integrated flight',()=>{
 const storage=store(),s=flight('short-landing'),book=logStart(storage,readLogbook(storage),s);
 const plane=flight();advanceFlight(plane,{},.02);assert.equal(plane.airborneSeconds,0);
 advanceFlight(s,{},0);assert.equal(s.airborneSeconds,0);
 const x=s.x,z=s.z;
 advanceFlight(s,{},.02);
 assert.equal(s.airborneSeconds,.02);assert.equal(s.airborneMeters,Math.hypot(s.x-x,s.z-z));
 saveCheckpoint(s,'test');
 advanceFlight(s,{},.03);
 const retry=restoreCheckpoint(s);assert.equal(retry.airborneSeconds,.02);
 assert.equal(retry.airborneMeters,s.checkpoint.airborneMeters);
 advanceFlight(retry,{},.02);assert.equal(retry.airborneSeconds,.04);
 retry.result=success(95);assert.equal(logResult(storage,book,retry),book);
 s.result={...success(90),success:false};assert.equal(logResult(storage,book,s),book);
});

test('continuous steps count once, rebase and skipped cruise do not count as motion or time',()=>{
 const s=flight('lga-jfk'),a=s.airline;
 startContinuousRoute(s,arrivalNavigation(a.origin,a.destination));
 Object.assign(s,{airborne:true,gear:false,gearPosition:0,flaps:0,flapPosition:0,y:1600,velocity:{x:20,y:-1,z:-115}});
 s.engines.forEach(e=>{e.status='running';e.master=true;});
 refreshAirData(s);a.stableSeconds=4;
 stepDynamics(s,.02);
 const meters=s.airborneMeters,skipped=structuredClone(s);
 assert(meters>1&&meters<4);
 rebaseContinuousArrival(s);
 assert.equal(s.airborneMeters,meters);assert.equal(s.airborneSeconds,.02);
 assert(skipCruise(skipped));assert(skipped.time>1);
 advanceFlight(skipped,{},.02);
 assert.equal(skipped.airborneMeters,meters);assert.equal(skipped.airborneSeconds,.02);
 assert.equal(restoreCheckpoint(skipped).airborneMeters,meters);
});

test('storage rejection preserves session results and malformed quantities do not contaminate totals',()=>{
 const s=flight(),storage=store();
 s.result=success(88);
 const denied=logResult(null,logStart(null,readLogbook(null),s),s);
 assert.equal(denied.available,false);assert.equal(denied.completed.length,1);
 const row={...denied.completed[0],meters:-100,seconds:'25'};
 storage.setItem('pilot-sim.completed.v1',JSON.stringify([row,row,null,{id:'missing'}]));
 storage.setItem('pilot-sim.recent.v1','{');
 const book=readLogbook(storage);
 assert.equal(book.completed.length,1);
 assert.equal(summarizeFlights(book.completed,[]).seconds,null);
 assert.equal(summarizeFlights(book.completed,[]).meters,null);
});

test('historical eligibility excludes early takeover and scores alone never imply a runway landing',()=>{
 const storage=store(),s=createFlight(null,{levelId:'history-af447',af447:{mode:'guided'}});
 const book=logStart(storage,readLogbook(storage),s);
 s.result={...success(85),physicalSuccess:true};
 s.af447.earlyTakeover=true;
 assert.equal(logResult(storage,book,s),book);
 s.af447.earlyTakeover=false;
 logResult(storage,book,s);
 const stats=summarizeFlights(readLogbook(storage).completed,[]);
 assert.deepEqual(stats.models,['a330-203']);
 assert.equal(stats.airports.length,0);assert.equal(stats.best,null);
});

test('dated training flights are not a fallback source for curriculum scores',()=>{
 const storage=store();
 for(const id of ['takeoff','ils-loss','a380-landing','short-landing']){
  const s=flight(id,getLevel(id).aircraftModel);
  const book=logStart(storage,readLogbook(storage),s);
  s.result=success(98);logResult(storage,book,s);
 }
 assert.equal(readLogbook(storage).completed.length,4);
 const p=loadProgress(storage);
 assert.equal(trainingCompleted(p),0);
 assert.equal(recommendedLevel(p).id,'taxi');
 assert.equal(bestFlights(p,{records:{}}).length,0);
});
