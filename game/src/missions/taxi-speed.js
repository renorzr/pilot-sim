import {KT} from '../sim/constants.js';
import {repeatRadio} from '../comms/radio.js';

export const TAXI_SPEED_POLICY=Object.freeze({recommendedMinKt:25,reminderKt:30,penaltyKt:33,duration:4,cooldown:20,points:5,maximum:25});

export const taxiRange=`${TAXI_SPEED_POLICY.recommendedMinKt}–${TAXI_SPEED_POLICY.reminderKt} kt`;
export const taxiSpeedHigh=s=>s.airData.groundSpeed>TAXI_SPEED_POLICY.reminderKt/KT;

// Ground-stage timers can reset at runway exit. The assessment lives on the
// flight so departure penalties survive airport changes, cuts and checkpoints.
export function updateTaxiSpeed(s,dt,{grace=0,reminderDelay=0}={}){
 const g=s.ground,p=TAXI_SPEED_POLICY,speed=s.airData.groundSpeed*KT,exempt=s.time-g.since<grace;
 g.overspeedSeconds=!exempt&&s.airData.groundSpeed>p.penaltyKt/KT?g.overspeedSeconds+dt:0;
 g.speedReminderSeconds=!exempt&&taxiSpeedHigh(s)?(g.speedReminderSeconds??0)+dt:0;
 if(exempt||!taxiSpeedHigh(s)){
  if(s.radio.pending.some(line=>line.event==='ground-speed'&&line.role==='tower'))s.radio.pending=s.radio.pending.filter(line=>line.event!=='ground-speed');
 }
 if(g.speedReminderSeconds>0&&g.speedReminderSeconds+1e-9>=reminderDelay&&s.time-g.lastReminder>p.cooldown){g.lastReminder=s.time;repeatRadio(s,'ground-speed',{priority:1});}
 if(g.overspeedSeconds+1e-9<p.duration||s.time-(g.lastSpeedPenalty??-Infinity)+1e-9<p.cooldown)return;
 const assessment=s.taxiAssessment??={penalty:0,events:[]},points=Math.min(p.points,p.maximum-assessment.penalty);
 if(points<=0)return;
 g.lastSpeedPenalty=s.time;assessment.penalty+=points;
 assessment.events.push({time:s.time,airportId:s.airportId,stage:g.stage,speedKt:speed,points});
 s.message=`滑行超速 · 本次扣 ${points} 分，累计扣 ${assessment.penalty} 分`;s.messageUntil=s.time+5;
}

export function applyTaxiScore(s){
 const result=s.result,penalty=s.taxiAssessment?.penalty;
 if(!result?.success||!Number.isFinite(result.score)||!penalty)return;
 result.scoreBeforePenalties??=result.score;
 result.penalties={...result.penalties,taxiSpeed:penalty};
 result.score=Math.max(0,result.scoreBeforePenalties-penalty);
}
