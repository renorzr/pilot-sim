import test from 'node:test';
import assert from 'node:assert/strict';
import {updateTaxiSpeed,applyTaxiScore,TAXI_SPEED_POLICY} from '../src/missions/taxi-speed.js';
import {createRadio} from '../src/comms/radio.js';
import {KT} from '../src/sim/constants.js';
import {t} from '../src/i18n/index.js';
const fixture=()=>({time:100,airportId:'pudong',ground:{stage:'taxi',since:0,overspeedSeconds:0,lastReminder:-100},airData:{groundSpeed:27/KT},radio:createRadio()});
function hold(s,seconds,speed=27){s.airData.groundSpeed=speed/KT;for(let i=0;i<Math.round(seconds*100);i++){s.time+=.01;updateTaxiSpeed(s,.01);}}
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
 for(const text of ['滑行超速累计扣 5 分','滑行超速 · 本次扣 5 分，累计扣 10 分','滑行超速扣 10 分 · 已计入总分'])assert(!/\p{Script=Han}/u.test(t(text,'en')),text);
});
