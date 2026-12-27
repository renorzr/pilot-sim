import {FT,KT,RAD} from '../sim/constants.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {runwayHeading} from '../airports/registry.js';
import {resetIls} from '../sim/ils.js';
import {aircraftSelectionAvailable} from './aircraft-selection.js';
// Explicit side-intercept presets, not completed final-approach snapshots.
const profiles={
 'night-landing':{x:-900,z:13500,altitude:1700,speed:195,heading:12},
 'crosswind':{x:-900,z:13500,altitude:1700,speed:195,heading:12},
 'short-landing':{x:-650,z:10500,altitude:1500,speed:195,heading:12},
 'ils-approach':{x:-1400,z:22000,altitude:3000,speed:210,heading:12},
 'athr-failure':{x:-900,z:14500,altitude:1500,speed:200,heading:12},
 'flap-jam':{x:-900,z:15000,altitude:1500,speed:200,heading:12},
 'dual-glide':{x:-650,z:15700,altitude:3870,speed:185,heading:10},
};
export const ilsStarts={
 standard:{label:'标准切入',...profiles['ils-approach']},
 high:{label:'偏高偏快',x:-1700,z:27300,altitude:4550,speed:255,heading:10},
 late:{label:'较晚切入',x:-1850,z:8500,altitude:2100,speed:230,heading:29},
};
export function initializeArrival(s,level,variant){
 if(level.mode!=='landing')return;
 // This exercise starts on the existing short final. No previous gate
 // counts as flown and the return requires a fresh configuration/checklist.
 if(level.kind==='low-visibility'){
  s.arrival={established:true,altitude:s.previousRA,speed:s.vapp,x:s.x,z:s.z};
  s.gates=[];s.checkpointLabel='雨雾末进近 · 准备决断';
  return;
 }
 if(level.finalDistance){
  // The short-final preset already has actual gear, high lift, MED, armed
  // spoilers, a confirmed checklist and captured beams. Keep these together.
  const z=level.finalDistance,gradient=Math.tan(3*RAD),height=15.24+z*gradient;
  s.arrival={x:0,z,altitude:height*FT,speed:s.vapp,heading:0,requiresPreparation:false};
  s.z=z;s.y=aircraftDefinition(s).airframe.referenceHeight+height;
  s.verticalSpeed=-(s.speed-s.headwind/KT)*gradient;
  s.previousRA=height*FT;s.gates=[];s.checkpointLabel='稳定末进近';
  return;
 }
 const start=level.id==='ils-approach'?(Object.hasOwn(ilsStarts,variant)?variant:'standard'):null;
 const base=(start&&ilsStarts[start])||level.arrivalProfile||profiles[level.id]||(level.airportId?{x:-1500,z:22000,altitude:3000,speed:210,heading:12}:{x:-900,z:12000,altitude:1500,speed:200,heading:12}),p=aircraftSelectionAvailable(level)?{...base,speed:aircraftDefinition(s).operations.arrivalSpeedKt}:base;
 s.arrival={...p,start,requiresPreparation:true};s.x=p.x;s.z=p.z;s.y=aircraftDefinition(s).airframe.referenceHeight+p.altitude/FT;s.yaw=p.heading*RAD;s.speed=p.speed/KT;s.verticalSpeed=0;
 s.gear=false;s.gearPosition=0;s.flaps=s.flapPosition=0;s.spoilersArmed=false;s.autoBrake='OFF';s.landingChecklistConfirmed=false;
 resetIls(s);s.autoPilot=false;s.selectedAltitude=p.altitude;s.selectedSpeed=p.speed;s.selectedHeading=(runwayHeading(s)+p.heading+360)%360;
 s.gates=[];s.previousRA=p.altitude;s.phase='intercept';s.checkpointLabel='侧方进近 · 未完成着陆准备';
}
export function preparedAtTouchdown(s){
 const t=s.touchdown;
 return !!t&&t.gearPosition>.98&&Math.abs((t.configurationPosition??t.flapPosition)-s.landingConfig)<.05&&(s.mission?.kind==='dual-glide'||t.checklistConfirmed);
}

// Each attempt keeps its own gate and capture evidence through a return.
export function archiveApproach(s,reason=s.goAroundReason){
 (s.approachAttempts??=[]).push({endedAt:s.time,reason,gates:structuredClone(s.gates),lastDeviation:s.ilsCapture?.reason||s.warning});
 resetIls(s);
}
