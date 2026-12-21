import {mkdir,readFile,readdir,rm,lstat,readlink,symlink,realpath} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {receipt,seal,workspaceCache,assetReceipt} from './asset-cache.mjs';
export {receipt,seal};
import {isDeepStrictEqual} from 'node:util';
import {createRequire} from 'node:module';
import {hashFile,preparePublic,readLock,objectKey,routeModule,selected,concurrent} from '../asset-store.mjs';
import {timer} from './deploy-metrics.mjs';

const namespace='_flight-assets';
const stable={contentOnly:true,allEntries:true};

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
 constructor(context){
  this.context=context;
  this.root=context.root;
  this.cache=workspaceCache(this.root);
  this.dist=join(this.root,'game/dist');
  this.client=join(this.dist,'client');
  this.checked=join(this.cache,'checked.json');
 }
 async start(){
  this.proof=await assetReceipt(this.context);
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
 async prepared(){
  await this.proof.save();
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
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('WORKBENCH_')&&!['PILOT_QA_RUN_DIR','npm_config_local_prefix','npm_package_json'].includes(k)).sort());
  const gameInputs=(await readdir(join(root,'game'))).filter(x=>!['node_modules','dist','.asset-public','public','tests','worker','.openai'].includes(x)).map(x=>'game/'+x);
  const viteKey=await fingerprint([...gameInputs,'ops','game/node_modules'],{
   task,publicKey,env,vite:loadEnv('production',join(root,'game'),'VITE_')
  });
  const output=await cached(join(cache,'vite.json'),viteKey,()=>inventory(client,compile.metrics,true),async()=>{
   await rm(client,{recursive:true,force:true});
   await vite();
  });
  this.outputs=output.value;
  compile.finish(output.reason);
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
  await seal(this.checked,'checked-site',files);
 }
}
