import {resolveAircraft} from '../../aircraft/catalog.js';
import {speedLimitedDescent} from '../../sim/flight-envelope.js';
import {hasImmediateFlightHazard} from '../../sim/alerts.js';
import {stepConfiguration} from '../../sim/configuration.js';
import{updateSichuanEnvironment,coldControlScale}from'./environment.js';
import{beginIncapacitation,advanceIncapacitation,wakingWindow}from'./incapacitation.js';
import{sweptCityContact}from'../../terrain/city-obstacles.js';
import{clamp,FT,KT,RAD,G,wrap}from'../../sim/constants.js';
import{aircraftDefinition}from'../../aircraft/registry.js';
import{SHUANGLIU as A}from'../../airports/registry.js';
import{refreshAirData,setMotion,trimAlpha}from'../../sim/aerodynamics.js';
import{createEngines,stepEngines,availableThrust}from'../../sim/engines.js';
import{updateStick,stepAttitude}from'../../sim/controls.js';
import{stepDynamics}from'../../sim/dynamics.js';
import{sweptContact,terrainRadioAltitude}from'../../terrain/heightfield.js';
import{updateRadio}from'../../comms/radio.js';
import{queueSichuan}from'./media.js';
import{newDamageSeed}from'../qf32/damage.js';
import{incidentPoint,escapeRoute,terrainFloor,finalY,msl,SICHUAN_REVISION,SICHUAN_START_ALTITUDE,SICHUAN_ARRIVAL_ENTRY,clearOfSichuanMountains}from'./geometry.js';
import{beginMask,updateOxygen,oxygenEffective,pauseMask}from'./oxygen.js';
const event=(s,type)=>s.mission.events.push({type:'sichuan-'+type,time:s.time});
const save=(s,label,hooks={})=>{s.checkpointLabel='川航8633 · '+label;if(hooks.checkpoint)hooks.checkpoint(s,s.checkpointLabel);else{const{checkpoint,...v}=s;s.checkpoint=structuredClone(v);}};
function stage(s,value,hooks){s.sichuan.stage=value;s.sichuan.stageAt=s.time;event(s,value);save(s,value,hooks);}
export function initializeSichuan(s,{mode='guided',damageMode='historical',seed=newDamageSeed(),finalApproach=false}={}){
 s.aircraft=resolveAircraft({model:'a319',livery:'sichuan-b6419-2018',liveryVersion:1,assetVersion:2});
 const random=damageMode==='random',n=((Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
 s.sichuan={id:'history-sichuan8633',revision:SICHUAN_REVISION,mode,damageMode,seed:random?seed:0,stage:'cruise',stageAt:0,crackAt:6,burstAt:random?12+n*3:13,cracked:false,broken:false,maskFitted:false,maskEffective:false,maskAt:null,maskTask:null,cabinTemperature:22,coldStress:0,maxColdStress:0,copilotState:'available',oxygenSeconds:5400,oxygenFault:false,cabinAltitude:1900,hypoxia:0,maxHypoxia:0,highExposure:0,passengerOxygen:1320,passengerRisk:0,crewFly:false,crewThrust:false,secondJoined:false,transponder:false,mayday:false,contact:false,checks:false,routeIndex:0,terrainFloor:7200,floorAt:null,groundReady:false,medical:false,parkBrake:false,goArounds:0,radioNoise:random?.6+n*.3:.7};
 Object.assign(s,{mode:'enroute',scenario:'sichuan',x:incidentPoint.x,z:incidentPoint.z,y:SICHUAN_START_ALTITUDE-A.elevationM+2.8,yaw:wrap((270-A.runway.heading)*RAD),pitch:0,roll:0,speed:280/KT,verticalSpeed:0,weight:64.5,airborne:true,landed:false,gear:false,gearPosition:0,flaps:0,flapPosition:0,autoPilot:true,autoThrust:false,autoThrustActive:false,throttle:.6,flightDirector:mode==='guided',reverse:false,spoilersArmed:false,spoilersDeployed:false,autoBrake:'OFF',ground:null,airline:null,arrival:null,route:null,phase:'cruise',gates:[],spokenHeights:[],aerodynamics:null});
 s.weather.visibility=120000;
 Object.assign(s.radio,{pilotVoice:'h',copilotVoice:'g',towerVoice:'e',towerVoices:{shuangliu:'e'},pending:[],history:[],active:null,fired:{},readyAt:.2});Object.assign(s.mission,{kind:'sichuan',practice:finalApproach,events:[],triggered:false});s.engines=createEngines(.6,s);setMotion(s);s.pitch=trimAlpha(s);refreshAirData(s);s.throttle=clamp(s.airData.drag/availableThrust(s),.1,.95);for(const e of s.engines)e.spool=s.throttle;stepEngines(s,280/KT,0);queueSichuan(s,'opening-tower');queueSichuan(s,'opening-pilot');
 if(random){s.weather.wind.speedKt=5+n*8;s.weather.wind.directionDeg=250+n*35;}
 if(finalApproach){breakWindshield(s);const q=s.sichuan;Object.assign(q,{stage:'approach',routeIndex:escapeRoute.length,clearCalled:true,maskFitted:true,maskEffective:true,brokenAt:-600,cracked:true,injuryCalled:true,copilotState:'injured',secondJoined:true,transponder:true,mayday:true,contact:true,checks:true,cabinAltitude:1800});Object.assign(s,{x:0,z:18000,y:finalY(18000),yaw:0,pitch:0,roll:0,verticalSpeed:-4.5,speed:165/KT,gear:true,gearPosition:1,flaps:3,flapPosition:3,spoilersArmed:true,autoPilot:false});setMotion(s);s.pitch=trimAlpha(s)+s.airData.gamma;s.throttle=clamp((s.airData.drag+s.weight*1000*G*Math.sin(s.airData.gamma))/availableThrust(s),0,1);for(const e of s.engines)e.spool=s.throttle;stepEngines(s,s.speed,0);s.radio.active=null;s.radio.pending=[];s.radio.fired={};queueSichuan(s,'plan');queueSichuan(s,'handover');}
}
export function breakWindshield(s){const q=s.sichuan;if(q.broken)return false;q.broken=q.cracked=true;q.brokenAt=s.time;q.copilotState='injured';q.crewFly=q.crewThrust=false;q.stage='descent';q.stageAt=s.time;s.mission.triggered=true;s.autoPilot=s.autoThrust=s.autoThrustActive=false;s.phase='emergency-descent';Object.assign(s.systems,{apAvailable:false,autoThrustAvailable:false,autoBrakeUnavailable:true,reverseUnavailable:true,spoilerEffectiveness:.55});s.autoBrake='OFF';s.reverse=false;s.radio.pending=[];s.radio.active=null;s.radio.readyAt=s.time;queueSichuan(s,'burst');queueSichuan(s,'loss-control');event(s,'windshield');return true;}
export function sichuanMask(s){if(!beginMask(s))return false;queueSichuan(s,'mask');event(s,'mask');return true;}
// Injured first officer stays unavailable; relief captain supports navigation only.
export function sichuanCrew(){return false;}
export function sichuanCommunicate(s){const q=s.sichuan;if(!q||!q.broken||s.result)return false;q.transponder=true;q.mayday=true;q.contact=oxygenEffective(s)&&msl(s)<6200;queueSichuan(s,'mayday',{repeat:true});if(q.contact||q.secondJoined)queueSichuan(s,q.contact?'contact':'7700',{repeat:true});event(s,'communication');return true;}
export function sichuanChecks(s){const q=s.sichuan;if(!q?.broken||!q.secondJoined||s.result)return false;q.checks=true;queueSichuan(s,'overweight');queueSichuan(s,'brakes');event(s,'checks');return true;}
export function sichuanGoAround(s){const q=s.sichuan;if(!q?.broken||!['approach','return'].includes(q.stage)||s.result||!s.airborne)return false;q.goArounds++;q.routeIndex=3;q.stage='return';s.phase='return';s.throttle=1;queueSichuan(s,'goaround',{repeat:true});event(s,'goaround');return true;}
export function sichuanMedical(s){const q=s.sichuan;if(!q||!s.landed||s.airData.groundSpeed>.6||s.result)return false;q.medical=true;q.parkBrake=true;s.throttle=0;queueSichuan(s,'stop');queueSichuan(s,'medical');queueSichuan(s,'cabin');q.aidAt=s.time;event(s,'medical');save(s,'地面救护');return true;}
export function sichuanDisembark(s){const q=s.sichuan;if(!q?.groundReady||s.result||s.airData.groundSpeed>.6)return false;q.disembarkAt=s.time;queueSichuan(s,'complete');q.stage='disembarking';return true;}
export function skipSichuanGround(s){
 const q=s.sichuan;if(!q?.medical||!s.landed||s.airData.groundSpeed>=.6||s.result||!['ground','disembarking'].includes(q.stage))return false;
 q.groundReady=true;event(s,'ground-presentation-skipped');finish(s);return true;
}
function fail(s,title,reason,impact){s.result={success:false,physicalSuccess:false,levelCleared:false,title,detail:reason==='cold'?'持续寒冷暴露导致失去执飞能力。及时沿安全航路下降可减轻影响。':reason==='hypoxia'?'持续缺氧导致失去意识，无法继续执飞。':'按实际飞行与接触状态判定。阶段重试可保留本次状态继续练习。',score:0,reason};if(impact)s.impact=impact;event(s,'failure');}
function finish(s){const q=s.sichuan,td=s.touchdown,scores={response:Math.round(clamp(25-q.maxHypoxia*20-q.maxColdStress*5,0,25)),terrain:Math.round(clamp(30-(q.lowTerrainSeconds||0)*.5,0,30)),crew:(q.transponder?5:0)+(q.mayday?5:0)+(q.checks?5:0),landing:Math.round(clamp(20-td.descent-Math.abs(td.offset)*.2-Math.max(0,td.along-650)*.005,0,20)),ground:q.medical&&q.groundReady?10:0};s.result={success:true,physicalSuccess:true,levelCleared:!s.mission.practice,title:'川航8633 · 安全备降与下客完成',detail:'完成失压处置、山区脱离、手动备降和地面救护。性能与生理影响为游戏估算。',score:Object.values(scores).reduce((a,b)=>a+b,0),scores,historicalRevision:SICHUAN_REVISION,damageMode:q.damageMode,damageSeed:q.seed};q.stage='complete';event(s,'complete');}
function guide(s){
 const q=s.sichuan,a=s.airData,point=escapeRoute[Math.min(q.routeIndex,escapeRoute.length-1)];
 if(q.broken&&q.stage!=='approach'&&!s.landed&&Math.hypot(s.x-point.x,s.z-point.z)<2000){q.routeIndex++;if(q.routeIndex>=escapeRoute.length){q.stage='approach';q.crewFly=q.crewThrust=false;queueSichuan(s,'handover');queueSichuan(s,'clearance');save(s,'手动末进近');}else save(s,'返场航路');}
 let alt=q.broken?Math.max(Math.min(point.altitude,msl(s)-800),terrainFloor(s)):SICHUAN_START_ALTITUDE,heading=q.broken?Math.atan2(point.x-s.x,-(point.z-s.z)):wrap((270-A.runway.heading)*RAD),speed=q.broken?250:280;
 if(q.routeIndex>=2)speed=210;if(q.routeIndex>=3)speed=185;if(q.goArounds&&s.flapPosition>0)speed=Math.min(speed,aircraftDefinition(s).flaps.limitsKt[Math.ceil(s.flapPosition)]-10);
 if(q.stage==='approach'){alt=A.elevationM+finalY(s.z)-2.8;heading=Math.atan2(-s.x,Math.max(1000,Math.min(5000,s.z)));speed=151;}
 if(q.broken)heading-=Math.asin(clamp((a.wind.x*Math.cos(heading)+a.wind.z*Math.sin(heading))/Math.max(30,a.horizontal),-.3,.3));
 const targetY=alt-A.elevationM+2.8,vs=speedLimitedDescent(s,q.stage==='approach'?clamp(-a.groundSpeed*Math.tan(3*RAD)+(targetY-s.y)*.12,-8,4):clamp((targetY-s.y)*.1,q.broken?-45:-3,4));
 s.guidance={pitch:clamp(trimAlpha(s)+Math.atan2(vs-a.wind.y,Math.max(30,a.horizontal))+(vs-s.verticalSpeed)*.008,-.22,.22),roll:clamp(wrap(heading-s.yaw)*1.3,-.4,.4),verticalSpeed:vs,limited:false};s.selectedAltitude=alt*FT;s.selectedHeading=(A.runway.heading+heading/RAD+360)%360;s.selectedSpeed=speed;s.vapp=151;
 if(q.crewThrust&&!s.landed){const targetTas=speed/KT/Math.sqrt(a.density/1.225),f=a.drag+s.weight*1000*G*Math.sin(a.gamma)+s.weight*1000*clamp((targetTas-a.tas)*.15,-1,1);s.throttle=clamp(f/Math.max(1,availableThrust(s)),0,.94);}
}
export function advanceSichuan(s,input,dt,hooks={}){
 const q=s.sichuan,d=aircraftDefinition(s);
 if(q.incapacitation){const status=advanceIncapacitation(s,dt);if(status==='failure')fail(s,'失去执飞能力',q.incapacitation.reason);return;}
 refreshAirData(s);
 if(!q.cracked&&s.time+1e-8>=q.crackAt){q.cracked=true;q.stage='cracked';queueSichuan(s,'crack');queueSichuan(s,'control');save(s,'风挡裂纹',hooks);event(s,'crack');}
 if(!q.broken&&s.time+1e-8>=q.burstAt){breakWindshield(s);save(s,'风挡脱落',hooks);}
 q.copilotState=q.broken?'injured':'available';q.crewFly=q.crewThrust=false;
 q.controlling=!q.maskTask?.held&&Math.max(Math.abs(input.pitch||0),Math.abs(input.steer||0),Math.abs(input.stick?.pitch||0),Math.abs(input.stick?.roll||0))>.02;
 const coldFailure=updateSichuanEnvironment(s,dt),oxygenFailure=updateOxygen(s,dt);if(q.justMasked){q.justMasked=false;queueSichuan(s,'oxygen');}
 if(q.hypoxia>.25&&!q.hypoxiaWarned){q.hypoxiaWarned=true;queueSichuan(s,'hypoxia');}
 if(!s.landed&&!wakingWindow(s)&&(coldFailure||oxygenFailure==='hypoxia')){beginIncapacitation(s,coldFailure||oxygenFailure);return;}
 if(oxygenFailure&&oxygenFailure!=='hypoxia'){fail(s,'客舱供氧不足，任务失败',oxygenFailure);updateRadio(s);return;}
 if(input.throttle){q.crewThrust=false;s.throttle=clamp(s.throttle+input.throttle*dt*.22,0,1);}
 if(q.broken){const age=s.time-q.brokenAt;if(age>=4&&!q.injuryCalled){q.injuryCalled=true;queueSichuan(s,'injury');}if(age>=24&&!q.secondJoined){q.secondJoined=true;queueSichuan(s,'second');queueSichuan(s,'terrain');}if(q.coldStress>.25&&!q.coldCalled&&q.secondJoined){q.coldCalled=true;queueSichuan(s,'cold');}}
 const manual=Math.abs(input.pitch||0)+Math.abs(input.steer||0)+Math.abs(input.stick?.pitch||0)+Math.abs(input.stick?.roll||0)>.01;if(manual){s.autoPilot=false;q.crewFly=false;}
 s.brake=q.parkBrake||!!input.brake;s.weight=Math.max(60,s.weight-dt*.0008);s.autoBrake=q.broken?'OFF':s.autoBrake;if(q.broken)s.reverse=false;
 guide(s);
 let control=q.crewFly?{stick:{pitch:clamp((s.guidance.pitch-s.pitch)*5-s.pitchRate*2,-.8,.8),roll:clamp((s.guidance.roll-s.roll)*2.5-s.rollRate,-.8,.8)}}:input;
 if(q.maskTask&&!q.crewFly){control=q.stabilizing?{...input,stick:{pitch:clamp((trimAlpha(s)-s.pitch)*4-s.pitchRate*2,-1,1),roll:clamp(-s.roll*2-s.rollRate*2,-1,1)}}:q.maskTask.held?{throttle:input.throttle}:input;}
 updateStick(s,control,dt*(q.crewFly?1:coldControlScale(s)));
 stepConfiguration(s,dt);
 stepEngines(s,s.selectedSpeed/KT,dt);const previous={x:s.x,y:s.y,z:s.z,yaw:s.yaw,pitch:s.pitch,roll:s.roll};stepAttitude(s,dt,q.broken?{...d,controls:{...d.controls,rollMax:Math.PI,pitchMin:-1.35,pitchMax:1.35,bankReturnThreshold:Infinity,bankReturnRate:0}}:d);stepDynamics(s,dt);if(s.result)return;
 const contact=s.runwayContact?.touchdown,touchdown=!!contact&&s.z<=0&&s.z>=-A.runway.length&&Math.abs(s.x)<A.runway.width/2,impact=s.airborne?(sweptCityContact(previous,s)||sweptContact(previous,s)):null;
 if(impact&&!touchdown){fail(s,impact.type==='building'?'撞击建筑':'撞击地形',impact.type==='building'?'building':'terrain',impact);updateRadio(s);return;}
 if(touchdown){s.touchdown={time:s.time,descent:contact.descent,part:contact.part,position:contact.position,normal:contact.surface.normal,impulse:contact.impulse,offset:Math.abs(s.x),along:-s.z,z:s.z,speed:s.speed,pitch:s.pitch,roll:s.roll,gearPosition:s.gearPosition};if(s.gearPosition<.98||contact.descent>6.5||Math.abs(s.roll)>12*RAD||Math.abs(wrap(s.yaw))>18*RAD){fail(s,'接地构型或姿态超限','landing',{...s.touchdown,type:'runway'});return;}s.airborne=s.autoPilot=false;s.landed=true;q.crewFly=q.crewThrust=false;q.stage='rollout';s.phase='rollout';queueSichuan(s,'touchdown');save(s,'接地滑跑',hooks);}
 if(s.landed){if(Math.abs(s.x)>A.runway.width/2||s.z< -A.runway.length&&s.airData.groundSpeed>1){fail(s,'滑出跑道','runway',{type:'runway',x:s.x,y:s.y,z:s.z});return;}if(q.stage==='rollout'&&s.airData.groundSpeed<.6){q.stoppedSeconds=(q.stoppedSeconds||0)+dt;if(q.stoppedSeconds>=1){q.stage='ground';q.parkBrake=true;q.stopRemaining=A.runway.length+s.z;pauseMask(s);q.maskTask=null;sichuanMedical(s);save(s,'停稳 · 机组自动善后',hooks);}}else if(q.stage==='rollout')q.stoppedSeconds=0;if(q.medical&&s.time-q.aidAt>12&&!q.groundReady&&!s.radio.active&&!s.radio.pending.length){q.groundReady=true;queueSichuan(s,'exits');sichuanDisembark(s);}if(q.stage==='disembarking'&&s.time-q.disembarkAt>5&&!s.radio.active&&!s.radio.pending.length)finish(s);}
 if(q.broken&&!s.landed){if(q.routeIndex<2&&terrainRadioAltitude(s)<80)q.lowTerrainSeconds=(q.lowTerrainSeconds||0)+dt;if(q.routeIndex>=2&&!q.clearCalled){q.clearCalled=true;q.stage='return';queueSichuan(s,'clear');queueSichuan(s,'plan');save(s,'脱离主要高地',hooks);}if(q.transponder&&!q.contact&&msl(s)<6200){q.contact=true;queueSichuan(s,'contact');}}
 updateRadio(s);
}
export function sichuanInstruction(s){const q=s.sichuan;if(!q.broken)return q.cracked?'右风挡裂纹：保持飞机，系好肩带，评估供氧与返航':'正常巡航，注意机组与空管通话';if(!oxygenEffective(s)&&q.cabinAltitude>3000)return'保持飞机，沿低山或鞍部寻找下降通道；也可尝试佩戴面罩';if(s.landed)return q.stage==='rollout'?'保持跑道内，减速至完全停稳':'飞机已停稳 · 机组自动联络救援并组织下客';return q.stage==='approach'?'手动进近02R，保持速度、构型与下降率':'按安全航路向东脱离高地，地形允许后继续下降';}

export function canSichuanAccelerate(s){const q=s.sichuan;return !q||!q.incapacitation&&!q.maskTask&&q.stage==='return'&&q.routeIndex>=2&&(oxygenEffective(s)||q.cabinAltitude<3000)&&q.hypoxia<.05&&(q.coldStress??0)<.65;}
export const sichuanReturnActive=s=>!!(s.sichuan?.broken&&s.airborne&&!s.landed&&!s.result&&['descent','return'].includes(s.sichuan.stage));
export function sichuanSkipConditions(s){
 const q=s.sichuan,altitude=msl(s),clearance=terrainRadioAltitude(s),oxygen=oxygenEffective(s);
 // Four visible requirements; phase availability is shared with the panel.
 // Stable damage does not block the skip or disappear during it. Continuing
 // flight hazards, including damage still increasing, cannot be acknowledged away.
 return[
  {id:'terrain',label:'已脱离山区且离地安全',met:!!q?.broken&&clearOfSichuanMountains(s)&&clearance>=200,value:`离地 ${Math.round(clearance)} m / 至少200 m`},
  {id:'altitude',label:'高度满足要求',met:oxygen?altitude<=5000:altitude<3000,value:oxygen?`海拔 ${Math.round(altitude)} m / ≤5000 m · 面罩供氧中`:`海拔 ${Math.round(altitude)} m / <3000 m · 未恢复供氧`},
  {id:'alarms',label:'没有即时危险告警',met:!hasImmediateFlightHazard(s)},
  {id:'control',label:'可以持续操纵',met:!!q&&!q.incapacitation&&!q.maskTask&&q.hypoxia<.4&&(q.coldStress??0)<.75},
 ];
}
export const canSichuanSkip=s=>sichuanReturnActive(s)&&sichuanSkipConditions(s).every(c=>c.met);
export function requestSichuanSkip(s){const q=s.sichuan;if(!canSichuanSkip(s)||q.skipAt!=null)return false;q.skipAt=s.time;event(s,'skip-requested');return true;}
// Explicit, labelled skip. App commits only after an opaque DOM frame is shown.
// Normal guidance and force integration never call this placement function.
export function commitSichuanSkip(s){
 const q=s.sichuan;if(q?.skipAt==null||s.time-q.skipAt<.5)return false;
 if(!canSichuanSkip(s)){q.skipAt=null;q.skipFadeOutAt=s.time;event(s,'return-skip-cancelled');return false;}
 const v=s.airData.ias;Object.assign(s,{...SICHUAN_ARRIVAL_ENTRY,roll:0,pitch:0,autoPilot:false});
 q.stage='approach';q.routeIndex=escapeRoute.length;q.crewFly=q.crewThrust=false;q.skipAt=null;q.skipFadeOutAt=s.time;q.skipCount=(q.skipCount||0)+1;
 setMotion(s,{speed:v,verticalSpeed:SICHUAN_ARRIVAL_ENTRY.verticalSpeed,yaw:SICHUAN_ARRIVAL_ENTRY.yaw});s.pitch=trimAlpha(s)+s.airData.gamma;
 q.floorAt=null;updateSichuanEnvironment(s,0);queueSichuan(s,'plan');queueSichuan(s,'handover',{repeat:true});event(s,'explicit-return-skip');save(s,'返场航路已略过 · 手动截获02R');return true;
}
