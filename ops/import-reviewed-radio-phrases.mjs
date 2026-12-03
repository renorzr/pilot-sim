// Materialize the exact human-reviewed PCM ranges; never overwrite a shared donor.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {validateReview,normalize} from '../tools/radio-review/web/review-model.js';
import {joinPhrasePCM} from '../game/src/comms/phrase-audio.js';
const root=fileURLToPath(new URL('../',import.meta.url));
export const hash=value=>createHash('sha256').update(value).digest('hex');

export function planReviewedTake(item,review,pcm,datasetVersion){
 const checked=validateReview({...review,baseRevision:review.revision},item,datasetVersion);
 assert.deepEqual(checked.errors,[],item.clipKey);
 assert.equal(review.status,'approved','Only explicitly approved takes may enter the phrase library');
 assert.equal(pcm.byteLength,item.frames*2,'Canonical PCM length changed');
 assert.equal(hash(pcm),item.pcmSHA256,'Canonical PCM content changed');
 const approval={datasetVersion,id:item.id,revision:review.revision,recordSHA256:hash(JSON.stringify(review))};
 const assets=review.segments.map(segment=>{
  const identity=[item.language,item.actor,item.role,normalize(segment.text),segment.intonation,item.pcmSHA256,segment.startFrame,segment.endFrame];
  const id=hash(JSON.stringify(['manual-radio-v1',...identity])).slice(0,24);
  const raw=pcm.subarray(segment.startFrame*2,segment.endFrame*2),wav=Buffer.from(joinPhrasePCM([new Uint8Array(raw)],0));
  let peak=0,squares=0;for(let offset=0;offset<raw.length;offset+=2){const sample=raw.readInt16LE(offset)/32768;peak=Math.max(peak,Math.abs(sample));squares+=sample*sample;}
  const frames=raw.length/2,rms=Math.sqrt(squares/frames);assert(peak<1&&rms>.001,'Reviewed fragment is clipped or silent');
  const sha256=hash(wav),file=`assets/radio/phrases/manual-v1/${id}-${sha256.slice(0,12)}.wav`;
  const phrase={file,sha256,text:segment.text,language:item.language,actor:item.actor,role:item.role,intonation:segment.intonation,duration:frames/24000,frames,bytes:wav.length,peak,rms,source:{file:item.source.file,sha256:item.source.sha256,clip:item.clip,start:segment.startFrame/24000,end:segment.endFrame/24000,startFrame:segment.startFrame,endFrame:segment.endFrame,sampleRate:24000,pcmSHA256:item.pcmSHA256,approval:'radio-manual-review-v1',review:approval}};
  return{id,phrase,wav};
 });
 return{assets,approval,recipe:{clip:item.clip,group:item.group,language:item.language,actor:item.actor,role:item.role,text:item.text,parts:assets.map(a=>a.id),gapMs:item.suggestedGapMs}};
}

