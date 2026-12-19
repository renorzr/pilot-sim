import {globalAtlas as atlas,tileKey} from './global-terrain.js';
import {siteUrl} from '../urls.js';

const cache=new Map();
const version='v'+atlas.version;
const cacheKey=key=>version+'/'+key;

// Display detail and relief shading are optional. Physics and the continuous
// base mesh stay available during a timeout or corrupt response.
export function createTileLoader(onChange,request=globalThis.fetch){
 const pending=new Map(),retry=new Map();
 function load(key){
  const id=cacheKey(key),hash=atlas.tiles[key];
  if(!hash||pending.has(id)||Date.now()<retry.get(id))return;
  if(cache.has(id)){
   const data=cache.get(id);cache.delete(id);cache.set(id,data);return;
  }
  const controller=new AbortController();
  pending.set(id,controller);
  const timer=setTimeout(()=>controller.abort(),15000);
  controller.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  (async()=>{
   try{
    const response=await request(siteUrl('assets/terrain/'+id+'.bin'),{signal:controller.signal});
    if(!response.ok)throw Error('Terrain HTTP '+response.status);
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength!==101*101*2)throw Error('Incomplete terrain tile');
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(hash!==Array.from(digest,b=>b.toString(16).padStart(2,'0')).join(''))throw Error('Terrain checksum');
    if(controller.signal.aborted)return;
    cache.set(id,new Uint16Array(bytes));
    if(cache.size>48)cache.delete(cache.keys().next().value);
    retry.delete(id);
    onChange(key);
   }catch{
    retry.set(id,Date.now()+30000);
   }finally{clearTimeout(timer);pending.delete(id);}
  })();
 }
 return {
  load,
  ready:geo=>cache.has(cacheKey(tileKey(geo))),
  shade(geo){
   const grid=cache.get(cacheKey(tileKey(geo)));
   if(!grid)return 1;
   const i=Math.round(((geo.longitude%10+10)%10)*10),j=Math.round(((geo.latitude%10+10)%10)*10);
   // Fade the extra directional rock contrast to neutral at tile boundaries.
   if(i<=0||j<=0||i>=100||j>=100)return 1;
   const k=j*101+i;
   if(grid[k]&3)return 1;
   const rise=(grid[k+1]>>2)-(grid[k-1]>>2)+(grid[k+101]>>2)-(grid[k-101]>>2);
   return 1+Math.min(.12,Math.max(-.12,rise/10000));
  },
  dispose(){for(const controller of pending.values())controller.abort();pending.clear();}
 };
}
