import {KT,clamp} from '../sim/constants.js';
import {runwayOf} from '../airports/registry.js';
import {runwaySurfaceAt} from '../terrain/runway-surface.js';

// Game presets for the training strip, default A320 load and surface only.
// The fault reduces brake authority in the normal wheel-force calculation.
export const rejectionPresets=[
 {triggerKt:96,brakeEffectiveness:.11},
 {triggerKt:105,brakeEffectiveness:.135},
 {triggerKt:114,brakeEffectiveness:.16},
];
export function initializeRejection(s){
 s.mission.reject={...rejectionPresets[(s.operationsSeed>>>0)%rejectionPresets.length],
  rolling:false,maxOffset:0,braked:false,stop:null};
}
const idle=s=>s.throttle<.025;
function fail(s,title,detail){
 s.result={success:false,levelCleared:false,score:0,title,detail};
}
export function assessRejection(s,dt,emit,checkpoint){
 const m=s.mission,r=m.reject,gs=s.airData.groundSpeed;
 if(s.result)return;
 r.maxOffset=Math.max(r.maxOffset,Math.abs(s.x));
 if(s.airborne||s.landed)return fail(s,'中断起飞失败','保持机轮接地，警告后立即收推力并制动。');
 // Sample every integrated step, including creeping motion below rollout
 // thresholds. Use each tyre's bearing surface even when its strut briefly
 // unloads at the pavement edge. The nose crosses before the reference point.
 if(!runwaySurfaceAt(s.x,s.z,s,true)||s.runwayContact.wheels.some(w=>w.surface!==s.runwayId)){
  return fail(s,'中断起飞越界','所有接地机轮必须始终留在跑道铺面内。');
 }
 if(!m.triggered){
  if(gs>1)r.rolling=true;
  if(r.rolling&&(gs===0||s.brake||idle(s)))return fail(s,'提前中断','请保持加速，等故障警告后再中断起飞。');
  if(s.speed*KT<r.triggerKt)return;
  m.triggered=true;m.triggerTime=s.time;m.fault={type:'brakes',active:true};
  s.systems.brakeEffectiveness=r.brakeEffectiveness;
  r.lever=s.throttle;r.triggerZ=s.z;
  m.alert='BRAKES · 轮刹效能下降，中断起飞';
  m.events.push({type:'brakes',time:s.time,z:s.z});
  emit(s,m.alert,'','warning');checkpoint(s,'中断起飞 · 轮刹效能下降');
  return;
 }
 if(m.responseTime===null){
  if(s.time-m.triggerTime>5)return fail(s,'响应超时','警告后 5 秒内需明显减推力或开始制动。');
  if(s.brake||s.throttle<=r.lever-.08||idle(s)){
   m.responseTime=s.time;m.alert=null;
   m.events.push({type:s.brake?'brake':'retard',time:s.time,z:s.z});
  }
 }
 if(s.brake&&gs>0)r.braked=true;
 m.stableSeconds=gs===0&&s.runwayContact.supported&&idle(s)&&s.brake?m.stableSeconds+dt:0;
 if(m.stableSeconds<1)return;
 if(!r.braked||m.responseTime===null)return fail(s,'中断起飞失败','保持机轮接地，警告后立即收推力并制动。');
 r.stop={x:s.x,z:s.z,remaining:runwayOf(s).length+s.z};
 const delay=m.responseTime-m.triggerTime;
 const penalty=Math.max(0,delay-1)*9+r.maxOffset*1.5+Math.max(0,400-r.stop.remaining)*.06;
 s.result={success:true,levelCleared:!m.practice,score:Math.round(clamp(100-penalty,25,100)),
  title:'中断起飞完成',detail:'已响应轮刹故障，在跑道内停稳。'};
}
export function rejectionChecks(s){
 const m=s.mission;
 return [
  {label:'保持中线加速，等待故障警告',ok:m.triggered},
  {label:'警告后 5 秒内减推力或制动',ok:m.responseTime!==null},
  {label:'收至怠速并持续制动',ok:m.triggered&&idle(s)&&s.brake},
  {label:'在跑道内停稳 1 秒',ok:!!m.reject.stop},
 ];
}
export function rejectionInstruction(s){
 if(!s.mission.triggered)return !s.flaps?'按 F 设置起飞襟翼，再加推力':'W 至 TOGA · 保持中线，等待故障警告';
 if(!idle(s))return '中断起飞 · Z 收至怠速，按住空格制动';
 return s.brake?'保持中线，持续制动至停稳 1 秒':'按住空格制动，保持跑道中线';
}
