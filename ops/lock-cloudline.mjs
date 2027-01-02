// Freeze radio takes into the shared library before Workbench recycles this checkout.
import {readLock,writeLock,packDigest,hashFile,project} from './asset-store.mjs';
import {readFile,mkdir,copyFile,stat} from 'node:fs/promises';
import {join,extname} from 'node:path';
const read=async file=>JSON.parse(await readFile(file));
const lock=await readLock(),files=[];
if(process.argv[2]==='--sirens'){
 const {stems}=await read('game/src/failure/sirens.json');
 const {mixes}=await read('game/src/history/rescue-assets.json');
 for(const table of [stems,mixes.en,mixes.zh]){
  for(const item of Object.values(table))files.push(item.path);
 }
}else if(process.argv[2]==='--history'){
 const collect=value=>{
  if(!value||typeof value!=='object')return;
  if(value.path?.startsWith('assets/radio/'))files.push(value.path);
  for(const child of Object.values(value))collect(child);
 };
 for(const name of ['voice-assets','opening-assets','rescue-assets','qf32/voice-assets','sichuan/voice-assets','sichuan/failure-assets','sichuan/incapacitation-assets']){
  collect(await read('game/src/history/'+name+'.json'));
 }
}else files.push(...await read(join(process.argv[2],'produced.json')));
if(!process.argv.includes('--flight')&&!process.argv.includes('--phrases')){
const failure=await read('game/src/failure/voice-assets.json');
for(const lang of ['zh','en']){
 for(const table of [failure.mixes[lang],failure.speech[lang],...Object.values(failure.excerpts[lang])]){
  for(const item of Object.values(table))files.push(item.path);
 }
}
}
const dir=join(project,'authoring/cloudline');
await mkdir(dir,{recursive:true});
const packs=lock.packs.filter(p=>p.prefix.startsWith('assets/radio/')).sort((a,b)=>b.prefix.length-a.prefix.length);
const changed=new Map();
if(process.argv.includes('--flight')){
 const pack=packs.find(p=>p.prefix==='assets/radio/runway-phrases/');
 const retired=new Set(await read(join(process.argv[2],'retired.json')));
 const bank=await read('game/src/comms/flight-voices.json');
 const current=new Set(Object.values(bank.phrases).map(p=>p.file));
 const keep=pack.files.filter(({path})=>current.has(pack.prefix+path)||
  (!path.startsWith('flight/')&&!retired.has(pack.prefix+path)));
 if(keep.length!==pack.files.length)changed.set(pack,new Map(keep.map(f=>[f.path,f])));
}
for(const file of new Set(files)){
 const pack=packs.find(p=>file.startsWith(p.prefix));
 if(!pack)continue;
 const path=file.slice(pack.prefix.length),src=join(project,'public',file),sha256=await hashFile(src);
 const existing=pack.files.find(f=>f.path===path);
 if(existing?.sha256===sha256)continue;
 if(!changed.has(pack))changed.set(pack,new Map(pack.files.map(f=>[f.path,f])));
 changed.get(pack).set(path,{path,bytes:(await stat(src)).size,sha256});
 const folder=join(dir,sha256.slice(0,2));
 await mkdir(folder,{recursive:true});
 await copyFile(src,join(folder,sha256+extname(file)));
}
for(const [pack,items] of changed){
 pack.baseSha256??=pack.sha256;
 pack.files=[...items.values()].sort((a,b)=>a.path.localeCompare(b.path,'en'));
 pack.sha256=packDigest(pack.files);
 console.log(pack.prefix,pack.files.length);
}
const {stagePack,snapshotSources}=await import('./media-store.mjs');
await stagePack({packs:[...changed.keys()]});
await snapshotSources();
await writeLock(project,lock);
