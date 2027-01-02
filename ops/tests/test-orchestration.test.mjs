import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink,utimes,stat,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
import {CheckContext,topologicalTasks} from '../lib/check-context.mjs';
import {selectChanged,selectDomain,changedPaths,inventory} from '../lib/select-tests.mjs';
import {tasksFor,quickFiles,generators,flightChecks,testFiles,toolingFiles,sourceInputs,siteFile,allSuiteFiles} from '../test-manifest.mjs';
import {validateAircraftAtlas} from '../lib/aircraft-atlas-validation.mjs';
import {checkBuiltSite} from '../check-built-site.mjs';
import {scheduleTestFiles} from '../lib/run-test-files.mjs';
import {createHash} from 'node:crypto';
import {executeTasks,planSelection} from '../run-checks.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
async function fixture(fn){const dir=await mkdtemp(join(tmpdir(),'pilot-checks-'));try{await mkdir(join(dir,'ops'),{recursive:true});await fn(dir);}finally{await rm(dir,{recursive:true,force:true});}}
const task=(id,deps=[],extra={})=>({id,kind:'script',deps,inputs:['ops/input'],outputs:[],assertions:[id],...extra});

test('deployment runs only quick tests, prepares assets and verifies both fresh builds',()=>{
 const options={mode:'deploy',selection:{files:quickFiles,full:false},pagesBase:'/project/'};
 const {tasks,targets}=planSelection(options);
 const plan=topologicalTasks(tasks,targets);
 assert.deepEqual(plan.filter(t=>t.kind==='tests').map(t=>t.files),[quickFiles]);
 assert.deepEqual(plan.filter(t=>t.kind==='script').map(t=>t.script).sort(),[...generators].sort());
 assert.deepEqual(plan.filter(t=>t.kind!=='script').map(t=>t.id),['tests','assets','assets-final','build-oss','sites-oss','build-pages','sites-pages']);
 for(const [suffix,base] of [['oss','/'],['pages','/project/']]){
  for(const kind of ['build','sites']){
   const task=plan.find(t=>t.id===kind+'-'+suffix);
   assert.equal(task.base,base);
   assert.equal(task.output,'game/dist/'+suffix);
   if(kind==='sites')assert.deepEqual(task.files,[siteFile]);
  }
 }
 assert.throws(()=>planSelection({...options,inventoryMismatch:true}),/inventory/);
 assert.throws(()=>planSelection({...options,selection:{full:true}}),/bounded/);
});

