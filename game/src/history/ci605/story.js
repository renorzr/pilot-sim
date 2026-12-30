import {RAD} from '../../sim/constants.js';
import {ci605Clip} from './media.js';

// Scenario budgets in kg, not fuel data from the accident. A return represents
// ten minutes of vectoring and holding at 2.5 kg/s, even on an instant skip.
export const fuelPlan={initial:5350,returnKg:600*2.5,approachKg:820,priorityKg:2200};
export const returnDuration=12;
export function createStory(){
 return {fuel:fuelPlan.initial,stage:'approach',passes:[],since:0,returns:[],said:{},priority:false};
}

function stage(s,name){
 const story=s.ci605.story,r=s.radio;
 story.stage=name;story.since=s.time;story.said={};
 r.pending=[];r.active=null;r.readyAt=s.time;
}
function say(s,id){
 const story=s.ci605.story;
 if(story.said[id])return;
 story.said[id]=true;
 const clip='ci605-'+id,{text,role,channel}=ci605Clip(clip,'zh');
 s.radio.pending.push({clip,event:clip,role,channel,text,speakerVoice:s.radio[role+'Voice'],
  storyStage:story.stage,storyRound:s.kaiTak.round});
}

export function startEscape(s){
 stage(s,'escape');
 const story=s.ci605.story;
 story.stable=0;
 say(s,'go');
}
export function startRollout(s){stage(s,'rollout');}
export function startTaxi(s){stage(s,'taxi');say(s,'taxi');}
export function endStory(s){stage(s,'end');}
export function startInbound(s){
 stage(s,'approach');
 const story=s.ci605.story;
 story.priority=story.fuel<=fuelPlan.priorityKg;
 say(s,story.priority?'priority':'return');
 if(story.priority)say(s,'last');
}

export function updateStory(s,dt){
 const h=s.ci605.story;
 const flow=s.engines.reduce((sum,e)=>sum+(e.status==='running' ? .17+1.18*e.spool : 0),0);
 h.fuel=Math.max(0,h.fuel-flow*dt);
 if(s.result)return;
 const elapsed=s.time-h.since;
 if(h.stage==='approach'){
  if(s.kaiTak.round===1&&!s.ci605.shortStart&&elapsed>=1){say(s,'tower');say(s,'readback');}
  if(elapsed>=20&&s.gearPosition>.98&&s.flapPosition===s.landingConfig&&s.spoilersArmed&&s.landingChecklistConfirmed)say(s,'ready');
  if(elapsed>=36)say(s,'speed');
  if(s.kaiTak.round>1&&s.kaiTak.nav.distance<5600)say(s,'rain');
  if(s.kaiTak.nav.distance<3900)say(s,'land');
  if(!h.priority&&h.fuel<=fuelPlan.priorityKg){h.priority=true;say(s,'priority');say(s,'last');}
 }
 if(h.stage!=='escape')return;
 const remaining=h.fuel-fuelPlan.returnKg;
 const enough=remaining>=fuelPlan.approachKg;
 const advice=!enough?'minimum':remaining<=fuelPlan.priorityKg?'short':'alternate';
 if(elapsed>3.6&&!h.advice){h.advice=advice;say(s,advice);}
 const safe=s.airborne&&s.positiveClimbCalled&&s.verticalSpeed>.5&&s.terrain.clearanceFt>400&&
  !s.terrain.level&&!s.airData.stalled&&Math.abs(s.roll)<32*RAD&&
  s.airData.disturbanceStrength<.025&&!s.alerts?.items.some(a=>a.key==='windshear');
 h.stable=safe?h.stable+dt:0;
 if(h.stable<4||elapsed<12)return;
 if(!enough){
  s.result={success:false,levelCleared:false,reason:'ci605-fuel',title:'复飞脱险 · 燃油不足',
   detail:'已安全爬升。剩余燃油不足以完成等待和下一次进近，本次模拟结束。'};
  return;
 }
 stage(s,'hold');
 h.cut={round:s.kaiTak.round,elapsed:0,before:h.fuel,after:remaining};
}

// Both the skip button and the presentation clock consume the same token.
export function consumeReturn(s,cut){
 const h=s.ci605?.story;
 if(!cut||h?.cut!==cut||s.result||cut.round!==s.kaiTak.round)return false;
 h.fuel=cut.after;
 h.returns.push({...cut,at:s.time});
 delete h.cut;delete h.advice;delete h.stable;
 return true;
}
