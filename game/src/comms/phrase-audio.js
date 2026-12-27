import {pcmWave as joinPhrasePCM} from '../audio/pcm-wave.js';
export {joinPhrasePCM};
import {siteUrl} from '../urls.js';
import {RADIO_PHRASES} from './phrases.js';

// PCM assembly keeps the original speech rate, one media clock and one VHF/PTT
// envelope. No per-fragment media swaps or decoding gaps occur during playback.
export function phrasePCM(bytes,expected){
 const view=new DataView(bytes),tag=at=>String.fromCharCode(...new Uint8Array(bytes,at,4));
 if(bytes.byteLength<44||tag(0)!=='RIFF'||tag(8)!=='WAVE')throw Error('Invalid phrase WAV');
 let format=null,data=null;
 for(let offset=12;offset+8<=bytes.byteLength;){
  const name=tag(offset),length=view.getUint32(offset+4,true),start=offset+8;
  if(start+length>bytes.byteLength)throw Error('Truncated phrase WAV');
  if(name==='fmt '){if(length<16)throw Error('Invalid WAV format');format={codec:view.getUint16(start,true),channels:view.getUint16(start+2,true),rate:view.getUint32(start+4,true),bits:view.getUint16(start+14,true)};}
  if(name==='data')data=new Uint8Array(bytes,start,length);
  offset=start+length+(length&1);
 }
 if(!format||format.codec!==1||format.channels!==1||format.rate!==24000||format.bits!==16||!data||data.length!==expected.frames*2||bytes.byteLength!==expected.bytes)throw Error('Phrase format or identity mismatch');
 return data;
}
// Keep two bounded attempts within the live queue's cold-start window.
export async function flightDownload(path,read,signal){
 for(let attempt=1;attempt<=2;attempt++){
  signal?.throwIfAborted();
  const timeout=AbortSignal.timeout(3500);
  try{
   return await read({signal:signal?AbortSignal.any([signal,timeout]):timeout,...(attempt===2?{cache:'reload'}:{})});
  }catch(error){
   signal?.throwIfAborted();
   if(attempt===2)throw Error('Flight audio '+path+' failed after 2 attempts: '+error.message,{cause:error});
  }
 }
}
export class PhraseAudioCache{
 constructor({fetcher=(...args)=>globalThis.fetch(...args),makeURL=blob=>URL.createObjectURL(blob),revokeURL=url=>URL.revokeObjectURL(url),phrases=RADIO_PHRASES,maxPCMBytes=16*1024*1024,maxJoinedBytes=16*1024*1024,maxJoined=40}={}){
  Object.assign(this,{fetcher,makeURL,revokeURL,phrases,maxPCMBytes,maxJoinedBytes,maxJoined});this.pcm=new Map();this.joined=new Map();this.queue=[];this.queued=new Set();this.inflight=0;this.clock=0;this.active=null;this.closed=false;this.hits=0;this.downloads=0;this.failures=0;
 }
 ready(plan){const item=this.joined.get(plan.key);if(!item?.url)return null;item.used=++this.clock;this.hits++;return item.url;}
 protect(url){this.active=url;this.trim();}
 async part(id,flight=false,signal){
  let item=this.pcm.get(id);
  if(item){item.used=++this.clock;return item.promise;}
  const expected=this.phrases[id];if(!expected)throw Error('Unknown phrase '+id);
  item={used:++this.clock,bytes:0};this.pcm.set(id,item);
  const download=async options=>{
   this.downloads++;
   const url=siteUrl(`${expected.file}?v=${expected.sha256.slice(0,16)}`);
   const response=await this.fetcher(url,options);
   if(!response.ok)throw Error('HTTP '+response.status);
   const bytes=await response.arrayBuffer(),data=phrasePCM(bytes,expected);
   item.bytes=bytes.byteLength;this.trim();return data;
  };
  item.promise=(flight?flightDownload(expected.file,download,signal):download({})).catch(error=>{
   if(this.pcm.get(id)===item)this.pcm.delete(id);
   throw error;
  });
  return item.promise;
 }
 prepare(plan){
  if(this.closed||!plan?.parts.length)return Promise.resolve(null);
  const existing=this.joined.get(plan.key);
  if(existing){existing.used=++this.clock;if(!existing.failedAt||Date.now()-existing.failedAt<15000)return existing.promise;this.joined.delete(plan.key);}
  const item={used:++this.clock,bytes:0};this.joined.set(plan.key,item);
  item.promise=Promise.all(plan.parts.map(id=>this.part(id,plan.flight))).then(parts=>{
   if(this.closed)return null;
   const bytes=joinPhrasePCM(parts,plan.seams??plan.gapMs);item.url=this.makeURL(new Blob([bytes],{type:'audio/wav'}));item.bytes=bytes.byteLength;this.trim();return this.joined.get(plan.key)===item?item.url:null;
  }).catch(error=>{this.failures++;this.lastError=item.error=error.message;item.failedAt=Date.now();this.trim();return null;});return item.promise;
 }
 warm(plans){
  if(this.closed)return;
  for(const plan of plans){const existing=plan&&this.joined.get(plan.key);if(!plan?.parts.length||existing&&(!existing.failedAt||Date.now()-existing.failedAt<15000)||this.queued.has(plan.key))continue;if(this.queue.length>=64)break;this.queue.push(plan);this.queued.add(plan.key);}
  this.pump();
 }
 pump(){
  while(!this.closed&&this.inflight<2&&this.queue.length){const plan=this.queue.shift();this.queued.delete(plan.key);this.inflight++;this.prepare(plan).finally(()=>{this.inflight--;this.pump();});}
 }
 trim(){
  for(const [map,limit,count]of[[this.pcm,this.maxPCMBytes,Infinity],[this.joined,this.maxJoinedBytes,this.maxJoined]]){
   let size=[...map.values()].reduce((n,v)=>n+v.bytes,0);
   for(const [key,item]of[...map].sort((a,b)=>a[1].used-b[1].used)){
    if(size<=limit&&map.size<=count)break;
    if(!item.bytes&&!item.failedAt||item.url&&item.url===this.active)continue;
    if(item.url)this.revokeURL(item.url);map.delete(key);size-=item.bytes;
   }
  }
 }
 stats(){return{phrases:this.pcm.size,joined:this.joined.size,pcmBytes:[...this.pcm.values()].reduce((n,v)=>n+v.bytes,0),joinedBytes:[...this.joined.values()].reduce((n,v)=>n+v.bytes,0),queued:this.queue.length,inflight:this.inflight,hits:this.hits,downloads:this.downloads,failures:this.failures,lastError:this.lastError??null};}
 dispose(){this.closed=true;this.queue=[];this.queued.clear();for(const item of this.joined.values())if(item.url)this.revokeURL(item.url);this.joined.clear();this.pcm.clear();}
}
