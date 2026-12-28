// Apply pinned Chinese cuts without rebuilding unrelated Cloudline takes.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';

const stage=process.argv[2],root='game/src/comms/';
const read=file=>JSON.parse(readFileSync(file));
const save=(file,value)=>writeFileSync(file,JSON.stringify(value,null,2)+'\n');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const catalogue=root+'phrase-catalogue.json',bank=read(catalogue),cuts=read(join(stage,'cuts.json'));
const produced=[],keys=[];
for(const [id,cut] of Object.entries(cuts)){
 const old=bank.phrases[id];
 for(const field of ['actor','language','role','text'])assert.equal(cut[field],old[field]);
 for(const field of ['file','sha256','clip'])assert.equal(cut.source[field],old.source[field]);
 bank.phrases[id]=cut;
 produced.push(cut.file);
}
for(const [key,plan] of Object.entries(bank.clips)){
 if(!plan.parts.some(id=>cuts[id]))continue;
 const departure=plan.role==='tower'&&['e','h','j'].includes(plan.actor)&&
  key==='zh:'+plan.actor+':airline-departure-climb-0';
 assert(plan.language==='zh'&&(plan.role==='pilot'||departure)&&plan.spokenText&&!plan.reviewedRetake,key);
 plan.duration=plan.parts.reduce((sum,id)=>sum+bank.phrases[id].frames,0)/bank.sampleRate+
  (plan.parts.length-1)*plan.gapMs/1000;
 plan.budget=plan.duration;
 keys.push(key);
}
assert(keys.length);
save(catalogue,bank);
execFileSync(process.execPath,['ops/compile-radio-phrase-fallbacks.mjs','--only',JSON.stringify(keys)],{stdio:'inherit'});

const {clips}=read(catalogue),zh=read(root+'pilot-voices.json'),durations=read(root+'durations.json');
function alias(src,file){
 // Atomic replacement also detaches links to immutable cache objects.
 const target='public/'+file;
 mkdirSync(dirname(target),{recursive:true});
 copyFileSync('public/'+src,target+'.tmp');
 renameSync(target+'.tmp',target);
 produced.push(file);
}
for(const key of keys){
 const [,actor,clip]=key.split(':'),{file,sha256,bytes,duration}=clips[key].fallback;
 produced.push(file);
 const old=zh.voices[actor].clips[clip];
 if(old){
  const record={sha256,bytes,duration,file:clip+'-'+sha256.slice(0,16)+'.mp3'};
  alias(file,'assets/radio/pilots/'+actor+'/'+record.file);
  Object.assign(old,record);
  if(old.clean)old.clean=record;
 }
 if(actor==='xiaoxiao'){
  assert(Object.hasOwn(durations,clip));
  alias(file,'assets/radio/'+clip+'.mp3');
  durations[clip]=duration;
 }
}
// Match compile-cloudline's insertion order, including non-phrase recordings.
const versions={};
for(const [key,plan] of Object.entries(clips)){
 if(plan.language==='zh'&&plan.spokenText)versions[key]=plan.source.sha256;
}
for(const [event,lines] of Object.entries(read(root+'script.json'))){
 for(const [index,[role]] of lines.entries()){
  const clip=event+'-'+index;
  if(!['tower','pilot'].includes(role)||clips['zh:e:'+clip])continue;
  for(const [actor,voice] of Object.entries(zh.voices))versions['zh:'+actor+':'+clip]=voice.clips[clip].sha256;
 }
}
zh.sourceHash=hash(versions);
delete zh.version;
zh.version=hash(zh).slice(0,20);
save(root+'pilot-voices.json',zh);
save(root+'voice-version.json',{fingerprint:zh.sourceHash.slice(0,16)});
save(root+'durations.json',durations);
save(join(stage,'produced.json'),produced);
execFileSync(process.execPath,['ops/lock-cloudline.mjs',stage,'--phrases'],{stdio:'inherit'});
