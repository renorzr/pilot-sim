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
 const key='image/'+record.sha256;let blob=await cache.get(namespace,key);
 if(!(blob instanceof Blob)||blob.size!==record.bytes){
  const response=await fetch(siteUrl(record.path)+'?v='+record.sha256.slice(0,12));if(!response.ok)throw Error('City image unavailable');blob=await response.blob();
  if(blob.size===record.bytes)cache.put(namespace,key,blob);
 }
 const url=URL.createObjectURL(blob);try{return await loader.loadAsync(url);}finally{URL.revokeObjectURL(url);}
}
