import {getLevel,starsFor} from './catalog.js';
import {missionOffersAircraft} from './aircraft-selection.js';
import {historicalRecordKey} from '../history/progress.js';
import {AIRPORTS,airportBaseId} from '../airports/registry.js';

const recentKey='pilot-sim.recent.v1',completedKey='pilot-sim.completed.v1';
const validTime=at=>Number.isSafeInteger(at)&&at>0&&at<=8640000000000000;
const positive=n=>Number.isFinite(n)&&n>0;
const validSession=id=>typeof id==='string'&&/^[0-9a-f]{32}$/.test(id);
const airports=new Map(AIRPORTS.map(a=>[a.id,a.iata]));
// Only airport-backed scenarios count. Ocean, river and field coordinates
// are not airports. Historical Hong Kong shares its code with today's HKG.
airports.set('training','training');
airports.set('hongkong-2010-v1','HKG');
airports.set('ural178-2019-v4','ZIA');
const code=id=>id?airports.get(airportBaseId(id)):undefined;
function location(level,actual=level.destination){
 if(level.origin)return {origin:code(level.origin),planned:code(level.destination),destination:code(actual)};
 return {airport:code(level.airportId??(level.stage==='history'?null:'training'))};
}

function contact(td){
 if(!td||!Number.isFinite(td.descent)||td.descent<0||!Number.isFinite(td.offset)||!positive(td.speed))return null;
 return {descent:td.descent,offset:Math.abs(td.offset),speed:td.speed};
}

function readRows(storage,key,parse){
 try{
  const data=JSON.parse(storage.getItem(key)??'[]');
  if(!Array.isArray(data))throw Error();
  return {rows:data.map(parse).filter(Boolean),available:true};
 }catch{return {rows:[],available:false};}
}
// Legacy rows predate training numbers. Keep their original identity absent.
function recordedTrainingNumber(row,level){
 return level.flight?.training&&row.number===level.flight.number?{number:row.number}:{};
}
function readCompleted(storage){
 const seen=new Set(),models=new Set();
 return readRows(storage,completedKey,row=>{
  const level=getLevel(row?.id);
  if(!level||typeof row.model!=='string'||row.practice||!validSession(row.session)||seen.has(row.session)||!validTime(row.at)||
   !Number.isInteger(row.revision)||row.revision<1||
   !Number.isFinite(row.score)||row.score<0||row.score>100)return null;
  if(level.origin&&(row.origin!==code(level.origin)||row.planned!==code(level.destination)||
   !AIRPORTS.some(a=>a.iata===row.destination)||row.number!==level.flight.number))return null;
  const key=level.id+':'+row.model;
  if(!models.has(key)&&!missionOffersAircraft(level,row.model))return null;
  models.add(key);seen.add(row.session);
  const {session,id,revision,model,at,score,number,destination}=row;
  const place=level.origin?{...location(level),destination,number}:location(level);
  return {session,id,revision,model,at,score,...place,...recordedTrainingNumber(row,level),
   seconds:positive(row.seconds)?row.seconds:null,meters:positive(row.meters)?row.meters:null,
   touchdown:level.requiresLanding?contact(row.touchdown):null};
 });
}

// Starts include practice and are never resumable checkpoints. A page reload
// reads prior entries but cannot resume their session or submit their results.
export function readLogbook(storage){
 const recent=readRows(storage,recentKey,row=>{
  const level=getLevel(row?.id);
  if(!level||row.revision!==level.revision||!missionOffersAircraft(level,row.model)||!validTime(row.at))return null;
  const {id,revision,model,at,practice}=row;
  const entry={id,revision,model,at,practice:!!practice,...recordedTrainingNumber(row,level)};
  if(level.origin&&AIRPORTS.some(a=>a.iata===row.actual))entry.actual=row.actual;
  return entry;
 });
 const completed=readCompleted(storage);
 return {entries:recent.rows.slice(0,20),completed:completed.rows,available:recent.available&&completed.available};
}

// Starts have no persistent session ID. Choose one dated event, never join
// separate attempts by mission/model or infer a date from a personal best.
export function recentFlight({entries,completed}){
 const newer=(latest,row)=>!latest||row.at>latest.at?row:latest;
 const row=completed.reduce(newer,entries.reduce(newer,null));
 if(!row)return null;
 const level=getLevel(row.id);
 if(!level.origin)return row;
 return {...row,number:row.number??level.flight.number,origin:code(level.origin),
  planned:code(level.destination),actual:row.actual??row.destination};
}

