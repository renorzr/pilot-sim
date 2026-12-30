import zh from './script.json' with {type:'json'};
import en from './script.en.json' with {type:'json'};
import hk from './hongkong-radio.json' with {type:'json'};

export const slot=/云际三二零|Cloudline three two zero/i;
export function digitText(digits,language){
 const cn=language==='zh',numbers=cn?'零一二三四五六七八九':'zero one two three four five six seven eight nine'.split(' ');
 return [...digits].map(n=>numbers[n]).join(cn?'':' ');
}
export function callsign(digits,language){
 return (language==='zh'?'云际':'CLOUDLINE ')+digitText(digits,language);
}
export const suffixes={heavy:{zh:'重型',en:'HEAVY'},super:{zh:'超级重型',en:'SUPER'}};
export const wakeFor=model=>/^a380/i.test(model)?'super':/^(a330|b747)/i.test(model)?'heavy':null;
export const signals={'route-mayday':'MAYDAY, MAYDAY, MAYDAY','route-pan':'PAN PAN, PAN PAN, PAN PAN'};

// Complete recordings with an embedded callsign need separate lead and tail
// takes. Keep the entire distress signal together in the lead.
export function flightScripts(language){
 const script=language==='zh'?zh:en,lines={'hongkong-preparation-0':hk.preparation[language].preparation[0]};
 for(const [clip,signal] of Object.entries(signals))
  lines[clip]=['pilot',signal+(language==='zh'?'. 塔台，云际三二零。':'. Tower, Cloudline three two zero.')];
 for(const key of ['engine','flaps','dual','engine-stable','distress-wind','distress-terrain','distress-stall','distress-cancel'])
  script[key].forEach((line,i)=>{lines[key+'-'+i]=line;});
 return lines;
}
export const slotParts=text=>{
 const [before,after]=text.split(slot);
 return [before.trim(),after.replace(/^[，,。. ]+/,'')];
};