test('release graph schedules every common check and asset preparation once; all gates are retained',async()=>{
 const tasks=tasksFor({release:true,build:true});const plan=topologicalTasks(tasks,['tests','python','tooling','sites-oss','sites-pages']);
 assert.equal(new Set(plan.map(t=>t.id)).size,plan.length);assert.equal(plan.filter(t=>t.kind==='assets').length,1);
 for(const check of flightChecks)assert.equal(plan.filter(t=>t.id===check).length,1);
 assert(plan.some(t=>t.id==='python'));assert(plan.some(t=>t.id==='tooling'));assert(plan.find(t=>t.id==='python').inputs.includes('.github'));assert(plan.find(t=>t.id==='ops/check-aircraft-liveries.mjs').inputs.includes('LICENSES'));
 assert.notEqual(plan.find(t=>t.id==='build-oss').output,plan.find(t=>t.id==='build-pages').output);
 const old=JSON.parse(await readFile(new URL('../fixtures/pre-orchestration-tests.json',import.meta.url),'utf8')).files;
 // The archived matrix is a lower bound; newly registered regressions must
 // join the release without rewriting the historical inventory fixture.
 const current=testFiles.map(t=>t.file);
 assert.deepEqual(current.filter(file=>old.includes(file)),old,'release retains the entire original file matrix');
 assert.equal(new Set(current).size,current.length,'registered flight files are unique');
 assert.equal(testFiles.find(t=>t.file==='game/tests/lateral-navigation.test.mjs')?.domain,'flight','integrated navigation regression stays in the flight matrix');
});
test('cycles, unknown dependencies and duplicate IDs fail before any task executes',()=>{
 assert.throws(()=>topologicalTasks([task('a',['b']),task('b',['a'])],['a']),/cycle/);
 assert.throws(()=>topologicalTasks([task('a',['missing'])],['a']),/Unknown/);
 assert.throws(()=>topologicalTasks([task('a'),task('a')],['a']),/Duplicate/);
});
test('a shared graph executes once; a fresh invocation still validates, and failures do not become passes',()=>fixture(async dir=>{
 await writeFile(join(dir,'ops/input'),'one');const c=new CheckContext(dir),calls=[];const tasks=[task('check'),task('test',['check']),task('build',['check'])];
 const action=async t=>calls.push(t.id);
 await executeTasks(tasks,['test','build'],c,action,{env:{}});assert.deepEqual(calls,['check','test','build']);
 await executeTasks(tasks,['test','build'],c,action,{env:{}});assert.equal(calls.length,3);
 await writeFile(join(dir,'ops/input'),'two');await executeTasks(tasks,['test','build'],c,action,{env:{}});assert.equal(calls.length,6);
 await executeTasks(tasks,['test','build'],new CheckContext(dir),action,{env:{}});assert.equal(calls.length,9);
 const failed=new CheckContext(dir);await assert.rejects(executeTasks(tasks,['build'],failed,async()=>{throw Error('injected failure');},{env:{}}),/injected/);assert.equal(failed.results.size,0);
}));
test('input, configuration, runtime environment and generated output identities invalidate results',()=>fixture(async dir=>{
 await writeFile(join(dir,'ops/input'),'one');const c=new CheckContext(dir);let count=0;
 const t=task('validate');const run=env=>c.run({...t,env},async()=>++count);
 assert.equal(await run({BASE:'/'}),1);assert.equal(await run({BASE:'/'}),1);assert.equal(c.metrics.sourceHashes,1);assert.equal(c.metrics.sourceHits,1);assert.equal(await run({BASE:'/prefix/'}),2);
 const time=(await stat(join(dir,'ops/input'))).mtime;await writeFile(join(dir,'ops/input'),'two');await utimes(join(dir,'ops/input'),time,time);assert.equal(await run({BASE:'/prefix/'}),3);assert.equal(c.metrics.sourceHashes,2);
 const graph=[task('generate',[],{outputs:['public/output']}),task('consume',['generate'])];let generated=0,consumed=0;
 const action=async t=>{if(t.id==='generate'){generated++;await mkdir(join(dir,'public'),{recursive:true});await writeFile(join(dir,'public/output'),'generated');}else consumed++;};
 await executeTasks(graph,['consume'],c,action,{env:{}});await writeFile(join(dir,'public/output'),'tampered');await executeTasks(graph,['consume'],c,action,{env:{}});
 const oldConfig=await c.fingerprint(sourceInputs);await mkdir(join(dir,'.github/workflows'),{recursive:true});await writeFile(join(dir,'.github/workflows/pages.yml'),'changed workflow');assert.notEqual(await c.fingerprint(sourceInputs),oldConfig);
 assert.equal(generated,2);assert.equal(await readFile(join(dir,'public/output'),'utf8'),'generated');assert.equal(consumed,2,'replaced output identity conservatively revalidates downstream results');
}));
test('manifest inventory is complete and every supported domain is selectable',async()=>{
 assert.deepEqual(await inventory(root),{unregistered:[],missing:[]});for(const d of ['flight','comms','aircraft','scenery','history','presentation','tooling'])assert(selectDomain(d).length>0);assert.throws(()=>selectDomain('unknown'),/Unknown/);
});
test('shared dependencies, unknown paths, deleted paths and unavailable bases conservatively choose full',async()=>{
 for(const paths of [['game/src/sim/aerodynamics.js'],['game/src/missions/airline.js'],['game/src/terrain/city-obstacles.js'],['unknown.file'],['game/src/nonexistent.js']])assert((await selectChanged(root,{paths})).full,paths.join());
 assert((await selectChanged(root,{base:'not-a-real-base'})).full);assert.equal((await selectChanged(root,{paths:[]})).files.length,0);
 const direct=await selectChanged(root,{paths:['game/tests/urls.test.mjs']});assert(!direct.full,direct.reason);assert(direct.files.includes('game/tests/urls.test.mjs'));assert(direct.files.length<testFiles.length);
 const indirect=await selectChanged(root,{paths:['game/src/comms/phrases.js']});assert(indirect.files.includes('game/tests/pilot-voices.test.mjs'));
});
test('unregistered tests force a full selection rather than disappearing',()=>fixture(async dir=>{
 await mkdir(join(dir,'game/tests'),{recursive:true});await mkdir(join(dir,'ops/tests'));await writeFile(join(dir,'game/tests/new.test.mjs'),'');
 const selected=await selectChanged(dir,{paths:['game/tests/new.test.mjs']});assert(selected.full);assert.match(selected.reason,/inventory/);
}));
test('git selection includes additions, deletions, both rename paths and untracked files, including spaces',()=>fixture(async dir=>{
 const git=args=>execFileSync('git',args,{cwd:dir,encoding:'utf8'});git(['init','-q']);git(['config','user.email','tests@example.test']);git(['config','user.name','Tests']);
 await writeFile(join(dir,'old name'),'same');await writeFile(join(dir,'deleted'),'delete');git(['add','.']);git(['commit','-qm','base']);const base=git(['rev-parse','HEAD']).trim();
 await rename(join(dir,'old name'),join(dir,'new name'));await rm(join(dir,'deleted'));await writeFile(join(dir,'addition'),'add');git(['add','.']);await writeFile(join(dir,'untracked'),'new');
 assert.deepEqual(changedPaths(dir,base).paths.sort(),['addition','deleted','new name','old name','untracked']);
}));

