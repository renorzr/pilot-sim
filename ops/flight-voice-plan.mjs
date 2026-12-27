import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {digitText,suffixes,slotParts,flightScripts} from '../game/src/comms/flight-script.js';
import exercise from '../game/src/comms/training-exercise.json' with {type:'json'};
import allocations from '../game/src/missions/flight-numbers.json' with {type:'json'};
import cuts from './assets/flight-cuts.json' with {type:'json'};
import {readRadio,spokenText,synthesisText} from './lib/radio-pronunciation.mjs';

const requests=new Map(),labels={};
const training=process.argv.includes('--training');
const numbers=allocations.flatMap(([, ,out,back])=>[String(out),String(back)]);
const first=new Set(numbers.map(n=>n.slice(0,2))),last=new Set(numbers.map(n=>n.slice(2)));
for(const actor of ['guy','aria','xiaoxiao','e','g','h','j','field-zh','field-en']){
 const language=['guy','aria','field-en'].includes(actor)?'en':'zh',cn=language==='zh';
 const police=actor.startsWith('field-');
 for(const role of police?['police']:cn?['pilot','tower']:[actor==='guy'?'pilot':'tower']){
  function add(label,text,spoken=spokenText(text,language),intonation='end'){
   const key=actor+':'+role+':'+label,cut=training?undefined:cuts[key];
   const identity=[actor,role,text,spoken,intonation];
   if(cut){
    const [number]=cut;
    if(!numbers.includes(number)||label.startsWith('first:')&&!number.startsWith(label.slice(6))||
       label.startsWith('last:')&&!number.endsWith(label.split(':')[1]))throw Error(key);
    identity.push(label,cut);
   }
   const id=createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0,24);
   labels[key]=id;
   requests.set(id,{id,actor,role,language,text,spokenText:spoken,input:synthesisText(spoken),intonation,cut});
  }
  if(training){
   const comma=cn?'，':',',period=cn?'。':'.';
   const name=cn?'云际':'Cloudline';
   add('name',name+comma,name+comma,'continue');
   for(const digits of ['91','92','93','01','02','03','04','05','06']){
    const display=digitText(digits,language);
    const spoken=readRadio('flight',digits,language);
    add(digits+':continue',display+comma,spoken+comma,'continue');
    if(role==='pilot'&&digits.startsWith('0'))add(digits+':end',display+period,spoken+period);
   }
   exercise[language].forEach(([speaker,text],i)=>{
    if(speaker===role)slotParts(text).forEach((part,j)=>{
     if(part)add('exercise-'+i+':'+j,part,undefined,j?'end':'continue');
    });
   });
  }else{
   add('operator',cn?'云际':'CLOUDLINE',cn?'云际':'Cloudline','continue');
   for(const digits of first)add('first:'+digits,digitText(digits,language),readRadio('flight',digits,language),'continue');
   for(const digits of last)for(const tone of role==='pilot'?['continue','end']:['continue']){
    add('last:'+digits+':'+tone,digitText(digits,language),readRadio('flight',digits,language),tone);
   }
  }
  if(police){
   add('lead',cn?'指挥中心，':'Dispatch,',undefined,'continue');
   add('tail',cn?'已确认坠毁。':'confirmed down.');
   continue;
  }
  if(training)continue;
  if(role==='pilot')for(const [name,pair] of Object.entries(suffixes))add(name,cn?pair.zh+'。':pair.en.toLowerCase()+'.');
  // The original extracted tails omit the opening syllable.
  if(actor==='j'&&role==='pilot')add('70dd370f7d8c3dbe178ecc85','请求推出开车。');
  if(actor==='e'&&role==='tower')add('94eac598130ed576e5196aa9','进跑道等待。');
  for(const [clip,[speaker,text]] of Object.entries(flightScripts(language))){
   if(role===speaker)slotParts(text).forEach((part,i)=>{if(part)add(clip+':'+i,part,undefined,i?'end':'continue');});
  }
 }
}
writeFileSync(process.argv[2],JSON.stringify({labels,requests:[...requests.values()]},null,2));
console.log(requests.size);