async function main(){
 const input=process.argv[2];assert(input,'Usage: node ops/import-reviewed-radio-phrases.mjs snapshot.json [--apply]');
 const snapshot=JSON.parse(await readFile(resolve(input),'utf8')),cataloguePath=resolve(root,'game/src/comms/phrase-catalogue.json'),catalogue=JSON.parse(await readFile(cataloguePath,'utf8'));
 assert.equal(snapshot.schema,1);assert.equal(catalogue.sampleRate,24000);const approved=snapshot.items.filter(x=>x.review.status==='approved'),pcmCache=new Map(),plans=[];
 assert(approved.length,'No approved records');
 const alreadyApplied=approved.every(({item,review})=>catalogue.clips[item.clipKey]?.manualReview?.recordSHA256===hash(JSON.stringify(review)));
 assert(alreadyApplied||snapshot.catalogueFingerprint===catalogue.fingerprint,'Catalogue changed since review; reconcile it before applying');
 for(const {item,review} of approved){
  const current=catalogue.clips[item.clipKey];assert(current,item.clipKey);for(const field of ['text','language','actor','role','group'])assert.equal(current[field],item[field],`${item.clipKey}: ${field}`);
  const source=resolve(root,'public',item.source.file);assert(source.startsWith(resolve(root,'public')+'/'));
  const sourceBytes=await readFile(source);assert.equal(hash(sourceBytes),item.source.sha256,'Original source identity changed');
  const cacheKey=item.source.sha256;if(!pcmCache.has(cacheKey))pcmCache.set(cacheKey,execFileSync('ffmpeg',['-v','error','-nostdin','-i',source,'-ar','24000','-ac','1','-f','s16le','pipe:1'],{maxBuffer:10*1024*1024}));
  plans.push({...planReviewedTake(item,review,pcmCache.get(cacheKey),snapshot.datasetVersion),item});
 }
 const assets=plans.flatMap(p=>p.assets),receipt={schema:1,datasetVersion:snapshot.datasetVersion,snapshotSHA256:hash(JSON.stringify(snapshot)),approvedTakes:plans.length,phraseCount:assets.length,deferred:snapshot.items.filter(x=>x.review.status!=='approved').map(({item,review})=>({clipKey:item.clipKey,status:review.status,notes:review.notes})),recipes:plans.map(p=>p.recipe),assets:assets.map(({id,phrase})=>({id,...phrase}))};
 console.log(JSON.stringify({approvedTakes:plans.length,phrases:assets.length,deferred:receipt.deferred,alreadyApplied,apply:process.argv.includes('--apply')},null,2));
 if(!process.argv.includes('--apply'))return;
 if(alreadyApplied){for(const asset of assets)assert.equal(hash(await readFile(resolve(root,'public',asset.phrase.file))),asset.phrase.sha256);console.log('Exact reviewed cuts already applied; no changes.');return;}
 for(const {id,phrase,wav} of assets){assert(!catalogue.phrases[id]||catalogue.phrases[id].sha256===phrase.sha256,'Phrase identity collision');await mkdir(resolve(root,'public/assets/radio/phrases/manual-v1'),{recursive:true});await writeFile(resolve(root,'public',phrase.file),wav);catalogue.phrases[id]=phrase;}
 for(const plan of plans){const current=catalogue.clips[plan.item.clipKey];current.parts=plan.recipe.parts;current.gapMs=plan.recipe.gapMs;current.duration=plan.assets.reduce((n,a)=>n+a.phrase.duration,0)+(current.parts.length-1)*current.gapMs/1000;current.budget=Math.max(current.duration,current.source.duration);current.manualReview=plan.approval;delete current.fallback;}
 delete catalogue.fingerprint;catalogue.fingerprint=hash(JSON.stringify(catalogue));await writeFile(cataloguePath+'.next',JSON.stringify(catalogue,null,2)+'\n');await rename(cataloguePath+'.next',cataloguePath);
 execFileSync(process.execPath,[resolve(root,'ops/compile-radio-phrase-fallbacks.mjs'),'--only',JSON.stringify(plans.map(p=>p.item.clipKey))],{cwd:root,stdio:'inherit'});
 // A rejected take must also stop being the source returned by legacy callers.
 // Keep its identity only for provenance and already-recorded replay sessions.
 const retakes=plans.filter(plan=>plan.item.replacesId);
 if(retakes.length){
  const compiled=JSON.parse(await readFile(cataloguePath,'utf8'));
  for(const plan of retakes){const current=compiled.clips[plan.item.clipKey];assert(current.fallback?.kind==='assembled');current.originalSource??=current.source;current.reviewedRetake={...plan.item.source,duration:plan.item.duration,frames:plan.item.frames,pcmSHA256:plan.item.pcmSHA256};const fallback=current.fallback;current.source={kind:'assembled',file:fallback.file,sha256:fallback.sha256,duration:fallback.duration};current.budget=Math.max(current.duration,fallback.duration);}
  delete compiled.fingerprint;compiled.fingerprint=hash(JSON.stringify(compiled));await writeFile(cataloguePath+'.next',JSON.stringify(compiled,null,2)+'\n');await rename(cataloguePath+'.next',cataloguePath);
 }
 const receiptPath=resolve(input).replace(/\.json$/,'.import.json');await writeFile(receiptPath,JSON.stringify(receipt,null,2)+'\n');
 console.log('Imported exact approved cuts and compiled matching complete fallbacks.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
