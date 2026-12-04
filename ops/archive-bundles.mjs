// Preserve every deployed hashed filename while moving old bytes out of hosting.
import {readFile,writeFile,readdir,stat,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {project,readLock,hashFile,concurrent,runOss,digest} from './asset-store.mjs';
const catalogue=resolve(project,'ops/assets/legacy-bundles.json');
export async function snapshotBundles(){
 const previous=await readFile(catalogue,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return{files:[]};throw e;}),byPath=new Map(previous.files.map(f=>[f.path,f]));
 const files=[];for(const name of(await readdir(resolve(project,'public/assets'))).sort())if(/^[a-zA-Z0-9_-]+-[a-zA-Z0-9_-]+\.(?:js|css|wasm)$/.test(name)){const path='assets/'+name;files.push({path,bytes:(await stat(resolve(project,'public',path))).size,sha256:await hashFile(resolve(project,'public',path))});}
 for(const f of files){const old=byPath.get(f.path);if(old&&old.sha256!==f.sha256)throw Error('Historical hashed filename was overwritten: '+f.path);byPath.set(f.path,f);}
 const retained=[...byPath.values()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0),lock={version:1,files:retained};await writeFile(catalogue,JSON.stringify(lock,null,2)+'\n');return{files:retained.length,bytes:retained.reduce((n,f)=>n+f.bytes,0)};
}
export async function uploadBundles(){
 const store=await readLock(),lock=JSON.parse(await readFile(catalogue));let done=0;
 await concurrent(lock.files,async f=>{const local=resolve(project,'public',f.path);let present=true;try{if(await hashFile(local)!==f.sha256)throw Error('Archived bundle changed: '+f.path);}catch(e){if(e.code!=='ENOENT')throw e;present=false;}
 if(!present){const remote=await fetch(store.origin+'/legacy/'+f.path,{method:'HEAD',signal:AbortSignal.timeout(30000)});if(!remote.ok||remote.headers.get('x-oss-meta-sha256')!==f.sha256)throw Error('Missing verified archived file: '+f.path);return;}
 await runOss(['cp',local,store.bucket+'/legacy/'+f.path,'--ignore-existing','--acl','public-read','--cache-control','public,max-age=31536000,immutable','--metadata','sha256='+f.sha256,'--no-progress']);if(++done%100===0)console.log('Archived',done,'/',lock.files.length);},12);
 await runOss(['cp',catalogue,store.bucket+'/locks/legacy-'+digest(JSON.stringify(lock))+'.json','--acl','public-read','--no-progress']);return {files:done};
}
// Full anonymous GET and SHA verification, not just existence. Only verified
// bytes may be evicted. Caddy fallback must already be installed and checked.
export async function verifyBundles({evict=false}={}){
 const store=await readLock(),lock=JSON.parse(await readFile(catalogue)),html=await readFile(resolve(project,'public/index.html'),'utf8');let count=0,bytes=0;
 await concurrent(lock.files,async f=>{
 const response=await fetch(store.origin+'/legacy/'+f.path,{signal:AbortSignal.timeout(180000)});if(!response.ok)throw Error('Archive unavailable: '+f.path);const {createHash}=await import('node:crypto');const hash=createHash('sha256');let n=0;for await(const b of response.body){hash.update(b);n+=b.length;}if(n!==f.bytes||hash.digest('hex')!==f.sha256)throw Error('Archive differs: '+f.path);
 if(evict&&!html.includes('/'+f.path)){const local=resolve(project,'public',f.path);try{if(await hashFile(local)!==f.sha256)throw Error('Local bundle changed');await unlink(local);}catch(e){if(e.code!=='ENOENT')throw e;}bytes+=f.bytes;}
 count++;if(count%100===0)console.log('Verified',count,'/',lock.files.length);
 },8);return{files:count,evictedBytes:bytes};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const command=process.argv[2];if(command==='snapshot')console.log(await snapshotBundles());else if(command==='push')console.log(await uploadBundles());else if(command==='verify')console.log(await verifyBundles({evict:process.argv.includes('--evict')}));else throw Error('Usage: archive-bundles.mjs snapshot | push | verify [--evict]');}
