// Shared immutable staging survives worktree cleanup. No network writes here.
import {readFile,writeFile,mkdir,rename,rm,readdir,lstat} from 'node:fs/promises';
import {join,dirname,extname,resolve} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {project,pullAssets,readLock,publicPaths,digest,safePath,hashFile,concurrent,runOss,downloadVerified} from './asset-store.mjs';

export const library=join(homedir(),'.local/share/pilot-sim');
const catalogue=join(project,'ops/assets/media-lock.json');
const sourceIndex=join(project,'ops/assets/source-lock.json');
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const missing=e=>{if(e.code!=='ENOENT')throw e;};
const exists=path=>lstat(path).catch(missing);
const roots=['authoring','ops/assets/hongkong','ops/assets/pilot-voices','ops/assets/us1549-water','tools/radio-review/audio','ops/assets/737-classic-frame.svg'];
const sourcePattern=/\.(mp3|wav|flac|gz|pbf|part-\d+|bin|webp|svg|png|jpg|ktx2|glb|ogg|mp4)$/i;
const privateKey=sha=>'sources/v1/'+sha+'.bin';
const persist=async(file,value)=>{
 await mkdir(dirname(file),{recursive:true});
 const tmp=file+'.'+randomUUID();
 await writeFile(tmp,value,{flag:'wx',mode:0o600});
 await rename(tmp,file);
};
async function save(file,data){await persist(file,JSON.stringify(data,null,2)+'\n');}
export async function stage(bytes,folder='objects'){
 const sha256=digest(bytes),file=join(library,folder,sha256);
 if(!await exists(file)||await hashFile(file)!==sha256)await persist(file,bytes);
 return {sha256,bytes:bytes.length};
}
export async function stagePack(lock){
 await concurrent(lock.packs.flatMap(p=>p.files.map(f=>[p,f])),async([p,f])=>{
  const file=join(library,'objects',f.sha256);
  if(await exists(file)&&await hashFile(file)===f.sha256)return;
  const bytes=await readFile(safePath(join(project,'public'),p.prefix+f.path));
  if(digest(bytes)!==f.sha256)throw Error('Unstaged pack change '+p.prefix+f.path);
  await stage(bytes);
 });
}
async function scan(path,out){
 const local=safePath(project,path),s=await exists(local);
 if(!s)return;
 if(s.isDirectory())for(const name of (await readdir(local)).sort())await scan(path+'/'+name,out);
 else if(s.isFile()&&sourcePattern.test(path))out.push(path);
}
export async function snapshotMedia(){
 const lock=await readLock(),files=[];
 const previous=await read(catalogue).catch(missing);
 for(const name of await publicPaths(project,lock)){
  if(/\.(html|webmanifest|js|wasm)$/.test(name)||/^offline-[a-f0-9]+\.json$/.test(name))continue;
  const path='assets/'+name;
  if(!sourcePattern.test(name)&&!name.endsWith('.json'))throw Error('Unknown public asset '+path);
  const data=await readFile(safePath(join(project,'public'),path));
  files.push({path,...await stage(data)});
 }
 const paths=new Set(files.map(f=>f.path));
 for(const old of previous?.files??[])if(!paths.has(old.path))throw Error('Missing media, restore or explicitly retire in media-lock.json: '+old.path);
 await save(catalogue,{version:1,files});
 console.log('Staged runtime media',files.length);
}
// Stable groups bound re-uploads and keep thousands of short takes out of Git.
// The index is the only source of paths. Archives contain concatenated bytes.
export async function snapshotSources(){
 const previous=await read(sourceIndex).catch(missing);
 const groups=new Map(),paths=[];
 for(const root of roots)await scan(root,paths);
 const found=new Set(paths);
 for(const group of previous?.groups??[])for(const f of group.files)
  if(!found.has(f.path))throw Error('Restore sources before snapshot: '+f.path);
 for(const path of paths){
  const key=path.startsWith('authoring/cloudline/')?path.slice(0,22):dirname(path);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(path);
 }
 const result=[];
 for(const names of groups.values()){
  const parts=[],files=[];
  for(const path of names){
   const bytes=await readFile(safePath(project,path));
   parts.push(bytes);files.push({path,bytes:bytes.length,sha256:digest(bytes)});
  }
  result.push({...await stage(Buffer.concat(parts),'private'),files});
 }
 await save(sourceIndex,{version:1,groups:result});
 console.log('Staged private sources',paths.length,result.length,'archives');
}
async function restore(path,bytes,sha){
 if(digest(bytes)!==sha)throw Error('Damaged asset '+path);
 const local=safePath(project,path);
 if(await exists(local)){
  if(await hashFile(local)===sha)return;
  throw Error('Refusing to overwrite local edits: '+path);
 }
 await persist(local,bytes);
}
export async function pullSources({offline=false,buildOnly=false}={}){
 const {groups}=await read(sourceIndex);
 for(const group of groups){
  const wanted=group.files.filter(f=>!buildOnly||f.path.startsWith('ops/assets/')||f.path.startsWith('authoring/brand/'));
  if(!wanted.length)continue;
  if(!/^[a-f0-9]{64}$/.test(group.sha256))throw Error('Bad source archive');
  const file=join(library,'private',group.sha256);
  if(!await exists(file)){
   if(offline)throw Error('Missing offline sources: '+wanted[0].path);
   await mkdir(dirname(file),{recursive:true});
   const tmp=file+'.'+randomUUID();
   try{
    await runOss(['cp','oss://pilot-sim-assets/flight/'+privateKey(group.sha256),tmp,'--no-progress']);
    if(await hashFile(tmp)!==group.sha256)throw Error('Source archive checksum mismatch');
    await rename(tmp,file);
   }finally{await rm(tmp,{force:true});}
  }
  const bytes=await readFile(file);
  if(digest(bytes)!==group.sha256)throw Error('Invalid archive '+file);
  let offset=0;
  for(const f of group.files){
   if(!roots.some(root=>f.path===root||f.path.startsWith(root+'/'))||!sourcePattern.test(f.path))throw Error('Unexpected source '+f.path);
   if(!buildOnly||wanted.includes(f))await restore(f.path,bytes.subarray(offset,offset+f.bytes),f.sha256);
   offset+=f.bytes;
  }
  if(offset!==bytes.length)throw Error('Truncated source archive');
 }
}
export async function pullMedia({offline=false}={}){
 const {files}=await read(catalogue),{origin}=await readLock();
 await concurrent(files,async f=>{
  if(!f.path.startsWith('assets/')||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('Invalid media lock');
  const local=safePath(join(project,'public'),f.path);
  if(await exists(local)&&await hashFile(local)===f.sha256)return;
  const file=join(library,'objects',f.sha256);
  if(!await exists(file)){
   if(offline)throw Error('Missing offline media '+f.path);
   await mkdir(dirname(file),{recursive:true});
   await downloadVerified(origin+'/media/'+f.sha256+extname(f.path),file,f,f.path);
  }
  await restore('public/'+f.path,await readFile(file),f.sha256);
 });
}
if(import.meta.url===pathToFileURL(resolve(process.argv[1]||'')).href){
 const opts={offline:process.argv.includes('--offline')};
 switch(process.argv[2]){
  case 'snapshot':await snapshotMedia();break;
  case 'sources':await snapshotSources();break;
  case 'pull-sources':await pullSources(opts);break;
  case 'pull':{
   const index=process.argv.indexOf('--group'),group=index<0?undefined:process.argv[index+1];
   if(!group){await pullMedia(opts);await pullSources({...opts,buildOnly:true});}
   console.log(await pullAssets({...opts,group}));break;
  }
  default:throw Error('Expected snapshot, sources, pull or pull-sources');
 }
}
