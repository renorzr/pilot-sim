import {evidenceDirectory} from './qa/run.mjs';
// Authoring only; requires completed, exact whole-utterance content audits.
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
const [bankPath,auditPath]=process.argv.slice(2);
if(!bankPath||!auditPath)throw new Error('Provide the reviewed phrase bank and audit paths');
const stage=await evidenceDirectory('hongkong-radio','hongkong-radio',{resume:[bankPath,auditPath]});
const hash=b=>createHash('sha256').update(b).digest('hex'),read=async path=>JSON.parse(await readFile(path,'utf8')),plan=await read('ops/assets/hongkong/radio-requests.json'),bank=await read(bankPath),audit=await read(auditPath),base=await read('game/src/comms/phrase-catalogue.json'),assets=new Map(),requests=new Set(plan.requests.map(r=>r.id));
await mkdir('ops/assets/hongkong/resources/radio',{recursive:true});await mkdir('public/assets/hongkong-radio/v1',{recursive:true});
async function localize(file,sha){const name=sha+file.slice(file.lastIndexOf('.')),path='assets/hongkong-radio/v1/'+name;if(!assets.has(path)){const bytes=await readFile('public/'+file);if(hash(bytes)!==sha)throw Error('Corrupt Hong Kong radio source');await writeFile('ops/assets/hongkong/resources/radio/'+name,bytes);await writeFile('public/'+path,bytes);assets.set(path,{path,file:'radio/'+name,sha256:sha,bytes:bytes.length});}return path;}
for(const r of plan.requests){const p=bank.phrases[r.id],a=audit[r.id];if(!a?.passed||a.sha256!==p.sha256)throw Error('Unverified complete take '+r.id);p.file=await localize(p.file,p.sha256);p.source={...p.source,file:p.file};}
await writeFile(`${stage}/compile-phrase-bank.json`,JSON.stringify(bank)+'\n');const out={schema:1,sampleRate:24000,phrases:bank.phrases,clips:{},scripts:{}};
for(const label of plan.labels){const target=stage+'/runway-'+label+'.json';execFileSync(process.execPath,['ops/compile-runway-radio.mjs'],{env:{...process.env,PILOT_RUNWAY_PHRASE_BANK:`${stage}/compile-phrase-bank.json`,PILOT_RUNWAY_LABEL:label,PILOT_RUNWAY_RADIO_OUTPUT:target},stdio:'inherit'});const part=await read(target);Object.assign(out.clips,part.clips);Object.assign(out.scripts,part.scripts);}
for(const p of Object.values(out.clips)){const file=await localize(p.fallback.file,p.fallback.sha256);p.fallback.file=p.source.file=file;}
const prep={zh:{preparation:[]},en:{preparation:[]}};
for(const r of plan.requests.filter(r=>r.clip)){
 const p=bank.phrases[r.id];out.clips[`${r.language}:${r.actor}:hongkong-preparation-0`]={text:p.text,group:'hongkong',role:'pilot',language:r.language,actor:r.actor,parts:[r.id],gapMs:0,duration:p.duration,budget:p.duration,source:{kind:'assembled',file:p.file,sha256:p.sha256,duration:p.duration},fallback:{kind:'assembled',file:p.file,sha256:p.sha256,bytes:p.bytes,duration:p.duration}};
 prep[r.language].preparation[0]=['pilot',p.text];
}
for(const [key,p]of Object.entries(base.clips))if(key.endsWith(':ground-preparation-1')){out.clips[key.replace('ground-preparation','hongkong-preparation')]={...p,group:'hongkong',source:{kind:'assembled',...p.fallback}};for(const id of p.parts)out.phrases[id]=base.phrases[id];prep[p.language].preparation[1]=['tower',p.text];}
out.preparation=prep;out.fingerprint=hash(JSON.stringify(out));await writeFile('game/src/comms/hongkong-radio.json',JSON.stringify(out)+'\n');await writeFile('ops/assets/hongkong/radio-assets.json',JSON.stringify({schema:1,assets:[...assets.values()].sort((a,b)=>a.path.localeCompare(b.path)),approval:plan.requests.map(r=>({id:r.id,...audit[r.id]}))},null,2)+'\n');console.log('Hong Kong radio assets:',assets.size,'new complete takes:',plan.requests.length);
