import {observeBoundary,settleCi605} from '../src/history/ci605/assessment.js';
import {rescueMix} from '../src/history/ci605/rescue.js';
import {rescueLine,switchRescueLanguage} from '../src/history/rescue-media.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Scene} from 'three';
import {initializeRunwayContact} from '../src/sim/runway-contact.js';
import {createFailurePrelude} from '../src/failure/presentation.js';
import {beginStandTaxi,taxiCommands,assessTaxi} from '../src/history/ci605/taxi.js';
import {historicalRecordKey,normalizeHistoricalProgress,recordHistoricalResult} from '../src/history/progress.js';
import {createPreceding,precedingPose} from '../src/history/ci605/preceding.js';
import {clipUrl,radioClipDuration} from '../src/comms/radio.js';
import {radioLineText} from '../src/i18n/index.js';
import {ci605Clip} from '../src/history/ci605/media.js';
import {prepareKaiTakScene} from '../src/history/kai-tak/index.js';
import {createFlight,finishCi605Return,setLever} from '../src/flight.js';
import {advanceAtRate} from '../src/sim/time-acceleration.js';
import {finishAirportPresentation,createAirportPresentation} from '../src/views/airport-presentation.js';
import {fuelPlan,updateStory} from '../src/history/ci605/story.js';

const read=p=>readFile(new URL('../../public/'+p,import.meta.url));
const frame=await prepareKaiTakScene(null,read);
const flight=()=>createFlight(null,{...frame,operationsSeed:1993});

test('MD-82 moves as one aircraft, leaves the runway and disappears on skip',()=>{
 const scene=new Scene(),traffic=createPreceding(scene),jet=scene.getObjectByName('MD-82');
 const s=flight(),opening=createAirportPresentation(s);
 assert.ok(!jet.visible&&jet.children.length>0);
 assert.ok(jet.children.every(m=>m.userData.eventAnimated));
 traffic(2);
 assert.ok(jet.visible&&jet.position.y>3.05);
 traffic(5);
 assert.equal(jet.position.y,3.05);
 assert.equal(jet.position.x,0);
 assert.ok(jet.position.z<0);
 assert.equal(precedingPose(8).pitch,0);
 traffic(20);
 assert.ok(jet.position.x<-60&&jet.position.z===-920);
 assert.ok(finishAirportPresentation(opening));
 traffic(opening.active?opening.elapsed:null);
 assert.ok(!jet.visible&&!scene.children.some(c=>c.visible));
 assert.equal(s.time,0);
});

test('CI605 bilingual radio captions, budgets and pinned audio files agree',async()=>{
 for(const language of ['zh','en']){
  for(const action of 'tower readback ready speed land go alternate short minimum priority return rain last taxi disarm reverse decel'.split(' ')){
   const clip='ci605-'+action,item=ci605Clip(clip,language);
   assert.ok(clipUrl(clip,language).endsWith(item.path));
   assert.equal(radioLineText({clip},language),item.text);
   assert.ok(item.duration>0&&radioClipDuration(clip,language)===item.duration+.2);
   const data=await read(item.path);
   assert.equal(data.length,item.bytes);
   assert.equal(createHash('sha256').update(data).digest('hex'),item.sha256);
  }
 }
});

test('8x lever escape stops on both edges of the real-time hold and discards stale input',()=>{
 const s=flight();
 setLever(s,1);
 assert.ok(s.goAround);
 const h=s.ci605.story;
 for(let i=0;i<10&&!h.cut;i++)advanceAtRate(s,{},1,8);
 assert.ok(h.cut,s.result?.title);
 const cut=h.cut;
 assert.equal(cut.elapsed,0);
 assert.equal(s.clock.accumulator,0);
 advanceAtRate(s,{},11.9,8);
 assert.equal(h.returns.length,0);
 const time=s.time;
 advanceAtRate(s,{throttle:1},2,8);
 assert.equal(s.time,time);
 assert.equal(s.kaiTak.round,2);
 assert.equal(s.kaiTak.handoff,null);
 assert.equal(s.gates.length,0);
 assert.equal(h.fuel,cut.before-fuelPlan.returnKg);
 assert.equal(finishCi605Return(s,cut),false);
 assert.equal(h.returns.length,1);
 assert.equal(s.clock.accumulator,0);
 assert.ok(!s.goAround&&s.apprArmed&&s.autoPilot);
});

