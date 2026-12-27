// Lossless shards preserve every frame for the alternative whole-line render.
// Only the final call is exposed to the player, never a partial transmission.
import {mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {banks} from '../game/src/comms/runway-radio.js';
import {RADIO_PHRASES} from '../game/src/comms/phrases.js';
import {phrasePCM} from '../game/src/comms/phrase-audio.js';
import {slot} from '../game/src/comms/flight-script.js';
import base from '../game/src/comms/phrase-catalogue.json' with {type:'json'};
import training from '../game/src/comms/training-voices.json' with {type:'json'};
import flights from '../game/src/comms/flight-voices.json' with {type:'json'};

const dir='game/qa/flight',folder='assets/radio/runway-phrases/flight';
mkdirSync('public/'+folder,{recursive:true});
const produced=JSON.parse(readFileSync(dir+'/produced.json'));
const phrases=new Set([flights,training].flatMap(bank=>Object.keys(bank.phrases).filter(id=>bank.phrases[id].role!=='police')));
for(const bank of [base,...banks])for(const clip of Object.values(bank.clips)){
 if(slot.test(clip.text))for(const id of clip.parts)if(!slot.test(RADIO_PHRASES[id].text))phrases.add(id);
}
const manifest='game/src/comms/flight-backup.json';
const {index,files}=JSON.parse(readFileSync(manifest));
let frames=0,parts=[];
function flush(){
 if(!frames)return;
 const file=dir+'/shard.flac',pcm=Buffer.concat(parts);
 execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','s16le','-ar','24000','-ac','1','-i','pipe:0','-threads','1','-compression_level','3',file],{input:pcm});
 const decoded=execFileSync('ffmpeg',['-nostdin','-v','error','-threads','1','-i',file,'-f','s16le','pipe:1'],{maxBuffer:pcm.length+4096});
 if(!decoded.equals(pcm))throw Error('Fallback PCM differs at shard '+files.length);
 const bytes=readFileSync(file),hash=createHash('sha256').update(bytes).digest('hex');
 const path=folder+'/'+hash.slice(0,24)+'.flac';
 writeFileSync('public/'+path,bytes);files.push(path);produced.push(path);
 frames=0;parts=[];
}
for(const id of phrases){
 const take=RADIO_PHRASES[id],path='public/'+take.file;
 if(index[take.sha256.slice(0,24)])continue;
 if(statSync(path).size!==take.bytes)throw Error(path);
 const data=readFileSync(path);
 const hash=createHash('sha256').update(data).digest('hex');
 if(hash!==take.sha256)throw Error(path);

 index[hash.slice(0,24)]=[files.length,frames];
 parts.push(phrasePCM(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),take));
 frames+=take.frames;
 if(frames>=24*24000)flush();
}
flush();
writeFileSync(dir+'/produced.json',JSON.stringify(produced));
writeFileSync(manifest,JSON.stringify({files,index})+'\n');
console.log(phrases.size,'takes',files.length,'shards');
