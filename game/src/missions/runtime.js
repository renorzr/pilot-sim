import {createStory} from '../history/ci605/story.js';
import {initializeAutopilot,autopilotChecks,autopilotInstruction,updateAutopilot} from './autopilot.js';
import {airExercise,initializeAirExercise,assessAirExercise,airChecks,airInstruction} from './basic-air.js';
import {takeoffFlapsReady} from '../aircraft/flaps.js';
import {flightLimits} from '../sim/flight-envelope.js';
import {initializeRejection,rejectionInstruction,rejectionChecks,assessRejection} from './rejected-takeoff.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {recoveryInstruction} from './recovery.js';
import {initializeArrival,preparedAtTouchdown} from './arrival.js';
import {queueRadio} from '../comms/radio.js';
import {initializeExpanded,beforeExpanded,afterExpanded,expandedChecks,expandedInstruction,isExpanded,onExpandedGoAround} from './expanded.js';
import {getLevel} from './catalog.js';
import {FT,KT,RAD,RUNWAY,clamp,wrap} from '../sim/constants.js';
import {setEngineStatus} from '../sim/engines.js';
import {runwayHeading,runwayOf} from '../airports/registry.js';

export function initializeLevel(s,level,options={}){
 s.levelId=level.id;
 if(level.id==='history-ci605'||level.scenario==='kai-tak'||level.ci605Story){
  s.ci605={id:level.id,revision:level.revision,mode:'challenge',timeline:[]};
  if(level.ci605Story)s.ci605.story=createStory();
  Object.assign(s.radio,{pilotVoice:'h',copilotVoice:'g',towerVoice:'e'});
  s.radio.towerVoices[s.airportId]='e';
 }
 if(level.flight?.training)s.trainingFlight=level.flight;
 s.mission={kind:level.kind,triggered:false,triggerTime:null,acknowledged:false,responseTime:null,clear:false,avoided:false,stableSeconds:0,practice:false,events:[],initialHeading:0,maxHeadingError:0,minSpeed:999,alert:null};
 if(level.stage==='history'&&level.kind==='off-field'&&level.offField)s.mission.layoutId=level.offField.id;
 if(level.kind==='rejected-takeoff')initializeRejection(s);
 if(level.startZ){
  s.z=level.startZ;s.y=aircraftDefinition(s).airframe.referenceHeight+15.24+Math.tan(3*RAD)*s.z;s.previousRA=(s.y-aircraftDefinition(s).airframe.referenceHeight)*FT;
  s.checkpointLabel='关卡起点';
 }
 if(level.kind==='autopilot')initializeAutopilot(s);
 initializeExpanded(s,level);if(level.scenario!=='kai-tak')initializeArrival(s,level,options.arrivalStart);s.weather.ambientTurbulence=options.weather?.ambientTurbulence??.2;
 if(airExercise(s))initializeAirExercise(s);
 if(s.trainingFlight&&(airExercise(s)||level.kind==='autopilot'))queueRadio(s,'exercise');
 if(level.kind==='windshear'){
  s.weather.disturbances=[{x:0,z:3900,radiusX:2000,radiusZ:1500,base:0,top:520,wind:{x:1,y:-5,z:-20}}];
 }
}
const height=s=>Math.max(0,(s.y-aircraftDefinition(s).airframe.referenceHeight)*FT);
function ranges(s){
 const o=aircraftDefinition(s).operations;
 let takeoff=o.takeoffAssessmentKt??[125,230];
 // CONF 1+F can still be retracting as the aircraft crosses 500 ft.
 // Pause the basic climb assessment while the actual configuration limits speed.
 if(s.levelId==='takeoff')takeoff=[takeoff[0],Math.min(takeoff[1],flightLimits(s).maxKt)];
 return {takeoff,engine:o.engineOutAssessmentKt??[145,230],go:o.goAroundAssessmentKt??[150,220]};
}
const remainingThrust=s=>s.engines.slice(1).every(e=>e.status==='running'&&e.thrustN>(aircraftDefinition(s).operations.engineOutMinThrustN??50000));
const windStrength=s=>s.airData.disturbanceStrength||0;
function event(s,type,text,spoken,emit){if(type==='windshear')queueRadio(s,'wind',true);if(type==='clear')queueRadio(s,'clear');s.mission.events.push({type,time:s.time});emit(s,text,spoken,'warning');}
export const holdConfiguration=s=>s.mission?.kind==='windshear'&&s.mission.triggered&&!s.mission.clear&&!s.mission.avoided;
export function acknowledgeLevel(s){
 if(!s.mission?.triggered||(!s.mission.fault&&s.mission.kind!=='engine-out'))return false;
 if(!s.mission.acknowledged){s.mission.acknowledged=true;s.mission.alert=null;s.mission.events.push({type:'acknowledged',time:s.time});}
 return true;
}
export function levelGoAround(s){
 if(!s.mission)return;
 const m=s.mission;
 onExpandedGoAround(s);
 if(m.kind!=='rejected-takeoff'&&m.responseTime===null)m.responseTime=s.time;
 if(m.kind==='goaround')m.alert=null;
 if(m.kind==='windshear'&&!m.triggered){m.avoided=true;m.clear=true;m.events.push({type:'early-avoidance',time:s.time});}
}
export function beforeLevelPhysics(s,{emit,checkpoint,dt=0}){
 beforeExpanded(s,{emit,checkpoint,dt});
 if(!s.mission||s.result)return;
 const m=s.mission,ra=height(s);
 if(m.kind==='goaround'&&!m.triggered&&ra<=800&&!s.goAround){
  m.triggered=true;m.triggerTime=s.time;m.alert='复飞指令 · 推至 TOGA';event(s,'goaround-command','复飞指令 · 中止进近，选择 TOGA','Go around',emit);
  checkpoint(s,'复飞指令 · 推至 TOGA');
 }
 if(m.kind==='engine-out'&&!m.triggered&&s.airborne&&ra>=180){
  m.triggered=true;m.triggerTime=s.time;m.initialHeading=0;m.minSpeed=s.speed*KT;s.autoPilot=false;
  setEngineStatus(s,0,'failed');m.alert='ENG 1 FAIL · 保持操纵，C 确认';
  event(s,'engine-failure','ENG 1 FAIL · 左发失效，保持操纵','Engine one failure',emit);checkpoint(s,'单发失效 · 稳定操纵');
 }
 if(m.kind==='windshear'&&!m.triggered&&windStrength(s)>.045){
  m.triggered=true;m.clear=false;m.avoided=false;m.triggerTime=s.time;m.alert='WINDSHEAR · 推至 TOGA · 保持构型';
  event(s,'windshear','WINDSHEAR · TOGA，脱离前保持构型','Wind shear, wind shear, wind shear',emit);checkpoint(s,'风切变 · 脱离处置');
 }
 if(m.kind==='windshear'&&m.triggered&&!m.clear&&s.goAround&&windStrength(s)<.025){
  m.clear=true;m.alert=null;event(s,'clear','已脱离风切变 · 加速后再收轮、收襟翼','Clear of wind shear',emit);checkpoint(s,'脱离后 · 恢复爬升');
 }
}
function stableEscape(s,r,ra){
 const m=s.mission;
 return s.goAround&&m.responseTime!==null&&(m.triggered||m.avoided)&&m.clear&&windStrength(s)<.025&&
  s.airborne&&!s.landed&&s.verticalSpeed>.5&&!s.airData.stalled&&!s.terrain.level&&
  Math.abs(s.roll)<12*RAD&&s.pitch>0&&s.pitch<20*RAD&&
  s.gearPosition<.02&&s.flapPosition<=1.05&&s.speed*KT>=r.go[0]&&s.speed*KT<=r.go[1]&&
  ra>=getLevel(s.levelId).targetAltitude;
}
export function levelChecks(s){
 if(s.mission?.kind==='autopilot')return autopilotChecks(s);
 const expanded=expandedChecks(s);if(expanded)return expanded;
 const m=s.mission,l=getLevel(s.levelId);if(!m||!l)return [];
 const r=ranges(s),ra=height(s),heading=Math.abs(wrap(s.yaw-m.initialHeading))/RAD;
 if(airExercise(s))return airChecks(s);
 if(s.levelId==='basic-landing'&&!s.goAround)return [
  {label:'保持稳定下滑',ok:s.gsCaptured&&s.locCaptured||!!s.touchdown},
  {label:'拉平并在跑道内接地',ok:s.landed&&preparedAtTouchdown(s)},
  {label:'沿中线制动停稳',ok:s.landed&&s.airData.groundSpeed<.6},
 ];
 if(m.kind==='takeoff')return[...(s.levelId==='takeoff'?[{label:'襟翼起飞档',ok:m.takeoffConfigured??takeoffFlapsReady(s)}]:[]),{label:`空速保持 ${r.takeoff[0]}–${r.takeoff[1]} kt`,ok:s.speed*KT>=r.takeoff[0]&&s.speed*KT<=r.takeoff[1]},{label:'离地并保持正爬升',ok:s.airborne&&s.verticalSpeed>.5},{label:'起落架收起到位',ok:s.gearPosition<.02},{label:'高度达到 500 ft',ok:ra>=500},{label:`航向保持 ${Math.round(runwayHeading(s))}° ±15°`,ok:Math.abs(wrap(s.yaw))<15*RAD},{label:'保持稳定 3 秒',ok:m.stableSeconds>=3}];
 if(m.kind==='engine-out')return[{label:'识别 ENG 1 失效',ok:m.triggered},{label:'C 确认故障提示',ok:m.acknowledged},{label:'剩余发动机提供推力',ok:remainingThrust(s)},{label:'正爬升、起落架收起',ok:s.gearPosition<.02&&s.verticalSpeed>.5},{label:`1000 ft / ${r.engine[0]}–${r.engine[1]} kt / 航向 ±15°`,ok:ra>=1000&&s.speed*KT>=r.engine[0]&&s.speed*KT<=r.engine[1]&&heading<15},{label:'保持稳定 5 秒',ok:m.stableSeconds>=5}];
 if(m.kind==='rejected-takeoff')return rejectionChecks(s);
 if(m.kind==='goaround'||m.kind==='windshear')return[
  {label:m.kind==='windshear'?'识别警告 / 提前避让':'接收复飞指令',ok:m.triggered||m.avoided},
  {label:'TOGA · 建立复飞',ok:s.goAround&&s.verticalSpeed>.5},
  ...(m.kind==='windshear'?[{label:'脱离切变后再清理构型',ok:m.clear}]:[]),
  {label:'起落架收起 / 襟翼 ≤1',ok:s.gearPosition<.02&&s.flapPosition<=1.05},
  ...(m.kind==='windshear'?[{label:'2000 ft 以上 · 150–220 kt · 稳定正爬升',ok:stableEscape(s,r,ra)}]:[
  {label:`${l.targetAltitude} ft 附近 / ${r.go[0]}–${r.go[1]} kt`,ok:ra>=l.targetAltitude-30&&s.speed*KT>=r.go[0]&&s.speed*KT<=r.go[1]}]),
  {label:`保持稳定 ${m.kind==='windshear'?5:3} 秒`,ok:m.stableSeconds>=(m.kind==='windshear'?5:3)},
 ];
 return [];
}
function finish(s,title,detail,score){s.result={success:true,title,detail,score:Math.round(clamp(score,25,100)),levelCleared:!s.mission.practice};}
export function afterLevelPhysics(s,dt,previous,checkpoint,emit){
 if(s.mission?.kind==='rejected-takeoff')return assessRejection(s,dt,emit,checkpoint);
 if(s.mission?.kind==='autopilot')return updateAutopilot(s,dt,checkpoint);
 if(s.mission?.kind==='airline'||s.mission?.kind==='taxi')return;
 if(isExpanded(s)){afterExpanded(s,dt);return;}
 if(!s.mission)return;
 const r=ranges(s),m=s.mission,l=getLevel(s.levelId),ra=height(s),heading=Math.abs(wrap(s.yaw-m.initialHeading))/RAD;
 if(m.kind==='engine-out'&&m.triggered){m.maxHeadingError=Math.max(m.maxHeadingError,heading);m.minSpeed=Math.min(m.minSpeed,s.speed*KT);}
 if(m.kind==='windshear'){
  if(s.result){
   if(s.landed&&s.result.success){s.result.levelCleared=false;s.result.detail='需要脱离切变并恢复稳定爬升。';}
   return;
  }
  m.stableSeconds=stableEscape(s,r,ra)?m.stableSeconds+dt:0;
  if(m.stableSeconds+1e-6>=5){
   const delay=m.avoided?0:Math.max(0,m.responseTime-m.triggerTime-2);
   finish(s,'风切变处置完成','已避开或脱离切变，并连续稳定爬升 5 秒。',100-delay*4);
  }
  return;
 }
 if(s.result){
  if(s.result.success){
   if(m.kind==='landing'&&s.landed){
    const ils=l.id!=='ils-approach'||(s.locCaptured&&s.gsCaptured&&s.touchdown?.manual&&s.airData.groundSpeed<.6&&[1000,500].every((height,i)=>s.gates[i]?.height===height));
    const basic=(s.levelId!=='basic-landing'||(s.airData.groundSpeed<.6&&Math.abs(s.x)<RUNWAY.width/2&&s.z>=-RUNWAY.length&&s.z<=5&&!s.goAround));
    const gates=ils&&basic&&(!s.arrival||preparedAtTouchdown(s))&&(l.scenario!=='full'||(s.gates.length===2&&s.gates.every(g=>g.passed&&!g.preset)&&s.landingChecklistConfirmed));
    if(s.ci605){
     const runway=s.kaiTak?runwayOf(s):RUNWAY;
     const visual=!s.kaiTak||s.kaiTak.visual&&s.touchdown?.visualReferences&&s.z<=5;
     s.result.physicalSuccess=!!(visual&&s.touchdown?.manual&&s.airData.groundSpeed<.6&&
      s.z>=-runway.length&&Math.abs(s.x)<runway.width/2);
    }
    s.result.levelCleared=gates&&!m.practice&&(!s.ci605||s.result.physicalSuccess);
    if(s.ci605?.story&&!s.result.physicalSuccess){
     Object.assign(s.result,{success:false,title:'未完成目视着陆',detail:'沿灯弧手飞对正 13 号跑道，在跑道内停稳后脱离。'});
    }
    if(!gates){s.result.title='已停稳 · 稳定进近待完善';s.result.detail=l.scenario==='full'?'接地前需完成着陆构型、检查单并通过两个稳定检查点，可重试本关。':'接地前需完成实际着陆构型和检查单，可重试本关。';}
   }else{s.result.levelCleared=false;s.result.detail=m.kind==='landing'?'复飞是有效的安全选择。本关着陆目标尚未完成，可重新练习进近。':'本关目标是识别异常并脱离，请按关卡目标重试。';}
  }
  return;
 }
 if(airExercise(s))return assessAirExercise(s,previous,dt,finish,checkpoint);
 if(m.kind==='landing')return;
 if(s.levelId==='takeoff'){
  if(!s.airborne&&s.pitch>4*RAD&&s.speed*KT<125)m.earlyRotation=true;
  if(s.airborne&&m.takeoffConfigured===undefined){
   m.takeoffConfigured=takeoffFlapsReady(s);
   if(!m.takeoffConfigured){s.result={success:false,title:'起飞构型未就绪',detail:'按 F 设置起飞襟翼，再加推力'};return;}
  }
  m.maxHeadingError=Math.max(m.maxHeadingError,heading);
 }
 if(m.kind==='goaround'){
  if(s.landed||s.touchdown){s.result={success:false,title:'未中止着陆',detail:'收到复飞指令后立即选择 TOGA。'};return;}
  if(s.goAround&&!m.triggered){s.result={success:false,title:'复飞过早',detail:'保持稳定进近，等待 800 ft 复飞指令。'};return;}
  if(m.triggered&&(m.responseTime??s.time)-m.triggerTime>10){s.result={success:false,title:'复飞响应过迟',detail:'收到复飞指令后立即选择 TOGA。'};return;}
 }
 const stable=s.airborne&&s.verticalSpeed>-.5&&Math.abs(s.roll)<12*RAD&&!s.airData.stalled;
 let eligible=false,seconds=3;
 if(m.kind==='takeoff')eligible=(!s.ground||(s.ground.heldShort&&s.ground.lineupComplete&&s.ground.takeoffCleared))&&stable&&s.verticalSpeed>.5&&ra>=500&&s.gearPosition<.02&&Math.abs(wrap(s.yaw))<15*RAD&&s.speed*KT>=r.takeoff[0]&&s.speed*KT<=r.takeoff[1];
 if(m.kind==='engine-out'){seconds=5;eligible=stable&&m.triggered&&m.acknowledged&&ra>=1000&&s.gearPosition<.02&&s.flapPosition<=1.05&&s.speed*KT>=r.engine[0]&&s.speed*KT<=r.engine[1]&&heading<15&&s.verticalSpeed>.5&&s.engines[0].status==='failed'&&remainingThrust(s);}
 if(m.kind==='goaround'){eligible=stable&&s.verticalSpeed>.5&&s.goAround&&m.triggered&&m.responseTime!==null&&ra>=l.targetAltitude-30&&s.gearPosition<.02&&s.flapPosition<=1.05&&s.speed*KT>=r.go[0]&&s.speed*KT<=r.go[1];}
 m.stableSeconds=eligible?m.stableSeconds+dt:0;
 if(m.stableSeconds+1e-6<seconds)return;
 if(m.kind==='takeoff')finish(s,'起飞关卡完成','已完成加速、抬轮、收轮与稳定爬升。',100-(m.earlyRotation?10:0)-Math.max(0,m.maxHeadingError-3));
 if(m.kind==='goaround')finish(s,'复飞关卡完成','已完成 TOGA、构型清理与稳定爬升。响应越及时得分越高。',100-3*Math.max(0,m.responseTime-m.triggerTime-2));
 if(m.kind==='engine-out')finish(s,s.engines.length>2?'一发失效处置完成':'单发爬升完成','左发仍处于失效状态；你使用剩余动力保持了航向、空速与稳定爬升。',100-Math.max(0,m.maxHeadingError-3)-Math.max(0,r.engine[0]-m.minSpeed)*.5);

}
export function levelInstruction(s){
 if(s.mission?.kind==='autopilot')return autopilotInstruction(s);
 if(airExercise(s))return airInstruction(s);
 if(s.levelId==='takeoff'&&!s.airborne){
  if(!s.flaps)return '按 F 设置起飞襟翼，再加推力';
  if(s.speed*KT<125&&s.stickPitch>.1)return '松开侧杆 · 125 kt 后再抬轮';
 }
 if(s.levelId==='goaround'&&!s.goAround&&!s.mission.triggered)return s.warning||'保持稳定进近，等待 800 ft 复飞指令。';
 if(s.levelId==='goaround'&&s.goAround&&s.verticalSpeed>.5&&!s.gear&&s.flaps>1&&s.speed*KT<150)return '保持爬升 · 150 kt 后逐档收襟翼';
 if(s.levelId==='basic-landing'&&!s.goAround&&!s.landed&&height(s)<35)return s.throttle>.025?'轻按 ↓ 拉平 · 推力收到 IDLE':'保持拉平姿态，准备主轮接地';
 const recovery=recoveryInstruction(s);if(recovery)return recovery;
 const expanded=expandedInstruction(s);if(expanded)return expanded;
 const m=s.mission;if(!m)return null;const r=ranges(s);
 if(m.kind==='engine-out'&&m.triggered){
  if(!m.acknowledged)return 'ENG 1 失效 · 先保持操纵，C 确认故障';
  if(s.speed*KT>r.engine[1])return `速度偏高 · S 收小剩余推力，减速至 ${r.engine[1]} kt 以下`;
  if(s.throttle<.9&&(height(s)<500||s.speed*KT<160||s.verticalSpeed<.5))return '剩余发动机需要推力 · 推至 TOGA';
  if(s.gearPosition>.02)return '保持空速和方向 · 正爬升后 G 收轮';
  if(s.engines.length>2)return s.speed*KT<r.engine[0]?'空速偏低 · 减小爬升姿态，保持能量':'一发失效 · 使用其余三台发动机，跟随 FD 保持爬升';
  return s.speed*KT<r.engine[0]?'空速偏低 · 减小爬升姿态，保持能量':`单发爬升 · 保持航向，爬升至 1000 ft · 稳定 ${Math.min(5,m.stableSeconds).toFixed(0)}/5 s`;
 }
 if(m.kind==='rejected-takeoff')return rejectionInstruction(s);
 if(m.kind==='windshear'){
  if(s.goAround&&m.clear&&s.gearPosition<.02&&s.flapPosition<=1.05&&s.throttle<.9){
   return `保持 150–220 kt · 2000 ft 以上稳定爬升 ${Math.floor(m.stableSeconds)}/5 s`;
  }
  if(m.triggered&&!m.clear)return s.goAround?'TOGA · 跟随 FD，机翼平稳 · 脱离前保持构型':'WINDSHEAR · 推至 TOGA，中止进近';
 }
 if(s.goAround&&s.speed*KT>r.go[1])return '速度偏高 · L 选择 CL，让 A/THR 减速';
 if(m.kind==='goaround'&&!s.goAround&&m.triggered)return '复飞指令 · 推至 TOGA，中止进近';
 if(m.kind==='takeoff'&&s.speed*KT>r.takeoff[1])return '速度偏高 · S 收小推力，保持稳定爬升';
 if(m.kind==='takeoff'&&s.airborne&&s.verticalSpeed<=.5)return '松键回杆，保持爬升';
 if(m.kind==='takeoff'&&height(s)>=500&&s.gearPosition<.02)return '保持空速与航向 · 稳定爬升 3 秒';
 return null;
}
