import {runwayOf} from '../airports/registry.js';
import {KT,RAD} from '../sim/constants.js';
import {windVector} from '../sim/weather.js';

const normal={
 id:'ils',seed:419,triggerZ:12000,duration:190,fadeIn:6,fadeOut:35,
 horizontalLimit:3,verticalLimit:.55,gust:{amplitude:1.05,period:13},
 fields:[{x:0,z:5700,radiusX:3600,radiusZ:5400,bottom:15,base:85,ceiling:420,top:640,
  speedKt:3,directionOffsetDeg:55,vertical:-.28}],
};
const crosswind={
 id:'crosswind',seed:730,triggerZ:10000,duration:125,fadeIn:5,fadeOut:26,
 horizontalLimit:12,verticalLimit:3.4,gust:{amplitude:4,period:16},
 fields:[{x:0,z:5900,radiusX:3300,radiusZ:3950,bottom:20,base:120,ceiling:370,top:560,
  speedKt:22,directionOffsetDeg:-135,vertical:-3.1}],
};

function airportSeed(airportId,runwayId){
 let seed=2166136261;
 for(const character of airportId+'/'+runwayId)seed=Math.imul(seed^character.charCodeAt(0),16777619);
 return seed>>>0;
}

export function installApproachWeather(s,profile,seed=profile.seed){
 const runway=runwayOf(s);
 s.weather.approach=structuredClone({
  ...profile,seed,runwayGround:runway.ground,installedAt:s.time,startedAt:null,
  fields:profile.fields.map(field=>({...field,wind:field.wind??windVector(field.speedKt,field.directionOffsetDeg,field.vertical)})),
 });
}

export function initializeApproachWeather(s,level){
 if(level?.kind==='crosswind')installApproachWeather(s,crosswind);
 if(level?.id==='ils-approach'||!level&&s.mode==='landing'&&s.scenario==='full')installApproachWeather(s,normal);
}

export function installAirlineApproachWeather(s){
 installApproachWeather(s,{...normal,id:'airline'},airportSeed(s.airportId,s.runwayId));
}

// Arm the pulse on entry into the arrival corridor, even if the frame handoff
// occurred much earlier. Sampling itself never changes the phase or the seed.
export function startApproachWeather(s){
 const field=s.weather.approach;
 if(field&&field.startedAt===null&&s.airborne&&s.z>0&&s.z<=field.triggerZ&&
   Math.abs(s.x)<5500&&s.y-field.runwayGround<1000)field.startedAt=s.time;
}
