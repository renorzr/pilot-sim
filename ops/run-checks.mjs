#!/usr/bin/env node
import {spawn,execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile,open} from 'node:fs/promises';
import {resolve,dirname,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {tasksFor,testFiles,quickFiles,sourceInputs,toolingFiles,siteFile,allSuiteFiles} from './test-manifest.mjs';
import {CheckContext,topologicalTasks} from './lib/check-context.mjs';
import {selectChanged,selectDomain,inventory} from './lib/select-tests.mjs';
import {materialize,verifyLocal} from './asset-store.mjs';
import {checkBuiltSite} from './check-built-site.mjs';
const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
// Hash environment values locally; only the digest is retained. Never emit
// credentials or environment dumps into reports. Unknown env inputs conservatively
// invalidate rather than silently reusing a check with a changed tool context.
const resultEnvironment=()=>Object.fromEntries(Object.entries(process.env).filter(([key])=>!['PILOT_TEST_TIMINGS','PILOT_FIXTURE_TIMINGS'].includes(key)));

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
 const complete=mode==='release'||mode==='full'||mode==='changed'&&selection.full||Boolean(inventoryMismatch);
 const hosting=selection.files.includes(siteFile);
 const build=complete||hosting||['build','sites'].includes(mode);
 const wantsAssets=build||(mode!=='quick'&&selection.files.length>0&&!(mode==='domain'&&domain==='tooling'));
 const files=selection.files.filter(file=>file!==siteFile&&(!complete||!toolingFiles.includes(file)));
 const checkDomains=!build&&!selection.full&&['domain','changed','af447'].includes(mode)?[...new Set(files.map(file=>testFiles.find(t=>t.file===file)?.domain||'tooling'))]:undefined;
 const tasks=tasksFor({checkDomains,files,build,release:complete,quick:!wantsAssets,base,pagesBase});
 const targets=complete?['tests','python','tooling','sites-oss','sites-pages']:mode==='build'?['build-oss']:mode==='sites'?['sites-oss']:hosting?[...(files.length?['tests']:[]),'sites-oss']:['tests'];
 return {tasks,targets,wantsAssets,complete};
}

