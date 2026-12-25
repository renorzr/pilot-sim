import {lstatSync,statSync,realpathSync,openSync,closeSync,readSync,fstatSync} from 'node:fs';
import {createHash} from 'node:crypto';

// The validation CLI walks tens of thousands of short files. Keep metadata
// probes together and use one bounded streaming buffer, even for large packs.
const identity=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':');
const big={bigint:true};
export function fileIdentity(path){
 const link=lstatSync(path,big),target=link.isSymbolicLink()?statSync(path,big):link;
 if(!target.isFile())throw Error('Asset is not a file: '+path);
 const physical=identity(target),actual=realpathSync.native(path);
 return {key:actual+':'+physical,actual,physical,logical:identity(link),size:Number(target.size)};
}
const buffer=Buffer.allocUnsafe(256*1024);
export function verifiedDigest(path,before=fileIdentity(path)){
 const fd=openSync(path,'r');
 try{
  const hash=createHash('sha256');
  if(identity(fstatSync(fd,big))!==before.physical)throw Error('Asset changed before verification: '+path);
  let bytes=0,n;
  while((n=readSync(fd,buffer))>0){hash.update(buffer.subarray(0,n));bytes+=n;}
  const after=fileIdentity(path);
  if(bytes!==before.size||after.key!==before.key||after.logical!==before.logical||identity(fstatSync(fd,big))!==before.physical)
   throw Error('Asset changed during verification: '+path);
  return hash.digest('hex');
 }finally{closeSync(fd);}
}

export class AssetValidationContext {
 constructor(){this.proven=new Set();this.verified=new Set();this.metrics={paths:0,hashes:0,bytes:0,hits:0};}
 restore(keys){
  if(!Array.isArray(keys)||keys.some(key=>typeof key!=='string'))return false;
  this.verified=new Set(keys);
  return true;
 }
 async verify(path,record){
  this.metrics.paths++;
  const before=fileIdentity(path);
  if(before.size!==record.bytes)throw Error('Asset size mismatch: '+path);
  const key=before.key+':'+record.sha256;
  if(this.verified.has(key))this.metrics.hits++;
  else {
   const sha256=verifiedDigest(path,before);
   this.metrics.hashes++;this.metrics.bytes+=before.size;
   if(sha256!==record.sha256)throw Error('Asset checksum mismatch: '+path);
  }
  this.verified.add(key);this.proven.add(key);
  return before.physical;
 }
}
