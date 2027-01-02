// Versioned public payloads; credentials belong to ossutil, never this catalogue.
import {mapSources} from '../game/scripts/map-sources.mjs';
import {fetchOSS,transientStatus} from './lib/oss-fetch.mjs';
import {createReadStream,lstatSync,readlinkSync,realpathSync,renameSync,symlinkSync,mkdirSync,unlinkSync,constants} from 'node:fs';
import {mkdir,readFile,writeFile,readdir,stat,lstat,readlink,realpath,rm,rename,unlink,symlink,copyFile,open} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {resolve,dirname,basename,relative,sep,posix} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {get as getHTTP} from 'node:http';
import {get as getHTTPS} from 'node:https';
import {pipeline} from 'node:stream/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {workspaceCache,assetReceipt,ensureWorkspaceCache} from './lib/asset-cache.mjs';
import {CheckContext} from './lib/check-context.mjs';
import {AssetValidationContext} from './lib/asset-validation-context.mjs';
export {AssetValidationContext} from './lib/asset-validation-context.mjs';
export const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const lockPath='ops/assets/store-lock.json';
const joinLibrary=sha=>resolve(homedir(),'.local/share/pilot-sim/objects',sha);
const userCache=resolve(homedir(),'.cache/pilot-sim/assets');
// Both Docker and native Workbench agents see the same linked checkout path.
// Never leave public links pointing into a temporary container HOME.
export function cacheFor(root,override=process.env.PILOT_ASSET_CACHE){
 if(override)return resolve(override);
 return lstatSync(resolve(root,'.git'),{throwIfNoEntry:false})?.isFile()?workspaceCache(root):userCache;
}
export const defaultCache=cacheFor(project);
export const digest=b=>createHash('sha256').update(b).digest('hex');
export async function hashFile(file){const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex');}
export function safePath(base,path){if(typeof path!=='string'||path.includes('\\')||path.startsWith('/')||path.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('Invalid asset path: '+path);const result=resolve(base,path);if(!result.startsWith(resolve(base)+sep))throw Error('Asset path escaped root');return result;}
async function exists(path){try{return await lstat(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
export async function filesUnder(directory,ancestors=new Set()){
 const actual=await realpath(directory);if(ancestors.has(actual))throw Error('Cyclic asset directory link');
 const seen=new Set([...ancestors,actual]),files=[];
 for(const e of await readdir(directory,{withFileTypes:true})){
  const path=resolve(directory,e.name),kind=e.isSymbolicLink()?await stat(path):e;
  if(kind.isDirectory())for(const f of await filesUnder(path,seen))files.push(posix.join(e.name,f));
  else if(kind.isFile())files.push(e.name);
 }
 return files.sort();
}
export function packDigest(files){return digest(JSON.stringify(files));}
export function validateLock(lock){
 if(lock.version!==1||!/^https:\/\//.test(lock.origin)||!/^oss:\/\/[a-z0-9-]+\//.test(lock.bucket))throw Error('Invalid asset store configuration');
 const prefixes=new Set(),paths=new Set(),contentSizes=new Map();for(const p of lock.packs){safePath(project,p.prefix+'x');if(prefixes.has(p.prefix)||!p.prefix.startsWith('assets/')||!p.prefix.endsWith('/'))throw Error('Invalid pack prefix');if(p.baseSha256!==undefined&&(!p.prefix.startsWith('assets/radio/')||!/^[a-f0-9]{64}$/.test(p.baseSha256)))throw Error('Invalid base radio pack');
 prefixes.add(p.prefix);if(!/^[a-f0-9]{64}$/.test(p.sha256)||packDigest(p.files)!==p.sha256)throw Error('Pack identity mismatch: '+p.prefix);
 for(const f of p.files){safePath(project,f.path);if(!Number.isSafeInteger(f.bytes)||f.bytes<0||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('Invalid asset record');if(contentSizes.has(f.sha256)&&contentSizes.get(f.sha256)!==f.bytes)throw Error('Conflicting content size');contentSizes.set(f.sha256,f.bytes);const path=p.prefix+f.path;if(paths.has(path))throw Error('Duplicate asset');paths.add(path);}}
 return lock;
}
export async function readLock(directory=project){return validateLock(JSON.parse(await readFile(resolve(directory,lockPath),'utf8')));}
export function objectKey(pack,file){return 'packs/'+pack.prefix.slice(7)+pack.sha256+'/'+file.path;}
export function remoteUrl(lock,pack,file){return lock.origin+'/'+objectKey(pack,file).split('/').map(encodeURIComponent).join('/');}
export function routesFor(lock){return {origin:lock.origin,packs:lock.packs.map(p=>({prefix:p.prefix,path:'packs/'+p.prefix.slice(7)+p.sha256+'/'})).sort((a,b)=>b.prefix.length-a.prefix.length)};}
export async function snapshot({directory=project,origin,bucket}={}){
 const previous=await readLock(directory).catch(e=>{if(e.code==='ENOENT')return {};throw e;});
 origin=origin||previous.origin;bucket=bucket||previous.bucket;const packs=[];
 for(const category of ['cities','radio','maps']){
  const base=resolve(directory,'public/assets',category),all=await filesUnder(base),groups=new Map();
  for(const path of all){if(category==='cities'&&path.startsWith('hongkong/'))continue;const group=category!=='maps'&&path.includes('/')?category+'/'+path.split('/')[0]:category;const prefix='assets/'+group+'/',files=groups.get(prefix)||[];files.push({path:relative(resolve(directory,'public',prefix),resolve(base,path)).split(sep).join('/'),bytes:(await stat(resolve(base,path))).size,sha256:await hashFile(resolve(base,path))});groups.set(prefix,files);}
  for(const [prefix,files]of groups){files.sort((a,b)=>a.path.localeCompare(b.path,'en'));packs.push({prefix,sha256:packDigest(files),files});}
 }
 packs.sort((a,b)=>a.prefix.localeCompare(b.prefix,'en'));const lock=validateLock({version:1,origin,bucket,packs});if(directory===project){
  const {stagePack}=await import('./media-store.mjs');
  const changed=packs.filter(p=>!previous.packs?.some(old=>old.prefix===p.prefix&&old.sha256===p.sha256));
  await stagePack({packs:changed});
 }
 await writeLock(directory,lock);return lock;
}
export const routeModule=lock=>'// Generated by ops/asset-store.mjs snapshot; immutable asset versions.\nexport default '+JSON.stringify(routesFor(lock),null,2)+';\n';
export async function writeLock(directory,lock){validateLock(lock);await mkdir(resolve(directory,'ops/assets'),{recursive:true});await writeFile(resolve(directory,lockPath),JSON.stringify(lock,null,2)+'\n');await writeFile(resolve(directory,'game/src/asset-packs.js'),routeModule(lock));}
export async function concurrent(items,work,count=8){let i=0;const results=await Promise.allSettled(Array.from({length:Math.min(count,items.length)},async()=>{while(i<items.length){const item=items[i++];await work(item);}}));const failures=results.filter(r=>r.status==='rejected');if(failures.length)throw new AggregateError(failures.map(r=>r.reason),'Asset operation failed');}
export function selected(lock,group){return lock.packs.filter(p=>!group||p.prefix==='assets/'+group.replace(/\/$/,'')+'/').flatMap(p=>p.files.map(f=>({pack:p,file:f})));}
export async function verifyLocal({directory=project,lock,group,identities,context=new AssetValidationContext()}={}){
 lock=lock?validateLock(lock):await readLock(directory);const items=selected(lock,group);if(!items.length)throw Error('No matching asset group');
 await concurrent(items,async({pack,file})=>{
  const path=safePath(resolve(directory,'public'),pack.prefix+file.path);
  const identity=await context.verify(path,file);
  identities?.set(path,identity);
 });
 return {files:items.length,bytes:items.reduce((s,x)=>s+x.file.bytes,0)};
}
// Native HTTP streams avoid the Node 24 bundled Undici parser's fatal
// paused-at-EOF assertion observed with response-to-disk backpressure. Unlike a
// process-level fetch crash, stream errors reject normally and clean the temp.
async function downloadStream(url,signal,redirects=0){
 const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol))throw Error('Unsupported asset protocol');
 const response=await new Promise((ok,fail)=>{
  const get=parsed.protocol==='https:'?getHTTPS:getHTTP;
  get(parsed,{headers:{'Accept-Encoding':'identity'},signal},ok).once('error',fail);
 });
 const {statusCode,headers}=response;
 if(statusCode>=200&&statusCode<300)return response;
 response.destroy();
 if([301,302,303,307,308].includes(statusCode)&&headers.location){
  if(redirects>=5)throw Error('Too many asset redirects');
  return downloadStream(new URL(headers.location,parsed),signal,redirects+1);
 }
 throw Object.assign(Error('Asset HTTP '+statusCode),{statusCode});
}

// Each attempt owns a new file and digest. Attach the pipeline as soon as the
// response arrives so even a reset during the first write is observed.
async function downloadAttempt(url,target,record,signal){
 const temp=target+'.partial-'+randomUUID();
 const handle=await open(temp,'wx');
 try{
  const h=createHash('sha256');let bytes=0;
  try{
   const response=await downloadStream(url,signal);
   await pipeline(response,async function*(source){
    for await(const chunk of source){
     bytes+=chunk.length;
     if(bytes>record.bytes)throw Error('Asset exceeds recorded size');
     h.update(chunk);yield chunk;
    }
   },handle.createWriteStream());
  }finally{await handle.close();}
  if(bytes!==record.bytes)throw Error('Asset size mismatch');
  if(h.digest('hex')!==record.sha256)throw Error('Asset checksum mismatch');
  await rename(temp,target);
 }catch(error){
  await unlink(temp);
  throw error;
 }
}

const downloadBackoff=[250,500,1000];
const transientCodes=new Set(['ECONNRESET','ETIMEDOUT','EAI_AGAIN','EPIPE','ERR_STREAM_PREMATURE_CLOSE']);
export async function downloadVerified(url,target,record,path=record.path){
 await mkdir(dirname(target),{recursive:true});
 // Share the four-minute attempt timeout across redirects and cap the entire
 // transfer at five minutes, including backoff.
 const deadline=performance.now()+300000;
 const attempts=downloadBackoff.length+1;
 for(let attempt=1;;attempt++){
  const remaining=Math.max(0,Math.ceil(deadline-performance.now()));
  const signal=AbortSignal.timeout(Math.min(240000,remaining));
  try{
   await downloadAttempt(url,target,record,signal);
   return;
  }catch(error){
   const timeout=signal.aborted&&error.code==='ABORT_ERR';
   const transient=timeout||transientCodes.has(error.code)||transientStatus(error.statusCode);
   const reason=timeout?'ETIMEDOUT':error.code||error.message;
   const message=`[OSS] Download failed ${path} attempt ${attempt}/${attempts}: ${reason}`;
   console.warn(message);
   if(!transient||attempt===attempts)throw Error(message,{cause:error});
   const wait=downloadBackoff[attempt-1]+Math.floor(Math.random()*100);
   if(performance.now()+wait>=deadline)throw Error(message,{cause:error});
   await delay(wait);
  }
 }
}
async function managedCacheLink(path,cache,context,directory){
 const info=await exists(path);if(!info?.isSymbolicLink())return false;
 const target=resolve(dirname(path),await readlink(path)),name=basename(target);
 // Older Workbench batches pointed at a disposable QA run. A reclaimed
 // batch leaves dangling links which the next verified pull must replace.
 const previous=relative(directory,dirname(target)).split(sep).join('/');
 const legacy=previous==='qa/assets-cache/objects'||previous==='.cache/local-deploy/objects'||/^qa\/runs\/[0-9a-f-]{36}\/asset-cache\/objects$/.test(previous);
 if((dirname(target)!==resolve(cache,'objects')&&!legacy)||!/^[a-f0-9]{64}$/.test(name))return false;
 try{await context.verify(target,{bytes:Number((await stat(target)).size),sha256:name});return true;}catch(e){if(e.code==='ENOENT')return true;throw e;}
}
export async function materialize({directory=project,cache=cacheFor(directory),lock,group,offline=false,legacyBase=false,previousSite,context=new AssetValidationContext()}={}){
 lock=lock?validateLock(lock):await readLock(directory);const items=selected(lock,group);if(!items.length)throw Error('No matching asset group');let fetched=0,reused=0,transportBytes=0;
 const workspace=resolve(cache)===workspaceCache(directory);
 if(workspace)await ensureWorkspaceCache(directory);
 let seeded=0,previousHits=0,previousBytes=0;
 // Previous releases are read-only seeds. Derive paths solely from this
 // checkout's validated lock, never from an external receipt or inventory.
 const previous=workspace&&previousSite&&resolve(previousSite,'_flight-assets');
 // Deduplicate by content identity before concurrent cache writes.
 const unique=[...new Map(items.map(x=>[x.file.sha256,x])).values()];
 await concurrent(unique,async({pack,file})=>{
 const cached=safePath(cache,'objects/'+file.sha256),valid=async path=>{try{await context.verify(path,file);return true;}catch(e){if(e.code==='ENOENT'||/Asset (size|checksum) mismatch/.test(e.message))return false;throw e;}};
 const info=lstatSync(cached,{throwIfNoEntry:false});
 if(info&&!info.isFile())throw Error('Invalid asset cache entry: '+cached);
 if(info&&await valid(cached)){reused++;return;}
 if(previous){
  const source=safePath(previous,objectKey(pack,file));
  const temp=cached+'.partial-'+randomUUID();
  let created=false;
  try{
   const stat=lstatSync(source,{throwIfNoEntry:false});
   if(stat?.isFile()&&stat.size===file.bytes&&realpathSync.native(source)===source){
    await copyFile(source,temp,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE);
    created=true;
    if(await valid(temp)){
     renameSync(temp,cached);created=false;
     previousHits++;previousBytes+=file.bytes;reused++;return;
    }
   }
  }catch(e){if(!['ENOENT','ENOTDIR','EACCES','ELOOP','EIO','EPERM'].includes(e.code))throw e;}
  finally{if(created)unlinkSync(temp);}
 }
 // Read the normal checkout cache as a seed only. Verify our own copy
 // before publication; never share writable files or follow foreign links.
 if(workspace&&userCache!==resolve(cache)){
  const source=resolve(userCache,'objects',file.sha256);
  const seed=await exists(source).catch(e=>{if(e.code!=='EACCES')throw e;});
  if(seed?.isFile()&&seed.size===file.bytes){
   const temp=cached+'.partial-'+randomUUID();
   try{
    await copyFile(source,temp);
    if(await valid(temp)){await rename(temp,cached);seeded++;reused++;return;}
   }catch(e){if(!['ENOENT','EACCES'].includes(e.code))throw e;}
   finally{await unlink(temp).catch(()=>{});}
  }
 }
 const local=safePath(resolve(directory,'public'),pack.prefix+file.path);
 // A recovered authoring copy may seed a legacy delta. Normal pulls use the pinned pack.
 const seed=pack.baseSha256&&safePath(resolve(directory,'authoring/cloudline'),file.sha256.slice(0,2)+'/'+file.sha256+posix.extname(file.path));
 // Asset preparation runs before map generation. A fresh checkout can
 // recover locked copies without requiring the new pack to be public yet.
 const map=pack.prefix==='assets/maps/'&&mapSources.get(file.path);
 const candidate=map&&safePath(resolve(directory,'game/src/airports/data'),map);
 const staged=joinLibrary(file.sha256);
 const source=await valid(staged)?staged:seed&&await valid(seed)?seed:
  candidate&&(await exists(candidate))?.isFile()&&await realpath(candidate)===candidate&&await valid(candidate)?candidate:local;
 if(source!==local||await valid(local)){await mkdir(dirname(cached),{recursive:true});const temp=cached+'.partial-'+randomUUID();try{await copyFile(source,temp);await context.verify(temp,file);await rename(temp,cached);}catch(e){await unlink(temp).catch(()=>{});throw e;}reused++;}
 else{const current=await exists(local);
 // A broken object behind our own exact link may be repaired by a verified download.
 const owned=current?.isSymbolicLink()&&resolve(dirname(local),await readlink(local))===cached;
 if(current&&!owned&&!await managedCacheLink(local,cache,context,directory))throw Error('Local asset differs from lock; snapshot intentional edits first: '+local);if(offline)throw Error('Missing offline asset: '+pack.prefix+file.path);
 const url=remoteUrl(lock,legacyBase&&pack.baseSha256?{...pack,sha256:pack.baseSha256}:pack,file);
 await downloadVerified(url,cached,file,pack.prefix+file.path);
 fetched++;transportBytes+=file.bytes;}
 });
 const parents=new Set();
 for(const {pack,file} of items){
  const local=safePath(resolve(directory,'public'),pack.prefix+file.path),cached=safePath(cache,'objects/'+file.sha256),old=lstatSync(local,{throwIfNoEntry:false});
  if(old?.isSymbolicLink()&&resolve(dirname(local),readlinkSync(local))===cached)continue;
  if(old&&!await managedCacheLink(local,cache,context,directory)){try{await context.verify(local,file);}catch(e){throw Error('Refusing to replace edited asset: '+local,{cause:e});}}
  const parent=dirname(local);
  if(!parents.has(parent)){mkdirSync(parent,{recursive:true});parents.add(parent);}
  if(!old){symlinkSync(cached,local);continue;}
  const temp=local+'.link-'+randomUUID();await symlink(cached,temp);await rename(temp,local);
 }
 return{files:items.length,fetched,reused,seeded,previousHits,previousBytes,cache,transportHashes:fetched,transportBytes};
}

export async function pullAssets({directory=project,group,offline=false,cache=cacheFor(directory)}={}){
 if(group||cache!==workspaceCache(directory))return materialize({directory,cache,group,offline});
 const context=new CheckContext(directory),proof=await assetReceipt(context);
 const lock=await readLock(directory);
 const result=await materialize({directory,cache,lock,offline,context:context.assets});
 await verifyLocal({directory,lock,context:context.assets});
 await proof.save();
 return {...result,receipt:proof.reason,hashBytes:context.assets.metrics.bytes};
}
// Detach a selected working pack before authoring it; immutable cache objects
// remain reusable by other checkouts and previous versions.
export async function editPack({directory=project,lock,group}={}){
 if(!group)throw Error('edit requires --group, e.g. cities/kansai');
 lock=lock||await readLock(directory);const items=selected(lock,group);if(!items.length)throw Error('No matching asset group');
 for(const {pack,file}of items){const path=safePath(resolve(directory,'public'),pack.prefix+file.path);if((await lstat(path)).isSymbolicLink()){const temp=path+'.edit-'+randomUUID();await copyFile(path,temp);await rename(temp,path);}}
 return{files:items.length,group};
}
export async function runOss(args,{timeout=0}={}){
 await new Promise((ok,fail)=>{
  const p=spawn('ossutil',args,{stdio:['ignore','ignore','pipe']});
  let err='',timedOut=false;
  const timer=timeout?setTimeout(()=>{timedOut=p.kill('SIGKILL');},timeout):undefined;
  p.stderr.on('data',b=>err=(err+b).slice(-1800));
  p.on('error',fail);
  p.on('close',code=>{
   clearTimeout(timer);
   if(timedOut)fail(Error('ossutil '+args[0]+' timed out after '+timeout+'ms: '+args[2]));
   else if(code===0)ok();
   else fail(Error('ossutil '+args[0]+' failed: '+err));
  });
 });
}
export async function upload({directory=project,lock,group}={}){
 lock=lock||await readLock(directory);const summary=await verifyLocal({directory,lock,group});let done=0;
 await concurrent(selected(lock,group),async({pack,file})=>{await runOss(['cp',safePath(resolve(directory,'public'),pack.prefix+file.path),lock.bucket+'/'+objectKey(pack,file),'--ignore-existing','--acl','public-read','--cache-control','public,max-age=31536000,immutable','--no-progress','--retry-times','3']);if(++done%500===0)console.log('Uploaded/retained',done,'/',summary.files);},12);
 // Lock is uploaded last. It is immutable too; local source pin is the release switch.
 const id=digest(JSON.stringify(lock));await runOss(['cp',resolve(directory,lockPath),lock.bucket+'/locks/'+id+'.json','--ignore-existing','--acl','public-read','--cache-control','public,max-age=31536000,immutable','--no-progress']);return {...summary,id};
}
export async function verifyRemote({directory=project,lock,group,seal=false,cache=defaultCache}={}){
 lock=lock||await readLock(directory);let checked=0;const items=selected(lock,group);
 await concurrent(items,async({pack,file})=>{
 const response=await fetchOSS(remoteUrl(lock,pack,file),{headers:{Origin:'https://flight.awsdev.renorzr.top'},signal:AbortSignal.timeout(240000)});
 if(!response.ok||!response.headers.get('access-control-allow-origin'))throw Error('Public/CORS asset unavailable: '+pack.prefix+file.path);
 const h=createHash('sha256');let bytes=0;for await(const chunk of response.body){bytes+=chunk.length;h.update(chunk);}
 if(bytes!==file.bytes||h.digest('hex')!==file.sha256)throw Error('Remote asset mismatch: '+pack.prefix+file.path);
 if(++checked%1000===0)console.log('Verified public bytes',checked,'/',items.length);
 },16);
 if(seal)for(const pack of lock.packs.filter(p=>!group||p.prefix==='assets/'+group.replace(/\/$/,'')+'/')){
  const proof=packProof(pack),path=resolve(cache,'receipts',pack.sha256+'.json');await mkdir(dirname(path),{recursive:true});await writeFile(path,JSON.stringify(proof));
  await runOss(['cp',path,lock.bucket+'/'+proofKey(pack),'--ignore-existing','--acl','public-read','--cache-control','public,max-age=31536000,immutable','--no-progress']);
 }
 return{files:checked,bytes:items.reduce((s,x)=>s+x.file.bytes,0),sealed:seal};
}
export function packProof(pack){return{version:1,prefix:pack.prefix,sha256:pack.sha256,files:pack.files.length,bytes:pack.files.reduce((n,f)=>n+f.bytes,0)};}
function proofKey(pack){return 'verified/'+pack.prefix.slice(7)+pack.sha256+'.json';}
// Receipts are written only after a complete anonymous byte/CORS check. Code-only
// releases check these tiny immutable records instead of re-downloading 1.6 GiB.
export async function hasPackReceipt(lock,pack){
 const response=await fetchOSS(lock.origin+'/'+proofKey(pack),{signal:AbortSignal.timeout(30000)});
 // Anonymous OSS reads of missing objects may return AccessDenied.
 if([403,404].includes(response.status)){await response.body?.cancel();return false;}
 if(!response.ok)throw Error('Asset receipt HTTP '+response.status+': '+pack.prefix);
 if(JSON.stringify(await response.json())!==JSON.stringify(packProof(pack)))throw Error('Invalid remote asset receipt: '+pack.prefix);
 return true;
}
export async function checkPublished({lock}={}){
 lock=lock||await readLock();await concurrent(lock.packs,async pack=>{
 if(!await hasPackReceipt(lock,pack))throw Error('Unverified remote asset pack: '+pack.prefix+'; run verify-remote --seal first');
 });return{verifiedPacks:lock.packs.length};
}
export async function publicPaths(directory,lock,includePacks=false){
 const paths=[];
 async function visit(base,prefix='',ancestors=new Set()){
  const actual=await realpath(base);if(ancestors.has(actual))throw Error('Cyclic asset directory link');
  const seen=new Set([...ancestors,actual]);
  for(const entry of await readdir(base,{withFileTypes:true})){
   const path=prefix+entry.name,full=resolve(base,entry.name);
   if(!includePacks&&lock.packs.some(p=>('assets/'+path+'/').startsWith(p.prefix)))continue;
   const kind=entry.isSymbolicLink()?await stat(full):entry;
   if(kind.isDirectory())await visit(full,path+'/',seen);else if(kind.isFile())paths.push(path);
  }
 }
 await visit(resolve(directory,'public/assets'));
 return paths.filter(path=>(includePacks||!lock.packs.some(p=>('assets/'+path).startsWith(p.prefix)))&&
  !(/\.(js|css|wasm)$/.test(path)&&!path.includes('/'))).sort();
}
export async function preparePublic({directory=project,output=resolve(directory,'game/.asset-public'),includePacks=false,localPackBase}={}){
 // A same-origin pack mirror retains content-addressed URLs instead of reusing
 // the frozen /assets/cities/* and /assets/radio/* compatibility routes.
 if(localPackBase!==undefined&&(includePacks||typeof localPackBase!=='string'||!/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\/?$/.test(localPackBase)))throw Error('Invalid local pack namespace');
 const lock=await readLock(directory),paths=await publicPaths(directory,lock,includePacks);
 if(resolve(output)!==resolve(directory,'game/.asset-public'))throw Error('Unexpected build asset staging directory');
 await rm(output,{recursive:true,force:true});await mkdir(resolve(output,'assets'),{recursive:true});
 for(const path of paths){
 const from=safePath(resolve(directory,'public/assets'),path),to=safePath(resolve(output,'assets'),path);await mkdir(dirname(to),{recursive:true});await copyFile(from,to);
 }
 if(localPackBase!==undefined)for(const pack of lock.packs)for(const file of pack.files){
  const from=safePath(resolve(directory,'public'),pack.prefix+file.path),to=safePath(output,localPackBase.replace(/^\/|\/$/g,'')+'/'+objectKey(pack,file));
  await mkdir(dirname(to),{recursive:true});await copyFile(from,to);
  if((await stat(to)).size!==file.bytes||await hashFile(to)!==file.sha256)throw Error('Local pack checksum mismatch: '+pack.prefix+file.path);
 }
 return output;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [command,...args]=process.argv.slice(2),option=name=>{const i=args.indexOf('--'+name);return i<0?undefined:args[i+1];},group=option('group');
 try{let result;if(command==='snapshot')result=await snapshot({origin:option('origin'),bucket:option('bucket')});else if(command==='pull')result=await pullAssets({group,offline:args.includes('--offline')});else if(command==='verify')result=await verifyLocal({group});else if(command==='edit')result=await editPack({group});else if(command==='push')result=await upload({group});else if(command==='verify-remote')result=await verifyRemote({group,seal:args.includes('--seal')});else if(command==='check-published')result=await checkPublished();else if(command==='prepare-public')result=await preparePublic();else throw Error('Usage: asset-store.mjs snapshot [--origin HTTPS_URL --bucket oss://BUCKET/PREFIX] | pull [--group cities/kansai] [--offline] | edit --group cities/kansai | verify | push | verify-remote [--seal] | check-published | prepare-public');console.log(command==='snapshot'?{packs:result.packs.length,files:selected(result).length}:result);}catch(e){console.error(e);process.exitCode=1;}
}