test('consolidated atlas validator preserves every byte assertion and CLI rejects unsupported arguments',()=>{
 const bytes=Buffer.alloc(44);Buffer.from([171,75,84,88,32,50,48,187,13,10,26,10]).copy(bytes);bytes.writeUInt32LE(2048,20);bytes.writeUInt32LE(2048,24);bytes.writeUInt32LE(12,40);
 const record=data=>({bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});
 assert.doesNotThrow(()=>validateAircraftAtlas(bytes,record(bytes),2048));
 assert.throws(()=>validateAircraftAtlas(bytes,{...record(bytes),bytes:45},2048),/length/);
 assert.throws(()=>validateAircraftAtlas(bytes,{...record(bytes),sha256:'0'.repeat(64)},2048),/SHA/);
 for(const [offset,expected]of [[0,/magic/],[20,/width/],[24,/height/],[40,/mip/]]){const bad=Buffer.from(bytes);bad[offset]^=1;assert.throws(()=>validateAircraftAtlas(bad,record(bad),2048),expected);}
 const result=spawnSync(process.execPath,['ops/check-aircraft-liveries.mjs','--unsupported'],{cwd:root,encoding:'utf8'});assert.equal(result.status,1);assert.match(result.stderr,/Usage/);
});

test('longest route matrices start first without adding or removing files or sharing processes',()=>{
 const files=['game/tests/urls.test.mjs','game/tests/lga.test.mjs','game/tests/world-airports.test.mjs','game/tests/airline-aircraft.test.mjs'];
 assert.deepEqual(scheduleTestFiles(files),['game/tests/world-airports.test.mjs','game/tests/airline-aircraft.test.mjs','game/tests/lga.test.mjs','game/tests/urls.test.mjs']);assert.deepEqual([...files].sort(),scheduleTestFiles(files).sort());
});
test('programmatic runner propagates child failures and preserves per-file global isolation',()=>fixture(async dir=>{
 const a=join(dir,'a.test.mjs'),b=join(dir,'b.test.mjs');
 await writeFile(a,`import test from 'node:test';import assert from 'node:assert/strict';test('a',()=>{assert.equal(globalThis.shared,undefined);globalThis.shared=1;});`);
 await writeFile(b,`import test from 'node:test';import assert from 'node:assert/strict';test('b',()=>{assert.equal(globalThis.shared,undefined);});`);
 const runner=resolve(root,'ops/lib/run-test-files.mjs'),env={...process.env};delete env.NODE_TEST_CONTEXT;let result=spawnSync(process.execPath,[runner,'2',a,b],{cwd:dir,encoding:'utf8',env});assert.equal(result.status,0,result.stderr+result.stdout);assert.match(result.stdout,/Tests: 2, failed: 0/);
 await writeFile(b,`import test from 'node:test';import assert from 'node:assert/strict';test('injected defect',()=>{assert.equal(1,2);});`);
 result=spawnSync(process.execPath,[runner,'2',a,b],{cwd:dir,encoding:'utf8',env});assert.equal(result.status,1);assert.match(result.stdout,/injected defect/);
}));

