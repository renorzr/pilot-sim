import {spokenText,synthesisText} from './lib/radio-pronunciation.mjs';
import{writeFile}from'node:fs/promises';import{createHash}from'node:crypto';import{AIRPORTS,runwayOptions}from'../game/src/airports/registry.js';import catalogue from'../game/src/comms/phrase-catalogue.json'with{type:'json'};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex'),normalize=t=>t.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const instructions={
 taxi:[['tower','沿地面引导滑行，在跑道外等待。','Taxi via the marked route. Hold short.'],['pilot','沿地面引导滑行，在跑道外等待。','Taxi via the marked route. Holding short.']],
 holding:[['pilot','已在跑道外等待点停稳。','Stopped at the runway holding point.']],
 lineup:[['tower','进跑道等待。','Line up and wait.'],['pilot','进跑道等待。','Line up and wait.']],
 takeoff:[['tower','可以起飞。','Cleared for takeoff.'],['pilot','收到起飞许可。','Cleared for takeoff.']],
 approach:[['pilot','正在进近。','Approaching the runway.'],['tower','继续进近，检查速度和构型。','Continue approach. Check speed and configuration.']],
 reapproach:[['tower','按导航左转返场，准备再次进近。','Turn left following navigation for another approach.'],['pilot','左转返场，准备再次进近。','Left turn for another approach.']],
 final:[['pilot','五边。','On final.'],['tower','可以着陆。','Cleared to land.']],
 base:[['pilot','四边。','On base.'],['tower','可以着陆。','Cleared to land.']],
};
const labels=[...new Set(AIRPORTS.flatMap(a=>runwayOptions(a.id).map(r=>r.id.replace(/^(\d)([LRC]?)$/,'0$1$2'))))].sort(),requests=new Map(),reused={},texts={};
function key(lang,actor,role,text){return hash(['runway-bank-v1',lang,actor,role,normalize(text),'end']).slice(0,24);}
function phrase(lang,actor,role,text){const match=Object.entries(catalogue.phrases).find(([,p])=>p.language===lang&&p.actor===actor&&p.role===role&&normalize(p.text)===normalize(text)&&(p.intonation??(/[。.!?！？]\s*$/.test(p.text)?'end':'continue'))==='end');if(match){reused[match[0]]=match[1];return match[0];}const id=key(lang,actor,role,text);requests.set(id,{id,language:lang,actor,role,text,spokenText:spokenText(text,lang),input:synthesisText(spokenText(text,lang)),intonation:'end'});return id;}
for(const language of['zh','en'])for(const role of['pilot','tower'])for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:[role==='pilot'?'guy':'aria']){
 const identity=language+':'+actor+':'+role,callsign=Object.entries(catalogue.phrases).find(([,p])=>p.language===language&&p.actor===actor&&p.role===role&&normalize(p.text)===normalize(language==='zh'?'云际三二零':'Cloudline three two zero')&&(p.intonation??(/[。.!?！？]\s*$/.test(p.text)?'end':'continue'))==='continue');if(!callsign)throw Error('No intact callsign '+identity);reused[callsign[0]]=callsign[1];
 const common={callsign:callsign[0],instructions:{},runways:{}};
 for(const[event,lines]of Object.entries(instructions))for(const[r,zh,en]of lines)if(r===role)common.instructions[event]=phrase(language,actor,role,language==='zh'?zh:en);
 for(const label of labels){const digits=label.match(/^\d+/)[0],suffix=label.replace(/^\d+/,''),spoken=language==='zh'?[...digits].map(c=>'零一二三四五六七八九'[+c]).join('')+({L:'左',R:'右',C:'中'}[suffix]||''):[...digits].map(c=>['zero','one','two','three','four','five','six','seven','eight','nine'][+c]).join(' ')+(suffix?' '+{L:'left',R:'right',C:'center'}[suffix]:'');const text=language==='zh'?`跑道${spoken}。`:`Runway ${spoken}.`;common.runways[label]=phrase(language,actor,role,text);}
 texts[identity]=common;
}
await writeFile('ops/assets/runway-radio/requests.json',JSON.stringify({schema:1,labels,instructions,requests:[...requests.values()],reused,texts},null,2)+'\n');console.log({runwayLabels:labels.length,newWholePhrases:requests.size,reusedPhrases:Object.keys(reused).length});
