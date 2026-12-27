import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {callsign,suffixes,slotParts,flightScripts} from '../game/src/comms/flight-script.js';
import exercise from '../game/src/comms/training-exercise.json' with {type:'json'};
import allocations from '../game/src/missions/flight-numbers.json' with {type:'json'};
import {readRadio,spokenText,synthesisText} from './lib/radio-pronunciation.mjs';

const requests=new Map(),labels={};
const training=process.argv.includes('--training');
for(const actor of ['guy','aria','xiaoxiao','e','g','h','j',...(training?['field-zh','field-en']:[])]){
 const language=['guy','aria','field-en'].includes(actor)?'en':'zh',cn=language==='zh';
 for(const role of actor.startsWith('field-')?['police']:cn?['pilot','tower']:[actor==='guy'?'pilot':'tower']){
  function add(label,text,spoken=spokenText(text,language),intonation='end'){
   const id=createHash('sha256').update(JSON.stringify([actor,role,text,spoken,intonation])).digest('hex').slice(0,24);
   labels[actor+':'+role+':'+label]=id;
   requests.set(id,{id,actor,role,language,text,spokenText:spoken,input:synthesisText(spoken),intonation});
  }
  if(training){
   const comma=cn?'，':',',period=cn?'。':'.';
   const name=cn?'云际':'Cloudline';
   add('name',name+comma,name+comma,'continue');
   for(const digits of ['91','92','93','01','02','03','04','05','06']){
    const display=callsign(digits,language).slice(callsign('',language).length);
    const spoken=readRadio('flight',digits,language);
    add(digits+':continue',display+comma,spoken+comma,'continue');
    if(role==='pilot'&&digits.startsWith('0'))add(digits+':end',display+period,spoken+period);
   }
   exercise[language].forEach(([speaker,text],i)=>{
    if(speaker===role)slotParts(text).forEach((part,j)=>{
     if(part)add('exercise-'+i+':'+j,part,undefined,j?'end':'continue');
    });
   });
   if(role==='police'){
    add('lead',cn?'指挥中心，':'Dispatch,',undefined,'continue');
    add('tail',cn?'已确认坠毁。':'confirmed down.');
   }
   continue;
  }
  for(const [, ,out,back] of allocations)for(const digits of [String(out),String(back)]){
   for(const tone of role==='pilot'?['continue','end']:['continue']){
    const punctuation=tone==='end'?(cn?'。':'.'):(cn?'，':',');
    add(digits+':'+tone,callsign(digits,language)+punctuation,(cn?'云际':'Cloudline ')+readRadio('flight',digits,language)+punctuation,tone);
   }
  }
  if(role==='pilot')for(const [name,pair] of Object.entries(suffixes))add(name,cn?pair.zh+'。':pair.en.toLowerCase()+'.');
  // The original extracted tails omit the opening syllable. Keep the
  // training catalogue intact and replace them only for scheduled flights.
  if(actor==='j'&&role==='pilot')add('70dd370f7d8c3dbe178ecc85','请求推出开车。');
  if(actor==='e'&&role==='tower')add('94eac598130ed576e5196aa9','进跑道等待。');
  for(const [clip,[speaker,text]] of Object.entries(flightScripts(language))){
   if(role===speaker)slotParts(text).forEach((part,i)=>{if(part)add(clip+':'+i,part,undefined,i?'end':'continue');});
  }
 }
}
// Police confirmation in the accident prelude uses its own field cast.
if(!training)for(const language of ['zh','en']){
 const actor='field-'+language,role='police',cn=language==='zh';
 for(const [, ,out,back] of allocations)for(const digits of [String(out),String(back)]){
  const text=cn?'指挥中心，'+callsign(digits,language)+'，已确认坠毁。':'Dispatch, '+callsign(digits,language)+' confirmed down.';
  const spoken=text.replace(callsign(digits,language),(cn?'云际':'Cloudline ')+readRadio('flight',digits,language));
  const id=createHash('sha256').update(JSON.stringify([actor,role,text,spoken])).digest('hex').slice(0,24);
  labels[actor+':'+digits]=id;
  requests.set(id,{id,actor,role,language,text,spokenText:spoken,input:synthesisText(spoken),intonation:'end'});
 }
}
writeFileSync(process.argv[2],JSON.stringify({labels,requests:[...requests.values()]},null,2));
console.log(requests.size);