test('both artifact bases resolve entries and dynamic chunks; wrong bases and missing chunks fail',()=>fixture(async dir=>{
 await mkdir(join(dir,'client/assets'),{recursive:true});await mkdir(join(dir,'server'));await mkdir(join(dir,'.openai'));
 await writeFile(join(dir,'server/index.js'),'worker');await writeFile(join(dir,'.openai/hosting.json'),'{}');await writeFile(join(dir,'client/assets/app.js'),`import('./child.js');`);await writeFile(join(dir,'client/assets/child.js'),'export const ready=true;');
 for(const base of ['/','/pilot-sim/']){await writeFile(join(dir,'client/index.html'),`<script src="${base}assets/app.js"></script>`);await checkBuiltSite({directory:dir,base});}
 await writeFile(join(dir,'client/index.html'),'<script src="/assets/app.js"></script>');await assert.rejects(checkBuiltSite({directory:dir,base:'/pilot-sim/'}),/Wrong asset base/);
 await writeFile(join(dir,'client/index.html'),'<script src="/pilot-sim/assets/app.js"></script>');await rm(join(dir,'client/assets/child.js'));await assert.rejects(checkBuiltSite({directory:dir,base:'/pilot-sim/'}),/child.js/);
}));

test('AST selection handles cyclic transitive imports and falls back on syntax or computed dependencies',()=>fixture(async dir=>{
 for(const file of new Set([...testFiles.map(t=>t.file),...toolingFiles,'game/tests/sites-worker.test.mjs'])){await mkdir(join(dir,file,'..'),{recursive:true});await writeFile(join(dir,file),'');}
 await mkdir(join(dir,'game/src'),{recursive:true});
 await writeFile(join(dir,'game/tests/urls.test.mjs'),"import '../src/a.js';");await writeFile(join(dir,'game/tests/frame-loop.test.mjs'),"import '../src/b.js';");
 await writeFile(join(dir,'game/src/a.js'),"import './b.js';import './leaf.js';");await writeFile(join(dir,'game/src/b.js'),"import './a.js';");await writeFile(join(dir,'game/src/leaf.js'),'export const value=1;');
 const selected=await selectChanged(dir,{paths:['game/src/leaf.js']});assert(!selected.full,selected.reason);assert.deepEqual(selected.files.sort(),['game/tests/frame-loop.test.mjs','game/tests/urls.test.mjs']);
 await writeFile(join(dir,'game/tests/frame-loop.test.mjs'),"const url=new URL('../src/panel.jsx',import.meta.url);");await writeFile(join(dir,'game/src/panel.jsx'),'export const panel=<div/>;');const textDependency=await selectChanged(dir,{paths:['game/src/panel.jsx']});assert(!textDependency.full,textDependency.reason);assert(textDependency.files.includes('game/tests/frame-loop.test.mjs'));
 for(const invalid of ["await import('./'+name);","import ???",'require(variable);',"import '@unknown/alias';","import '#internal-alias';"]){await writeFile(join(dir,'game/tests/urls.test.mjs'),invalid);const result=await selectChanged(dir,{paths:['game/src/leaf.js']});assert(result.full,result.reason);assert.match(result.reason,/fallback/);}
}));

