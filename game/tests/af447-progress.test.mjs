import test from 'node:test';import assert from 'node:assert/strict';import {createFlight} from '../src/flight.js';
import {normalizeHistoricalProgress,recordHistoricalResult,saveHistoricalProgress,loadHistoricalProgress} from '../src/history/progress.js';
import {normalizeProgress,recordResult} from '../src/missions/progress.js';
test('AF447 mode/revision scores survive reload without affecting any existing historical or training record',()=>{
 let p=normalizeHistoricalProgress({version:1,records:{'history-af447:challenge:1':{mode:'challenge',revision:1,bestScore:100},'history-us1549:guided:4':{mode:'guided',revision:4,bestScore:85},'history-qf32:historical:challenge:1':{damageMode:'historical',mode:'challenge',revision:1,bestScore:90},'history-sichuan8633:historical:guided:8':{damageMode:'historical',mode:'guided',revision:8,bestScore:92}}});const old=structuredClone(p.records),training=normalizeProgress(null);
 for(const mode of ['guided','challenge']){const s=createFlight(null,{levelId:'history-af447',af447:{mode}});s.result={physicalSuccess:true,success:true,levelCleared:true,score:mode==='guided'?98:88};p=recordHistoricalResult(p,s);assert.equal(recordResult(training,s),training);s.mission.practice=true;assert.equal(recordHistoricalResult(p,s),p);}
 for(const [key,value]of Object.entries(old))assert.deepEqual(p.records[key],value);
 const storage={value:null,setItem(k,v){this.value=v;},getItem(){return this.value;}};assert(saveHistoricalProgress(storage,p));assert.deepEqual(loadHistoricalProgress(storage),p);assert.equal(p.records['history-af447:guided:2'].bestScore,98);assert.equal(p.records['history-af447:challenge:2'].bestScore,88);
 assert.equal(normalizeHistoricalProgress({version:1,records:{'history-af447:challenge:1':{mode:'guided',revision:1,bestScore:100}}}).records['history-af447:challenge:1'],undefined);
});
