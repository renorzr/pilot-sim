import {mkdir,readdir,realpath,lstat,writeFile,rename,rm} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {dirname,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifiedDigest} from './asset-validation-context.mjs';

const emitted=new Set();

// A generated pack path can be a link into the immutable object store.
// Never truncate its target, including during a failed/interrupted build.
export async function writeGenerated(url,bytes){
 const path=url instanceof URL?fileURLToPath(url):url;
 emitted.add(path);
 const length=Buffer.byteLength(bytes);
 try{
  const link=await lstat(path);
  if((link.isSymbolicLink()||link.size===length)&&verifiedDigest(path)===createHash('sha256').update(bytes).digest('hex'))return;
 }catch(e){if(e.code!=='ENOENT')throw e;}
 const tmp=path+'.'+randomUUID();
 try{
  await writeFile(tmp,bytes,{flag:'wx'});
  await rename(tmp,path);
 }finally{await rm(tmp,{force:true});}
}

// The two Hong Kong generators share an ignored tree. Preserve obsolete or
// foreign files outside the publishable tree instead of blessing them on a miss.
export async function finishGenerated(directories,exclude){
 if(process.env.PILOT_LOCAL_BUILD!=='1')return;
 const root=fileURLToPath(new URL('../../',import.meta.url));
 const backup=join(root,'.cache/local-deploy','obsolete-'+randomUUID());
 async function visit(folder){
  if(folder===exclude)return;
  const full=join(root,folder);
  if(await realpath(full)!==full)throw Error('Unexpected generated directory link: '+folder);
  for(const entry of await readdir(full,{withFileTypes:true})){
   const path=join(full,entry.name);
   if(entry.isDirectory())await visit(relative(root,path));
   else if(!emitted.has(path)){
    const target=join(backup,relative(root,path));
    await mkdir(dirname(target),{recursive:true});
    await rename(path,target);
    console.log('Preserved obsolete generated output:',relative(root,target));
   }
  }
 }
 for(const directory of directories)await visit(directory);
}