test('registered hosting changes are selected with their actual build prerequisites',async()=>{
 const selected=await selectChanged(root,{paths:[siteFile]});assert(selected.files.includes(siteFile),selected.reason);
 const plan=planSelection({mode:'changed',selection:selected});const ordered=topologicalTasks(plan.tasks,plan.targets);
 assert(ordered.some(t=>t.id==='build-oss'));assert(ordered.some(t=>t.id==='sites-oss'));
 assert(ordered.findIndex(t=>t.id==='build-oss')<ordered.findIndex(t=>t.id==='sites-oss'));
 assert(!ordered.find(t=>t.id==='tests')?.files.includes(siteFile),'artifact-dependent worker tests run after the build');
 assert(selectDomain('hosting').includes(siteFile));
});
test('full and every conservative fallback cover ALL registered files and both hosting bases',()=>{
 for(const mode of ['full','changed']){
  const plan=planSelection({mode,selection:{files:allSuiteFiles,full:true,reason:'full/fallback'}}),ordered=topologicalTasks(plan.tasks,plan.targets);
  const covered=new Set(ordered.filter(t=>t.kind==='tests').flatMap(t=>t.files));if(ordered.some(t=>t.kind==='sites'))covered.add(siteFile);
  for(const file of allSuiteFiles)assert(covered.has(file),mode+': '+file);
  for(const id of ['python','tooling','sites-oss','sites-pages'])assert(ordered.some(t=>t.id===id),mode+': '+id);
 }
});

test('nested and alternate-extension test files cannot hide outside the explicit inventory',()=>fixture(async dir=>{
 for(const file of allSuiteFiles){await mkdir(join(dir,file,'..'),{recursive:true});await writeFile(join(dir,file),'');}
 const extra=['game/tests/nested/new.test.mjs','game/tests/nested/new.test.js','ops/tests/nested/new.spec.cjs'];
 for(const file of extra){await mkdir(join(dir,file,'..'),{recursive:true});await writeFile(join(dir,file),'throw Error("unregistered");');}
 const found=await inventory(dir);assert.deepEqual(found.unregistered,extra.sort());
 const selected=await selectChanged(dir,{paths:[extra[0]]});assert(selected.full);for(const file of extra)assert(selected.files.includes(file));
}));

import {focusedFiles,selectImpact,workerCount,checkpointKey,resumeFiles,saveProgress} from '../lib/impact.mjs';
test('impact mode never escalates mixed or uncertain changes into a release',async()=>{
 for(const paths of [['game/src/flight.js'],['unknown'],['game/src/airports/hongkong-deleted.js'],['README.md','ops/unknown.mjs']])
  await assert.rejects(selectImpact(root,{paths}),/No automatic full regression/);
 const urls=await selectImpact(root,{paths:['game/src/urls.js']});
 assert.deepEqual(urls.files,['game/tests/urls.test.mjs','game/tests/asset-store.test.mjs']);
 const hk=['hongkong-layouts','hongkong-scenery','city-persistent-cache','hongkong-flight'].map(f=>'game/tests/'+f+'.test.mjs');
 assert.deepEqual(focusedFiles('game/src/airports/hongkong-buildings.js',hk),hk);
 assert.equal(focusedFiles('game/src/airports/hongkong-buildings.js',[]),null);
 const docs=await selectImpact(root,{paths:['docs/TESTING.md']});
 assert.deepEqual(docs.files,[]);
 const selected=await selectImpact(root,{paths:['ops/run-checks.mjs','docs/TESTING.md','game/tests/urls.test.mjs']});
 assert.deepEqual(selected.files,['ops/tests/test-orchestration.test.mjs','game/tests/urls.test.mjs']);
 const plan=planSelection({mode:'impact',selection:selected});
 assert.deepEqual(topologicalTasks(plan.tasks,plan.targets).map(t=>t.id),['tests']);
 assert(!plan.wantsAssets);
 assert.throws(()=>planSelection({mode:'impact',selection:selected,inventoryMismatch:true}),/inventory/);
 await assert.rejects(selectImpact(root,{files:'garbage'}),/registered/);
 await assert.rejects(selectImpact(root,{files:siteFile}),/hosting/);
 await assert.rejects(selectImpact(root,{files:allSuiteFiles.filter(f=>f!==siteFile).slice(0,13).join(',')}),/at most/);
 assert.equal(workerCount(4,4),2);assert.equal(workerCount(2,1),1);assert.equal(workerCount(4,8),4);
 assert.throws(()=>workerCount(0,4));
});
test('development resume requires identical bytes, selection, environment and valid passed files',()=>fixture(async dir=>{
 const input=join(dir,'ops/input'),ctx=new CheckContext(dir);
 const key=(selection='a',env={})=>checkpointKey(ctx,['ops'],selection,2,env);
 await writeFile(input,'same');const before=await key();
 await saveProgress(join(dir,'progress.json'),before,['a']);
 await writeFile(input,'same');
 assert.equal(await key('a',{CODEX_TOOL_CALL_ID:'transient'}),before);
 assert.deepEqual(await resumeFiles(dir,await key(),['a','b']),['a']);
 await assert.rejects(resumeFiles(dir,before,['b']),/Invalid/);
 assert.notEqual(await key('b'),before);
 assert.notEqual(await key('a',{VITE_BASE_PATH:'different'}),before);
 await writeFile(input,'edit');
 await assert.rejects(resumeFiles(dir,await key(),['a']),/inputs changed/);
}));
test('an interrupted or failed batch only credits completed passing files; unmatched filters fail',()=>fixture(async dir=>{
 const good=join(dir,'good.mjs'),bad=join(dir,'bad.mjs'),progress=join(dir,'progress.json');
 await writeFile(good,"import test from 'node:test'; test('LAX.1',()=>{});");
 await writeFile(bad,"import test from 'node:test'; test('fails',()=>{throw Error('intended')});");
 const invoke=(match,...files)=>spawnSync(process.execPath,[join(root,'ops/lib/run-test-files.mjs'),'1',...files],{
  encoding:'utf8',env:{...process.env,NODE_TEST_CONTEXT:undefined,PILOT_MATCH:match,PILOT_PROGRESS:progress,PILOT_TEST_TIMINGS:''},
 });
 await saveProgress(progress,'batch',[]);
 const result=invoke('',good,bad);
 assert.equal(result.status,1);
 assert.deepEqual(await resumeFiles(dir,'batch',[good,bad]),[good],result.stderr);
 await saveProgress(progress,'filtered',[]);
 assert.equal(invoke('LAX.*',good).status,1);
 assert.deepEqual(await resumeFiles(dir,'filtered',[good]),[]);
 assert.equal(invoke('LAX.1',good).status,0);
 assert.deepEqual(await resumeFiles(dir,'filtered',[good]),[good]);
}));