test('fuel boundary accepts exactly one more approach only after sustained safe climb',()=>{
 for(const delta of [-.01,0]){
  const s=flight(),h=s.ci605.story;
  setLever(s,1);
  s.time=15;s.positiveClimbCalled=true;s.verticalSpeed=4;
  h.fuel=fuelPlan.returnKg+fuelPlan.approachKg+delta;
  h.stable=4;
  s.terrain.clearanceFt=390;
  updateStory(s,0);
  assert.equal(h.stable,0);
  s.terrain.clearanceFt=600;
  h.stable=4;
  updateStory(s,0);
  if(delta<0){
   assert.equal(s.result?.reason,'ci605-fuel');
   assert.equal(createFailurePrelude(s),null);
  }
  else assert.equal(h.cut?.after,fuelPlan.approachKg);
 }
});

test('21 stand taxi retains pilot braking and withholds the history score until aligned and stopped',()=>{
 const s=flight();
 Object.assign(s,{x:0,z:-1610,velocity:{x:0,y:0,z:0},pitch:0,airborne:false,landed:true});
 beginStandTaxi(s,{success:true,physicalSuccess:true,levelCleared:true,score:80});
 const t=s.ci605.taxi;
 assert.equal(t.route[0][1],-1910);
 s.engines[0].lever=.7;s.reverse=true;
 assert.ok(taxiCommands(s,true).brake);
 assert.equal(s.engines[0].lever,null);
 assert.equal(s.reverse,false);
 assert.equal(s.throttle,0);
 t.index=4;
 [s.x,s.z]=t.route.at(-1);
 initializeRunwayContact(s);
 assert.ok(s.runwayContact?.supported);
 assert.ok(Math.hypot(s.x+205,s.z-385)<1);
 for(const [yaw,v] of [[0,0],[Math.PI,1],[Math.PI,0]]){
  assert.equal(historicalRecordKey(s),null);
  s.yaw=yaw;s.airData.groundSpeed=v;
  assessTaxi(s);
 }
 const key=historicalRecordKey(s);
 assert.equal(key,'history-kai-tak-1993:challenge:2');
 const saved=normalizeHistoricalProgress(recordHistoricalResult({records:{}},s));
 assert.equal(saved.records[key].bestScore,s.result.score);
});

test('CI605 rescue mixes, captain voices, evacuation and responder cues survive language changes',async()=>{
 const p={active:true,kind:'history-rescue',visual:flight(),id:'test',elapsed:6};
 for(const lang of ['zh','en']){
  const {asset}=rescueMix(lang);
  const bytes=await read(asset.path);
  assert.equal(bytes.length,asset.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);
  assert.equal(asset.duration,36);
  assert.equal(switchRescueLanguage(p,lang),true);
  assert.equal(p.elapsed,6);
  assert.equal(rescueLine(p).role,'pa');
  assert.equal(rescueLine(p).voice,ci605Clip('ci605-readback',lang).actor);
  p.elapsed=21;
  assert.equal(rescueLine(p).role,'marine');
  p.elapsed=6;
 }
});

test('CI605 dry lip, missed exit and same-step airframe strike stay distinct from entry',()=>{
 const stopped=z=>{
  const s=flight();
  Object.assign(s,{x:0,z,y:5,velocity:{x:0,y:0,z:0},pitch:0,roll:0,yaw:0,landed:true,airborne:false});
  s.airData.groundSpeed=0;
  initializeRunwayContact(s);
  s.ci605.story.stage='rollout';
  return s;
 };
 const late=stopped(-2780);
 observeBoundary(late,late);
 beginStandTaxi(late,{});
 settleCi605(late);
 assert.equal(late.result.title,'错过最后出口');
 assert.equal(late.result.outcome,'ci605-incomplete');
 assert.ok(!late.ci605.excursion);
 const lip=stopped(-2788);
 observeBoundary(lip,lip);
 settleCi605(lip);
 assert.equal(lip.result.outcome,'ci605-land');
 assert.equal(lip.ci605.excursion.remaining,0);
 for(const strike of [false,true]){
  const s=stopped(-2900);
  s.y=-5;
  if(strike)s.impact={type:'runway',time:s.time};
  observeBoundary(s,{...s,y:5});
  settleCi605(s);
  assert.equal(s.result.outcome,strike?'ci605-collision':'ci605-sea');
  assert.equal(!!s.ci605.entry,!strike);
 }
});
