// Authoring only. Keep the PA independent of interface language and ATC phonetics.
import {AIRPORTS} from '../game/src/airports/registry.js';
import {AIRLINE_ROUTES} from '../game/src/missions/catalog.js';
import english from '../game/src/i18n/en.json' with {type:'json'};
import {pathToFileURL} from 'node:url';

export const languages={
 daxing:['zh','en'],xiaoshan:['zh','en'],shuangliu:['zh','en'],
 hongqiao:['zh','en'],pudong:['zh','en'],hongkong:['zh','en'],
 changi:['en'],kansai:['en'],jfk:['en'],lga:['en'],lax:['en']
};
const digits={zh:'零一二三四五六七八九',en:'zero one two three four five six seven eight nine'.split(' ')};

export function passengerNumber(number,lang){
 const [,letters,serial]=/^([A-Z]+)([0-9]+)$/.exec(number)??[];
 if(!serial)throw Error('Invalid passenger flight number '+number);
 return [...letters].join(' ')+' '+[...serial].map(n=>digits[lang][n]).join(lang==='zh'?'':' ');
}

export function boardingPlan(){
 for(const {id} of AIRPORTS)if(!languages[id])throw Error('Missing boarding languages for '+id);
 return AIRLINE_ROUTES.map(({origin,destination,flight:{number}})=>{
  const {name}=AIRPORTS.find(a=>a.id===destination);
  if(!english[name])throw Error('Missing airport translation for '+destination);
  const lines=languages[origin].map(lang=>{
   const spoken=passengerNumber(number,lang);
   return lang==='zh'
    ?{lang,voice:'zh-CN-XiaoxiaoNeural',text:`前往${name}的旅客请注意，您乘坐的 ${spoken} 航班已经开始登机，请携带好随身物品，凭登机牌有序登机，谢谢。`}
    :{lang,voice:'en-US-JennyNeural',text:`May I have your attention, please. Flight ${spoken} to ${english[name]} is now boarding. Please have your boarding pass ready, take all your belongings with you, and board in an orderly manner. Thank you.`};
  });
  return {key:[origin,destination,number].join('/'),lines};
 });
}

if(import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(boardingPlan()));
