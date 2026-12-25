import {createHash} from 'node:crypto';
import {constants,readlinkSync} from 'node:fs';
import {cp,mkdir,readFile,readdir,rm,lstat,symlink,realpath} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {receipt,seal,workspaceCache,assetReceipt} from './asset-cache.mjs';
export {receipt,seal};
import {isDeepStrictEqual} from 'node:util';
import {createRequire} from 'node:module';
import {readLock,objectKey,routeModule,selected,concurrent} from '../asset-store.mjs';
import {sourceDependencies} from './select-tests.mjs';
import {GeneratorCache} from './generator-cache.mjs';
import {generatorInputs} from '../test-manifest.mjs';
import {inventory,publicFiles,syncMedia} from './site-files.mjs';
import {viteFingerprint} from './vite-inputs.mjs';
import {timer} from './deploy-metrics.mjs';

const namespace='_flight-assets';
const stable={contentOnly:true,allEntries:true,portable:true};

// Only audited default read-only invocations may reuse results. They run after
// generators and before the final independent asset and site checks.
const cities=new Set(['xiaoshan','changi','jfk','kansai','daxing','shuangliu'].map(id=>'ops/check-'+id+'-city-data.mjs'));
const roads=new Set(['ops/check-woodlands.mjs','ops/check-road-traffic.mjs','ops/check-regional-traffic.mjs']);
// These scripts read data via dynamic URLs. Cover the full source and data
// trees, including Three and the Hong Kong ground mesh tessellator.
const fixed=new Set(['audit-runway-geometry','check-nyc-region','check-runway-radio',
 'check-hongkong-data','check-radio-phrases'].map(name=>'ops/'+name+'.mjs'));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function environment(root){
 const transient=['PILOT_QA_RUN_DIR','SHLVL','CODEX_TOOL_CALL_ID','CODEX_THREAD_ID','CODEX_SESSION_ID'];
 // npm --prefix exports these paths even without a project npmrc. Their
 // checkout prefix varies for every batch. Preserve all non-local values.
 const localPaths=['npm_config_prefix','npm_config_global_prefix','npm_config_globalconfig',
  'npm_config_global_ignore_file','PWD','OLDPWD','INIT_CWD','PATH','PILOT_ASSET_CACHE','npm_config_local_prefix','npm_package_json'];
 return Object.fromEntries(Object.entries(process.env)
  .filter(([key])=>!key.startsWith('WORKBENCH_')&&!transient.includes(key))
  .map(([key,value])=>[key,localPaths.includes(key)?value.replaceAll(root,'<checkout>'):value]).sort());
}

async function cached(path,key,inspect,action){
 let {value,reason}=await receipt(path,key);
 if(value){
  try{
   const current=await inspect();
   if(isDeepStrictEqual(current,value))return {value:current,reason};
   reason='output mismatch';
  }catch{reason='output missing or invalid';}
 }
 await rm(path,{force:true});
 await action();
 value=await inspect();
 await seal(path,key,value);
 return {value,reason};
}

