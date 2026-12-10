import {AF447_PRESETS,AF447_REVISION,AF447_CHALLENGE_SNAPSHOT,AF447_CHALLENGE_OFFSET} from './profile.js';
import {assessAf447} from './assessment.js';
import {createAirDataSensors,updateAirDataSensors} from '../../sim/air-data-sensors.js';
import {failAutoThrust,transferManualThrust} from '../../sim/systems.js';
import {setMotion,refreshAirData,trimAlpha} from '../../sim/aerodynamics.js';
import {createEngines,stepEngines,availableThrust} from '../../sim/engines.js';
import {updateStick,stepAttitude} from '../../sim/controls.js';
import {stepDynamics} from '../../sim/dynamics.js';
import {stepConfiguration} from '../../sim/configuration.js';
import {sweptContact} from '../../terrain/heightfield.js';
import {createWeather} from '../../sim/weather.js';
import {KT,FT,RAD,clamp} from '../../sim/constants.js';
export function initializeAf447(s,{mode='guided'}={}){
 mode=mode==='challenge'?'challenge':'guided';const p=AF447_PRESETS[mode];
 Object.assign(s,{mode:'enroute',scenario:'af447',x:0,z:0,y:p.altitudeFt/FT,pitch:0,roll:p.rollDeg*RAD,yaw:0,pitchRate:0,rollRate:0,speed:p.iasKt/KT,verticalSpeed:p.verticalSpeed,weight:205,airborne:true,landed:false,gear:false,gearPosition:0,flaps:0,flapPosition:0,autoPilot:false,autoThrust:false,autoThrustActive:false,flightDirector:false,apprArmed:false,locCaptured:false,gsCaptured:false,throttle:.7,reverse:false,autoBrake:'OFF',spoilersArmed:false,spoilersDeployed:false,ground:null,airline:null,arrival:null,route:null,phase:'unreliable',gates:[],spokenHeights:[],aerodynamics:null});
 Object.assign(s,{speedMode:'selected',selectedSpeed:p.iasKt,selectedHeading:270,selectedAltitude:p.altitudeFt});
 s.weather=createWeather({wind:{speedKt:12,directionDeg:270},referenceHeading:270,visibility:18000,cloudBase:9000,overcast:.9,ambientTurbulence:.12,gust:{amplitude:.4,period:11,seed:447}});
 setMotion(s);s.pitch=p.pitchDeg===null?trimAlpha(s):p.pitchDeg*RAD;refreshAirData(s);
 s.throttle=mode==='guided'?clamp(s.airData.drag/availableThrust(s),.1,.95):.78;
 s.engines=createEngines(s.throttle,s);stepEngines(s,s.speed,0);
 if(mode==='challenge'){Object.assign(s,structuredClone(AF447_CHALLENGE_SNAPSHOT));s.weather.timeOffset=AF447_CHALLENGE_OFFSET;refreshAirData(s);stepEngines(s,0,0);}
 s.af447={id:'history-af447',revision:AF447_REVISION,mode,stage:'unreliable',triggered:true,startAltitude:s.y,minimumAltitude:s.y,stableSeconds:0,stallSeen:false,recoverySeen:false,wasStalled:false,stallEntries:0,stallSeconds:0,maxAlpha:s.airData.alpha,conditions:{}};
 s.airDataSensors=createAirDataSensors(p.sensorAge);updateAirDataSensors(s);
 s.autoThrust=true;failAutoThrust(s);
 Object.assign(s.systems,{apAvailable:false,fdAvailable:false,flightControlLaw:'alternate',alphaProtectionAvailable:false,ils:{localizer:false,glideSlope:false}});
 Object.assign(s.mission,{kind:'af447',triggered:true,practice:false,events:[{type:'af447-ap-disconnect',time:0},{type:'af447-alternate-law',time:0}]});
 Object.assign(s.radio,{pilotVoice:'h',copilotVoice:'g',active:null,pending:[],history:[],fired:{},readyAt:0});
 s.checkpointLabel='法航447 · '+(mode==='guided'?'异常初发':'恶化失速');
 assessAf447(s,0);
 if(mode==='challenge'&&(!s.airData.stalled||Math.abs(s.airData.ias*KT-p.iasKt)>1e-8||Math.abs(s.airData.alpha-(s.pitch-s.airData.gamma))>1e-10))throw Error('AF447 challenge snapshot is inconsistent');
}
export function advanceAf447(s,input,dt){
 const q=s.af447;refreshAirData(s);
 if(input.throttle){s.throttle=clamp(s.throttle+input.throttle*dt*.22,0,1);transferManualThrust(s,s.throttle,true);}
 s.autoPilot=s.autoThrust=s.autoThrustActive=s.flightDirector=false;
 updateStick(s,input,dt);stepConfiguration(s,dt);stepEngines(s,0,dt);
 s.thrustMode=s.systems.thrustLocked?'THR LK':'MAN THR';
 const previous={x:s.x,y:s.y,z:s.z,yaw:s.yaw,pitch:s.pitch,roll:s.roll};
 stepAttitude(s,dt);stepDynamics(s,dt);refreshAirData(s);updateAirDataSensors(s,dt);
 const impact=sweptContact(previous,s);
 if(impact){s.impact={...impact,time:s.time};Object.assign(s,{x:impact.x,y:impact.y,z:impact.z});q.stage=s.phase='failed';s.result={success:false,physicalSuccess:false,levelCleared:false,score:0,reason:'water',title:'法航447 · 撞击海面',detail:'飞机接触海面。重试当前模式，从完整起点重新评估姿态、空速与高度。'};s.mission.events.push({type:'af447-impact',time:s.time});return;}
}
export function af447Instruction(s){
 if(s.result)return s.result.title;
 return s.stallWarning?.active?'STALL · 失速警告':s.flightEnvelope?.conditions[0]?.label||'MANUAL · ALTN LAW · SPD UNRELIABLE';
}
