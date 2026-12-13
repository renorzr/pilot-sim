#!/usr/bin/env node
// Run against an isolated source snapshot, never the working or live public tree.
import {readFile,writeFile,rm,lstat,open,realpath,unlink} from 'node:fs/promises';
import {spawn,execFileSync} from 'node:child_process';
import {resolve,dirname,relative} from 'node:path';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {readLock,verifyLocal,project} from './asset-store.mjs';
import {CheckContext} from './lib/check-context.mjs';
import {sourceInputs} from './test-manifest.mjs';
import {evidenceDirectory, previousEvidenceDirectory} from './qa/run.mjs';
const args=process.argv.slice(2),option=name=>{const i=args.indexOf('--'+name);return i<0?undefined:args[i+1];};
const legacy=args.includes('--legacy');
const root=resolve(option('root')||''),repeats=Number(option('repeats')||3);
const startRepeat=Number(option('start-repeat')||1),modes=(option('modes')||'cold,warm').split(',');
const snapshots=resolve(project,'.cache/qa-benchmark-snapshots');
if(!option('root')||dirname(root)!==snapshots||!Number.isInteger(repeats)||repeats<1)throw Error('Use --root .cache/qa-benchmark-snapshots/SNAPSHOT [--out BATCH_PATH] [--repeats 3]');
if(!Number.isInteger(startRepeat)||startRepeat<1||new Set(modes).size!==modes.length||modes.some(mode=>!['cold','warm'].includes(mode)))throw Error('Invalid --start-repeat or --modes');
if(await realpath(root)!==root||execFileSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'}).trim()!==root)throw Error('Benchmark source must be its own canonical Git checkout');
if(args.includes('--resume'))throw Error('Use --resume-from <runId> to reuse a previous report in a new batch');
const resume=option('resume-from');
const out=await evidenceDirectory('benchmark','benchmark',{resume,output:option('out')});
const previousDir=resume&&await previousEvidenceDirectory(resume,'benchmark');
const cache=resolve(out,'cache'),lock=await readLock(root),context=new CheckContext(root);
let report={version:1,variant:legacy?'before':'after',source:legacy?'296093ebecaf79177a7cbb159d6f359b483140b1':undefined,cpuAffinity:execFileSync('taskset',['-pc',String(process.pid)],{encoding:'utf8'}).trim().replace(/^pid \d+/, 'benchmark'),condition:option('condition')||'exclusive machine',node:process.version,concurrency:2,sourceFingerprint:await context.fingerprint(sourceInputs,{},{contentOnly:true}),lockIdentity:await context.fingerprint(['ops/assets/store-lock.json'],{},{contentOnly:true}),environment:{NODE_ENV:process.env.NODE_ENV??null,VITE_BASE_PATH:'/'},osPageCache:'uncontrolled; no privileged cache drop',runs:[]};
if(previousDir){
 const previous=JSON.parse(await readFile(resolve(previousDir,'report.json'),'utf8'));
 if(previous.variant!==report.variant||previous.node!==report.node||previous.cpuAffinity!==report.cpuAffinity||
    previous.sourceFingerprint!==report.sourceFingerprint||previous.lockIdentity!==report.lockIdentity)throw Error('Resume conditions changed');
 for(const run of previous.runs)for(const stage of run.stages)for(const key of ['log','report','cases']){
  if(stage[key])stage[key]=relative(out,resolve(previousDir,stage[key]));
 }
 report=previous;
}
for(let repeat=startRepeat;repeat<startRepeat+repeats;repeat++)for(const mode of modes){
 if(report.runs.some(run=>run.repeat===repeat&&run.mode===mode))throw Error('Trial already recorded; do not overwrite evidence');
 const run={repeat,mode,startedAt:new Date().toISOString(),stages:[]};report.runs.push(run);
 if(mode==='cold'){
  // Refuse to remove any edited source bytes. Only locked, verified materialized
  // paths in this dedicated snapshot and this benchmark's own cache are reset.
  const mounts=(await readFile('/proc/self/mountinfo','utf8')).split('\n').filter(Boolean)
    .map(line=>line.split(' ')[4].replace(/\\([0-7]{3})/g,(_,code)=>String.fromCharCode(parseInt(code,8))));
  const existing=[];
  for(const pack of lock.packs){
   const path=resolve(root,'public',pack.prefix);
   const info=await lstat(path).catch(error=>{if(error.code!=='ENOENT')throw error;});
   if(!info)continue;
   if(!info.isDirectory()||await realpath(path)!==path||mounts.some(mount=>mount===path||mount.startsWith(path+'/')))
    throw Error('Unsafe benchmark asset directory: '+path);
   await verifyLocal({directory:root,lock,group:pack.prefix.slice(7,-1)});
   for(const file of pack.files){
    const asset=resolve(path,file.path);
    if(await realpath(dirname(asset))!==dirname(asset))throw Error('Unsafe benchmark asset path: '+asset);
    existing.push(asset);
   }
  }
  for(const path of existing)await unlink(path);
  await rm(cache,{recursive:true,force:true});
 }
 const started=performance.now();
 const pkg=JSON.parse(await readFile(resolve(root,'game/package.json')));
 const steps=[];
 if(legacy){
  steps.push({id:'download',command:[process.execPath,'ops/asset-store.mjs','pull'],cwd:root});
  steps.push({id:'python',command:['python3','-m','unittest','discover','-s','ops/tests','-p','test_*.py'],cwd:root});
  steps.push({id:'oss-tooling',command:[process.execPath,'--test','ops/tests/publish-oss-site.test.mjs'],cwd:root});
  for(const entry of ['test:flight','build']){
   let i=0;for(let command of pkg.scripts[entry].split(' && ')){
    const id=entry+'-'+String(++i).padStart(2,'0');
    const env=command.startsWith('NODE_ENV=test ')?{NODE_ENV:'test'}:{};
    command=command.replace('NODE_ENV=test ','').replace('node --test ',`node --test --test-concurrency=2 --test-reporter=${resolve(project,'ops/lib/timing-reporter.mjs')} `);
    steps.push({id,command:['bash','-c',command],cwd:resolve(root,'game'),env});
   }
  }
  steps.push({id:'sites',command:[process.execPath,'--test','tests/sites-worker.test.mjs'],cwd:resolve(root,'game')});
  steps.push({id:'pages',command:[process.execPath,'node_modules/vite/bin/vite.js','build','--base','/pilot-sim/'],cwd:resolve(root,'game')});
 }else for(const entry of ['release','quick','domain']){
  const path=resolve(root,'qa/runs',`benchmark-${repeat}-${mode}-${entry}-${randomUUID()}`);
  steps.push({id:entry,command:[process.execPath,'ops/run-checks.mjs',entry,'--report-dir',path,'--concurrency','2',...(entry==='domain'?['--domain','comms']:[])],cwd:root,report:relative(out,resolve(path,'report.json'))});
 }
 for(const step of steps){
  const path=resolve(out,`${repeat}-${mode}-${step.id}`),log=await open(path+'.log','w'),start=performance.now();let code;
  try{code=await new Promise((ok,fail)=>{const child=spawn('/usr/bin/time',['-v','-o',path+'.memory',...step.command],{cwd:step.cwd,env:{...process.env,...step.env,PILOT_QA_RUN_DIR:'',WORKBENCH_SOURCE_DIR:root,...(process.env.GITHUB_WORKSPACE?{GITHUB_WORKSPACE:root}:{}),VITE_BASE_PATH:'/',PILOT_ASSET_CACHE:cache,PATH:resolve(root,'game/node_modules/.bin')+':'+process.env.PATH,...(legacy?{PILOT_TEST_TRACE:'1',PILOT_TEST_TIMINGS:path+'-cases.json'}:{})},stdio:['ignore',log.fd,log.fd]});child.on('error',fail);child.on('exit',(code,signal)=>ok(code??(signal?1:0)));});}finally{await log.close();}
  const memory=await readFile(path+'.memory','utf8');
  run.stages.push({id:step.id,seconds:(performance.now()-start)/1000,code,rssKiB:+(memory.match(/Maximum resident set size \(kbytes\): (\d+)/)?.[1]||0),...(step.report?{report:step.report}:{}),log:relative(out,path+'.log'),...(step.id==='test:flight-18'?{cases:relative(out,path+'-cases.json')}:{})});
  await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(repeat,mode,step.id,run.stages.at(-1).seconds.toFixed(2),code);
  if(code!==0)throw Error('Benchmark failed: '+path+'.log');
 }
 run.seconds=(performance.now()-started)/1000;await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');
}
