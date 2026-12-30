// Historical modes and scenario revisions never overwrite training records.
const KEY='pilot-sim.history.us1549.v1';
export function normalizeHistoricalProgress(value){
 const records={};if(value?.version===1&&value.records&&!Array.isArray(value.records))for(const[key,r]of Object.entries(value.records)){
  if(!/^((?:history-kai-tak-1993|history-ci605|history-taca110|history-us1549|history-af447|history-ural178(?::river)?|history-cx780):(guided|challenge)|(?:history-qf32|history-sichuan8633):(historical|random):(guided|challenge)):\d+$/.test(key)||!r||!['guided','challenge'].includes(r.mode)||!Number.isInteger(r.revision)||r.revision<1||!Number.isFinite(r.bestScore)||r.bestScore<0||r.bestScore>100||key!==((key.startsWith('history-qf32:')||key.startsWith('history-sichuan8633:'))?`${key.split(':')[0]}:${r.damageMode}:${r.mode}:${r.revision}`:`${key.startsWith('history-ural178:river:')?'history-ural178:river':key.split(':')[0]}:${r.mode}:${r.revision}`))continue;
  records[key]={bestScore:Math.round(r.bestScore),mode:r.mode,revision:r.revision,...((key.startsWith('history-qf32:')||key.startsWith('history-sichuan8633:'))?{damageMode:r.damageMode}:{})};
 }return{version:1,records};
}
export function loadHistoricalProgress(storage){try{return normalizeHistoricalProgress(JSON.parse(storage?.getItem(KEY)));}catch{return normalizeHistoricalProgress(null);}}
const scenario=s=>s.ci605||s.taca110||s.historical||s.qf32||s.sichuan||s.af447||s.ural178||s.cx780;
export function historicalRecordKey(s){
 const h=scenario(s),r=s.result;
 const river=s.ural178&&r?.outcome==='river-afloat';
 if(!h||s.ural178&&r?.alternate&&!river||!r?.levelCleared||!r.physicalSuccess||h.earlyTakeover||s.mission.practice||!['guided','challenge'].includes(h.mode)||!Number.isFinite(r.score))return null;
 return h.id+(river?':river:':':')+((s.qf32||s.sichuan)?h.damageMode+':':'')+h.mode+':'+h.revision;
}
export function recordHistoricalResult(progress,s){
 const key=historicalRecordKey(s);
 if(!key)return progress;
 const h=scenario(s);
 const score=Math.round(Math.max(0,Math.min(100,s.result.score))),old=progress.records[key];
 if(old&&old.bestScore>=score)return progress;return{version:1,records:{...progress.records,[key]:{bestScore:score,mode:h.mode,revision:h.revision,...((s.qf32||s.sichuan)?{damageMode:h.damageMode}:{})}}};
}
export function saveHistoricalProgress(storage,progress){try{storage?.setItem(KEY,JSON.stringify(progress));return!!storage;}catch{return false;}}
