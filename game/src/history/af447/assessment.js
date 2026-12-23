import {aerodynamicPosition,configurationPosition} from '../../sim/configuration.js';
import {aircraftDefinition} from '../../aircraft/registry.js';
import {criticalAlpha,liftMaximum,liftIntegrity} from '../../sim/aerodynamics.js';
import {flightLimits} from '../../sim/flight-envelope.js';
import {G,KT,FT,RAD,SEA_LEVEL_DENSITY} from '../../sim/constants.js';
import {AF447_STABLE_SECONDS} from './profile.js';
export function recoveryBounds(s){
 const d=aircraftDefinition(s),stall=Math.sqrt(2*s.weight*1000*G/(SEA_LEVEL_DENSITY*d.airframe.wingArea*liftMaximum(aerodynamicPosition(s),s.aerodynamics,d)*liftIntegrity(s)))*KT;
 return{minKt:stall*1.2,maxKt:flightLimits(s).maxKt-8,alphaMax:criticalAlpha(aerodynamicPosition(s),s.aerodynamics,d)*.75};
}
export function recoveryConditions(s){
 const b=recoveryBounds(s),a=s.airData,q=s.af447;
 return{event:q.triggered,manual:!s.systems.thrustLocked,speed:a.ias*KT>=b.minKt&&a.ias*KT<=b.maxKt,alpha:a.alpha>-.04&&a.alpha<b.alphaMax&&!a.stalled,attitude:Math.abs(s.roll)<=10*RAD&&s.pitch>=-5*RAD&&s.pitch<=10*RAD,vertical:Math.abs(s.verticalSpeed)*FT*60<=500,clearance:s.y>1000/FT,configuration:s.gearPosition<.01&&configurationPosition(s)<.01,evidence:q.mode!=='challenge'||q.stallSeen&&q.recoverySeen};
}
export function assessAf447(s,dt){
 const q=s.af447,a=s.airData;
 if(a.stalled){if(!q.wasStalled){q.stallEntries++;s.mission.events.push({type:'af447-stall',time:s.time});}q.stallSeen=true;q.stallSeconds+=dt;}
 if(q.wasStalled&&!a.stalled){q.recoverySeen=true;s.mission.events.push({type:'af447-recovered-lift',time:s.time});}
 q.wasStalled=a.stalled;q.maxAlpha=Math.max(q.maxAlpha,a.alpha);q.minimumAltitude=Math.min(q.minimumAltitude,s.y);
 q.conditions=recoveryConditions(s);
 q.stableSeconds=Object.values(q.conditions).every(Boolean)?q.stableSeconds+dt:0;
 q.stage=a.stalled?'stall':q.stableSeconds>0?'stabilizing':q.stallSeen?'recovery':'unreliable';
 s.phase=q.stage;
 if(q.stableSeconds+1e-7<AF447_STABLE_SECONDS)return;
 q.stage=s.phase='complete';
 s.result={success:true,physicalSuccess:true,levelCleared:!s.mission.practice,title:'法航447 · 已恢复可控飞行',detail:'持续20秒保持安全空速、迎角、姿态和低垂直速度。此结果是玩家改变结局的模拟。',score:Math.round(Math.max(0,100-Math.max(0,q.stallEntries-(q.mode==='challenge'?1:0))*12-Math.max(0,q.stallSeconds-40)*.15-(s.flightEnvelope?.damage.structure??0)*50)),altitudeLossM:Math.max(0,q.startAltitude-q.minimumAltitude),stableSeconds:q.stableSeconds};
 s.mission.events.push({type:'af447-complete',time:s.time});
}
