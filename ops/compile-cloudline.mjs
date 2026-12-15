// Publish the same PCM performance to the phrase, cold and legacy paths.
import {readFileSync,writeFileSync,existsSync,mkdirSync,copyFileSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join} from 'node:path';
import assert from 'node:assert/strict';
import {RADIO_PACKS} from '../game/src/comms/radio-packs.js';
import {spokenText,synthesisText} from './lib/radio-pronunciation.mjs';
const stage=process.argv[2],root='game/src/comms/',read=file=>JSON.parse(readFileSync(file));
const load=name=>read(root+name+'.json');
const save=(file,data,indent=2)=>writeFileSync(file,JSON.stringify(data,null,indent)+'\n');
const store=(name,data,indent)=>save(root+name+'.json',data,indent);
const digest=b=>createHash('sha256').update(b).digest('hex'),hash=data=>digest(JSON.stringify(data));
const {mapping}=read(join(stage,'jobs.json')),encoded=read(join(stage,'encoded.json'));
const take=id=>read(join(stage,'runway-radio/voice',mapping[id]+'.json'));
const zh=load('pilot-voices'),en=load('english-pilot-clean');
const durations={en:load('durations.en'),zh:load('durations')},versions={zh:{},en:{}};
const produced=new Set(),hk=new Map();
function put(src,file,sha){
 const target='public/'+file;
 if(produced.has(file)){assert.equal(digest(readFileSync(target)),sha);return;}
 assert.equal(digest(readFileSync(src)),sha,src);
 mkdirSync(dirname(target),{recursive:true});
 if(existsSync(target))assert(!lstatSync(target).isSymbolicLink(),target);
 if(src!==target)copyFileSync(src,target);
 produced.add(file);
}
function localHK(src,p){
 const name=p.sha256+src.slice(src.lastIndexOf('.')),path='assets/hongkong-radio/v1/'+name;
 put(src,path,p.sha256);
 copyFileSync(src,'ops/assets/hongkong/resources/radio/'+name);
 hk.set(path,{path,file:'radio/'+name,sha256:p.sha256,bytes:p.bytes});
 return path;
}
function legacy(key,p,src,audio){
 const [lang,actor,clip]=key.split(':'),{sha256,bytes,duration}=audio;
 const spoken=spokenText(p.text,lang),suffix=sha256.slice(0,16)+'.mp3';
 const item={sha256,bytes,duration};
 versions[lang][key]=sha256;
 if(lang==='zh'){
  const old=zh.voices[actor].clips[clip];
  if(old){
   const file=clip+'-'+suffix;
   put(src,'assets/radio/pilots/'+actor+'/'+file,sha256);
   Object.assign(old,item,{file,spokenText:spoken,serviceModel:p.source?.serviceModel??'assembled'});
   if(old.clean)old.clean={...item,file};
  }
 }else if(en.clips[clip]){
  const file=clip+'-clean-'+suffix;
  put(src,'assets/radio/en/pilots/'+file,sha256);
  Object.assign(en.clips[clip],item,{file,spokenText:spoken});
 }
 if(lang==='en'||actor==='xiaoxiao'){
  const file='assets/radio/'+(lang==='en'?'en/':'')+clip+'.mp3';
  if(existsSync('public/'+file))put(src,file,sha256);
  const table=RADIO_PACKS[clip.split('-')[0]]?.durations[lang]??durations[lang];
  table[clip]=duration;
 }
}
const banks=['phrase-catalogue','runway-catalogue','hongkong-radio'].map(load);
const hkPlan='ops/assets/hongkong/radio-requests.json',runPlan='ops/assets/runway-radio/requests.json';
const hkIds=new Set(read(hkPlan).requests.map(p=>p.id));
for(const bank of banks)for(const [id,p]of Object.entries(bank.phrases)){
 if(mapping[id]){
  const next=take(id);
  for(const k of ['actor','role','text','language'])assert.equal(p[k],next[k]);
  assert.equal(next.spokenText,spokenText(p.text,p.language));
  if(hkIds.has(id))next.file=next.source.file=localHK('public/'+next.file,next);
  else put('public/'+next.file,next.file,next.sha256);
  bank.phrases[id]=next;
 }else if(/^assets\/radio\/(en\/)?[^/]+\.mp3$/.test(p.source.file)){
  // Preserve pre-migration donor hashes before updating the default MP3s.
  const file='assets/radio/phrases/donors/'+p.source.sha256+'.mp3';
  put('public/'+p.source.file,file,p.source.sha256);p.source.file=file;
 }
}
// The original crosswind recording also backs an unchanged acknowledgement.
const failureFile='game/src/failure/voice-assets.json',failure=read(failureFile);
const ack=failure.excerpts.en.aria.ack,donor='assets/radio/phrases/donors/'+ack.sourceSha256+'.mp3';
put('public/'+ack.sourcePath,donor,ack.sourceSha256);
ack.sourcePath=donor;save(failureFile,failure);
for(const [index,bank]of banks.entries()){
 for(const [key,c]of Object.entries(bank.clips)){
  if(!c.parts.some(id=>mapping[id]))continue;
  const parts=c.parts.map(id=>bank.phrases[id]),recipe=hash([parts.map(p=>p.sha256),c.gapMs]);
  const record=encoded[recipe],src=join(stage,'encoded',recipe+'.mp3');
  assert(record,key);
  const file=index===2&&c.runwayId?localHK(src,record):'assets/radio/'+(index===1?'runway-phrases':'phrases')+'/fallback/'+record.sha256.slice(0,32)+'.mp3';
  put(src,file,record.sha256);
  c.duration=parts.reduce((n,p)=>n+p.frames,0)/24000+(parts.length-1)*c.gapMs/1000;
  c.spokenText=spokenText(c.text,c.language);
  c.budget=Math.max(c.reviewedRetake?c.budget:0,c.duration,record.duration);
  c.fallback={kind:'assembled',recipe,file,...record};
  const kind=c.source.kind;
  c.source={kind,file,sha256:record.sha256,duration:record.duration};
  if(!index)legacy(key,c,src,record);
 }
 delete bank.fingerprint;bank.fingerprint=hash(bank);
}
for(const key of Object.keys(mapping).filter(k=>k.includes(':'))){
 const p=take(key),recipe=hash([[p.sha256],0]),src=join(stage,'encoded',recipe+'.mp3');
 legacy(key,p,src,encoded[recipe]);
}
for(const [name,pack]of Object.entries(RADIO_PACKS)){
 pack.version=hash([pack.zh,pack.en,pack.durations,banks[0].fingerprint]).slice(0,20);
 store(name+'-radio',pack);
}
for(const lang of ['zh','en']){
 const suffix=lang==='zh'?'':'.en';
 store('durations'+suffix,durations[lang]);
 store('voice-version'+suffix,{fingerprint:hash(versions[lang]).slice(0,16)});
}
zh.sourceHash=hash(versions.zh);delete zh.version;zh.version=hash(zh).slice(0,20);en.version=hash(versions.en).slice(0,20);
store('pilot-voices',zh);store('english-pilot-clean',en);
store('phrase-catalogue',banks[0]);store('runway-catalogue',banks[1],0);store('hongkong-radio',banks[2],0);
for(const [path,bank]of [[runPlan,banks[1]],[hkPlan,banks[2]]]){
 const plan=read(path);
 for(const r of plan.requests){r.spokenText=spokenText(r.text,r.language);r.input=synthesisText(r.spokenText);}
 for(const id in plan.reused)plan.reused[id]=bank.phrases[id];
 save(path,plan);
}
const file='ops/assets/runway-radio/phrases.json';
save(file,{...read(file),phrases:banks[1].phrases});
save(join(stage,'hk-assets.json'),[...hk.values()]);
save(join(stage,'produced.json'),[...produced]);
console.log(produced.size,'published audio files');
