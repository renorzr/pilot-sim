import {altitude,vector} from '../airports/procedures.js';
export {DEPARTURE_SOURCES} from '../airports/procedures.js';

export function initialDeparture(airport,destinationCourse){
 if(airport.vectorClearanceMSL){
  const heading=airport.runway.heading,clearanceMSL=airport.vectorClearanceMSL,delta=((destinationCourse-heading+540)%360)-180,count=Math.max(1,Math.ceil(Math.abs(delta)/40));
  return{id:`${airport.data.layoutId}-${airport.runway.id}-vector`,name:`${airport.runway.id} · 爬升后雷达引导`,simulated:true,clearanceMSL,speedLimit:230,source:{edition:'Simulator vectors after climb; terrain checked, not a published SID',layoutId:airport.data.layoutId},legs:[altitude(heading,0,clearanceMSL),vector(heading,0,7000),...Array.from({length:count},(_,i)=>vector((heading+delta*(i+1)/count+360)%360,0,i===count-1?16000:10000,{turn:delta<0?'left':'right'}))]};
 }
 const options=airport.departures?.[airport.runway.id];
 if(options){
  const match=options.find(({after,from,before})=>
   (after==null||destinationCourse>after)&&(from==null||destinationCourse>=from)&&(before==null||destinationCourse<before));
  if(!match)throw Error('No matching departure sector for '+airport.id);
  const {after,from,before,...procedure}=match;
  return {source:airport.departureSource,clearanceMSL:3000,speedLimit:250,...structuredClone(procedure)};
 }
 const altitudeMSL=airport.elevationM/0.3048+3000;
 return {id:`runway-${airport.runway.id}-vector`,name:`${airport.runway.id} · 跑道方向雷达引导`,simulated:true,
  clearanceMSL:altitudeMSL,speedLimit:250,source:{edition:'Simulator runway-heading clearance; not a published SID'},
  legs:[altitude(airport.runway.heading,0,altitudeMSL),vector(airport.runway.heading,0,9000),vector(destinationCourse,0,12000)]};
}
