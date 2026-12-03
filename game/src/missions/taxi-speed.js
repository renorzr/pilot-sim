import {KT} from '../sim/constants.js';
import {repeatRadio} from '../comms/radio.js';

export const TAXI_SPEED_POLICY=Object.freeze({reminderKt:18,penaltyKt:25,duration:4,cooldown:20,points:5,maximum:25});

// Ground-stage timers can reset at runway exit. The assessment lives on the
// flight so departure penalties survive airport changes, cuts and checkpoints.
export function updateTaxiSpeed(s,dt,{grace=0,reminderDelay=0}={}){
 const g=s.ground,p=TAXI_SPEED_POLICY,speed=s.airData.groundSpeed*KT,exempt=s.time-g.since<grace;
 g.overspeedSeconds=!exempt&&speed>p.penaltyKt?g.overspeedSeconds+dt:0;
 g.speedReminderSeconds=!exempt&&speed>p.reminderKt?(g.speedReminderSeconds??0)+dt:0;
 if(exempt||speed<=p.reminderKt){
  if(s.radio.pending.some(line=>line.event==='ground-speed'&&line.role==='tower'))s.radio.pending=s.radio.pending.filter(line=>line.event!=='ground-speed');
 }
 if(g.speedReminderSeconds>0&&g.speedReminderSeconds>=reminderDelay&&s.time-g.lastReminder>p.cooldown){g.lastReminder=s.time;repeatRadio(s,'ground-speed',{priority:1});}
 if(g.overspeedSeconds<p.duration||s.time-(g.lastSpeedPenalty??-Infinity)<p.cooldown)return;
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
