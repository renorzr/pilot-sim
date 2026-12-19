import {mkdir,readFile,writeFile,readdir,rm,rename,lstat,readlink,symlink,realpath} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {createRequire} from 'node:module';
import {digest,hashFile,preparePublic,readLock,objectKey,routeModule,selected,concurrent} from '../asset-store.mjs';
import {timer} from './deploy-metrics.mjs';

const namespace='_flight-assets';
const keyFor=value=>digest(JSON.stringify(value));
const stable={contentOnly:true,allEntries:true};

// Checksummed local hints. Never use receipt paths for filesystem operations.
export async function receipt(path,key){
 let data;
 try{
  const info=await lstat(path);
  if(!info.isFile()||info.size>64*1024*1024)return {reason:'invalid receipt'};
  data=JSON.parse(await readFile(path,'utf8'));
 }
 catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return {reason:e.code?'missing':'invalid JSON'};throw e;}
 if(!data||data.checksum!==keyFor([data.key,data.value]))return {reason:'checksum mismatch'};
 if(data.key!==key)return {reason:'inputs changed'};
 return {value:data.value,reason:'hit'};
}
export async function seal(path,key,value){
 const next=path+'.'+randomUUID();
 await mkdir(dirname(path),{recursive:true});
 try{
  await writeFile(next,JSON.stringify({key,value,checksum:keyFor([key,value])}),{flag:'wx'});
  await rename(next,path);
 }finally{await rm(next,{force:true});}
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
 constructor(context){
  this.context=context;
  this.root=context.root;
  this.cache=join(this.root,'.cache/local-deploy');
  this.dist=join(this.root,'game/dist');
  this.client=join(this.dist,'client');
  this.checked=join(this.cache,'checked.json');
 }
 async start(){
  for(const dir of [join(this.root,'.cache'),this.cache,join(this.cache,'objects'),this.dist]){
   await mkdir(dir,{recursive:true});
   if(await realpath(dir)!==dir)throw Error('Unexpected local build directory link: '+dir);
  }
  await rm(this.checked,{force:true});
  this.lock=await readLock(this.root);
  this.records=selected(this.lock).map(({pack,file})=>({
   path:namespace+'/'+objectKey(pack,file),source:join(this.root,'public',pack.prefix,file.path),
   sha256:file.sha256,bytes:file.bytes
  }));
  const routes=await readFile(join(this.root,'game/src/asset-packs.js'),'utf8');
  if(routes!==routeModule(this.lock))throw Error('Runtime pack routes disagree with lock');
  this.assetKey=await this.context.fingerprint(['ops/assets/store-lock.json','ops/asset-store.mjs','ops/lib/asset-validation-context.mjs','ops/lib/local-site.mjs'],{namespace,cache:this.cache},stable);
  this.assetFile=join(this.cache,'assets.json');
  const old=await receipt(this.assetFile,this.assetKey);
  this.assetReason=old.reason==='hit'&&!this.context.assets.restore(old.value)?'invalid keys':old.reason;
  await rm(this.assetFile,{force:true});
 }
 async prepared(){
  await seal(this.assetFile,this.assetKey,[...this.context.assets.proven]);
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
