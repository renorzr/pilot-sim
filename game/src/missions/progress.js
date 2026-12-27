import {TRAINING_MISSIONS,ALL_MISSIONS,playableLevel,starsFor} from './catalog.js';
import {AIRLINE_AIRCRAFT,aircraftSelectionAvailable,missionSupportsAircraft,missionOffersAircraft} from './aircraft-selection.js';
const AIRLINE_KEY='pilot-sim.levels.v1';
const TRAINING_KEY='pilot-sim.training.v1';
const SELECTION_KEY='pilot-sim.training.selected.v1';
export function loadTrainingSelection(storage){
 try{return storage.getItem(SELECTION_KEY);}catch{return null;}
}
export function saveTrainingSelection(storage,id){
 try{storage.setItem(SELECTION_KEY,id);}catch{/* Keep the in-memory view. */}
}

export function missionRecordKey(level,model='a320'){return aircraftSelectionAvailable(level)&&model!=='a320'?`${level.id}:${model}`:level.id;}
export function missionRecord(progress,level,model='a320'){level=typeof level==='string'?playableLevel(level):level;if(!level)return null;return (aircraftSelectionAvailable(level)&&model!=='a320'?progress.aircraftRecords:progress.levels)?.[missionRecordKey(level,model)];}
export function normalizeProgress(value){
 const levels={},aircraftRecords={};
 for(const l of ALL_MISSIONS){if(l.stage==='history')continue;const entry=value?.levels?.[l.id];if(entry&&(entry.revision??1)>=(l.revision??1)&&Number.isFinite(entry.bestScore)&&entry.bestScore>=0&&entry.bestScore<=100)levels[l.id]={bestScore:Math.round(entry.bestScore),stars:starsFor(Math.round(entry.bestScore)),revision:l.revision??1};}
 for(const l of ALL_MISSIONS)if(aircraftSelectionAvailable(l))for(const {model}of AIRLINE_AIRCRAFT){
  if(model==='a320')continue;
  const key=missionRecordKey(l,model),entry=value?.aircraftRecords?.[key];
  if(!entry||!missionOffersAircraft(l,model))continue;
  if((entry.revision??1)>=(l.revision??1)&&Number.isFinite(entry.bestScore)&&entry.bestScore>=0&&entry.bestScore<=100)aircraftRecords[key]={bestScore:Math.round(entry.bestScore),stars:starsFor(Math.round(entry.bestScore)),revision:l.revision??1};
 }
 return {version:2,levels,...(Object.keys(aircraftRecords).length?{aircraftRecords}:{})};
}
// The old shared store is authoritative only for airline and airport practice.
// A matching ID (including the ILS challenge) never imports an old training score.
function read(storage,key){
 try{return JSON.parse(storage.getItem(key));}catch{return null;}
}
function recordsFor(levels,airline){
 return Object.fromEntries(Object.entries(levels??{}).filter(([id])=>{
  const level=playableLevel(id);
  return level&&(level.stage==='airline')===airline;
 }));
}
export function loadProgress(storage){
 const airline=read(storage,AIRLINE_KEY),training=read(storage,TRAINING_KEY);
 return normalizeProgress({
  levels:{...recordsFor(airline?.levels,true),...recordsFor(training?.levels,false)},
  aircraftRecords:airline?.aircraftRecords
 });
}
export function saveProgress(storage,progress,changedId){
 const {levels,aircraftRecords,version}=normalizeProgress(progress);
 const airline=playableLevel(changedId)?.stage==='airline';
 try{
  if(!changedId||!airline){
   storage.setItem(TRAINING_KEY,JSON.stringify({version,levels:recordsFor(levels,false)}));
  }
  if(!changedId||airline){
   const previous=read(storage,AIRLINE_KEY);
   storage.setItem(AIRLINE_KEY,JSON.stringify({version,levels:{...previous?.levels,...recordsFor(levels,true)},aircraftRecords}));
  }
  return true;
 }catch{return false;}
}
export const recommendedLevel=progress=>TRAINING_MISSIONS.find(l=>!progress.levels[l.id])??null;
export const trainingCompleted=progress=>TRAINING_MISSIONS.filter(l=>progress.levels[l.id]).length;
export function recordResult(progress,s){
 const level=playableLevel(s.levelId);
 if(!level||level.stage==='history'||!s.result?.success||!s.result.levelCleared||s.mission?.practice||!Number.isFinite(s.result.score))return progress;
 const model=s.aircraft?.model??level.aircraftModel??'a320';if(!missionSupportsAircraft(level,model,{runways:s.runways}))return progress;
 const previous=missionRecord(progress,level,model)?.bestScore??-1,score=Math.max(previous,Math.round(s.result.score));
 if(score===previous)return progress;
 const field=aircraftSelectionAvailable(level)&&model!=='a320'?'aircraftRecords':'levels';
 return normalizeProgress({...progress,[field]:{...progress[field],[missionRecordKey(level,model)]:{bestScore:score,revision:level.revision??1}}});
}
