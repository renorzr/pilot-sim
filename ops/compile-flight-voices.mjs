import {readFileSync,writeFileSync,mkdirSync,existsSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {phrasePCM,joinPhrasePCM} from '../game/src/comms/phrase-audio.js';

const dir='game/qa/flight';
const training=process.argv.includes('--training');
const manifest='game/src/comms/'+(training?'training':'flight')+'-voices.json';
const {labels,requests}=JSON.parse(readFileSync(dir+(training?'/training.json':'/plan.json')));
const previous=JSON.parse(readFileSync(manifest)).phrases;
const folder='assets/radio/runway-phrases/'+(training?'training':'flight');
const phrases={},produced=[];
const hash=data=>createHash('sha256').update(data).digest('hex');
const seed=sha=>'authoring/cloudline/'+sha.slice(0,2)+'/'+sha+'.wav';
function checked(path,take){
 if(statSync(path).size!==take.bytes)throw Error(path);
 const data=readFileSync(path);
 if(hash(data)!==take.sha256)throw Error(path);
 return phrasePCM(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),take);
}
const keys=new Map(Object.entries(labels).map(([k,id])=>[id,k]));
function slice({id,language,cut:[,source,start,end,edge]}){
 const path=seed(source),bytes=statSync(path).size;
 const pcm=checked(path,{sha256:source,bytes,frames:(bytes-44)/2});
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end*2>pcm.length||end-start<2400)throw Error(id);
 const kind=keys.get(id).split(':')[2],english=language==='en';
 const samples=pcm.slice(start*2,end*2),view=new DataView(samples.buffer);
 // Taper exposed, voiced cut edges. The callsign overlaps are faded at playback.
 for(const side of [0,1]){
  if(edge==='natural')continue;
  const offset=i=>2*(side?end-start-1-i:i);
  if(side===0&&(kind==='first'||english&&kind==='last'))continue;
  if(side===1&&(kind==='operator'||english&&kind==='first'))continue;
  if(!Array.from({length:48},(_,i)=>view.getInt16(offset(i),true)).some(n=>Math.abs(n)>200))continue;
  for(let i=0;i<96;i++)view.setInt16(offset(i),view.getInt16(offset(i),true)*i/96,true);
 }
 const wav=Buffer.from(joinPhrasePCM([samples],0)),sha256=hash(wav);
 const file=folder+'/'+id+'-'+sha256.slice(0,12)+'.wav';
 writeFileSync('public/'+file,wav);
 return {file,sha256,bytes:wav.length,frames:end-start,duration:(end-start)/24000};
}
mkdirSync('public/'+folder,{recursive:true});
for(const item of requests){
 const {id,actor,language,role,text,spokenText,intonation}=item;
 const verify=process.argv.includes('--verify-all')&&(training||item.cut);
 const take=previous[id]&&!verify?previous[id]:
  item.cut?slice(item):JSON.parse(readFileSync(dir+'/voice/'+id+'.json'));
 const {file,sha256,frames,bytes,duration}=take;
 if(!file.endsWith('.wav')||duration!==frames/24000||!item.cut&&
   (take.actor!==actor||take.role!==role||take.spokenText!==spokenText||take.intonation!==intonation||
    take.language!==language||take.text!==text))throw Error(id);
 const path=existsSync('public/'+file)?'public/'+file:seed(sha256);
 const pcm=checked(path,take);
 if(training){
  const samples=new Int16Array(pcm.buffer,pcm.byteOffset,frames);
  if(samples[0]||samples.at(-1)||samples.some(v=>Math.abs(v)>=32767)||!samples.some(v=>Math.abs(v)>2000))throw Error('Bad seam or level '+id);
 }
 if(!existsSync(seed(sha256))||previous[id]?.file!==file)produced.push(file);
 phrases[id]={actor,language,role,text,spokenText,intonation,file,sha256,frames,bytes,duration};
}
const retained=new Set(Object.values(phrases).map(p=>p.file));
const retired=Object.values(previous).map(p=>p.file).filter(f=>!retained.has(f));
writeFileSync(dir+'/retired.json',JSON.stringify(retired));
writeFileSync(dir+'/produced.json',JSON.stringify(produced));
writeFileSync(manifest,JSON.stringify({labels,phrases},null,1)+'\n');
console.log(Object.keys(phrases).length);
