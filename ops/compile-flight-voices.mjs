import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {phrasePCM} from '../game/src/comms/phrase-audio.js';

const dir='game/qa/flight';
const training=process.argv.includes('--training');
const manifest='game/src/comms/'+(training?'training':'flight')+'-voices.json';
const {labels,requests}=JSON.parse(readFileSync(dir+(training?'/training.json':'/plan.json')));
const previous=JSON.parse(readFileSync(manifest)).phrases;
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
 if(statSync('public/'+file).size!==bytes||duration!==frames/24000||take.actor!==actor||take.role!==role||take.spokenText!==spokenText||take.intonation!==intonation||take.language!==language||take.text!==text)throw Error(id);
 const data=readFileSync('public/'+file);
 if(createHash('sha256').update(data).digest('hex')!==sha256)throw Error(file);
 const pcm=phrasePCM(data.buffer.slice(data.byteOffset,data.byteOffset+bytes),take);
 if(training){
  const samples=new Int16Array(pcm.buffer,pcm.byteOffset,frames);
  if(samples[0]||samples.at(-1)||samples.some(v=>Math.abs(v)>=32767)||!samples.some(v=>Math.abs(v)>2000))throw Error('Bad seam or level '+id);
 }
 produced.push(file);
 phrases[id]={actor,language,role,text,spokenText,intonation,file,sha256,frames,bytes,duration};
}
writeFileSync(dir+'/produced.json',JSON.stringify(produced));
writeFileSync(manifest,JSON.stringify({labels,phrases},null,1)+'\n');
console.log(Object.keys(phrases).length);
