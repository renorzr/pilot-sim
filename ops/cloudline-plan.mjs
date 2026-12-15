import {spokenText,synthesisText} from './lib/radio-pronunciation.mjs';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync('game/src/comms/'+name+'.json'));
const requests=new Map(),mapping={};
function add(key,{text,language,role,actor,intonation=/[。.!?！？]$/.test(text)?'end':'continue'},force=false){
 const spoken=spokenText(text,language);
 if(!force&&text===spoken)return;
 const item={language,actor,role,text,spokenText:spoken,input:synthesisText(spoken),intonation};
 const id=createHash('sha256').update(JSON.stringify(item)).digest('hex').slice(0,24);
 mapping[key]=id;requests.set(id,{id,...item});
}
for(const name of ['phrase-catalogue','runway-catalogue','hongkong-radio']){
 const bank=read(name);
 for(const [id,p] of Object.entries(bank.phrases))add(id,p);
}
const readBase=read("phrase-catalogue");
for(const language of ['en','zh'])for(const [event,lines] of Object.entries(read(language==='zh'?'script':'script.en'))){
 for(const [i,[role,text]] of lines.entries()){
  const clip=event+'-'+i;
  if(!['tower','pilot'].includes(role)||readBase.clips['zh:e:'+clip])continue;
  for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:[role==='pilot'?'guy':'aria'])add(language+':'+actor+':'+clip,{text,language,role,actor},true);
 }
}
writeFileSync(process.argv[2],JSON.stringify({requests:[...requests.values()],mapping},null,2));
console.log(requests.size);
