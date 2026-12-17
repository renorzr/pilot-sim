import {fetchOSS} from './oss-fetch.mjs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {filesUnder,hashFile} from '../asset-store.mjs';
import {deployBatch} from './deploy-progress.mjs';

export const manifestKey='flight/site-releases/assets-v1.json';
const strongTag=tag=>typeof tag==='string' && /^"[!-~]+"$/.test(tag) && !tag.slice(1,-1).includes('"');

async function readManifest(origin){
 const response=await fetchOSS(origin+'/'+manifestKey,{cache:'no-cache',signal:AbortSignal.timeout(30000)});
 // OSS may hide missing keys behind 403 for anonymous callers.
 if([403,404].includes(response.status)){await response.body?.cancel();return new Map();}
 if(!response.ok)throw Error('Asset manifest HTTP '+response.status);
 const manifest=await response.json();
 if(manifest.version!==1||!Array.isArray(manifest.assets))throw Error('Invalid OSS asset manifest');
 return new Map(manifest.assets.map(item=>[item.path,item]));
}

export async function planUploads(directory,origin){
 const previous=await readManifest(origin);
 const paths=await filesUnder(resolve(directory,'assets'));
 const records=new Map(),changed=[];
 let confirmed=0;
 await deployBatch('compare',paths,async path=>{
  const sha256=await hashFile(resolve(directory,'assets',path));
  const old=previous.get(path);
  const tag=old?.sha256===sha256 && strongTag(old.etag)?old.etag:null;
  const url=origin+'/assets/'+path.split('/').map(encodeURIComponent).join('/');
  // OSS omits strong ETags for dynamically compressed responses.
  const headers={'Accept-Encoding':'identity'};
  if(tag)headers['If-None-Match']=tag;
  const response=await fetchOSS(url,{cache:'no-cache',headers,signal:AbortSignal.timeout(180000)});
  if(tag && response.status===304){
   confirmed++;
   records.set(path,{path,sha256,etag:tag});
   return;
  }
  if(response.status===200){
   const hash=createHash('sha256');
   for await(const chunk of response.body)hash.update(chunk);
   if(hash.digest('hex')===sha256){
    records.set(path,{path,sha256,etag:response.headers.get('etag')});
    return;
   }
  }else{
   await response.body?.cancel();
   if(![403,404].includes(response.status))throw Error('Public asset HTTP '+response.status+': '+path);
  }
  changed.push(path);
 },12);
 console.log('[OSS] Total',paths.length,'unchanged',records.size,'including HTTP 304',confirmed,'to upload',changed.length);

 function finish(results){
  for(const {path,sha256,etag} of results){
   const name=path.slice('assets/'.length);
   records.set(name,{path:name,sha256,etag});
  }
  if(records.size!==paths.length)throw Error('Incomplete OSS verification');
  const assets=paths.map(path=>records.get(path));
  if(previous.size===assets.length && assets.every(({path,sha256,etag})=>{
   const old=previous.get(path);
   return old?.sha256===sha256 && old.etag===etag;
  }))return null;
  return JSON.stringify({version:1,assets});
 }
 return {paths,changed,confirmed,finish};
}
