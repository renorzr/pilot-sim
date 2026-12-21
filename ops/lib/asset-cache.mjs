import {mkdir,readFile,writeFile,rm,rename,lstat,realpath} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';

const keyFor=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const workspaceCache=root=>resolve(root,'.cache/local-deploy');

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

export async function ensureWorkspaceCache(root){
 const cache=workspaceCache(root);
 for(const dir of [dirname(cache),cache,join(cache,'objects')]){
  await mkdir(dir,{recursive:true});
  if(await realpath(dir)!==dir)throw Error('Unexpected local build directory link: '+dir);
 }
}

// A checkout owns its writable objects and proof. Build outputs and the checked
// site manifest have separate lifetimes and are never touched by assets:pull.
export async function assetReceipt(context,{restore=true}={}){
 const {root,assets}=context,cache=workspaceCache(root);
 await ensureWorkspaceCache(root);
 const path=join(cache,'assets.json');
 const inputs=['ops/assets/store-lock.json','ops/asset-store.mjs','ops/lib/asset-validation-context.mjs',
  'ops/lib/asset-cache.mjs','ops/lib/check-context.mjs','ops/lib/local-site.mjs'];
 const key=await context.fingerprint(inputs,{cache},{contentOnly:true,allEntries:true});
 const old=restore?await receipt(path,key):{reason:'fresh verification'};
 const reason=old.reason==='hit'&&!assets.restore(old.value)?'invalid keys':old.reason;
 // Drop temporary downloads, pre-migration links and foreign input paths.
 const prefix=join(cache,'objects')+'/';
 const owned=k=>k.startsWith(prefix+k.slice(-64)+':');
 return {reason,save:()=>seal(path,key,[...assets.proven].filter(owned))};
}
