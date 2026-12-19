import {lstat,stat,realpath,open} from 'node:fs/promises';
import {createHash} from 'node:crypto';

// By default run-local. Only the local builder loads a checked receipt. A digest is reusable only for the SAME physical file,
// after checking every logical path and resolving its current symlink target.
// ctimeNs detects in-place edits even if an author restores size and mtime.
const identity=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':');
export async function fileIdentity(path){
 const [link,target,actual]=await Promise.all([lstat(path,{bigint:true}),stat(path,{bigint:true}),realpath(path)]);
 if(!target.isFile())throw Error('Asset is not a file: '+path);
 return {key:actual+':'+identity(target),logical:identity(link),size:Number(target.size)};
}
export class AssetValidationContext {
 constructor(){this.verified=new Map();this.proven=new Set();this.largeRead=Promise.resolve();this.metrics={paths:0,hashes:0,bytes:0,hits:0};}
 restore(keys){
  if(!Array.isArray(keys)||keys.some(key=>typeof key!=='string'))return false;
  for(const key of keys)this.verified.set(key,Promise.resolve());
  return true;
 }
 async verify(path,record){
  this.metrics.paths++;
  const before=await fileIdentity(path);
  if(before.size!==record.bytes)throw Error('Asset size mismatch: '+path);
  const key=before.key+':'+record.sha256;
  let work=this.verified.get(key);
  if(work)this.metrics.hits++;
  else {
   const hashFile=async()=>{
    const handle=await open(path,'r');
    try{
     const initial=await handle.stat({bigint:true}),hash=createHash('sha256');let bytes=0;
     for await(const chunk of handle.createReadStream({autoClose:false})){hash.update(chunk);bytes+=chunk.length;}
     const last=await handle.stat({bigint:true});this.metrics.hashes++;this.metrics.bytes+=bytes;
     if(identity(initial)!==identity(last)||bytes!==record.bytes||hash.digest('hex')!==record.sha256)throw Error('Asset checksum mismatch: '+path);
    }finally{await handle.close();}
   };
   if(record.bytes>=8*1024*1024){
    work=this.largeRead.then(hashFile);
    this.largeRead=work.catch(()=>{});
   }else work=hashFile();
   this.verified.set(key,work);
  }
  try{await work;const after=await fileIdentity(path);if(after.key!==before.key||after.logical!==before.logical)throw Error('Asset changed during verification: '+path);}
  catch(error){this.verified.delete(key);throw error;}
  this.proven.add(key);
 }
}