test('local HTTP checks follow CSS URLs and require the locked pack version in JS and on disk',()=>fixture(async dir=>{
 const root=join(dir,'client'),pack='packs/cities/test/'+'a'.repeat(64)+'/',path='_flight-assets/'+pack+'media file';
 const check=()=>checkBuiltSite({directory:dir,base:'/',records:[{path,bytes:4}]});
 for(const folder of ['server','.openai','client/assets','client/_flight-assets/'+pack])await mkdir(join(dir,folder),{recursive:true});
 await writeFile(join(dir,'server/index.js'),'worker');await writeFile(join(dir,'.openai/hosting.json'),'{}');
 await writeFile(join(root,'index.html'),'<script src="/assets/app.js"></script>');
 await writeFile(join(root,'assets/app.js'),'const origin="/_flight-assets"');
 await assert.rejects(check(),/locked pack routes/);
 await writeFile(join(root,'assets/app.js'),'const url="/_flight-assets/'+pack+'"');
 await assert.rejects(check(),/Invalid versioned asset/);
 await writeFile(join(root,path),'city');
 await writeFile(join(root,'assets/app.css'),'a{background:url("./img.png")}');
 await assert.rejects(check(),/img.png/);
 await writeFile(join(root,'assets/img.png'),'image');await check();
}));

