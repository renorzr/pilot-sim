import {availableParallelism} from 'node:os';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {changedPaths,selectChanged} from './select-tests.mjs';
import {allSuiteFiles,flightChecks,quickFiles,siteFile,toolingFiles} from '../test-manifest.mjs';

// Leave headroom for Chromium and the workbench even when the caller requests four workers.
export function workerCount(requested,cpus=availableParallelism()){
 if(!Number.isInteger(requested)||requested<1||requested>4)throw Error('concurrency must be 1..4');
 return Math.min(requested,Math.max(1,Math.floor(cpus/2)));
}

// Keep feature-specific rules conditional: old worktrees may not contain the
// feature yet. A missing suite must never turn a source edit into a no-op.
export function focusedFiles(path,registered=allSuiteFiles){
 let names;
 if(path==='game/src/urls.js')names=['urls','asset-store'];
 if(path==='game/src/replay/flight-recording.js')names=['replay','replay-selection','alerts-replay'];
 if(/^game\/src\/airports\/(?:data\/)?hongkong-/.test(path)||/^ops\/(?:build-hongkong-(?:ground|terrain)|compile-hongkong-layouts)\.(?:mjs|py)$/.test(path)){
  names=['hongkong-layouts','hongkong-scenery','city-persistent-cache','hongkong-flight'];
 }
 if(!names)return null;
 const files=names.map(name=>'game/tests/'+name+'.test.mjs');
 return files.every(f=>registered.includes(f))?files:null;
}
export async function selectImpact(root,{base,files,paths}={}){
 if(files!==undefined){
  if(base||paths)throw Error('Choose either --base or --files');
  const selected=[...new Set(files.split(','))];
  for(const file of selected)if(!allSuiteFiles.includes(file)||file===siteFile)throw Error('Expected registered test file (use test:sites for hosting): '+file);
  if(selected.length>12)throw Error('Select at most 12 affected files or use an explicit domain');
  return {files:selected,full:false,reason:'explicit affected files'};
 }
 if(!paths){
  if(!base)throw Error('Specify --base <previous result commit or main> or --files <registered files>');
  ({paths,base}=changedPaths(root,base));
 }
 const selected=new Set(),checks=new Set(),other=[];
 for(const path of paths){
  if(/^(?:docs\/.*\.(?:md|png|webp|jpg)|[^/]+\.md)$/.test(path))continue;
  if(/^public\/assets\/hongkong-review-(?:v\d+|current)\/|^ops\/(?:(?:build|check)-hongkong-gallery|lib\/hongkong-(?:gallery|fingerprint))\.mjs$/.test(path)&&flightChecks.includes('ops/check-hongkong-gallery.mjs')){
   checks.add('ops/check-hongkong-gallery.mjs');continue;
  }
  if(/^ops\/qa\/(?:run\.mjs|policy\.json)$/.test(path)){
   selected.add('ops/tests/qa-output-scope.test.mjs');continue;
  }
  if(/^ops\/qa\/(?:cleanup-history\.(?:mjs|py)|inventory\.mjs)$/.test(path)){
   selected.add('ops/tests/qa-history-cleanup.test.mjs');continue;
  }
  if(allSuiteFiles.includes(path)&&path!==siteFile){selected.add(path);continue;}
  if(/^ops\/(?:run-checks|lib\/(?:impact|select-tests|run-test-files|timing-reporter|check-context))\.mjs$/.test(path)){
   selected.add('ops/tests/test-orchestration.test.mjs');continue;
  }
  const focused=focusedFiles(path);
  if(focused){
   await readFile(resolve(root,path));
   for(const file of focused)selected.add(file);
   continue;
  }
  other.push(path);
 }
 if(other.length){
  const result=await selectChanged(root,{paths:other});
  if(result.full||result.files.includes(siteFile)||!result.files.length)
   throw Error('No automatic full regression: '+result.reason+'. Inspect changes and specify --files, test:domain or test:sites.');
  for(const file of result.files)selected.add(file);
 }
 if(selected.size>12)throw Error('Broad impact ('+selected.size+' files). Inspect dependencies and choose --files or test:domain.');
 return {base,paths,files:[...selected],checks:[...checks],full:false,reason:!paths.length?'no changes':!selected.size&&!checks.size?'documentation only':'affected checks'};
}

export function lightweight(files){
 return files.every(file=>quickFiles.includes(file)||toolingFiles.includes(file));
}

// A local development checkpoint is never read by changed/full/release checks.
export function checkpointKey(context,inputs,selection,concurrency,env){
 const stable=Object.fromEntries(Object.entries(env).filter(([k])=>!['CODEX_TOOL_CALL_ID','CODEX_THREAD_ID','OLDPWD','_'].includes(k)).sort());
 return context.fingerprint([...inputs,'game/node_modules/.package-lock.json','game/index.html'],{env:stable,selection,concurrency},{contentOnly:true});
}
export async function resumeFiles(path,key,files){
 if(!path)return [];
 const record=JSON.parse(await readFile(resolve(path,'progress.json'),'utf8'));
 if(record.key!==key)throw Error('Checkpoint inputs changed. Run without --resume-from.');
 if(!Array.isArray(record.passed)||record.passed.some(file=>!files.includes(file)))throw Error('Invalid checkpoint files');
 return files.filter(file=>record.passed.includes(file));
}
export async function saveProgress(path,key,passed){
 await writeFile(path+'.tmp',JSON.stringify({key,passed})+'\n');
 await rename(path+'.tmp',path);
}
