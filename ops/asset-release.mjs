// The installed hook runs this standalone, reviewed copy outside the worktree.
// Treat commits as data. Never import a pushed script or use its bucket/endpoint.
import {execFile,execFileSync,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,mkdtemp,rm,copyFile,chmod,lstat,rename,appendFile} from 'node:fs/promises';
import {openSync,closeSync,readFileSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {homedir,tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';

const exec=promisify(execFile),script=fileURLToPath(import.meta.url);
const bucket='pilot-sim-assets',origin='https://pilot-sim-assets.oss-cn-hangzhou.aliyuncs.com/flight';
const root=join(homedir(),'.local/share/pilot-sim');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024,stdio:['ignore','pipe','pipe']});
const sha=value=>createHash('sha256').update(value).digest('hex');
const valid=id=>/^[0-9a-f]{64}$/.test(id);
const commit=id=>/^[0-9a-f]{40}$/.test(id)&&!/^0+$/.test(id);
const types={'.mp3':'audio/mpeg','.wav':'audio/wav','.flac':'audio/flac','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.glb':'model/gltf-binary','.ktx2':'image/ktx2','.json':'application/json','.bin':'application/octet-stream','.gz':'application/octet-stream'};
const mediaKey=f=>'media/'+f.sha256+extname(f.path);
const packKey=(p,f)=>'packs/'+p.prefix.slice(7)+p.sha256+'/'+f.path;
const sourceKey=f=>'sources/v1/'+f.sha256+'.bin';
const receiptKey=id=>'verified/releases/v1/'+id+'.json';
const receipt=id=>({version:1,release:id});
const packProof=p=>({version:1,prefix:p.prefix,sha256:p.sha256,files:p.files.length,bytes:p.files.reduce((n,f)=>n+f.bytes,0)});
const proofKey=p=>'verified/'+p.prefix.slice(7)+p.sha256+'.json';
function validateFile(f){
 if(!valid(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<0)throw Error('Invalid asset record');
}
function validatePath(path){
 if(!/^[\w./-]+$/.test(path)||path.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Invalid path '+path);
}
export function releaseFor(rev){
 if(!commit(rev))throw Error('Expected a fixed Git commit');
 const blob=path=>git('show',rev+':'+path);
 const read=name=>JSON.parse(blob('ops/assets/'+name+'-lock.json'));
 const packs=read('store'),media=read('media'),sources=read('source');
 if(packs.origin!==origin||packs.bucket!=='oss://'+bucket+'/flight'||[packs,media,sources].some(x=>x.version!==1))
  throw Error('Unexpected asset configuration');
 const paths=new Set();
 function unique(path){
  validatePath(path);
  if(!path.startsWith('assets/')||paths.has(path))throw Error('Invalid or duplicate runtime path '+path);
  paths.add(path);
 }
 for(const p of packs.packs){
  if(!/^assets\/(cities|radio|maps)\//.test(p.prefix)||!p.prefix.endsWith('/')||p.sha256!==sha(JSON.stringify(p.files)))throw Error('Invalid pack '+p.prefix);
  for(const f of p.files){unique(p.prefix+f.path);validateFile(f);}
 }
 const routes={origin,packs:packs.packs.map(p=>({prefix:p.prefix,path:'packs/'+p.prefix.slice(7)+p.sha256+'/'})).sort((a,b)=>b.prefix.length-a.prefix.length)};
 const index=blob('game/src/asset-packs.js').split('export default ')[1]?.trim().replace(/;$/,'');
 if(JSON.stringify(JSON.parse(index))!==JSON.stringify(routes))throw Error('Generated asset-packs.js does not match store-lock.json');
 for(const f of media.files){
  unique(f.path);validateFile(f);
  if(!types[extname(f.path)])throw Error('Unknown media type '+f.path);
 }
 for(const g of sources.groups){
  validateFile(g);
  for(const f of g.files){validatePath(f.path);validateFile(f);}
  if(g.files.reduce((n,f)=>n+f.bytes,0)!==g.bytes)throw Error('Source archive length mismatch');
 }
 const id=sha(JSON.stringify([packs,media,sources]));
 return {id,packs:packs.packs,media:media.files,sources:sources.groups};
}
async function matches(key,expected){
 const response=await fetch(origin+'/'+key,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
 if([403,404].includes(response.status)){await response.body?.cancel();return false;}
 if(!response.ok)throw Error('OSS receipt HTTP '+response.status);
 const actual=await response.json();
 if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Incorrect receipt '+key);
 return true;
}
const published=r=>matches(receiptKey(r.id),receipt(r.id));
async function parallel(items,work){
 let i=0;
 const tasks=Array.from({length:Math.min(8,items.length)},async()=>{
  while(i<items.length){const index=i++;try{await work(items[index]);}catch(e){i=items.length;throw e;}}
 });
 const failed=(await Promise.allSettled(tasks)).find(t=>t.status==='rejected');
 if(failed)throw failed.reason;
}
async function api(operation,key,args=[]){
 const {stdout}=await exec('ossutil',['api',operation,'--bucket',bucket,'--key','flight/'+key,...args,'--output-format','json'],{timeout:240000});
 // ossutil 2.3 appends a human-readable duration even for JSON.
 return JSON.parse(stdout.replace(/\s+\d+(?:\.\d+)?\(s\) elapsed\s*$/,''));
}
function etag(result){
 return (result.Header?.Etag?.[0]??result.ETag??'').replaceAll('"','').toLowerCase();
}
// OSS exposes the CRC-64 of the assembled object. Multipart ETags are opaque.
export function crc64(bytes){
 const hi=new Uint32Array(256),lo=new Uint32Array(256);
 for(let i=0;i<256;i++){
  let value=BigInt(i);
  for(let j=0;j<8;j++)value=(value>>1n)^((value&1n)?0xc96c5795d7870f42n:0n);
  hi[i]=Number(value>>32n);lo[i]=Number(value&0xffffffffn);
 }
 let high=-1,low=-1;
 for(let i=0;i<bytes.length;i++){
  const index=(low^bytes[i])&255;
  low=(low>>>8)^(high<<24)^lo[index];
  high=(high>>>8)^hi[index];
 }
 return ((BigInt(~high>>>0)<<32n)|BigInt(~low>>>0)).toString();
}
async function put(key,file,f,acl='public-read'){
 const bytes=await readFile(file);
 if(bytes.length!==f.bytes||sha(bytes)!==f.sha256)throw Error('Bad staged bytes '+key);
 if(bytes.length>=32*1024*1024){
  await exec('ossutil',['cp',file,'oss://'+bucket+'/flight/'+key,'--ignore-existing',
   '--bigfile-threshold','32M','--part-size','1M','--parallel','12','--retry-times','3',
   '--acl',acl,'--content-type',types[extname(key)]||'application/octet-stream',
   '--cache-control',acl==='private'?'private,no-store':'public,max-age=31536000,immutable','--no-progress'],
   {timeout:1200000});
  const remote=await api('head-object',key);
  if(Number(remote.Header['Content-Length']?.[0])!==bytes.length||
     remote.Header['X-Oss-Hash-Crc64ecma']?.[0]!==crc64(bytes)||!etag(remote))
   throw Error('OSS multipart checksum mismatch '+key);
  return etag(remote);
 }
 const md5=createHash('md5').update(bytes).digest('hex');
 let result;
 try{
  result=await api('put-object',key,['--body','file://'+file,'--object-acl',acl,'--forbid-overwrite',
   '--content-type',types[extname(key)]||'application/octet-stream','--cache-control',acl==='private'?'private,no-store':'public,max-age=31536000,immutable']);
 }catch(e){
  if(!/FileAlreadyExists|ObjectAlreadyExists|409 Conflict/.test(e.stderr+e.stdout))throw e;
 }
 // OSS normal PUTs have a single-part MD5 ETag. No GET of the payload.
 if(!result||!etag(result))result=await api('head-object',key);
 if(etag(result)!==md5)throw Error('OSS ETag mismatch '+key);
 return md5;
}
async function seal(key,value){
 const dir=await mkdtemp(join(tmpdir(),'pilot-receipt-'));
 try{
  const body=Buffer.from(JSON.stringify(value)),file=join(dir,'receipt.json');
  await writeFile(file,body);
  await put(key,file,{sha256:sha(body),bytes:body.length});
  if(!await matches(key,value))throw Error('Receipt unavailable '+key);
 }finally{await rm(dir,{recursive:true,force:true});}
}
export function delta(current,previous){
 const known=new Set([...(previous?.media??[]).map(mediaKey),...(previous?.sources??[]).map(sourceKey)]);
 const pending=new Map();
 for(const f of current.media)pending.set(mediaKey(f),f);
 for(const f of current.sources)pending.set(sourceKey(f),f);
 return [...pending].filter(([key])=>!known.has(key));
}
async function publish(current,base){
 if(await published(current))return;
 let previous;
 if(commit(base)){
  let old;
  try{old=releaseFor(base);}catch{console.log('No usable previous catalogue');}
  if(old&&await published(old))previous=old;
 }
 // A retry after interruption only needs to send unfinished objects.
 // Verify the cached ETag with HEAD before trusting any local progress record.
 const logs=join(root,'releases');
 await mkdir(logs,{recursive:true,mode:0o700});
 const journal=join(logs,current.id+'.progress');
 const done=new Map((await readFile(journal,'utf8').catch(e=>{
  if(e.code!=='ENOENT')throw e;return '';
 })).trim().split('\n').map(line=>line.split(' ')));
 async function once(key,action){
  if(done.get(key)){
   const remote=await api('head-object',key);
   if(etag(remote)===done.get(key))return;
   throw Error('Unexpected remote object '+key);
  }
  const tag=await action();
  if(tag)await appendFile(journal,key+' '+tag+'\n',{mode:0o600});
 }
 const pending=delta(current,previous);
 console.log('New public media and private archives:',pending.length);
 const object=f=>join(root,'objects',f.sha256);
 await parallel(pending,async([key,f])=>{
  const privateSource=key.startsWith('sources/');
  await once(key,()=>put(key,privateSource?join(root,'private',f.sha256):object(f),f,privateSource?'private':'public-read'));
 });
 const oldFiles=new Map();
 for(const pack of previous?.packs??[])for(const f of pack.files)oldFiles.set(f.sha256,packKey(pack,f));
 for(const p of current.packs){
  if(previous?.packs.some(q=>p.sha256===q.sha256&&p.prefix===q.prefix)||await matches(proofKey(p),packProof(p)))continue;
  console.log('Publishing',p.prefix,p.files.length);
  await parallel(p.files,async f=>{
   const key=packKey(p,f),src=oldFiles.get(f.sha256);
   if(!src){
    const local=object(f);
    const file=await lstat(local).catch(e=>{if(e.code!=='ENOENT')throw e;});
    return once(key,()=>put(key,file?local:join(homedir(),'.cache/pilot-sim/assets/objects',f.sha256),f));
   }
   // Reuse the previously attested object inside OSS, without a runner download.
   await once(key,async()=>{
    const result=await api('copy-object',key,['--copy-source','/'+bucket+'/flight/'+src,'--object-acl','public-read']);
    return etag(result);
   });
  });
  await seal(proofKey(p),packProof(p));
 }
 await seal(receiptKey(current.id),receipt(current.id));
 await rm(journal,{force:true});
 console.log('Asset release ready',current.id);
}
export function target(input){
 for(const line of input.trim().split('\n')){
  const [,rev,ref,base]=line.split(' ');
  if(ref==='refs/heads/main'&&commit(rev))return {rev,base};
 }
}
async function hook(remote,url){
 const push=target(readFileSync(0,'utf8'));
 if(!push)return;
 if(!/^(https:\/\/github.com\/|git@github.com:)renorzr\/pilot-sim(\.git)?$/.test(url))throw Error('Untrusted production destination '+remote);
 const release=releaseFor(push.rev);
 if(await published(release))return;
 const dir=join(root,'releases');await mkdir(dir,{recursive:true,mode:0o700});
 const log=join(dir,release.id+'.log'),fd=openSync(log,'a',0o600);
 const child=spawn('flock',['-n',join(dir,release.id+'.lock'),process.execPath,script,'publish',push.rev,push.base],
  {detached:true,stdio:['ignore',fd,fd]});
 await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail);});
 closeSync(fd);
 // Give small deltas a chance to finish within Workbench's 30s Git budget.
 const status=await new Promise(ok=>{
  const timer=setTimeout(()=>ok('running'),10000);
  child.once('exit',code=>{clearTimeout(timer);ok(code);});
 });
 child.unref();
 if(status===0)return;
 if(status==='running')throw Error('素材正在后台发布，完成后请重新推送。日志 '+log);
 throw Error('素材发布未完成或已有任务在运行，请检查日志后重新推送。'+log);
}
async function install(){
 if(git('config','--name-only','--list').toLowerCase().split('\n').includes('core.hookspath'))throw Error('Existing core.hooksPath, install manually');
 const dir=resolve(git('rev-parse','--git-common-dir').trim(),'hooks');
 await mkdir(dir,{recursive:true});
 const file=join(dir,'pre-push'),marker='# pilot-sim asset release v1';
 const old=await readFile(file,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;});
 if(old!==undefined&&!old.includes(marker))throw Error('Existing pre-push hook preserved');
 await copyFile(script,join(dir,'pilot-release.mjs.tmp'));
 await rename(join(dir,'pilot-release.mjs.tmp'),join(dir,'pilot-release.mjs'));
 await writeFile(file,'#!/bin/sh\n'+marker+'\nexec node "$(dirname "$0")/pilot-release.mjs" hook "$@"\n');
 await chmod(file,0o755);
 console.log('Installed',file);
}
if(import.meta.url===pathToFileURL(resolve(process.argv[1]||'')).href){
 const [command,a,b]=process.argv.slice(2);
 try{
  if(command==='install')await install();
  else if(command==='hook')await hook(a,b);
  else{
   const rev=a==='HEAD'||!a?git('rev-parse','HEAD').trim():a;
   const release=releaseFor(rev);
   if(command==='publish')await publish(release,b??git('rev-parse','origin/main').trim());
   else if(command==='check'){
    if(!await published(release))throw Error('Missing asset receipt. Publish assets before deployment.');
    console.log('Verified asset release',release.id);
   }else throw Error('Expected install, check or publish');
  }
 }catch(e){console.error(e.message);process.exitCode=1;}
}