test('local generator hits require stable transitive inputs, complete output and a successful run',()=>fixture(async dir=>{
 const {GeneratorCache}=await import('../lib/generator-cache.mjs');
 const {writeGenerated}=await import('../lib/generated-file.mjs');
 const script='ops/build-cockpit-fcu-frame.mjs';
 const task=tasksFor({build:true}).find(t=>t.id===script);
 const outputs=task.outputs.map(path=>join(dir,path));
 assert(outputs.length>=2,'cockpit cache test requires multiple outputs');
 const [output]=outputs,input=join(dir,task.inputs[0]),helper=join(dir,'ops/transitive.mjs');
 for(const path of outputs)await mkdir(dirname(path),{recursive:true});
 await writeFile(join(dir,script),"import './transitive.mjs'");
 await writeFile(helper,'export default 1');
 await writeFile(input,'base');
 let calls=0;
 const run=action=>new GeneratorCache(new CheckContext(dir)).execute(task,async()=>{
  calls++;
  for(const path of outputs)await writeGenerated(path,'original');
  await action?.();
 });
 await run();const first=await stat(output,{bigint:true});
 assert((await run()).reused);
 assert.equal(calls,1);
 await writeFile(helper,'export default 2');await run();
 assert.equal((await stat(output,{bigint:true})).ctimeNs,first.ctimeNs);
 assert.equal(calls,2);
 for(const path of outputs){
  const before=calls;
  await rm(path);await run();
  assert.equal(calls,before+1,`missing output: ${path}`);
  assert.equal(await readFile(path,'utf8'),'original');
  // Use a whole second so utimes can restore the exact mtime after an equal-size edit.
  const stamp=1700000000;
  await utimes(path,stamp,stamp);
  assert((await run()).reused);
  await writeFile(path,'tampered');await utimes(path,stamp,stamp);
  await run();
  assert.equal(calls,before+2,`tampered output: ${path}`);
  assert.equal(await readFile(path,'utf8'),'original');
 }
 const afterOutputChecks=calls;
 const receipt=join(dir,'.cache/local-deploy/generator-build-cockpit-fcu-frame.mjs.json');
 await writeFile(receipt,'{');await run();
 await writeFile(input,'new');
 await assert.rejects(run(()=>{throw Error('interrupted');}),/interrupted/);
 await assert.rejects(stat(receipt),/ENOENT/);
 await assert.rejects(run(()=>writeFile(input,'changed during run')),/Inputs changed/);
 await assert.rejects(stat(receipt),/ENOENT/);
 await run();assert((await run()).reused);
 await writeFile(join(dir,script),'await import(variable)');
 await run();await run();
 assert.equal(calls,afterOutputChecks+6);
 await assert.rejects(stat(receipt),/ENOENT/);
}));

test('changed generated bytes detach from object links and keep the previous object intact',()=>fixture(async dir=>{
 const {writeGenerated}=await import('../lib/generated-file.mjs');
 const output=join(dir,'generated'),object=join(dir,'object');
 await writeFile(object,'locked');await symlink(object,output);
 await writeGenerated(output,'locked');
 assert.equal((await stat(output)).ino,(await stat(object)).ino);
 await writeGenerated(output,'edited');
 assert.equal(await readFile(object,'utf8'),'locked');
 assert.equal(await readFile(output,'utf8'),'edited');
 assert.notEqual((await stat(output)).ino,(await stat(object)).ino);
}));

test('layout cache accounts for extra files but does not claim the ground compiler’s stands',()=>fixture(async dir=>{
 const {GeneratorCache}=await import('../lib/generator-cache.mjs');
 const {standDirectory}=await import('../test-manifest.mjs');
 const script='ops/compile-hongkong-layouts.mjs';
 const task=tasksFor({build:true}).find(t=>t.id===script);
 await writeFile(join(dir,script),'export default 1');
 const [metadata,city,audio]=task.outputs.map(path=>join(dir,path));
 const extra=join(city,'unexpected');
 let calls=0;
 const run=()=>new GeneratorCache(new CheckContext(dir)).execute(task,async()=>{
  calls++;
  for(const path of [join(metadata,'..'),city,audio])await mkdir(path,{recursive:true});
  await writeFile(metadata,'layout');
  await writeFile(join(city,'airport.json'),'airport');
  await writeFile(join(audio,'cue'),'cue');
  await rm(extra,{force:true});
 });
 await run();
 await mkdir(join(dir,standDirectory),{recursive:true});
 await writeFile(join(dir,standDirectory,'ground.json'),'stand');
 assert((await run()).reused);
 await writeFile(extra,'foreign');await run();
 assert.equal(calls,2);
 await rm(join(audio,'cue'));await run();
 assert.equal(calls,3);assert((await run()).reused);
}));
