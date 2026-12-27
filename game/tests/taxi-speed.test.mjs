import test from 'node:test';
import assert from 'node:assert/strict';
import {updateTaxiSpeed,applyTaxiScore,TAXI_SPEED_POLICY} from '../src/missions/taxi-speed.js';
import {createRadio} from '../src/comms/radio.js';
import {KT} from '../src/sim/constants.js';
import {t,radioLineText} from '../src/i18n/index.js';
import {AIRPORTS} from '../src/airports/registry.js';
import {afterGroundPhysics,departureOf,groundInstruction} from '../src/missions/ground.js';
import {afterTaxiInPhysics,ARRIVAL_TAXI} from '../src/missions/taxi-in.js';
import {radioPhrasePlan,RADIO_PHRASES} from '../src/comms/phrases.js';
import {RADIO_VOICE_IDS} from '../src/comms/pilot-voices.js';
import {radioClipDuration} from '../src/comms/radio.js';
const fixture=()=>({time:100,airportId:'pudong',ground:{stage:'taxi',since:0,overspeedSeconds:0,lastReminder:-100},airData:{groundSpeed:34/KT},radio:createRadio()});
function hold(s,seconds,speed=34){s.airData.groundSpeed=speed/KT;for(let i=0;i<Math.round(seconds*100);i++){s.time+=.01;updateTaxiSpeed(s,.01);}}
test('brief excursions do not cost points; sustained taxi speeding has a cooldown and a flight-wide cap',()=>{
 const s=fixture();for(let i=0;i<4;i++){hold(s,3.8);hold(s,.1,15);}assert(!s.taxiAssessment);
 hold(s,4.1);assert.equal(s.taxiAssessment.penalty,5);hold(s,19);assert.equal(s.taxiAssessment.penalty,5);hold(s,2);assert.equal(s.taxiAssessment.penalty,10);
 hold(s,200);assert.equal(s.taxiAssessment.penalty,TAXI_SPEED_POLICY.maximum);assert.equal(s.taxiAssessment.events.length,5);assert(!s.result);
});
test('replacing a ground stage or airport keeps prior penalties, while each phase still has its own timers',()=>{
 const s=fixture();hold(s,4.1);const departure=structuredClone(s.taxiAssessment);
 s.airportId='hongqiao';s.ground={arrival:true,stage:'taxi-in',since:s.time,overspeedSeconds:0,lastReminder:-100};hold(s,4.1);
 assert.equal(s.taxiAssessment.penalty,10);assert.deepEqual(s.taxiAssessment.events[0],departure.events[0]);assert.equal(s.taxiAssessment.events[1].airportId,'hongqiao');
});
test('deductions are applied once to the final success score and preserve the unpenalized assessment',()=>{
 const s=fixture();hold(s,4.1);s.result={success:true,levelCleared:true,score:83};applyTaxiScore(s);applyTaxiScore(s);
 assert.equal(s.result.score,78);assert.equal(s.result.scoreBeforePenalties,83);assert.equal(s.result.penalties.taxiSpeed,5);assert(s.result.levelCleared);
 s.result={success:false,score:0};applyTaxiScore(s);assert.deepEqual(s.result,{success:false,score:0});
});
test('speeding feedback and score breakdown translate into English',()=>{
 for(const text of ['建议滑行','保持车距，转弯减速','撞上 FOLLOW ME 引导车','飞机与引导车发生接触。滑行时请保持安全间隔，提前减速。','滑行超速累计扣 5 分','滑行超速 · 本次扣 5 分，累计扣 10 分','滑行超速扣 10 分 · 已计入总分'])assert(!/\p{Script=Han}/u.test(t(text,'en')),text);
});


