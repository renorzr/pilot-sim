#!/usr/bin/env node
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
const [beforePath,afterPath,output]=process.argv.slice(2);
if(!beforePath||!afterPath||!output)throw Error('Usage: report-test-timings.mjs BEFORE/report.json AFTER/report.json OUTPUT.json');
const before=JSON.parse(await readFile(beforePath)),after=JSON.parse(await readFile(afterPath));
const median=values=>{const a=[...values].sort((a,b)=>a-b);return a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2;};
const rounded=n=>Math.round(n*1000)/1000;
const modes={};
for(const mode of ['cold','warm']){
 const old=before.runs.filter(r=>r.mode===mode&&r.seconds),next=after.runs.filter(r=>r.mode===mode&&r.seconds);
 if(old.length<3||next.length<3)throw Error('Three completed runs per cache condition are required');
 const oldStage=id=>old.map(r=>r.stages.filter(t=>t.id===id).reduce((n,t)=>n+t.seconds,0));
 const nextStage=id=>next.map(r=>r.stages.find(t=>t.id===id).seconds);
 const beforeTotal=old.map(r=>r.seconds),afterTotal=nextStage('release');
 const oldFlight=old.map(r=>r.stages.filter(t=>t.id.startsWith('test:flight-')).reduce((n,t)=>n+t.seconds,0));
 const stageDetails=[];for(const run of next){const stage=run.stages.find(s=>s.id==='release');stageDetails.push(JSON.parse(await readFile(resolve(dirname(afterPath),stage.report))));}
 const oldIds=[...new Set(old.flatMap(r=>r.stages.map(t=>t.id)))];
 const newIds=[...new Set(stageDetails.flatMap(r=>r.stages.map(t=>t.id)))];
 modes[mode]={runs:{before:old.length,after:next.length},beforeReleaseSeconds:rounded(median(beforeTotal)),afterReleaseSeconds:rounded(median(afterTotal)),releaseReductionPercent:rounded(100*(1-median(afterTotal)/median(beforeTotal))),daily:{beforeFlightSeconds:rounded(median(oldFlight)),afterQuickSeconds:rounded(median(nextStage('quick'))),afterCommsDomainSeconds:rounded(median(nextStage('domain'))),note:'Quick/domain are explicitly scoped daily checks; full release preserves the original matrix.'},beforeStages:Object.fromEntries(oldIds.map(id=>[id,rounded(median(oldStage(id)))])),afterStages:Object.fromEntries(newIds.map(id=>[id,rounded(median(stageDetails.map(r=>r.stages.find(t=>t.id===id)?.seconds||0)))])),beforePeakRssKiB:Math.max(...old.flatMap(r=>r.stages.map(s=>s.rssKiB))),afterPeakRssKiB:Math.max(...next.map(r=>r.stages.find(s=>s.id==='release').rssKiB)),assetMetrics:stageDetails.map(r=>r.assetMetrics),taskExecutionCounts:stageDetails.map(r=>r.taskMetrics.executions)};
 const cases=[],oldFiles=[],newCases=[],files=[];
 for(const run of old){
  const stage=run.stages.find(s=>s.id==='test:flight-18');if(!stage)continue;
  if(stage.cases){const data=JSON.parse(await readFile(resolve(dirname(beforePath),stage.cases)));cases.push(...data.cases);oldFiles.push(...(data.files||[]));}
  else{const text=await readFile(resolve(dirname(beforePath),stage.log),'utf8');for(const match of text.matchAll(/# Subtest: ([^\n]+)\n(?:ok|not ok)[^\n]*\n\s+---\n\s+duration_ms: ([\d.]+)/g))cases.push({name:match[1],milliseconds:+match[2]});}
 }
 for(const run of next){const data=JSON.parse(await readFile(resolve(dirname(afterPath),dirname(run.stages.find(s=>s.id==='release').report),'tests-cases.json')));newCases.push(...data.cases);files.push(...(data.files||[]));}
 const relativeFile=file=>file?file.replace(/^.*\/(game|ops)\/tests\//,(_,part)=>part+'/tests/'):undefined;
 const aggregate=items=>{
  const grouped=new Map();for(const item of items){const file=relativeFile(item.file),key=(file||'')+':'+(item.name||'');const group=grouped.get(key)||{file,name:item.name,values:[]};group.values.push(item.milliseconds);grouped.set(key,group);}
  return [...grouped.values()].map(({file,name,values})=>({file,...(name?{name}:{}),milliseconds:rounded(median(values)),samples:values.length})).sort((a,b)=>b.milliseconds-a.milliseconds);
 };
 modes[mode].slowestCasesBefore=aggregate(cases).slice(0,20);modes[mode].slowestCasesAfter=aggregate(newCases).slice(0,20);modes[mode].slowestFilesBefore=aggregate(oldFiles).slice(0,20);modes[mode].slowestFilesAfter=aggregate(files).slice(0,20);
 modes[mode].sceneReuse=[];
 for(const run of next){
  const dir=resolve(dirname(afterPath),dirname(run.stages.find(s=>s.id==='release').report),'tests-fixtures');
  const snapshots=[];for(const name of await readdir(dir)){const data=JSON.parse(await readFile(resolve(dir,name)));snapshots.push({...data,file:relativeFile(data.file)});}
  modes[mode].sceneReuse.push({repeat:run.repeat,workers:snapshots});
 }
 const lock=JSON.parse(await readFile(new URL('./assets/store-lock.json',import.meta.url),'utf8')),records=lock.packs.flatMap(p=>p.files),unique=[...new Map(records.map(f=>[f.sha256,f])).values()];
 modes[mode].resourceValidation={before:{countKind:'derived exactly from original asset-store CLI loops; excludes independent semantic checks',logicalRecords:records.length,uniqueContents:unique.length,assetStoreSHA256Executions:3*unique.length+records.length,bytesHashed:3*unique.reduce((n,f)=>n+f.bytes,0)+records.reduce((n,f)=>n+f.bytes,0)},after:stageDetails.map(r=>{const preparation=r.stages.find(s=>s.id==='assets').preparation;return {countKind:'instrumented run-local context plus verified transport streams; excludes independent semantic checks',...r.assetMetrics,transportHashes:preparation.transportHashes||0,transportBytes:preparation.transportBytes||0,totalAssetStoreSHA256Executions:r.assetMetrics.hashes+(preparation.transportHashes||0)};})};

}
let memory;
try{memory=JSON.parse(await readFile(resolve(dirname(afterPath),'../benchmark-memory.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
if(memory)for(const [mode,data]of Object.entries(modes)){
 const peak=variant=>Math.max(...Object.entries(memory.maxima).filter(([key])=>key.startsWith(variant+':')&&key.endsWith('-'+mode)).map(([,value])=>value));
 data.aggregateMemory={measure:memory.measure,intervalSeconds:memory.intervalSeconds,beforePeakRssKiB:peak('before'),afterPeakRssKiB:peak('after')};
}
const report={version:1,beforeSource:before.source,afterSource:after.sourceFingerprint,node:after.node,concurrency:after.concurrency,conditions:{environment:after.environment,pageCache:after.osPageCache,beforeCPU:before.cpuAffinity,afterCPU:after.cpuAffinity,before:before.condition,after:after.condition},modes,rawReports:{before:beforePath,after:afterPath},limitations:['Resource cache cold means benchmark-owned byte objects and materialized paths were absent; kernel filesystem caches were not forcibly dropped.','Aggregate memory samples sum per-process RSS and may double-count shared mappings; per-stage GNU time retains exact maximum child RSS.',
'Before stage commands are the frozen original package scripts; after includes inventory/selector/isolation/tooling checks and validates both preserved hosting artifacts.']};
await writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(Object.fromEntries(Object.entries(modes).map(([mode,r])=>[mode,{before:r.beforeReleaseSeconds,after:r.afterReleaseSeconds,reductionPercent:r.releaseReductionPercent,daily:r.daily}])) ,null,2));