export class LocalSite {
 constructor(context,env=process.env){
  this.env=env;
  this.checks={};
  this.dataKeys=new Map();
  this.context=context;
  this.root=context.root;
  this.cache=workspaceCache(this.root);
  this.dist=join(this.root,'game/dist');
  this.client=join(this.dist,'client');
  this.checked=join(this.cache,'checked.json');
 }
 async start(){
  this.generators=new GeneratorCache(this.context);
  this.proof=await assetReceipt(this.context);
  const digests=await receipt(join(this.cache,'digests.json'),'identities-v1');
  if(Array.isArray(digests.value)&&digests.value.every(pair=>Array.isArray(pair)&&pair.length===2&&typeof pair[0]==='string'&&/^[a-f0-9]{64}$/.test(pair[1])))
   this.context.priorDigests=new Map(digests.value);
  const {WORKBENCH_PREVIOUS_ARTIFACT_DIR:prior,WORKBENCH_PROJECT_ID:project,WORKBENCH_PREVIOUS_DEPLOYMENT_ID:id}=this.env;
  if(prior&&project&&id){
   try{
    if(await realpath(prior)===prior){
     this.previous=(await receipt(join(prior,'local-build.json'),digest([project,id]))).value;
     this.previousSite=join(prior,'site');
    }
   }catch{ /* An unavailable prior deployment is a cold build. */ }
  }else if(!this.env.WORKBENCH_ARTIFACT_DIR){
   this.previous=(await receipt(join(this.cache,'local-build.json'),'local')).value;
  }
  this.assetReason=this.proof.reason;
  await mkdir(this.dist,{recursive:true});
  if(await realpath(this.dist)!==this.dist)throw Error('Unexpected local build directory link: '+this.dist);
  await rm(this.checked,{force:true});
  this.lock=await readLock(this.root);
  this.records=selected(this.lock).map(({pack,file})=>({
   path:namespace+'/'+objectKey(pack,file),source:join(this.root,'public',pack.prefix,file.path),
   sha256:file.sha256,bytes:file.bytes
  }));
  const routes=await readFile(join(this.root,'game/src/asset-packs.js'),'utf8');
  if(routes!==routeModule(this.lock))throw Error('Runtime pack routes disagree with lock');
 }
 async check(task,run){
  const {script}=task;
  if(task.outputs.length&&generatorInputs[script])return this.generators.execute(task,run);
  if(task.outputs.length||(!cities.has(script)&&!roads.has(script)&&!fixed.has(script)))return run();
  const finish=timer(script);
  // Don't let the first task silently define the inputs of every later check.
  const data=fixed.has(script)?['ops','public/assets','game/src','game/package.json','game/package-lock.json','game/node_modules/three','game/node_modules/libtess']:
   task.dataInputs??['ops','public/assets','game/package.json'];
  const group=JSON.stringify(data);
  if(!this.dataKeys.has(group))this.dataKeys.set(group,await this.context.fingerprint(data,environment(this.root),stable));
  const dataKey=this.dataKeys.get(group);
  let sourceKey=null;
  if(roads.has(script)||fixed.has(script)){
   // The airport registry transitively imports Three. Refuse reuse for
   // unresolved imports instead of assuming the dependency graph is complete.
   this.dependencies??=sourceDependencies(this.root,new Set(['three']));
   // Dynamic file reads in the five fixed checks are covered by the full
   // data trees above. Still reject unknown imports and external aliases.
   this.fixedDependencies??=sourceDependencies(this.root,new Set(['three','libtess']),{modulesOnly:true});
   let paths;
   try{paths=await (fixed.has(script)?this.fixedDependencies:this.dependencies)(script);}
   catch{
    const result=await run();
    finish({cache:'unresolved dependencies'});
    return result;
   }
   // Dynamic data URLs under public/ refer to the assets covered above.
   const inputs=[...paths].filter(path=>!path.startsWith('public/'));
   sourceKey=await this.context.fingerprint(fixed.has(script)?inputs:[...inputs,'game/node_modules/three'],{},stable);
  }
  const scriptKey=await this.context.fingerprint([script],{},stable);
  const key=digest([task,dataKey,sourceKey,scriptKey]);
  const reused=this.previous?.checks?.[script]===key;
  const result=reused?{}:await run();
  this.checks[script]=key;
  const reason=!this.previous?'no prior receipt':!this.previous.checks?.[script]?'no prior check':'inputs changed';
  finish({cache:reused?'hit':'miss',reason:reused?undefined:reason,dataKey,sourceKey,scriptKey});
  return {...result,reused};
 }
 async prepared(){
  await this.proof.save();
 }
 async restoreClient(metrics){
  const source=this.previousSite;
  if(!source||this.previous?.viteKey!==this.viteKey)return false;
  try{
   if(!(await lstat(source)).isDirectory())return false;
   // Enumerate the frozen tree itself. Never use receipt paths for copying.
   await cp(source,this.client,{recursive:true,mode:constants.COPYFILE_FICLONE,filter:async path=>{
    if(path===join(source,namespace))return false;
    const info=await lstat(path);
    if(!info.isDirectory()&&!info.isFile())throw Error('Invalid frozen entry');
    return true;
   }});
   const files=inventory(this.context,this.client);
   metrics.copiedBytes+=files.reduce((sum,f)=>sum+f.bytes,0);
   if(digest(files)===this.previous.outputHash)return files;
  }catch{ /* Discard incomplete copies and rebuild below. */ }
  await rm(this.client,{recursive:true,force:true});
  return false;
 }
 async build(task,vite,adapter){
  const {root,cache,context,dist,client}=this;
  const stage=name=>{
   const start=timer(name),before=context.metrics.sourceBytes,hits=context.metrics.sourceHits;
   const metrics={copiedBytes:0,reused:0,removed:0};
   return {metrics,finish:cache=>start({cache,...metrics,hashBytes:context.metrics.sourceBytes-before,digestHits:context.metrics.sourceHits-hits})};
  };
  const prepare=stage('public'),publicDir=join(root,'game/.asset-public');
  const media=await publicFiles(context,this.lock);
  let staged=[];
  try{staged=inventory(context,publicDir);}
  catch{
   await rm(publicDir,{recursive:true,force:true});
   await mkdir(publicDir);
  }
  syncMedia(context,publicDir,media,staged,prepare.metrics);
  prepare.finish(prepare.metrics.reused===media.length&&!prepare.metrics.removed?'hit':'synchronized');

  const compile=stage('vite'),proof=join(cache,'vite.json'),graph=join(cache,'vite-inputs.json');
  const {value:old,reason}=await receipt(proof,'vite-v2');
  const split=task.splitPublic;
  const keyFor=async paths=>{
   if(split)return viteFingerprint(context,task,media,paths);
   // Callers without a graph producer can only reuse the complete combined tree.
   const {loadEnv}=createRequire(new URL('../../game/package.json',import.meta.url))('vite');
   const gameInputs=(await readdir(join(root,'game'))).filter(x=>!['dist','.asset-public','public','tests','worker','.openai'].includes(x)).map(x=>'game/'+x);
   return context.fingerprint([...gameInputs,'ops'],{task,media,env:environment(root),vite:loadEnv('production',join(root,'game'),'VITE_')},stable);
  };
  const keyTimer=timer('vite-fingerprint');
  this.paths=old?.paths??this.previous?.paths;
  this.viteKey=await keyFor(this.paths);
  keyTimer({dependencies:this.paths?.length??0});
  let result=old?'inputs changed':reason,files,existing=[];
  if(this.viteKey&&old?.key===this.viteKey){
   try{
    const current=inventory(context,client,true);
    const names=new Set(old.media);
    const compiled=current.filter(f=>!names.has(f.path));
    if(isDeepStrictEqual(compiled,old.compiled)){
     files=compiled;
     existing=current.filter(f=>names.has(f.path));
     result='hit';
    }else result='output mismatch';
   }catch{result='output missing or invalid';}
  }
  if(!files){
   await rm(proof,{force:true});
   await rm(client,{recursive:true,force:true});
   const restored=this.viteKey&&await this.restoreClient(compile.metrics);
   if(restored){
    const names=new Set(this.previous.media);
    files=restored.filter(f=>!names.has(f.path));
    existing=restored.filter(f=>names.has(f.path));
    result='previous artifact';
   }else{
    await rm(graph,{force:true});
    await vite();
    files=inventory(context,client,true);
    if(split){
     this.paths=await readFile(graph,'utf8').then(JSON.parse).catch(()=>null);
     const key=await keyFor(this.paths);
     if(this.viteKey&&isDeepStrictEqual(this.paths,old?.paths)&&key!==this.viteKey)
      throw Error('Vite inputs changed during compilation');
     this.viteKey=key;
     if(!this.viteKey)result='unresolved dependencies';
    }
   }
  }
  compile.finish(result);
  const sync=stage('client-media');
  this.media=split?media.map(f=>f.path):[];
  if(split){
   const names=new Set(this.media);
   for(const file of files)if(names.has(file.path))throw Error('Public asset collides with Vite output: '+file.path);
   syncMedia(context,client,media,existing,sync.metrics);
  }
  this.outputs=split?[...files,...media].sort((a,b)=>a.path<b.path?-1:1):files;
  if(this.viteKey){
   const save=()=>seal(proof,'vite-v2',{key:this.viteKey,paths:this.paths,compiled:files,media:this.media});
   if(split)this.saveCompiler=save;
   else await save();
  }
  sync.finish(sync.metrics.copiedBytes||sync.metrics.removed?'synchronized':'hit');

  const adapt=stage('adapter');
  const adapterInputs=['game/worker/index.js','game/.openai/hosting.json','game/scripts/prepare-sites-build.mjs'];
  const adapterKey=await context.fingerprint(adapterInputs,{index:files.find(f=>f.path==='index.html'),dist},stable);
  const inspect=async()=>['server','.openai'].flatMap(folder=>inventory(context,join(dist,folder)).map(f=>({...f,path:folder+'/'+f.path})));
  const adapted=await cached(join(cache,'adapter.json'),adapterKey,inspect,async()=>{
   for(const folder of ['server','.openai'])await rm(join(dist,folder),{force:true,recursive:true});
   await adapter();
  });
  adapt.finish(adapted.reason);
  await this.mount();
 }
 async mount(){
  const finish=timer('mount-packs');
  const directory=join(this.client,namespace);
  // Only transient build output may point at source assets. Reuse it only
  // when the complete set of links still points to the exact locked paths.
  const expected=new Map(this.records.map(r=>[join(this.client,r.path),r.source]));
  async function matches(dir){
   if(!(await lstat(dir)).isDirectory())return false;
   for(const entry of await readdir(dir,{withFileTypes:true})){
    const path=join(dir,entry.name);
    if(entry.isDirectory()){if(!await matches(path))return false;}
    else if(!entry.isSymbolicLink()||readlinkSync(path)!==expected.get(path))return false;
    else expected.delete(path);
   }
   return true;
  }
  const hit=await matches(directory).catch(()=>false)&&!expected.size;
  if(!hit){
   await rm(directory,{recursive:true,force:true});
   const dirs=new Set(this.records.map(r=>dirname(join(this.client,r.path))));
   for(const dir of dirs)await mkdir(dir,{recursive:true});
   await concurrent(this.records,r=>symlink(r.source,join(this.client,r.path)),4);
  }
  finish({cache:hit?'hit':'missing or changed',files:this.records.length});
 }
 async finish(){
  await this.saveCompiler?.();
  const files=[...this.outputs,...this.records.map(({source,...record})=>({...record,identity:this.identities?.get(source)}))];
  const {WORKBENCH_ARTIFACT_DIR:artifact,WORKBENCH_PROJECT_ID:project,WORKBENCH_DEPLOYMENT_ID:id}=this.env;
  if(!artifact||(project&&id)){
   await seal(join(artifact||this.cache,'local-build.json'),artifact?digest([project,id]):'local',
    {checks:this.checks,viteKey:this.viteKey,outputHash:digest(this.outputs),paths:this.paths,media:this.media});
  }
  await seal(this.checked,'checked-site',files);
  const digests=[...this.context.sourceDigests].filter(([key])=>!key.startsWith(join(this.root,'game/node_modules')+'/'));
  await seal(join(this.cache,'digests.json'),'identities-v1',digests);
 }
}
