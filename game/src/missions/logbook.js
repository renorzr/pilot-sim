import {getLevel,starsFor} from './catalog.js';
import {missionOffersAircraft} from './aircraft-selection.js';

const key='pilot-sim.recent.v1';

// Recent entries identify actual starts. They are never resumable checkpoints.
export function readLogbook(storage){
 try{
  const data=JSON.parse(storage.getItem(key));
  const entries=Array.isArray(data)?data.filter(row=>{
   const level=getLevel(row?.id);
   return level&&row.revision===level.revision&&missionOffersAircraft(level,row.model)
    &&Number.isSafeInteger(row.at)&&row.at>0&&row.at<=8640000000000000;
  }).slice(0,20):[];
  return {entries,available:true};
 }catch{return {entries:[],available:false};}
}
export function logStart(storage,logbook,flight){
 const level=getLevel(flight.levelId);
 const entries=[{id:level.id,revision:level.revision,model:flight.aircraft.model,at:Date.now(),
  practice:!!flight.mission.practice},...logbook.entries].slice(0,20);
 try{storage.setItem(key,JSON.stringify(entries));return {entries,available:true};}
 catch{return {entries,available:false};}
}

export function bestFlights(progress,history){
 const rows=[];
 for(const [id,record] of Object.entries(progress.levels)){
  rows.push({id,model:getLevel(id).aircraftModel,...record});
 }
 for(const [key,record] of Object.entries(progress.aircraftRecords||{})){
  const [id,model]=key.split(':');
  rows.push({id,model,...record});
 }
 for(const [key,record] of Object.entries(history.records)){
  const id=key.split(':')[0],level=getLevel(id);
  if(level?.revision!==record.revision)continue;
  rows.push({id,model:level.aircraftModel,...record,river:key.includes(':river:'),stars:starsFor(record.bestScore)});
 }
 return rows;
}
