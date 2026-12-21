import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {cp,mkdir,readFile,readdir,rm,lstat,readlink,symlink,realpath} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {receipt,seal,workspaceCache,assetReceipt} from './asset-cache.mjs';
export {receipt,seal};
import {isDeepStrictEqual} from 'node:util';
import {createRequire} from 'node:module';
import {hashFile,preparePublic,readLock,objectKey,routeModule,selected,concurrent} from '../asset-store.mjs';
import {sourceDependencies} from './select-tests.mjs';
import {timer} from './deploy-metrics.mjs';

const namespace='_flight-assets';
const stable={contentOnly:true,allEntries:true,portable:true};

// Only audited read-only scripts may skip execution. Both groups run after
// generators and before the final independent asset and site checks.
const cities=new Set(['xiaoshan','changi','jfk','kansai','daxing','shuangliu'].map(id=>'ops/check-'+id+'-city-data.mjs'));
const roads=new Set(['ops/check-woodlands.mjs','ops/check-road-traffic.mjs','ops/check-regional-traffic.mjs']);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function environment(root){
 const transient=['PILOT_QA_RUN_DIR','SHLVL','CODEX_TOOL_CALL_ID','CODEX_THREAD_ID','CODEX_SESSION_ID'];
 const localPaths=['PWD','OLDPWD','INIT_CWD','PATH','PILOT_ASSET_CACHE','npm_config_local_prefix','npm_package_json'];
 return Object.fromEntries(Object.entries(process.env)
  .filter(([key])=>!key.startsWith('WORKBENCH_')&&!transient.includes(key))
  .map(([key,value])=>[key,localPaths.includes(key)?value.replaceAll(root,'<checkout>'):value]).sort());
}

async function inventory(root,metrics,omitPacks=false){
 const files=[];
 async function visit(prefix){
  for(const file of (await readdir(join(root,prefix),{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:1)){
   const path=prefix+file.name;
   if(omitPacks&&path===namespace)continue;
   if(file.isDirectory())await visit(path+'/');
   else if(file.isFile()){
    const full=join(root,path);
    const bytes=(await lstat(full)).size;
    files.push({path,bytes,sha256:await hashFile(full)});
    metrics.hashBytes+=bytes;
   }else throw Error('Unexpected site link or special file: '+path);
  }
 }
 if(!(await lstat(root)).isDirectory())throw Error('Expected directory: '+root);
 await visit('');
 return files;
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
  this.context=context;
  this.root=context.root;
  this.cache=workspaceCache(this.root);
  this.dist=join(this.root,'game/dist');
  this.client=join(this.dist,'client');
  this.checked=join(this.cache,'checked.json');
 }
 async start(){
  this.proof=await assetReceipt(this.context);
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
  if(task.outputs.length||(!cities.has(script)&&!roads.has(script)))return run();
  const finish=timer(script);
  this.dataKey??=await this.context.fingerprint(['ops','public/assets','game/package.json'],environment(this.root),stable);
  let sourceKey=null;
  if(roads.has(script)){
   // The airport registry transitively imports Three. Refuse reuse for
   // unresolved imports instead of assuming the dependency graph is complete.
   this.dependencies??=sourceDependencies(this.root,new Set(['three']));
   let paths;
   try{paths=await this.dependencies(script);}
   catch{
    const result=await run();
    finish({cache:'unresolved dependencies'});
    return result;
   }
   // Dynamic data URLs under public/ refer to the assets covered above.
   const inputs=[...paths].filter(path=>!path.startsWith('public/'));
   sourceKey=await this.context.fingerprint([...inputs,'game/node_modules/three'],{},stable);
  }
  const key=digest([task,this.dataKey,sourceKey]);
  const reused=this.previous?.checks?.[script]===key;
  const result=reused?{}:await run();
  this.checks[script]=key;
  finish({cache:reused?'hit':'miss'});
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
   const files=await inventory(this.client,metrics);
   if(digest(files)===this.previous.outputHash)return files;
  }catch{ /* Discard incomplete copies and rebuild below. */ }
  await rm(this.client,{recursive:true,force:true});
  return false;
 }
 async build(task,vite,adapter){
  const {root,cache,context,dist,client}=this;
  const fingerprint=(inputs,env)=>context.fingerprint(inputs,env,stable);
  const publicDir=join(root,'game/.asset-public');
  const stage=name=>{
   const start=timer(name),before=context.metrics.sourceBytes,metrics={hashBytes:0};
   return {metrics,finish:cache=>start({cache,hashBytes:metrics.hashBytes+context.metrics.sourceBytes-before})};
  };
  const prepare=stage('public');
  const publicKey=await fingerprint(['public/assets','ops/asset-store.mjs','ops/assets/store-lock.json','ops/lib/local-site.mjs'],{namespace});
  const media=await cached(join(cache,'public.json'),publicKey,()=>inventory(publicDir,prepare.metrics),()=>preparePublic({directory:root}));
  prepare.finish(media.reason);

  const compile=stage('vite');
  // Hash all installed dependencies (including nested dist/) and expanded Vite
  // variables. Per-run QA paths and publication IDs are not compiler inputs.
  const {loadEnv}=createRequire(new URL('../../game/package.json',import.meta.url))('vite');
  const env=environment(root);
  const gameInputs=(await readdir(join(root,'game'))).filter(x=>!['node_modules','dist','.asset-public','public','tests','worker','.openai'].includes(x)).map(x=>'game/'+x);
  const viteKey=await fingerprint([...gameInputs,'ops','game/node_modules'],{
   task,publicKey,env,vite:loadEnv('production',join(root,'game'),'VITE_')
  });
  this.viteKey=viteKey;
  let restored=false;
  const output=await cached(join(cache,'vite.json'),viteKey,()=>restored||inventory(client,compile.metrics,true),async()=>{
   await rm(client,{recursive:true,force:true});
   restored=await this.restoreClient(compile.metrics);
   if(!restored)await vite();
  });
  this.outputs=output.value;
  compile.finish(restored?'previous artifact':output.reason);
  const adapt=stage('adapter');
  const adapterInputs=['game/worker/index.js','game/.openai/hosting.json'];
  const adapterKey=await fingerprint([...adapterInputs,'game/scripts/prepare-sites-build.mjs'],{index:this.outputs.find(f=>f.path==='index.html'),dist});
  const inspect=async()=>[...await inventory(join(dist,'server'),adapt.metrics),...await inventory(join(dist,'.openai'),adapt.metrics)];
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
    else if(!entry.isSymbolicLink()||await readlink(path)!==expected.get(path))return false;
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
  const files=[...this.outputs,...this.records.map(({source,...record})=>record)];
  const {WORKBENCH_ARTIFACT_DIR:artifact,WORKBENCH_PROJECT_ID:project,WORKBENCH_DEPLOYMENT_ID:id}=this.env;
  if(!artifact||(project&&id)){
   await seal(join(artifact||this.cache,'local-build.json'),artifact?digest([project,id]):'local',
    {checks:this.checks,viteKey:this.viteKey,outputHash:digest(this.outputs)});
  }
  await seal(this.checked,'checked-site',files);
 }
}
