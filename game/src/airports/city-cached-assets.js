import {siteUrl}from '../urls.js';
export async function loadCityManifest(path,cache,namespace,expected=null,signal){
 const valid=async value=>!!value&&Array.isArray(value.tiles)&&(!expected||Object.entries(expected).filter(([key])=>key!=='validate').every(([key,v])=>value[key]===v))&&(!expected?.validate||await expected.validate(value));
 const key='manifest/'+siteUrl(path);
 try{
  const response=await fetch(siteUrl(path),{cache:'no-cache',signal});if(!response.ok)throw Error('City metadata unavailable');
  const value=await response.json();if(!await valid(value))throw Error('Invalid city metadata/layout version');cache.put(namespace,key,value);return value;
 }catch(error){if(signal?.aborted)throw error;const saved=await cache.get(namespace,key);if(await valid(saved))return saved;throw error;}
}
// Cache compressed image files, retaining the renderer's bounded GPU residency.
export async function loadCachedCityTexture(record,loader,cache,namespace){
 const blob=await verifiedCityResource(record,cache,namespace,{
  key:'image/'+record.sha256,url:siteUrl(record.path)+'?v='+record.sha256.slice(0,12)
 });
 const url=URL.createObjectURL(blob);try{return await loader.loadAsync(url);}finally{URL.revokeObjectURL(url);}
}

export const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
export async function validateResourceManifest(value){
 if(!value?.layoutId||!Array.isArray(value.files))return false;
 const {sha256,tiles,...identity}=value;return hash(new TextEncoder().encode(JSON.stringify(identity)+'\n')).then(actual=>actual===sha256);
}
export async function verifiedCityResource(record,cache,namespace,{isCurrent=()=>true,signal,previous,key='bytes/'+record.sha256,url=siteUrl(record.path)}={}){
 const valid=async blob=>blob instanceof Blob&&blob.size===record.bytes&&await hash(await blob.arrayBuffer())===record.sha256;
 let blob=await cache.get(namespace,key);
 if(!blob&&previous){
  const legacy=await cache.get(previous,key);
  if(await valid(legacy)&&isCurrent()){cache.put(namespace,key,legacy);return legacy;}
 }
 if(!isCurrent())throw new DOMException('City load cancelled','AbortError');
 if(!await valid(blob)){
  const response=await fetch(url,{signal});if(!response.ok)throw Error('City resource unavailable: '+record.path);blob=await response.blob();
  if(!await valid(blob))throw Error('City resource checksum mismatch: '+record.path);
  if(isCurrent())cache.put(namespace,key,blob);
 }
 if(!isCurrent())throw new DOMException('City load cancelled','AbortError');return blob;
}
