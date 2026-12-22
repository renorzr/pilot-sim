import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {phrasePCM} from '../game/src/comms/phrase-audio.js';

const dir='game/qa/flight';
const {labels,requests}=JSON.parse(readFileSync(dir+'/plan.json'));
const previous=JSON.parse(readFileSync('game/src/comms/flight-voices.json')).phrases;
const phrases={},produced=[];
for(const item of requests){
 const {id,actor,language,role,text,spokenText,intonation}=item;
 if(process.argv.includes('--edge-only')&&!['guy','aria','xiaoxiao','field-zh','field-en'].includes(actor))continue;
 if(previous[id]&&!process.argv.includes('--verify-all')){
  phrases[id]=previous[id];
  continue;
 }
 const take=JSON.parse(readFileSync(dir+'/voice/'+id+'.json'));
 const {file,sha256,frames,bytes,duration}=take;
 if(statSync('public/'+file).size!==bytes||duration!==frames/24000||take.actor!==actor||take.role!==role||take.spokenText!==spokenText)throw Error(id);
 const data=readFileSync('public/'+file);
 if(createHash('sha256').update(data).digest('hex')!==sha256)throw Error(file);
 phrasePCM(data.buffer.slice(data.byteOffset,data.byteOffset+bytes),take);
 produced.push(file);
 phrases[id]={actor,language,role,text,spokenText,intonation,file,sha256,frames,bytes,duration};
}
writeFileSync(dir+'/produced.json',JSON.stringify(produced));
writeFileSync('game/src/comms/flight-voices.json',JSON.stringify({labels,phrases},null,1)+'\n');
console.log(Object.keys(phrases).length);
