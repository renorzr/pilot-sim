import {ci605Clip} from '../history/ci605/media.js';
import {returnLegs,stopInstruction} from '../missions/return-legs.js';
import {tacaClip} from '../history/taca110/media.js';
import tacaText from '../history/taca110/text.json' with {type:'json'};
import uralRadio from '../history/ural178/departure-radio.json' with {type:'json'};
import uralText from '../history/ural178/text.json' with {type:'json'};
import {historicalClip} from '../history/media.js';
import {scripts,localScripts} from '../comms/runway-radio.js';
import cx780Text from '../history/cx780/text.json' with {type:'json'};
import {cx780Clip} from '../history/cx780/media.js';
import af447Text from '../history/af447/text.json' with {type:'json'};
import af447Script from '../history/af447/radio-script.json' with {type:'json'};
import sichuanText from '../history/sichuan/text.json'with{type:'json'};
import sichuanScript from '../history/sichuan/radio-script.json'with{type:'json'};
import qf32Text from '../history/qf32/text.json'with{type:'json'};
import qf32Script from '../history/qf32/radio-script.json'with{type:'json'};
import {RADIO_PACKS} from '../comms/radio-packs.js';
import english from './en.json' with {type:'json'};
import chineseRadio from '../comms/script.json' with {type:'json'};
import englishRadio from '../comms/script.en.json' with {type:'json'};
import historicalRadio from '../history/radio-script.json' with {type:'json'};
import failureScript from '../failure/script.json' with {type:'json'};
import rescueScript from '../history/rescue-script.json' with {type:'json'};
import openingScript from '../history/opening-script.json' with {type:'json'};
const dictionary={
 ...tacaText,
 '零一二三四五六七八九':'zero one two three four five six seven eight nine',
 '重型':'HEAVY',
 '超级重型':'SUPER',
 'TACA 110 · 雷暴失推与草堤迫降':'TACA 110 · Storm and levee landing',
 '穿出雷暴，在新奥尔良米舒草堤无动力着陆。':'Glide out of a storm onto the Michoud levee near New Orleans.',
 '滑翔、选场与方向控制':'Glide, site selection and steering',
 '暴雨冰雹中保持控制':'Maintain control in heavy rain and hail',
 '双发重启未果，出云选场':'Choose a site after unsuccessful relights',
 '在草堤顶面接地并滑停':'Touch down and stop on the crest',
 '假设 · 水上迫降':'Hypothetical ditching',
...english,...af447Text,...qf32Text,...sichuanText,...cx780Text,...uralText};
for(const line of Object.values(af447Script))dictionary[line.zh]=line.en;
for(const line of Object.values(sichuanScript))dictionary[line.zh]=line.en;
for(const line of Object.values(qf32Script))dictionary[line.zh]=line.en;
for(const line of Object.values(failureScript))dictionary[line.zh]=line.en;
for(const line of Object.values(rescueScript))dictionary[line.zh]=line.en;
openingScript.zh.forEach(([,text],i)=>{dictionary[text]=openingScript.en[i][1];});
for(const [key,lines]of Object.entries(historicalRadio.zh))lines.forEach(([,text],i)=>{dictionary[text]=historicalRadio.en[key][i][1];});
for(const [key,lines]of Object.entries(chineseRadio))lines.forEach(([,text],i)=>{dictionary[text]=englishRadio[key][i][1];});
for(const pack of [...Object.values(RADIO_PACKS),...Object.values(scripts),...Object.values(localScripts)])for(const [key,lines]of Object.entries(pack.zh))lines.forEach(([,text],i)=>{dictionary[text]=pack.en[key][i][1];});
// Bind the entire leg before compiling patterns. A generic {0} · {1} ft
// matcher would split a multi-part leg at its first separator.
for(const sides of Object.values(returnLegs))for(const name of Object.values(sides)){
 dictionary[stopInstruction(name,'{0}')]=english[stopInstruction('{0}','{1}')].replace('{0}',english[name]).replace('{1}','{0}');
}
const han=/\p{Script=Han}/u,escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const patterns=Object.entries(dictionary).filter(([key])=>/\{\d+\}/.test(key)).sort((a,b)=>b[0].replace(/\{\d+\}/g,'').length-a[0].replace(/\{\d+\}/g,'').length).map(([key,value])=>({
 expression:new RegExp('^'+key.split(/\{\d+\}/).map(escape).join('(.*?)')+'$'),value,
}));
const fragments=Object.entries(dictionary).filter(([key])=>!key.includes('{')).sort((a,b)=>b[0].length-a[0].length);
const missing=new Set(),listeners=new Set();
let language='zh';try{if(globalThis.localStorage?.getItem('pilot-sim.language')==='en')language='en';}catch{}
export const getLanguage=()=>language;
export const subscribeLanguage=listener=>{listeners.add(listener);return()=>listeners.delete(listener);};
function documentLanguage(){if(typeof document==='undefined')return;document.documentElement.lang=language==='en'?'en':'zh-CN';document.title=language==='en'?'Cloudline · Flight Experience':'云际 · 飞行体验';document.querySelector('meta[name="description"]')?.setAttribute('content',language==='en'?'Take the cockpit seat and experience airliner takeoffs and landings.':'坐进驾驶舱，体验客机起飞与降落。');}
documentLanguage();
export function setLanguage(next){
 if(!['en','zh'].includes(next)||next===language)return;
 language=next;try{globalThis.localStorage?.setItem('pilot-sim.language',language);}catch{}
 documentLanguage();listeners.forEach(listener=>listener());
}
export const missingTranslations=()=>[...missing];
// A controller's instruction and a pilot's readback can share Chinese text
// while requiring different English wording. Resolve runway captions by clip.
export function radioLineText(line,locale=language){
 if(line?.clip?.startsWith('taca110-'))return tacaClip(line.clip,locale).text;
 if(line?.clip?.startsWith('ural178-'))return uralRadio[locale][line.clip].text;
 if(line?.flight)return line.text;
 if(line?.clip?.startsWith('us1549-'))return historicalClip(line.clip,locale)?.text??t(line.text,locale);
 if(line?.clip?.startsWith('ci605-'))return ci605Clip(line.clip,locale).text;
 if(line?.clip?.startsWith('cx780-'))return cx780Clip(line.clip,locale)?.text??line.text;
 const match=line?.clip?.match(/^rwy-(\d+[lrc]?)-(.+)-(\d+)$/i);
 if(match){const text=scripts[match[1].toUpperCase()]?.[locale]?.[match[2]]?.[Number(match[3])]?.[1];if(text)return text;}
 return t(line?.text||'',locale);
}
export function t(value,locale=language,depth=0){
 if(typeof value!=='string'||locale!=='en'||!han.test(value))return value;
 const source=value.trim(),leading=value.match(/^\s*/)[0],trailing=value.match(/\s*$/)[0];
 if(dictionary[source]!==undefined)return leading+dictionary[source]+trailing;
 // A numeric runway is not a mission number. Only accept vector procedures here.
 const vectors=source.match(/^(\d{2}[LRC]?) · (跑道方向雷达引导|爬升后雷达引导)$/);
 if(vectors)return leading+dictionary['{0} · '+vectors[2]].replace('{0}',vectors[1])+trailing;
 // Unwrap the mission label before matching the runway templates inside its title.
 const mission=source.match(/^(下一关|\d{2,3}) · (.+)$/);
 if(mission&&depth<6)return leading+t(mission[1],locale,depth+1)+' · '+t(mission[2],locale,depth+1)+trailing;
 if(depth<6)for(const pattern of patterns){const match=source.match(pattern.expression);if(match)return leading+pattern.value.replace(/\{(\d+)\}/g,(_,i)=>t(match[Number(i)+1],locale,depth+1))+trailing;}
 // Joined status fragments share the same catalog as complete messages.
 let result=source;for(const [key,translated]of fragments){if(result.includes(key))result=result.split(key).join(translated);if(!han.test(result))break;}
 if(han.test(result))missing.add(source);
 return leading+result+trailing;
}
export function localizeProps(props){
 if(!props||props.translate==='no')return props;
 const localized={...props};
 const child=value=>typeof value==='string'?t(value):Array.isArray(value)?value.map(child):value;
 if('children'in localized)localized.children=child(localized.children);
 for(const key of ['title','aria-label','aria-valuetext','alt','placeholder'])if(typeof localized[key]==='string')localized[key]=t(localized[key]);
 return localized;
}