test('strict taxi boundaries, continuous duration and bilingual calls at every airport',()=>{
 assert.equal(AIRPORTS.length,11);
 for(const {id} of AIRPORTS)for(const arrival of [false,true]){
  const s=fixture(),monitor=arrival?afterTaxiInPhysics:afterGroundPhysics;
  s.airportId=id;
  Object.assign(s.ground,{arrival,stage:arrival?'taxi-in':'taxi',distance:0,routeIndex:1,stand:'A1'});
  if(arrival){
   const stop=ARRIVAL_TAXI[id].stand;
   Object.assign(s,{x:stop.x,z:stop.z+10,yaw:stop.yaw});
   Object.assign(s.ground,{runwayVacated:true,points:[{x:s.x,z:s.z},stop],stop});
  }else Object.assign(s,departureOf(s).handoff);
  const sample=(kt,dt)=>{s.airData.groundSpeed=kt/KT;s.time+=dt;monitor(s,s,dt,{});assert(!s.result,id);};
  sample(30,5);
  assert.doesNotMatch(groundInstruction(s),/速度偏高/);
  assert.equal(s.radio.pending.length,0);
  sample(30.001,3);
  assert.match(groundInstruction(s),/速度偏高/);
  assert.equal(s.radio.pending.length,2,id);
  for(const line of s.radio.pending)for(const lang of ['zh','en'])for(const voice of RADIO_VOICE_IDS){
   const plan=radioPhrasePlan(line.clip,lang,voice);
   assert(plan,line.clip+' '+voice);
   assert.equal(plan.text,radioLineText(line,lang));
   assert(plan.parts.every(k=>RADIO_PHRASES[k]?.file));
   assert(plan.source.file&&plan.source.duration>0&&radioClipDuration(line.clip,lang,voice)>=plan.duration);
  }
  sample(33,5);
  assert(!s.taxiAssessment);
  sample(33.001,3.99);
  sample(33,.01);
  for(let i=0;i<399;i++)sample(33.001,.01);
  assert(!s.taxiAssessment);
  sample(33.001,.01);
  assert.equal(s.taxiAssessment.penalty,5);
  sample(34,19.99);
  assert.equal(s.taxiAssessment.penalty,5);
  sample(34,.01);
  assert.equal(s.taxiAssessment.penalty,10);
 }
});

import {createFlight,advanceFlight,restoreCheckpoint} from '../src/flight.js';
import {taxiPoints} from '../src/missions/ground.js';
import {setRadioLanguage,updateRadio} from '../src/comms/radio.js';

test('lesson 01 uses GS, cancels unsent ATC and applies only the shared deduction on completion',()=>{
 const s=createFlight(null,{levelId:'taxi',operationsSeed:134});
 const assertOpening=lines=>{
  assert.deepEqual(lines.map(line=>[line.event,line.role,line.flight?.number]),[
   ['taxi','tower','YJ9101'],['taxi','pilot','YJ9101']
  ]);
 };
 const sample=(kt,dt)=>{
  s.time+=dt;s.airData.groundSpeed=kt/KT;
  afterGroundPhysics(s,s,dt,{});
  updateRadio(s);
  assert(!s.result);
 };
 s.speed=50/KT;sample(30,5);
 assertOpening([s.radio.active,...s.radio.pending]);
 s.speed=0;sample(30.001,.01);
 assert.equal(s.radio.pending[0].event,'ground-speed');
 assert.match(groundInstruction(s),/速度偏高/);
 sample(30,.01);sample(30,21);
 assert(![s.radio.active,...s.radio.pending,...s.radio.history].some(line=>line?.event==='ground-speed'));
 sample(33,1);sample(33,4);
 assert.equal(s.radio.active.event,'ground-speed');
 assert.match(radioLineText(s.radio.active,'zh'),/云际九一零一.*减速/);
 setRadioLanguage(s,'en');
 assert.match(radioLineText(s.radio.active,'en'),/CLOUDLINE nine one zero one.*Reduce speed/);
 setRadioLanguage(s,'zh');
 sample(33.001,3.99);sample(33,.01);
 sample(33.001,3.99);assert(!s.taxiAssessment);
 sample(33.001,.01);assert.equal(s.taxiAssessment.penalty,5);
 sample(35,19.99);assert.equal(s.taxiAssessment.penalty,5);
 sample(35,.01);assert.equal(s.taxiAssessment.penalty,10);
 for(let i=0;i<5;i++)sample(35,20);
 assert.equal(s.taxiAssessment.penalty,25);assert.equal(s.taxiAssessment.events.length,5);
 assert(s.radio.pending.some(line=>line.event==='ground-speed'));
 for(const fresh of [restoreCheckpoint(s),createFlight(null,{levelId:s.levelId,operationsSeed:s.operationsSeed})]){
  assert(!fresh.taxiAssessment&&!fresh.radio.active&&!fresh.radio.history.length);
  assertOpening(fresh.radio.pending);
  assert(!fresh.ground.overspeedSeconds&&!fresh.ground.speedReminderSeconds);
  assert.equal(fresh.ground.lastSpeedPenalty,undefined);assert.equal(fresh.ground.lastReminder,-100);
  assert.equal(fresh.mission.following,0);assert.equal(fresh.mission.stableSeconds,0);
 }
 Object.assign(s,departureOf(s).hold);s.x-=5;
 s.ground.routeIndex=taxiPoints(s).length-1;s.mission.following=1200;
 for(let i=0;i<301;i++)advanceFlight(s,{brake:true},.01);
 assert(s.result?.levelCleared);
 assert.equal(s.result.score,75);assert.equal(s.result.scoreBeforePenalties,100);
 applyTaxiScore(s);assert.equal(s.result.score,75);
 assert.equal(s.result.penalties.taxiSpeed,25);
});
