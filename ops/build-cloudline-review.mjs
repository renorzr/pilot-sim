// Use the actual release bytes. No TTS or resampling in the audition page.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {phrasePCM,joinPhrasePCM} from '../game/src/comms/phrase-audio.js';
import {radioPhrasePlan,RADIO_PHRASES} from '../game/src/comms/phrases.js';
import {spokenText} from './lib/radio-pronunciation.mjs';
import pilots from '../game/src/comms/pilot-voices.json' with {type:'json'};
import english from '../game/src/comms/script.en.json' with {type:'json'};
import failure from '../game/src/failure/voice-assets.json' with {type:'json'};
const dest='public/assets/cloudline-radio-review/';
const sha=b=>createHash('sha256').update(b).digest('hex');
function bytes(p){
 const b=readFileSync('public/'+(p.path||p.file));
 if(p.sha256&&sha(b)!==p.sha256)throw Error(p.file||p.path);
 return b;
}
function track(label,b,format,smoke=false){
 const file=sha(b).slice(0,20)+'.'+format;
 writeFileSync(dest+file,b);
 return {label,file,smoke};
}
const lines=[];
for(const [language,actor,id,title,smoke]of [
 ['en','aria','takeoff-0','起飞许可',true],
 ['zh','e','takeoff-1','起飞复诵',true],
 ['zh','j','daxing-takeoff-0','大兴 · 跑道 17L'],
 ['en','guy','jfk-preparation-0','肯尼迪 · 9 号机位'],
 ['en','aria','rwy-25r-takeoff-0','跑道 25R'],
 ['zh','h','rwy-07l-holding-0','跑道 07L'],
 ['zh','xiaoxiao','hongkong-preparation-0','香港 · N24 机位'],
 ['en','guy','airline-cruise-climb-0','航线 · FL330'],
 ['en','aria','crosswind-1','起落航线 · 1,500 英尺']
]){
 const p=radioPhrasePlan(id,language,actor);
 const parts=p.parts.map(k=>{const q=RADIO_PHRASES[k],b=bytes(q);return phrasePCM(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),q);});
 const audio=[track(parts.length===1?'整句':'拼接 · '+parts.length+' 段',Buffer.from(joinPhrasePCM(parts,p.gapMs)),'wav',smoke)];
 if(parts.length>1)audio.push(track('完整回退',bytes(p.fallback),'mp3',smoke));
 lines.push({title,language,actor,role:p.role,text:p.text,reading:p.spokenText,audio});
}
for(const [language,actor,id]of [['en','guy',0],['zh','g',1]]){
 const item=language==='en'?{file:'assets/radio/en/engine-0.mp3',text:english.engine[id][1]}:pilots.voices.g.clips['engine-1'];
 const file=language==='en'?item.file:'assets/radio/pilots/g/'+item.file;
 lines.push({language,actor,title:'单发失效',role:id?'tower':'pilot',text:item.text,reading:spokenText(item.text,language),audio:[track('应急整句',bytes({...item,file}),'mp3',true)]});
}
for(const language of ['zh','en']){
 const item=failure.speech[language]['land-confirm-generic'];
 lines.push({title:'地面救援',language,actor:item.voice,role:'field',text:item.text,reading:item.spokenText,audio:[track('现场报告',bytes(item),'mp3')]});
}
writeFileSync(dest+'samples.js','const samples = '+JSON.stringify(lines,null,2)+';\n');
