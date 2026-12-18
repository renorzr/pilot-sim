import {sampleWeather} from '../../sim/weather.js';
import {speedLimitedDescent} from '../../sim/flight-envelope.js';
import {stepConfiguration} from '../../sim/configuration.js';
import {clamp,FT,KT,RAD,G,wrap}from'../../sim/constants.js';
import {aircraftDefinition}from'../../aircraft/registry.js';
import {resolveAircraft}from'../../aircraft/catalog.js';
import {CHANGI}from'../../airports/registry.js';
import {refreshAirData,setMotion,trimAlpha}from'../../sim/aerodynamics.js';
import {stepEngines,createEngines,setEngineStatus,availableThrust}from'../../sim/engines.js';
import {updateStick,stepAttitude}from'../../sim/controls.js';
import {stepDynamics}from'../../sim/dynamics.js';
import {sweptContact,terrainRadioAltitude}from'../../terrain/heightfield.js';
import {sweptCityContact}from'../../terrain/city-obstacles.js';
import {FAILURE_REPORT} from './timing.js';
import {clearRadioEvents,updateRadio}from'../../comms/radio.js';
import {qf32Damage,newDamageSeed,QF32_REVISION}from'./damage.js';
import {QF32_RUNWAY,qf32Point,qf32Navigation,holdingPoints,returnPoints,finalAltitude}from'./geometry.js';
import {applyQf32Damage,qf32Performance,updateQf32Fuel}from'./performance.js';
import {queueQf32,qf32Cast}from'./media.js';
export const isQf32=s=>!!s?.qf32;
const event=(s,type,data={})=>s.mission.events.push({type,time:s.time,...data});
export function initializeQf32(s,{damageMode='historical',mode='guided',seed=newDamageSeed(),practice=false,finalApproach=false}={}){
 const damage=qf32Damage(damageMode,seed),point=qf32Point(18000,-2000),q={id:'history-qf32',revision:QF32_REVISION,mode,damageMode,seed:damage.seed,damage,stage:'normal',stageAt:0,controlSource:'crew',crewThrust:true,triggerAt:15,triggered:false,observed:false,engineIsolated:false,controlChecked:false,planned:false,routeIndex:0,holdIndex:0,dryMass:350,leftFuel:34,rightFuel:66,initialImbalance:32,fuelLost:0,fuelBurned:0,choices:[],errors:0,exposure:0,manualSeconds:0,checkSeconds:0,checkLeft:false,checkRight:false,gearAlternate:false,gearEverAlternate:false,landingPrepared:false,groundInspected:false,foam:false,rightExitReady:false,brakeTemp:20,autoDisconnected:false,message:'',groundSeconds:0,parkBrake:false,known:{}};
 s.aircraft=resolveAircraft({...s.aircraft,livery:'qantas-vh-oqa-2010',liveryVersion:1});
 s.qf32=q;Object.assign(s,{mode:'enroute',scenario:'qf32',weight:450,x:point.x,z:point.z,y:7000/FT-CHANGI.elevationM+6,yaw:QF32_RUNWAY.yaw,pitch:0,roll:0,speed:230/KT,verticalSpeed:3,gear:false,gearPosition:0,flaps:0,flapPosition:0,autoPilot:true,autoThrust:false,autoThrustActive:false,flightDirector:true,airborne:true,landed:false,throttle:.5,spoilersArmed:false,spoilersDeployed:false,autoBrake:'OFF',reverse:false,ground:null,airline:null,arrival:null,route:null,phase:'climb',selectedSpeed:230,selectedAltitude:7000,landingConfig:3,gates:[],spokenHeights:[],aerodynamics:null});
 Object.assign(s.radio,{pilotVoice:'h',copilotVoice:'g',towerVoice:'e',towerVoices:{changi:'e'},pending:[],history:[],active:null,fired:{},readyAt:.2});
 Object.assign(s.mission,{kind:'qf32',events:[],practice,triggered:false});s.engines=createEngines(.5,s);setMotion(s);s.pitch=trimAlpha(s)+s.airData.gamma;refreshAirData(s);stepEngines(s,230/KT,0);
 queueQf32(s,'opening-tower');queueQf32(s,'opening-pilot');s.checkpointLabel='澳航32 · 离场爬升';
 if(finalApproach){triggerQf32(s);const p=qf32Point(-14000,0);Object.assign(s,{x:p.x,z:p.z,y:6+finalAltitude(-14000),yaw:QF32_RUNWAY.yaw,verticalSpeed:-5.4,gear:true,gearPosition:1,flaps:3,flapPosition:3,spoilersArmed:true});Object.assign(q,{stage:'approach',controlSource:'player',crewThrust:false,observed:true,engineIsolated:true,controlChecked:true,planned:true,gearAlternate:!damage.normalGear,gearEverAlternate:!damage.normalGear});s.speed=qf32Performance(s).targetSpeedKt/KT;setMotion(s);s.pitch=trimAlpha(s)+s.airData.gamma;s.autoPilot=false;q.autoDisconnected=true;q.triggeredAt=-600;s.radio.readyAt=.2;s.mission.practice=true;s.radio.pending=[];s.radio.active=null;s.radio.fired={};queueQf32(s,'handover');queueQf32(s,'long-final');refreshAirData(s);s.throttle=clamp((s.airData.drag+s.weight*1000*G*Math.sin(s.airData.gamma))/Math.max(1,availableThrust(s)),0,1);for(const e of s.engines)if(e.status==='running')e.spool=s.throttle;stepEngines(s,s.speed,0);}
}
// Clock advances before integration. A checkpoint taken inside the trigger
// and the first rendered frame each need the pose at their own position.
function launchPose(s){
 const {time,x,y,z,pitch,yaw,roll,velocity}=s;
 return {time,x,y,z,pitch,yaw,roll,velocity:{...velocity},wind:sampleWeather(s.weather,s,time).wind};
}
export function triggerQf32(s){
 const q=s.qf32;if(q.triggered)return false;q.triggered=true;q.stage='stabilize';q.stageAt=s.time;q.triggeredAt=s.time;
 q.launch=launchPose(s);
 s.mission.triggered=true;s.mission.triggerTime=s.time;
 Object.assign(s.engines[1],{status:'failed',health:0,irrecoverable:true,damageCause:'qf32-uncontained',command:0,thrustN:0});applyQf32Damage(s);
 // Reserve the queue through both impacts, including on an early skip.
 clearRadioEvents(s,'qf32-opening-');
 queueQf32(s,'failure');
 s.radio.readyAt=q.triggeredAt+FAILURE_REPORT;
 event(s,'qf32-engine-failure',{engine:2,seed:q.seed});return true;
}
function transition(s,stage,hooks={}){const q=s.qf32;q.stage=stage;q.stageAt=s.time;q.message='';event(s,'qf32-'+stage);if(hooks.checkpoint)hooks.checkpoint(s,'澳航32 · '+stage);else{const{checkpoint,...state}=s;s.checkpointLabel='澳航32 · '+stage;s.checkpoint=structuredClone({...state,checkpointLabel:s.checkpointLabel});}}
const options={
 stabilize:[['level','停止爬升，先保持稳定'],['climb','继续原计划爬升并处理告警'],['turn','立即大坡度转回机场']],
 engine:[['engine2','核对二号发动机后处置'],['engine4','按右侧指示关闭四号发动机'],['defer','暂不处置，先比较返场方案']],
 assess:[['inspect','检查剩余能力与燃油状态'],['dump','先尝试放油减重'],['direct','立即返场，进近中继续准备']],
 check:[['manual-check','手动检查小幅左右转弯'],['crew-check','由机组执行操纵检查'],['direct','跳过检查，直接返场']],
 plan:[['calculate','按实际重量和构型计算着陆'],['normal-speed','沿用普通着陆速度'],['wait','继续保持，消耗一些燃油']],
 ground:[['shutdown','关车并请求消防检查'],['taxi','自行滑回机位再检查']],
 exit:[['protect','覆盖泄漏燃油，核对安全出口'],['left-exit','立即使用左侧出口下机']],
};
const titles={stabilize:'首先怎样保持飞机安全？',engine:'核对发动机后再操作',assess:'返场前还需要确认什么？',check:'检查飞机剩余操纵能力',plan:'选择着陆准备方案',ground:'停稳以后，风险仍然存在',exit:'根据外部危险安排下机'};
export function qf32Question(s){const q=s.qf32;if(!q||s.result)return null;let key=q.stage;if(key==='control-check')return null;if(key==='ground-assess')key='ground';if(key==='ground-exit')key='exit';if(!options[key]||s.time-q.stageAt<1||s.radio.active||s.radio.pending.length)return null;
 const hash=id=>{let n=q.seed^0x9e3779b9;for(const c of key+id)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;};return{id:key,title:titles[key],options:options[key].map(([id,text])=>({id,text})).sort((a,b)=>hash(a.id)-hash(b.id))};
}
export function qf32SetEngine(s,index,running){const q=s.qf32,e=s.engines[index];if(!q||!e||s.result)return false;
 if(!running&&index===0&&q.triggered&&q.damage.engineOneStuck){q.shutdownAttempt=true;event(s,'qf32-shutdown-rejected',{engine:1});return false;}
 return setEngineStatus(s,index,running?'running':e.irrecoverable?'failed':'off')!==false;
}
export function qf32AlternateGear(s){const q=s.qf32;if(!q||s.result||!s.airborne||s.speed*KT>250)return false;q.gearAlternate=q.gearEverAlternate=true;s.gear=true;queueQf32(s,q.damage.normalGear?'gear-normal':'gear-alternate');event(s,'qf32-alternate-gear');return true;}
export function qf32TakeControl(s){if(!s.qf32||s.result)return false;s.autoPilot=false;s.qf32.controlSource='player';s.qf32.crewThrust=false;queueQf32(s,'handover');return true;}
export function chooseQf32(s,id,hooks={}){
 const q=s.qf32,question=qf32Question(s);if(!question?.options.some(o=>o.id===id))return false;q.choices.push({stage:q.stage,option:id,time:s.time,options:question.options.map(o=>o.id)});event(s,'qf32-decision',{option:id,stage:q.stage});
 if(question.id==='stabilize'){
  q.desiredAltitude=id==='climb'?10000:7000;q.steepReturn=id==='turn';if(id!=='level')q.errors++;else queueQf32(s,'stabilize');transition(s,'engine',hooks);
 }else if(question.id==='engine'){
  if(id==='engine2'){qf32SetEngine(s,1,false);q.engineIsolated=true;queueQf32(s,'isolate');}
  if(id==='engine4'){qf32SetEngine(s,3,false);q.errors++;queueQf32(s,'wrong-engine');q.message='四号发动机被关闭，可核对并恢复';}
  queueQf32(s,'mayday');queueQf32(s,'holding');transition(s,'assess',hooks);
 }else if(question.id==='assess'){
  if(id==='dump'){queueQf32(s,'jettison');q.message='放油不可用，需按当前重量准备';q.errors++;q.stageAt=s.time+5;return true;}
  if(id==='direct'){q.errors++;startReturn(s,hooks);return true;}
  q.observed=true;q.known={slats:q.damage.slats,normalGear:q.damage.normalGear,brakes:q.damage.brakes};queueQf32(s,'assess');queueQf32(s,'fuel');transition(s,'check',hooks);
 }else if(question.id==='check'){
  if(id==='direct'){q.errors++;startReturn(s,hooks);return true;}
  q.checkCrew=id==='crew-check';q.controlSource=q.checkCrew?'crew':'player';q.crewThrust=q.checkCrew;s.autoPilot=false;q.checkSeconds=0;queueQf32(s,'control-check');transition(s,'control-check',hooks);
 }else if(question.id==='plan'){
  if(id==='wait'){q.waitUntil=s.time+45;q.stageAt=s.time+45;q.message='继续保持，燃油消耗和泄漏仍在发生';return true;}
  const p=qf32Performance(s);q.planned=id==='calculate';q.plannedSpeed=q.planned?p.targetSpeedKt:Math.round(p.targetSpeedKt*.86);if(!q.planned)q.errors++;queueQf32(s,'plan');startReturn(s,hooks);
 }else if(question.id==='ground'){
  if(id==='taxi'){q.errors++;q.parkBrake=false;q.message='高温刹车和泄漏尚未检查，滑行会增加风险';q.stageAt=s.time+6;return true;}
  q.parkBrake=true;q.shutdownAttempt=true;for(let i=0;i<4;i++)qf32SetEngine(s,i,false);q.crewThrust=false;s.throttle=0;queueQf32(s,'shutdown');queueQf32(s,s.engines[0].status==='running'?'engine-stuck':'engines-off');q.inspectionAt=s.time;transition(s,'ground-inspection',hooks);
 }else if(question.id==='exit'){
  if(id==='left-exit'){q.errors++;q.message='左翼仍有燃油和发动机危险，机组暂缓执行';queueQf32(s,'unsafe-exit',{repeat:true});q.stageAt=s.time+6;return true;}
  q.foam=true;q.foamAt=s.time;queueQf32(s,'foam');transition(s,'exit-preparation',hooks);
 }
 return true;
}
function startReturn(s,hooks){const q=s.qf32;if(!q.observed||!q.planned)queueQf32(s,'early');q.routeIndex=0;q.controlSource='crew';q.crewThrust=true;s.autoPilot=true;q.steepReturn=false;transition(s,'return',hooks);}
export function qf32GoAround(s){const q=s.qf32;if(!q||!s.airborne||s.result)return false;q.goArounds=(q.goArounds||0)+1;q.desiredAltitude=5000;q.routeIndex=0;q.stage='return';q.controlSource='crew';q.crewThrust=true;s.autoPilot=true;s.throttle=1;s.reverse=false;q.plannedSpeed=null;queueQf32(s,'goaround',{repeat:true});event(s,'qf32-goaround');return true;}
export function completeQf32Check(s,hooks={}){const q=s.qf32;if(!q||q.stage!=='control-check'||q.checkSeconds<12||!q.checkLeft||!q.checkRight)return false;q.controlChecked=true;q.controlSource='crew';q.crewThrust=true;s.autoPilot=true;queueQf32(s,'check-complete');transition(s,'plan',hooks);return true;}
function guidance(s,hooks){
 const q=s.qf32,a=s.airData,n=qf32Navigation(s),p=q.triggered?qf32Performance(s):null;let target,alt=q.desiredAltitude??7000,speed=230;
 if(q.stage==='normal'){target=qf32Point(n.along+10000,n.cross);}
 else if(['return','approach'].includes(q.stage)){
  if(q.stage==='return'){
   target=returnPoints[q.routeIndex];if(Math.hypot(target.x-s.x,target.z-s.z)<1700){q.routeIndex++;if(q.routeIndex>=returnPoints.length){transition(s,'approach',hooks);queueQf32(s,'long-final');q.plannedSpeed??=p.targetSpeedKt;event(s,'qf32-final');}target=returnPoints[Math.min(q.routeIndex,returnPoints.length-1)];}
   alt=q.routeIndex>=3?4000:Math.min(7000,alt);speed=q.routeIndex>=3?210:225;
  }
  if(q.stage==='approach'){target=qf32Point(Math.min(1200,n.along+Math.max(1600,-n.along*.3)),0);alt=finalAltitude(n.along)*FT;speed=n.along<-15000?Math.max(190,p.targetSpeedKt):q.plannedSpeed??p.targetSpeedKt;}
 }else{
  target=holdingPoints[q.holdIndex];if(Math.hypot(target.x-s.x,target.z-s.z)<1800)q.holdIndex=(q.holdIndex+1)%holdingPoints.length;
 }
 if(q.goArounds&&q.stage==='return'&&s.flapPosition>.05)speed=Math.min(speed,aircraftDefinition(s).flaps.limitsKt[Math.ceil(s.flapPosition)]-8);
 if(q.altitudeOverride!=null)alt=q.altitudeOverride;if(q.speedOverride!=null)speed=q.speedOverride;
 let heading=q.headingOverride!=null?(q.headingOverride-CHANGI.runway.heading)*RAD:Math.atan2(target.x-s.x,-(target.z-s.z)),roll=clamp(wrap(heading-s.yaw)*1.25,-(q.steepReturn?.5:.27),q.steepReturn?.5:.27);
 if(q.stage==='control-check'&&q.checkCrew)roll=Math.sin((s.time-q.stageAt)*.35)*7*RAD;
 const desiredY=6+alt/FT,vs=speedLimitedDescent(s,q.stage==='approach'?clamp(-a.groundSpeed*Math.tan(3*RAD)+(desiredY-s.y)*.11,-9,3):clamp((desiredY-s.y)*.08,-5,5));
 s.guidance={roll,pitch:clamp(trimAlpha(s)+Math.atan2(vs-a.wind.y,Math.max(30,a.horizontal))+(vs-s.verticalSpeed)*.008,-.15,.24),verticalSpeed:vs,limited:false};s.selectedHeading=q.headingOverride??Math.round((CHANGI.runway.heading+heading/RAD+360)%360);s.selectedSpeed=speed;s.selectedAltitude=alt;s.vapp=p?.targetSpeedKt??180;s.locDeviation=n.cross/300;s.glideDeviation=(s.y-6-finalAltitude(n.along))/80;
 if(q.crewThrust&&s.airborne){const force=a.drag+s.weight*1000*G*Math.sin(a.gamma)+s.weight*1000*clamp((speed/KT-s.speed)*.15,-.7,.7),capacity=availableThrust(s);s.throttle=clamp(force/Math.max(1,capacity),.08,.94);}
 if(q.stage==='approach'&&s.autoPilot&&n.height*FT<800&&!q.autoDisconnected){q.autoDisconnected=true;qf32TakeControl(s);transition(s,'approach',hooks);event(s,'qf32-manual-final');}
 if(q.damage.engineOneStuck&&q.shutdownAttempt&&s.engines[0].status==='running')s.engines[0].lever=.055;
}
function fail(s,title,impact){if(impact&&Number.isFinite(impact.x)&&Number.isFinite(impact.y)&&Number.isFinite(impact.z)){s.x=impact.x;s.y=impact.y;s.z=impact.z;}s.impact=impact??s.impact;s.result={success:false,physicalSuccess:false,levelCleared:false,title,detail:'依据实际飞行、接触与跑道剩余距离结算。阶段重试保留本次损伤，完整重开重新生成随机挑战。',score:0};event(s,'qf32-failure',{reason:title});}
function finish(s){const q=s.qf32,td=s.touchdown,decision=Math.round(clamp(20-q.errors*3-q.exposure*.02,0,20)),preparation=Math.round((q.observed?6:0)+(q.controlChecked?7:0)+(q.planned?7:0)),landing=Math.round(clamp(40-td.descent*2-Math.abs(td.offset)*.4-Math.max(0,td.along-700)*.012-Math.max(0,td.speed*KT-td.targetKt-5)*.5,0,40)),ground=Math.round(clamp(20-(q.choices.filter(c=>['taxi','left-exit'].includes(c.option)).length)*5,0,20));
 s.result={success:true,physicalSuccess:true,levelCleared:!s.mission.practice,title:'澳航32 · 安全返场与下机完成',detail:q.damageMode==='random'?'本次为历史事件改编的随机挑战，损伤组合与历史原机不同。':'已完成受损返场、跑道内停稳和右侧受控下机。地面处置为压缩呈现。',score:decision+preparation+landing+ground,scores:{decision,preparation,landing,ground},historicalRevision:QF32_REVISION,damageMode:q.damageMode,damageSeed:q.seed};q.stage='complete';s.phase='complete';event(s,'qf32-complete');
}
export function advanceQf32(s,input,dt,hooks={}){
 const q=s.qf32,d=aircraftDefinition(s);refreshAirData(s);if(!q.triggered&&s.time>=q.triggerAt){triggerQf32(s);hooks.checkpoint?.(s,'澳航32 · 二号发动机故障');}
 if(q.triggered)updateQf32Fuel(s,dt);
 if(input.throttle){q.crewThrust=false;s.throttle=clamp(s.throttle+input.throttle*dt*.22,0,1);}
 if(Math.abs(input.pitch||0)+Math.abs(input.steer||0)+Math.abs(input.stick?.pitch||0)+Math.abs(input.stick?.roll||0)>.01){s.autoPilot=false;q.controlSource='player';}
 s.brake=q.parkBrake||!!input.brake;const control=q.stage==='control-check'&&q.checkCrew&&q.controlSource==='crew'?{stick:{pitch:clamp((s.guidance.pitch-s.pitch)*4-s.pitchRate,-.8,.8),roll:clamp((s.guidance.roll-s.roll)*2.8-s.rollRate,-.8,.8)}}:input;updateStick(s,control,dt);
 const max=q.triggered?q.damage.flapMax:4;stepConfiguration(s,dt,{flapTarget:Math.min(s.flaps,max),flapRate:q.triggered?q.damage.flapRate:1,gearEnabled:!q.triggered||q.damage.normalGear||q.gearAlternate,gearRate:q.gearAlternate?.34:1});
 guidance(s,hooks);stepEngines(s,s.selectedSpeed/KT,dt);s.thrustMode=q.crewThrust?'CREW THR':'MAN THR';
 const previous={x:s.x,y:s.y,z:s.z,pitch:s.pitch,roll:s.roll,yaw:s.yaw};stepAttitude(s,dt);stepDynamics(s,dt);
 if(q.triggeredAt===s.time)q.launch=launchPose(s);
 if(s.result)return;const n=qf32Navigation(s);
 const contact=s.runwayContact?.touchdown,touchdown=!!contact&&n.along>=0&&n.along<=QF32_RUNWAY.length&&Math.abs(n.cross)<QF32_RUNWAY.width/2;
 const terrain=s.airborne?sweptContact(previous,s):null,building=s.airborne?sweptCityContact(previous,s):null,impact=building||terrain;
 if(impact&&!touchdown){fail(s,impact.type==='water'?'撞击水面':impact.type==='building'?'撞击建筑':'撞击地形',impact);updateRadio(s);return;}
 if(touchdown){
  const p=qf32Performance(s);s.touchdown={time:s.time,descent:contact.descent,part:contact.part,position:contact.position,normal:contact.surface.normal,impulse:contact.impulse,offset:Math.abs(n.cross),z:-n.along,along:n.along,speed:s.speed,pitch:s.pitch,roll:s.roll,gearPosition:s.gearPosition,flapPosition:s.flapPosition,targetKt:p.targetSpeedKt};
  if(s.gearPosition<.98){fail(s,'起落架未到位');return;}if(contact.descent>6.5||Math.abs(s.roll)>12*RAD||Math.abs(n.headingError)>18*RAD){fail(s,'接地姿态或下降率超限');return;}
  s.airborne=false;s.landed=true;s.autoPilot=false;q.crewThrust=false;s.phase='rollout';transition(s,'rollout',hooks);queueQf32(s,'touchdown');refreshAirData(s);
 }
 if(s.landed){
  s.phase=q.stage==='rollout'?'rollout':'qf32-ground';q.brakeTemp=Math.max(20,q.brakeTemp+(s.brake?6*q.damage.brakes*s.weight*1000*s.airData.groundSpeed*dt/2.1e6:0)-(q.brakeTemp-20)*dt/1500);
  if(Math.abs(n.cross)>QF32_RUNWAY.width/2||n.along>QF32_RUNWAY.length&&s.airData.groundSpeed>1){fail(s,Math.abs(n.cross)>QF32_RUNWAY.width/2?'滑出跑道':'冲出跑道');return;}
  if(q.stage==='rollout'&&s.airData.groundSpeed<.6){q.parkBrake=true;q.stopRemaining=QF32_RUNWAY.length-n.along;queueQf32(s,'stopped');transition(s,'ground-assess',hooks);}
  if(q.stage==='ground-inspection'&&s.time-q.stageAt>12){q.groundInspected=true;transition(s,'ground-exit',hooks);}
  if(q.stage==='exit-preparation'&&s.time-q.stageAt>12){q.rightExitReady=true;q.message='右侧下机路线已确认';queueQf32(s,'safe-exit');transition(s,'disembark-ready',hooks);}
  if(q.stage==='disembarking'&&s.time-q.stageAt>18&&!s.radio.active&&!s.radio.pending.length)finish(s);
 }else{
  s.phase=q.stage==='approach'?(n.height*FT<50?'flare':'final'):q.stage==='return'?'enroute':'qf32-hold';if(!s.autoPilot)q.manualSeconds+=dt;
  if(s.speed*KT<(q.triggered?qf32Performance(s).stallKt:145)+5||Math.abs(s.roll)>35*RAD)q.exposure+=dt;
  if(q.stage==='control-check'){
   if((!s.autoPilot||q.checkCrew)&&Math.abs(s.roll)<15*RAD&&s.speed*KT>195&&s.speed*KT<250)q.checkSeconds+=dt;if(s.roll< -3*RAD)q.checkLeft=true;if(s.roll>3*RAD)q.checkRight=true;if(q.checkCrew)completeQf32Check(s,hooks);
  }
  if(q.stage==='approach'&&s.gearPosition>.98&&!q.gearReported){q.gearReported=true;queueQf32(s,'gear-down');}
  if(q.stage==='approach'&&n.height*FT<1000){q.landingPrepared=s.gearPosition>.98&&s.flapPosition>=Math.min(3,q.damage.flapMax)-.05&&Math.abs(s.speed*KT-s.vapp)<12;s.warning=q.landingPrepared?'':'进近准备不足，可中止进近重新安排';}
 }
 s.previousRA=terrainRadioAltitude(s)*FT;s.maxAltitude=Math.max(s.maxAltitude,s.y);s.recordedInput={...input};updateRadio(s);
}
export function qf32Disembark(s){const q=s.qf32;if(!q||q.stage!=='disembark-ready'||!q.rightExitReady||!q.parkBrake||s.airData.groundSpeed>.6)return false;queueQf32(s,'disembark');queueQf32(s,'complete');q.stage='disembarking';q.stageAt=s.time;event(s,'qf32-disembarking');return true;}
export function qf32Instruction(s){const q=s.qf32;return s.stallWarning?.active?'STALL · 失速警告 · 前推侧杆降低迎角':q.message||({normal:'正常爬升 · 按许可飞行',stabilize:'保持操纵，先核对故障',engine:'核对发动机编号，再执行操作',assess:'逐项评估剩余能力',check:'准备检查操纵响应','control-check':'安全高度小幅左右转弯，保持 195–250 kt',plan:'按实际重量和构型准备着陆',return:'按航迹返场，逐步减速准备构型',approach:'保持目标空速，核对实际构型与接地点',rollout:'收推力、反推、人工制动，保持中心线','ground-assess':'先确认外部危险，再安排下机','ground-inspection':'消防正在检查，保持停稳','ground-exit':'核对发动机、泄漏与安全出口','exit-preparation':'消防覆盖泄漏燃油，准备右侧下机','disembark-ready':'右侧路线已确认，可以组织下机',disembarking:'听从客舱指挥，有序下机'}[q.stage]||'澳航32');}
