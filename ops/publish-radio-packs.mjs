// Publish only locked radio deltas. Never stage the whole checkout or overwrite old versions.
import {copyFile,mkdir,mkdtemp,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {concurrent,hasPackReceipt,materialize,objectKey,project,readLock,runOss,
 safePath,selected,validateLock,AssetValidationContext,verifyRemote} from './asset-store.mjs';

export async function pendingRadioPacks(lock){
 validateLock(lock);
 const missing=[];
 await concurrent(lock.packs.filter(pack=>pack.baseSha256),async pack=>{
  if(!await hasPackReceipt(lock,pack))missing.push(pack);
 });
 return {...lock,packs:missing};
}

export async function publishRadioPacks({root=project,cache}={}){
 const lock=await pendingRadioPacks(await readLock(root));
 if(!lock.packs.length){console.log('[OSS] No pending radio packs');return;}
 const items=selected(lock);
 console.log('[OSS] Preparing',items.length,'files for',lock.packs.map(p=>p.prefix));
 const directory=await mkdtemp(join(tmpdir(),'pilot-radio-'));
 try{
  // Materialize into an isolated tree, including unchanged takes from the base pack.
  await symlink(join(root,'authoring'),join(directory,'authoring'),'dir');
  await materialize({directory,lock,cache,legacyBase:true});
  const stage=join(directory,'stage'),context=new AssetValidationContext();
  await concurrent(items,async({pack,file})=>{
   const target=safePath(stage,objectKey(pack,file));
   await mkdir(dirname(target),{recursive:true});
   await copyFile(safePath(join(directory,'public'),pack.prefix+file.path),target);
   await context.verify(target,file);
  });
  console.log('[OSS] Uploading missing radio objects');
  await runOss(['cp',stage+'/packs/',lock.bucket+'/packs/','-r','-j','24','--checkers','24',
   '--ignore-existing','--acl','public-read','--cache-control','public,max-age=31536000,immutable',
   '--no-progress','--retry-times','3'],{timeout:900000});
  console.log('[OSS] Verifying public radio files and CORS');
  console.log('[OSS] Radio verification',await verifyRemote({lock,seal:true,cache}));
 }finally{
  await rm(directory,{recursive:true,force:true});
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await publishRadioPacks();