export async function runChecks({mode='full',base,domain,pagesBase=process.env.PAGES_BASE||'/pilot-sim/',offline=false,reportDir,concurrency=2,list=false}={}){
 if(!['quick','domain','changed','full','flight','build','sites','release','af447'].includes(mode))throw Error('Unknown mode: '+mode);
 if(!Number.isInteger(concurrency)||concurrency<1||concurrency>4)throw Error('concurrency must be 1..4');
 const release=mode==='release',quick=mode==='quick';
 let selection={files:testFiles.map(t=>t.file),full:true,reason:'full regression'};
 if(mode==='full')selection.files=allSuiteFiles;
 if(quick)selection={files:quickFiles,full:false,reason:'quick contract and state checks'};
 if(mode==='domain')selection={files:selectDomain(domain),full:false,reason:'domain '+domain};
 if(mode==='changed')selection=await selectChanged(project,{base});
 if(mode==='af447')selection={files:testFiles.filter(t=>t.file.includes('/af447')).map(t=>t.file),full:false,reason:'AF447 compatibility entry'};
 const state=await inventory(project);
 // Fallback means EXECUTING newly discovered tests too, never silently omitting
 // a test. CI then fails inventory validation until it is explicitly registered.
 const inventoryMismatch=state.unregistered.length||state.missing.length;
 if(inventoryMismatch){selection={files:[...new Set([...allSuiteFiles,...state.unregistered])].filter(f=>!state.missing.includes(f)),full:true,reason:'manifest inventory mismatch'};}
 if(['build','sites'].includes(mode)&&!inventoryMismatch)selection.files=[];
 console.log('Selection:',selection.reason,`(${selection.files.length} files)`);
 const rootReport=resolve(reportDir||resolve(project,'qa/testing/runs',new Date().toISOString().replaceAll(':','-')));
 await mkdir(rootReport,{recursive:true});
 const context=new CheckContext(project),stages=[];const started=performance.now();
 const {tasks,targets,wantsAssets}=planSelection({mode,selection,domain,inventoryMismatch,base:process.env.VITE_BASE_PATH||'/',pagesBase});
 if(list){const plan=topologicalTasks(tasks,targets);console.log(JSON.stringify({selection,tasks:plan},null,2));return {selection,tasks:plan};}
 const report={version:1,mode,node:process.version,concurrency,selection,stages,assetMetrics:context.assets.metrics,taskMetrics:context.metrics};
 async function command(id,args,{cwd=project,env={}}={}){
  const logPath=resolve(rootReport,id.replaceAll('/','_')+'.log'),memoryPath=logPath+'.memory';
  const log=await open(logPath,'w');
  try{
   const code=await new Promise((ok,fail)=>{
    const child=spawn('/usr/bin/time',['-v','-o',memoryPath,...args],{cwd,env:{...process.env,...env},stdio:['ignore',log.fd,log.fd]});
    child.on('error',fail);child.on('exit',(code,signal)=>ok(code??(signal?128:1)));
   });
   const text=await readFile(memoryPath,'utf8'),rssKiB=+((text.match(/Maximum resident set size \(kbytes\): (\d+)/)||[])[1]||0);
   if(code!==0){console.error((await readFile(logPath,'utf8')).slice(-18000));throw Error(`${id} exited ${code}; log: ${logPath}`);}
   return {log:relative(project,logPath),rssKiB};
  }finally{await log.close();}
 }
 const node=(id,args,options)=>command(id,[process.execPath,...args],options);
 async function perform(task){
  const start=performance.now();let details={};
  try{
   if(task.kind==='assets'){
    const prepareStart=performance.now();details.preparation=await materialize({offline:!release||offline,context:context.assets});details.preparationSeconds=(performance.now()-prepareStart)/1000;
    const verifyStart=performance.now();await verifyLocal({context:context.assets});details.verificationSeconds=(performance.now()-verifyStart)/1000;
   }else if(task.kind==='verify')await verifyLocal({context:context.assets});
   else if(task.kind==='script')details=await node(task.id,[task.script]);
   else if(task.kind==='tests'){
    if(task.files.length)details=await node(task.id,['ops/lib/run-test-files.mjs',String(concurrency),...task.files],{env:{NODE_ENV:'test',PILOT_TEST_TIMINGS:resolve(rootReport,task.id+'-cases.json'),PILOT_FIXTURE_TIMINGS:resolve(rootReport,task.id+'-fixtures')}});
   }else if(task.kind==='build'){
    details=await node(task.id,['node_modules/vite/bin/vite.js','build','--base',task.base,'--outDir',relative(resolve(project,'game'),resolve(project,task.output,'client'))],{cwd:resolve(project,'game')});
    await node(task.id+'-adapter',['game/scripts/prepare-sites-build.mjs','--dist',task.output]);
   }else if(task.kind==='sites'){
    details=await node(task.id,['--test',...task.files],{env:{PILOT_SITE_DIST:resolve(project,task.output)}});
    await checkBuiltSite({directory:resolve(project,task.output),base:task.base});
   }else if(task.kind==='python')details=await command(task.id,['python3','-m','unittest','discover','-s','ops/tests','-p','test_*.py']);
   else throw Error('Unsupported task kind: '+task.kind);
   stages.push({id:task.id,seconds:(performance.now()-start)/1000,status:'passed',...details});
   console.log(`${task.id}: ${stages.at(-1).seconds.toFixed(2)}s`);
  }catch(error){stages.push({id:task.id,seconds:(performance.now()-start)/1000,status:'failed',error:error.message});throw error;}
 }
 try{
  await executeTasks(tasks,targets,context,perform);
  // Recheck logical paths and current identities after all potentially mutating
  // children. A source/cache edit during a run cannot be hidden by task memoization.
  if(wantsAssets){const exitStart=performance.now();await verifyLocal({context:context.assets});stages.push({id:'asset-identity-exit',status:'passed',seconds:(performance.now()-exitStart)/1000});}
  if(inventoryMismatch)throw Error('Unregistered/missing tests: '+JSON.stringify(state));
  report.status='passed';
 }catch(error){report.status='failed';report.error=error.message;throw error;}
 finally{
  report.seconds=(performance.now()-started)/1000;report.orchestrationSeconds=report.seconds-stages.reduce((n,s)=>n+s.seconds,0);
  await writeFile(resolve(rootReport,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(`Report: ${relative(project,rootReport)}/report.json (${report.seconds.toFixed(2)}s)`);
 }
 return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [mode,...args]=process.argv.slice(2),option=name=>{const i=args.indexOf('--'+name);return i<0?undefined:args[i+1];};
 const allowed=new Set(['--base','--domain','--pages-base','--report-dir','--concurrency','--offline','--list']);
 try{
  for(let i=0;i<args.length;i++){if(!allowed.has(args[i]))throw Error('Unknown option: '+args[i]);if(!['--offline','--list'].includes(args[i])&&(!args[++i]||args[i].startsWith('--')))throw Error('Missing option value');}
  await runChecks({mode,base:option('base'),domain:option('domain'),pagesBase:option('pages-base')||process.env.PAGES_BASE||'/pilot-sim/',offline:args.includes('--offline'),list:args.includes('--list'),reportDir:option('report-dir'),concurrency:Number(option('concurrency')||2)});
 }catch(error){console.error(error);process.exitCode=1;}
}
