#!/usr/bin/env node
import {selectImpact,checkpointKey,workerCount,lightweight,resumeFiles,saveProgress} from './lib/impact.mjs';
import {spawn,execFileSync} from 'node:child_process';
import {readFile,writeFile,open} from 'node:fs/promises';
import {resolve,dirname,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {tasksFor,testFiles,quickFiles,sourceInputs,toolingFiles,siteFile,allSuiteFiles} from './test-manifest.mjs';
import {CheckContext,topologicalTasks} from './lib/check-context.mjs';
import {selectChanged,selectDomain,inventory} from './lib/select-tests.mjs';
import {workspaceCache,assetReceipt} from './lib/asset-cache.mjs';
import {defaultCache,materialize,verifyLocal} from './asset-store.mjs';
import {checkBuiltSite} from './check-built-site.mjs';
import {LocalSite} from './lib/local-site.mjs';
import {timer} from './lib/deploy-metrics.mjs';
import {startRun} from './qa/run.mjs';
const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
// Hash environment values locally; only the digest is retained. Never emit
// credentials or environment dumps into reports. Unknown env inputs conservatively
// invalidate rather than silently reusing a check with a changed tool context.
const resultEnvironment=()=>Object.fromEntries(Object.entries(process.env).filter(([key])=>!['PILOT_TEST_TIMINGS','PILOT_FIXTURE_TIMINGS','PILOT_QA_RUN_DIR'].includes(key)));

// Local Sites has a fresh context and a single topological pass. Each
// generator has its own input/output proof, so take the complete snapshot
// once after generation and guard it through the worker and HTTP checks.
async function executeLocalSite(tasks,targets,context,perform){
 const inputs=[...sourceInputs,'game/index.html','game/aircraft-review.html'];
 let snapshot;
 for(const task of topologicalTasks(tasks,targets)){
  if(!snapshot&&task.kind!=='assets'&&!task.outputs.length){
   const finish=timer('source-fingerprint'),{sourceBytes,sourceHits}=context.metrics;
   snapshot=await context.fingerprint(inputs);
   finish({hashBytes:context.metrics.sourceBytes-sourceBytes,digestHits:context.metrics.sourceHits-sourceHits});
  }
  context.metrics.executions[task.id]=1;
  await perform(task);
 }
 if(!snapshot||snapshot!==await context.fingerprint(inputs))throw Error('Source inputs changed during checks; rerun against stable inputs');
}

export async function executeTasks(tasks,targets,context,perform,{env=resultEnvironment()}={}){
 const plan=topologicalTasks(tasks,targets),results=new Map();
 if(plan.some(t=>t.kind==='assets')&&context.results.has('assets'))await verifyLocal({directory:context.root,context:context.assets});
 let snapshot;
 for(const task of plan){
  if(!snapshot||task.outputs.length)snapshot=await context.fingerprint(sourceInputs,env);
  const deps=task.deps.map(id=>results.get(id));
  const fingerprint=createHash('sha256').update(JSON.stringify({source:snapshot,task,deps,env})).digest('hex');
  if(task.outputs.length&&context.results.has(task.id)&&context.results.get(task.id).output!==await context.fingerprint(task.outputs,env))context.results.delete(task.id);
  const value=await context.run(task,()=>perform(task),{fingerprint});
  const output=task.outputs.length?await context.fingerprint(task.outputs,env):null;
  context.results.get(task.id).output=output;
  results.set(task.id,{fingerprint,output});
  if(task.outputs.length)snapshot=undefined;
 }
 if(snapshot&&await context.fingerprint(sourceInputs,env)!==snapshot)throw Error('Source inputs changed during checks; rerun against stable inputs');
 return results;
}

export function planSelection({mode,selection,domain,inventoryMismatch=false,base='/',pagesBase='/pilot-sim/'}){
 if(mode==='impact'&&(inventoryMismatch||selection.full))throw Error('Impact checks require a complete inventory and a bounded selection');
 if(mode==='deploy'){
  if(inventoryMismatch||selection.full)throw Error('Deployment requires a complete inventory and a bounded selection');
  const tasks=tasksFor({files:quickFiles,build:true,release:true,smoke:true,base:'/',pagesBase});
  // Generated data is committed. Production reads locked metadata only.
  for(const task of tasks)if(task.kind==='build')task.deps=[];
  return {tasks,targets:['tests','sites-oss','sites-pages'],wantsAssets:false,complete:false};
 }
 const complete=mode==='release'||mode==='full'||mode==='changed'&&selection.full||Boolean(inventoryMismatch);
 const hosting=selection.files.includes(siteFile);
 const build=complete||hosting||['build','sites'].includes(mode);
 const wantsAssets=mode==='impact'?!lightweight(selection.files):build||(mode!=='quick'&&selection.files.length>0&&!(mode==='domain'&&domain==='tooling'));
 const files=selection.files.filter(file=>file!==siteFile&&(!complete||!toolingFiles.includes(file)));
 const checkDomains=!build&&!selection.full&&['domain','changed','impact','af447'].includes(mode)?[...new Set(files.map(file=>testFiles.find(t=>t.file===file)?.domain||'tooling'))]:undefined;
 const tasks=tasksFor({checkDomains,files,build,release:complete,quick:!wantsAssets,base,pagesBase});
 if(mode==='impact'){
  const tests=tasks.find(t=>t.id==='tests');
  // Hong Kong tests need their own data and runway checks.
  if(files.some(f=>f.startsWith('game/tests/hongkong-'))&&files.every(f=>f.startsWith('game/tests/hongkong-')||f==='game/tests/city-persistent-cache.test.mjs')){
   const dependencies=tasksFor({files,checkDomains:['scenery']});
   const required=['ops/check-hongkong-data.mjs','ops/audit-runway-geometry.mjs'];
   for(const id of required){
    const dependency=dependencies.find(t=>t.id===id);
    if(!dependency)throw Error('Missing preflight: '+id);
    if(!tasks.some(t=>t.id===id))tasks.push(dependency);
   }
   tests.deps=required;
  }
  for(const id of selection.checks||[]){
   if(!tasks.some(t=>t.id===id))tasks.push({id,kind:'script',script:id,deps:[],inputs:sourceInputs,outputs:[]});
   if(!tests.deps.includes(id))tests.deps.push(id);
  }
 }
 const targets=complete?['tests','python','tooling','sites-oss','sites-pages']:mode==='build'?['build-oss']:mode==='sites'?['sites-oss']:hosting?[...(files.length?['tests']:[]),'sites-oss']:['tests'];
 return {tasks,targets,wantsAssets,complete};
}

export async function runChecks({mode='full',base,domain,pagesBase=process.env.PAGES_BASE||'/pilot-sim/',offline=false,reportDir,files,match,resumeFrom,concurrency=2,list=false}={}){
 if(!['impact','quick','domain','changed','full','flight','build','sites','deploy','release','af447'].includes(mode))throw Error('Unknown mode: '+mode);
 if(mode!=='impact'&&(files!==undefined||match!==undefined||resumeFrom!==undefined))throw Error('--files, --match and --resume-from require impact mode');
 const requestedConcurrency=concurrency;
 concurrency=workerCount(concurrency);
 if(requestedConcurrency!==concurrency)console.log('Worker limit:',concurrency,'(requested',requestedConcurrency+')');
 const local=mode==='sites'&&process.env.PILOT_LOCAL_BUILD==='1'&&process.env.VITE_ASSET_ORIGIN==='/_flight-assets';
 const allowDownload=local||mode==='release';
 let selection={files:testFiles.map(t=>t.file),full:true,reason:'full regression'};
 if(mode==='full')selection.files=allSuiteFiles;
 if(mode==='quick'||mode==='deploy')selection={files:quickFiles,full:false,reason:'quick contract and state checks'};
 if(mode==='domain')selection={files:selectDomain(domain),full:false,reason:'domain '+domain};
 if(mode==='impact'){
  selection=await selectImpact(project,{base,files});
  if(match&&(!files||selection.files.length!==1))throw Error('--match requires exactly one explicit test file');
  if(match)selection.match=match;
 }
 if(mode==='changed')selection=await selectChanged(project,{base});
 if(mode==='af447')selection={files:testFiles.filter(t=>t.file.includes('/af447')).map(t=>t.file),full:false,reason:'AF447 compatibility entry'};
 const state=await inventory(project);
 // Fallback means EXECUTING newly discovered tests too, never silently omitting
 // a test. CI then fails inventory validation until it is explicitly registered.
 const inventoryMismatch=state.unregistered.length||state.missing.length;
 if(inventoryMismatch&&['impact','deploy','quick'].includes(mode))throw Error('Update the test inventory before '+mode+' checks: '+JSON.stringify(state));
 if(inventoryMismatch){selection={files:[...new Set([...allSuiteFiles,...state.unregistered])].filter(f=>!state.missing.includes(f)),full:true,reason:'manifest inventory mismatch'};}
 if(['build','sites'].includes(mode)&&!inventoryMismatch)selection={files:[],full:false,reason:mode+' prerequisites'};
 console.log('Selection:',selection.reason,`(${selection.files.length} files)`);

 const context=new CheckContext(project),stages=[];const started=performance.now();
 const {tasks,targets,wantsAssets}=planSelection({mode,selection,domain,inventoryMismatch,base:process.env.VITE_BASE_PATH||'/',pagesBase});
 if(list){const plan=topologicalTasks(tasks,targets);console.log(JSON.stringify({selection,tasks:plan},null,2));return {selection,tasks:plan};}
 if(wantsAssets){
  const {pullMedia,pullSources}=await import('./media-store.mjs');
  const options={offline:!allowDownload||offline};
  await pullMedia(options);
  await pullSources({...options,buildOnly:true});
 }
 const run=await startRun({root:project,output:reportDir,kind:'checks:'+mode,inputs:resumeFrom?[{type:'checkpoint',path:resolve(resumeFrom)}]:[]});
 const site=local?new LocalSite(context):null;
 // The local builder inventories every non-pack output and checks the exact
 // pack links separately. Avoid hashing the entire mirror as generic sources.
 if(site)Object.assign(tasks.find(t=>t.id==='build-oss'),{outputs:[],splitPublic:true});
 const rootReport=run.directory;
 const report={version:1,mode,node:process.version,requestedConcurrency,concurrency,selection,stages,assetMetrics:context.assets.metrics,taskMetrics:context.metrics};
 async function command(id,args,{cwd=project,env={}}={}){
  const logPath=resolve(rootReport,id.replaceAll('/','_')+'.log'),memoryPath=logPath+'.memory';
  const log=await open(logPath,'w');
  try{
   const code=await new Promise((ok,fail)=>{
    const child=spawn('/usr/bin/time',['-v','-o',memoryPath,...args],{cwd,env:{...process.env,PILOT_QA_RUN_DIR:rootReport,...env},stdio:['ignore',log.fd,log.fd]});
    child.on('error',fail);child.on('exit',(code,signal)=>ok(code??(signal?128:1)));
   });
   const text=await readFile(memoryPath,'utf8'),rssKiB=+((text.match(/Maximum resident set size \(kbytes\): (\d+)/)||[])[1]||0);
   if(code!==0){console.error((await readFile(logPath,'utf8')).slice(-18000));throw Error(`${id} exited ${code}; log: ${logPath}`);}
   return {log:relative(project,logPath),rssKiB};
  }finally{await log.close();}
 }
 const node=(id,args,options)=>command(id,[process.execPath,...args],options);
 async function verifyAssets(id){
  const finish=timer(id),before=context.assets.metrics.bytes,hits=context.assets.metrics.hits;
  const identities=site&&id==='asset-identity-exit'?new Map():undefined;
  await verifyLocal({context:context.assets,identities});
  if(identities)site.identities=identities;
  return finish({hashBytes:context.assets.metrics.bytes-before,digestHits:context.assets.metrics.hits-hits});
 }
 async function perform(task){
  const start=performance.now();let details={};
  try{
   if(task.kind==='assets'){
    const prepare=timer('assets-prepare'),prepareStart=performance.now();
    await site?.start();
    // Test runs still perform fresh byte validation. Let a later local
    // deployment reuse only the proven identities, never the test outcome.
    const proof=!site&&defaultCache===workspaceCache(project)
     ?await assetReceipt(context,{restore:false}):null;
    details.preparation=await materialize({cache:site?.cache??defaultCache,previousSite:site?.previousSite,offline:!allowDownload||offline,context:context.assets});details.preparationSeconds=(performance.now()-prepareStart)/1000;
    prepare({cache:site?.assetReason,hashBytes:context.assets.metrics.bytes+details.preparation.transportBytes,fetched:details.preparation.fetched,seeded:details.preparation.seeded,previousHits:details.preparation.previousHits,previousBytes:details.preparation.previousBytes});
    const verify=timer('assets-verify'),verifyStart=performance.now(),bytes=context.assets.metrics.bytes;
    await verifyLocal({context:context.assets});await site?.prepared();await proof?.save();
    details.verificationSeconds=(performance.now()-verifyStart)/1000;
    verify({hashBytes:context.assets.metrics.bytes-bytes});
   }else if(task.kind==='verify')details=await verifyAssets(task.id);
   else if(task.kind==='script'){
    const runScript=async()=>{
     const finish=timer('run:'+task.script);
     const result=await node(task.id,[task.script]);
     finish({status:0});
     return result;
    };
    details=site?await site.check(task,runScript):await runScript();
   }
   else if(task.kind==='tests'){
    let pending=task.files,checkpoint={};
    if(mode==='impact'&&pending.length){
     const key=await checkpointKey(context,sourceInputs,selection,concurrency,resultEnvironment());
     const reused=await resumeFiles(resumeFrom,key,pending);
     pending=pending.filter(file=>!reused.includes(file));
     report.reused=reused;report.executed=pending;report.resumeFrom=resumeFrom;
     const path=resolve(rootReport,'progress.json');
     await saveProgress(path,key,reused);
     console.log('Checkpoint:',rootReport,'Reused:',reused.length,'Pending:',pending.length);
     checkpoint={PILOT_PROGRESS:path,PILOT_MATCH:match||''};
    }
    if(pending.length)details=await node(task.id,['ops/lib/run-test-files.mjs',String(concurrency),...pending],{env:{NODE_ENV:'test',PILOT_MATCH:'',PILOT_PROGRESS:'',...checkpoint,PILOT_TEST_TIMINGS:resolve(rootReport,task.id+'-cases.json'),PILOT_FIXTURE_TIMINGS:resolve(rootReport,task.id+'-fixtures')}});
   }else if(task.kind==='build'){
    // A non-hidden manifest survives GitHub artifact transfer, outside published assets/.
    const manifest=task.id==='build-oss'?['--manifest','vite-manifest.json']:[];
    const vite=()=>node(task.id,['node_modules/vite/bin/vite.js','build',...manifest,'--base',task.base,'--outDir',relative(resolve(project,'game'),resolve(project,task.output,'client'))],{cwd:resolve(project,'game'),env:{PILOT_PUBLIC_PREPARED:site?'1':'0',PILOT_SPLIT_PUBLIC:site?'1':'0'}});
    const adapter=()=>node(task.id+'-adapter',['game/scripts/prepare-sites-build.mjs','--dist',task.output]);
    if(site)await site.build(task,vite,adapter);
    else{details=await vite();await adapter();}
   }else if(task.kind==='sites'){
    const worker=timer('sites-worker');
    details=await node(task.id,['--test',...task.files],{env:{PILOT_SITE_DIST:resolve(project,task.output)}});
    worker();
    const http=timer('sites-http');
    await checkBuiltSite({directory:resolve(project,task.output),base:task.base,records:site?.records});
    http({packFiles:site?.records.length});
   }else if(task.kind==='python')details=await command(task.id,['python3','-m','unittest','discover','-s','ops/tests','-p','test_*.py']);
   else throw Error('Unsupported task kind: '+task.kind);
   stages.push({id:task.id,seconds:(performance.now()-start)/1000,status:'passed',...details});
   console.log(`${task.id}: ${stages.at(-1).seconds.toFixed(2)}s`);
  }catch(error){stages.push({id:task.id,seconds:(performance.now()-start)/1000,status:'failed',error:error.message});throw error;}
 }
 try{
  if(site)await executeLocalSite(tasks,targets,context,perform);
  else await executeTasks(tasks,targets,context,perform);
  // Recheck logical paths and current identities after all potentially mutating
  // children. A source/cache edit during a run cannot be hidden by task memoization.
  if(wantsAssets)stages.push({id:'asset-identity-exit',status:'passed',...await verifyAssets('asset-identity-exit')});
  if(inventoryMismatch)throw Error('Unregistered/missing tests: '+JSON.stringify(state));
  await site?.finish();
  if(site)console.log('PILOT_HASHES',JSON.stringify({source:context.metrics.sourceBytes,assets:context.assets.metrics.bytes}));
  report.status='passed';
 }catch(error){report.status='failed';report.error=error.message;throw error;}
 finally{
  report.seconds=(performance.now()-started)/1000;report.orchestrationSeconds=report.seconds-stages.reduce((n,s)=>n+s.seconds,0);
  await writeFile(resolve(rootReport,'report.json'),JSON.stringify(report,null,2)+'\n');
  await run.finish(report.status);
  console.log(`Report: ${relative(project,rootReport)}/report.json (${report.seconds.toFixed(2)}s)`);
 }
 return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [mode,...args]=process.argv.slice(2),option=name=>{const i=args.indexOf('--'+name);return i<0?undefined:args[i+1];};
 const allowed=new Set(['--files','--match','--resume-from','--base','--domain','--pages-base','--report-dir','--concurrency','--offline','--list']);
 try{
  for(let i=0;i<args.length;i++){if(!allowed.has(args[i]))throw Error('Unknown option: '+args[i]);if(!['--offline','--list'].includes(args[i])&&(!args[++i]||args[i].startsWith('--')))throw Error('Missing option value');}
  await runChecks({mode,files:option('files'),match:option('match'),resumeFrom:option('resume-from'),base:option('base'),domain:option('domain'),pagesBase:option('pages-base')||process.env.PAGES_BASE||'/pilot-sim/',offline:args.includes('--offline'),list:args.includes('--list'),reportDir:option('report-dir'),concurrency:Number(option('concurrency')||2)});
 }catch(error){console.error(error);process.exitCode=1;}
}