function save(storage,book,key,rows){
 try{storage.setItem(key,JSON.stringify(rows));return book;}
 catch{return {...book,available:false};}
}
export function logStart(storage,logbook,flight){
 const level=getLevel(flight.levelId);
 const session=Array.from(crypto.getRandomValues(new Uint32Array(4)),v=>v.toString(16).padStart(8,'0')).join('');
 const entries=[{id:level.id,revision:level.revision,model:flight.aircraft.model,at:Date.now(),
  practice:!!flight.mission.practice,...(flight.trainingFlight?{number:flight.trainingFlight.number}:{})},...logbook.entries].slice(0,20);
 return save(storage,{...logbook,entries,session},recentKey,entries);
}

export function logResult(storage,book,s){
 const {session}=book,level=getLevel(s.levelId),r=s.result;
 if(!validSession(session)||!level||!r?.success||s.mission.practice||
  (level.stage==='history'&&!historicalRecordKey(s))||
  book.completed.some(row=>row.session===session))return book;
 // A safe return/diversion normally leaves the original objective uncleared.
 // Retain its actual endpoint on the start without awarding a completion.
 if(!r.levelCleared){
  if(!s.airline?.diversion||!r.physicalSuccess||!r.disposition)return book;
  const entries=[{...book.entries[0],actual:code(s.airportId)},...book.entries.slice(1)];
  return save(storage,{...book,entries},recentKey,entries);
 }
 if(!Number.isFinite(r.score)||r.physicalSuccess===false)return book;
 const evidence=s.airline?.landingEvidence;
 const row={session,id:level.id,revision:level.revision,model:s.aircraft.model,at:Date.now(),
  score:Math.round(Math.min(100,Math.max(0,r.score))),number:s.airline?.flight.number??s.trainingFlight?.number,
  ...location(level,s.airportId),seconds:positive(s.airborneSeconds)?s.airborneSeconds:null,
  meters:positive(s.airborneMeters)?s.airborneMeters:null,
  touchdown:level.requiresLanding&&s.landed?contact(evidence?evidence.valid&&evidence.touchdown:s.touchdown):null};
 // Re-read before writing so a stale tab cannot resubmit an existing result.
 const stored=readCompleted(storage);
 const merged=new Map([...book.completed,...stored.rows].map(entry=>[entry.session,entry]));
 const completed=[...merged.values()];
 if(!merged.has(session))completed.unshift(row);
 completed.sort((a,b)=>b.at-a.at);
 const next={...book,completed};
 if(!stored.available)return {...next,available:false};
 return save(storage,next,completedKey,completed);
}

export function bestFlights(progress,history){
 const rows=[];
 for(const [id,record] of Object.entries(progress.levels)){
  const level=getLevel(id);
  rows.push({id,model:level.aircraftModel,...record,...(level.flight?.training?{number:level.flight.number}:{})});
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

export function summarizeFlights(completed,scores){
 const visited=new Set(),routes=new Set(),models=new Set(),logged=new Set();
 let seconds=0,meters=0,timed=0,measured=0,best=null;
 function include({airport,origin,destination},model){
  models.add(model);
  if(airport)visited.add(airport);
  if(origin&&destination){
   visited.add(origin);visited.add(destination);
   if(origin!==destination)routes.add(origin+' → '+destination);
  }
 }
 for(const row of completed){
  logged.add(row.id+':'+row.model);
  include(row,row.model);
  if(positive(row.seconds)){seconds+=row.seconds;timed++;}
  if(positive(row.meters)){meters+=row.meters;measured++;}
  const td=row.touchdown;
  if(td&&(!best||td.descent<best.touchdown.descent||
   td.descent===best.touchdown.descent&&td.offset<best.touchdown.offset))best=row;
 }
 // A catalog score establishes coverage, never a timestamp or flight count.
 for(const row of scores){
  if(!logged.has(row.id+':'+row.model))include(location(getLevel(row.id)),row.model);
 }
 return {airports:[...visited],routes:[...routes],models:[...models],best,
  seconds:timed?seconds:null,meters:measured?meters:null,timed,measured};
}
