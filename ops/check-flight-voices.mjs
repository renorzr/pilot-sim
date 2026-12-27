// Validate the release paths and offline seeds without materializing the OSS pack.
import {stat,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {hashFile,readLock,project} from './asset-store.mjs';
import {phrasePCM} from '../game/src/comms/phrase-audio.js';
import bank from '../game/src/comms/flight-voices.json' with {type:'json'};

const lock=await readLock();
const pack=lock.packs.find(p=>p.prefix==='assets/radio/runway-phrases/');
const paths=new Map(pack.files.map(f=>[pack.prefix+f.path,f]));
const used=new Set(Object.values(bank.labels)),files=new Set();
let bytes=0;
for(const [id,p] of Object.entries(bank.phrases)){
 const item=paths.get(p.file);
 if(!used.delete(id)||files.has(p.file)||!p.file.endsWith('.wav')||item?.bytes!==p.bytes||
    item.sha256!==p.sha256||p.duration!==p.frames/24000)throw Error('Invalid flight manifest '+id);
 const path=join(project,'authoring/cloudline',p.sha256.slice(0,2),p.sha256+'.wav');
 if((await stat(path)).size!==p.bytes||await hashFile(path)!==p.sha256)throw Error('Invalid flight seed '+p.file);
 const wav=await readFile(path);
 phrasePCM(wav.buffer.slice(wav.byteOffset,wav.byteOffset+wav.byteLength),p);
 files.add(p.file);
 bytes+=p.bytes;
}
if(used.size)throw Error('Missing flight phrase '+used.values().next().value);
for(const {path} of pack.files){
 if(path.startsWith('flight/')&&!files.has(pack.prefix+path))throw Error('Obsolete flight asset '+path);
}
console.log('Verified',files.size,'WAV files,',bytes,'bytes');
