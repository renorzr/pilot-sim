import {constants,copyFileSync,lstatSync,mkdirSync,readdirSync,renameSync,rmSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {publicPaths} from '../asset-store.mjs';

function describe(context,root,path){
 const {size,content}=context.describe(join(root,path));
 return {path,bytes:size,sha256:content};
}

export async function publicFiles(context,lock){
 const paths=await publicPaths(context.root,lock);
 return paths.map(path=>describe(context,join(context.root,'public'),'assets/'+path));
}

// Enumerate the real tree, including unknown files. Receipt paths are only
// compared for equality and never used to decide where to write.
export function inventory(context,root,omitPacks=false){
 const files=[];
 function visit(prefix){
  for(const entry of readdirSync(join(root,prefix),{withFileTypes:true})){
   const path=prefix+entry.name;
   if(omitPacks&&path==='_flight-assets')continue;
   if(entry.isDirectory())visit(path+'/');
   else if(entry.isFile())files.push(describe(context,root,path));
   else throw Error('Unexpected site link or special file: '+path);
  }
 }
 if(!lstatSync(root).isDirectory())throw Error('Expected directory: '+root);
 visit('');
 return files.sort((a,b)=>a.path<b.path?-1:1);
}

export function syncMedia(context,root,media,current,metrics){
 const old=new Map(current.map(f=>[f.path,f]));
 const wanted=new Set(media.map(f=>f.path));
 for(const path of old.keys())if(!wanted.has(path)){
  rmSync(join(root,path));
  metrics.removed++;
 }
 for(const file of media){
  const {path,bytes,sha256}=file,prior=old.get(path);
  if(prior?.bytes===bytes&&prior.sha256===sha256){metrics.reused++;continue;}
  const target=join(root,path),tmp=target+'.'+randomUUID();
  mkdirSync(dirname(target),{recursive:true});
  if(lstatSync(target,{throwIfNoEntry:false})?.isDirectory())rmSync(target,{recursive:true});
  try{
   copyFileSync(join(context.root,'public',path),tmp,constants.COPYFILE_EXCL);
   renameSync(tmp,target);
   const actual=describe(context,root,path);
   if(actual.bytes!==bytes||actual.sha256!==sha256)throw Error('Public asset changed: '+path);
   metrics.copiedBytes+=bytes;
  }finally{rmSync(tmp,{force:true});}
 }
}
