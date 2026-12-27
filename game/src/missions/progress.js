import {TRAINING_MISSIONS,ALL_MISSIONS,getLevel,starsFor} from './catalog.js';
import {AIRLINE_AIRCRAFT,aircraftSelectionAvailable,missionSupportsAircraft,missionOffersAircraft} from './aircraft-selection.js';
const KEY='pilot-sim.levels.v1';
export function missionRecordKey(level,model='a320'){return aircraftSelectionAvailable(level)&&model!=='a320'?`${level.id}:${model}`:level.id;}
export function missionRecord(progress,level,model='a320'){level=typeof level==='string'?getLevel(level):level;if(!level)return null;return (aircraftSelectionAvailable(level)&&model!=='a320'?progress.aircraftRecords:progress.levels)?.[missionRecordKey(level,model)];}
export function normalizeProgress(value){
 const levels={},aircraftRecords={};
 for(const l of ALL_MISSIONS){if(l.stage==='history')continue;const entry=value?.levels?.[l.id];if(entry&&(entry.revision??1)>=(l.revision??1)&&Number.isFinite(entry.bestScore)&&entry.bestScore>=0&&entry.bestScore<=100)levels[l.id]={bestScore:Math.round(entry.bestScore),stars:starsFor(Math.round(entry.bestScore)),revision:l.revision??1};}
 for(const l of ALL_MISSIONS)if(aircraftSelectionAvailable(l))for(const {model}of AIRLINE_AIRCRAFT){
  if(model==='a320'||!missionOffersAircraft(l,model))continue;const key=missionRecordKey(l,model),entry=value?.aircraftRecords?.[key];
  if(entry&&(entry.revision??1)>=(l.revision??1)&&Number.isFinite(entry.bestScore)&&entry.bestScore>=0&&entry.bestScore<=100)aircraftRecords[key]={bestScore:Math.round(entry.bestScore),stars:starsFor(Math.round(entry.bestScore)),revision:l.revision??1};
 }
 return {version:2,levels,...(Object.keys(aircraftRecords).length?{aircraftRecords}:{})};
}
export function loadProgress(storage){try{return normalizeProgress(JSON.parse(storage.getItem(KEY)));}catch{return normalizeProgress(null);}}
export function saveProgress(storage,progress){try{storage.setItem(KEY,JSON.stringify(normalizeProgress(progress)));return true;}catch{return false;}}
export const recommendedLevel=progress=>TRAINING_MISSIONS.find(l=>!l.optional&&!progress.levels[l.id])||TRAINING_MISSIONS[0];
export function recordResult(progress,s){
 if(s.taca110||s.historical||s.qf32||s.sichuan||s.af447)return progress;
 if(!getLevel(s.levelId)||!s.result?.success||!s.result.levelCleared||s.mission?.practice||!Number.isFinite(s.result.score))return progress;
 const level=getLevel(s.levelId),model=s.aircraft?.model??level.aircraftModel??'a320';if(!missionSupportsAircraft(level,model,{runways:s.runways}))return progress;
 const previous=missionRecord(progress,level,model)?.bestScore??-1,score=Math.max(previous,Math.round(s.result.score));
 if(score===previous)return progress;
 const field=aircraftSelectionAvailable(level)&&model!=='a320'?'aircraftRecords':'levels';
 return normalizeProgress({...progress,[field]:{...progress[field],[missionRecordKey(level,model)]:{bestScore:score,revision:level.revision??1}}});
}
