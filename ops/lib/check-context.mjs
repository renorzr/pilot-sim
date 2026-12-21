import {readFile,readdir,lstat,realpath,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,relative} from 'node:path';
import {AssetValidationContext,fileIdentity} from './asset-validation-context.mjs';
const digest=value=>createHash('sha256').update(value).digest('hex');

// Nothing here survives the invocation. Even unchanged locks are not evidence
// about today's bytes. All source bytes are hashed on the first use in a run.
export class CheckContext {
 constructor(root){this.root=root;this.results=new Map();this.sourceDigests=new Map();this.assets=new AssetValidationContext();this.metrics={executions:{},reuses:{},sourceHashes:0,sourceBytes:0,sourceHits:0};}
 async fingerprint(inputs,env={},{contentOnly=false,allEntries=false,portable=false}={}){
  const records=[];
  // Pinned packs have a separate byte/identity gate. Source snapshots include
  // their lock identities while avoiding re-reading GiB of payloads per task.
  let packs=[];if(inputs.includes('public/assets')){try{const lock=JSON.parse(await readFile(resolve(this.root,'ops/assets/store-lock.json'),'utf8'));packs=lock.packs.map(p=>({path:'public/'+p.prefix.replace(/\/$/,''),sha256:p.sha256}));}catch(e){if(e.code!=='ENOENT')throw e;}}
  const visit=async path=>{
   const pack=packs.find(p=>p.path===path);if(pack){records.push([path,'pinned-pack',pack.sha256]);return;}
   const full=resolve(this.root,path);
   let info;try{info=await lstat(full);}catch(e){if(e.code==='ENOENT'){records.push([path,'missing']);return;}throw e;}
   if(info.isDirectory()){
    for(const entry of (await readdir(full)).sort())if(allEntries||!['node_modules','dist','.asset-public','__pycache__'].includes(entry))await visit(path+'/'+entry);
   }else {
    // Source symlinks are fingerprinted by target AND content, not pathname.
    const before=await fileIdentity(full),key=before.key+':'+before.logical;let content=this.sourceDigests.get(key);
    if(content)this.metrics.sourceHits++;
    else{
     if(before.size>1024*1024){
      const hash=createHash('sha256');
      for await(const chunk of createReadStream(full))hash.update(chunk);
      content=hash.digest('hex');
     }else content=digest(await readFile(full));
     const after=await fileIdentity(full);
     if(before.key!==after.key||before.logical!==after.logical)throw Error('Source input changed during fingerprint: '+path);
     this.sourceDigests.set(key,content);this.metrics.sourceHashes++;this.metrics.sourceBytes+=before.size;
    }
    // Generators may rewrite identical bytes on resume. Keep identity checks for
    // reading and for the live run, but compare stable contents across invocations.
    let target=contentOnly&&info.isSymbolicLink()?await realpath(full):null;
    if(portable&&target?.startsWith(this.root+'/'))target=relative(this.root,target);
    records.push(contentOnly?[path,content,target]:[path,before.key,before.logical,content]);
   }
  };
  for(const path of [...new Set(inputs)].sort())await visit(path);
  return digest(JSON.stringify({records,runtime:process.versions,execArgv:process.execArgv,platform:process.platform,arch:process.arch,env}));
 }
 async run(task,action,{fingerprint}={}){
  const input=fingerprint??await this.fingerprint(task.inputs,task.env);
  const old=this.results.get(task.id);
  if(old?.input===input){this.metrics.reuses[task.id]=(this.metrics.reuses[task.id]||0)+1;return old.value;}
  this.metrics.executions[task.id]=(this.metrics.executions[task.id]||0)+1;
  const value=await action();
  // A failed action is never memoized. Callers fingerprint generator outputs
  // after execution and feed those identities to downstream tasks.
  this.results.set(task.id,{input,value});return value;
 }
}
export function topologicalTasks(tasks,targets){
 const map=new Map(tasks.map(t=>[t.id,t]));if(map.size!==tasks.length)throw Error('Duplicate task ID');
 const active=new Set(),done=new Set(),ordered=[];
 const visit=id=>{
  if(active.has(id))throw Error('Task dependency cycle: '+id);
  const task=map.get(id);if(!task)throw Error('Unknown task: '+id);if(done.has(id))return;
  active.add(id);for(const dependency of task.deps)visit(dependency);active.delete(id);done.add(id);ordered.push(task);
 };
 for(const id of targets)visit(id);return ordered;
}
