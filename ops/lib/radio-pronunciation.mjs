// MH/T 4014—2026 §6. Keep display strings out of the synthesis adapter.
const en='ZE-RO WUN TOO TREE FOW-er FIFE SIX SEV-en AIT NIN-er'.split(' ');
const zh='洞幺两三四五六拐八九';
const words='zero one two three four five six seven eight nine'.split(' ');
const alphabet='Alpha Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ');
const names='AY BEE SEE DEE EE EF GEE AITCH EYE JEI KAY EL EM EN OH PEE CUE AR ESS TEE YOU VEE DOUBLE-U EX WHY ZEE'.split(' ');
export function readRadio(kind,value,language){
 if(!['zh','en'].includes(language))throw Error('Missing radio language');
 const cn=language==='zh',sep=cn?'':' ',s=String(value).toUpperCase();
 const digits=n=>{
  if(!/^\d+$/.test(n))throw Error('Expected digits for '+kind);
  return [...String(n)].map(c=>(cn?zh:en)[c]).join(sep);
 };
 switch(kind){
 case 'runway':{
  const [,n,d]=/^(\d{1,2})([LCR]?)$/.exec(s);
  return [digits(n.padStart(2,'0')),(cn?{L:'左',C:'中',R:'右'}:{L:'LEFT',C:'CENTER',R:'RIGHT'})[d]].filter(Boolean).join(sep);
 }
 case 'channel':{ // ICAO VHF channel designator, including 8.33 kHz channels
  const [,n,f='']=/^(\d{3})(?:\.(\d{1,3}))?$/.exec(s);
  const channel=f.padEnd(3,'0');
  return digits(n)+(cn?'点':' DAY-SEE-MAL ')+digits(channel.endsWith('00')?channel[0]:channel);
 }
 case 'frequency':{
  const [,n,frac='']=/^(\d{3})(?:\.(\d{1,3}))?$/.exec(s);
  const f=frac.replace(/0+$/,'')||(cn?'':'0');
  return digits(n)+(f?(cn?'点':' DAY-SEE-MAL ')+digits(f):'');
 }
 case 'metricLevel':return cn?digits(Number(s)/100):readRadio('altitude',s,language)+' METERS';
 case 'level':{
  const n=Number(s.replace(/^FL/,''));
  return n<100?readRadio('altitude',n*100,language)+(cn?'英尺':' FEET'):(cn?'高度层':'FLIGHT LEVEL ')+digits(n);
 }
 case 'altitude':{
  const n=Number(s),th=Math.floor(n/1000),h=n%1000/100;
  if(cn&&n>0&&n<10000){
   if(n===7000)return '拐千';
   let value='',zero=false;
   for(const [power,unit] of [[1000,'千'],[100,'百'],[10,'十'],[1,'']]){
    const d=Math.floor(n/power)%10;
    if(!d){zero=!!value;continue;}
    if(zero)value+='零';
    if(!(power===10&&d===1&&!value))value+=d===2&&power>=100?'两':'零一二三四五六七八九'[d];
    value+=unit;zero=false;
   }
   return value;
  }
  if(!n||n%100)return digits(s);
  if(cn)return digits(th)+'千'+(h?'零一二三四五六七八九'[h]+'百':'');
  return [th&&digits(th)+' TOU-SAND',h&&digits(h)+' HUN-dred'].filter(Boolean).join(' ');
 }
 case 'waypoint':
  if(/^[A-Z]{5}$/.test(s))return s;
  if(cn&&/^[A-Z]\d+$/.test(s))return names[s.charCodeAt(0)-65]+digits(s.slice(1));
  // fall through
 case 'flight':case 'taxiway':case 'identifier':
  if(!/^[A-Z0-9]+$/.test(s))throw Error('Invalid radio identifier '+s);
  return s.match(/[A-Z]+|\d+/g).map(group=>/^\d/.test(group)?digits(group):
   [...group].map(c=>alphabet[c.charCodeAt(0)-65]).join(' ')).join(sep);
 default:throw Error('Unknown radio context '+kind);
 }
}

export function spokenText(text,language){
 const cn=language==='zh',read=(kind,v)=>readRadio(kind,v,language);
 // Numeric authoring forms require a label. A320 and ILS are not identifiers.
 text=text.replace(/(云际|Cloudline )([0-9]+[A-Z]*)/g,(_,label,n)=>label+read('flight',n))
  .replace(/(跑道|[Rr]unway )(\d{1,2}[LRC]?)(?![A-Z0-9])/g,(_,label,n)=>label+read('runway',n))
  .replace(/(滑行道|[Tt]axiway )([A-Z]+\d*)/g,(_,label,n)=>label+read('taxiway',n))
  .replace(/(航路点|[Ww]aypoint )([A-Z]+\d*)/g,(_,label,n)=>label+read('waypoint',n))
  .replace(/(频率|[Ff]requency )(\d{3}\.\d{1,3})/g,(_,label,n)=>label+read('frequency',n))
  .replace(/FL(\d{2,3})\b/g,(_,n)=>read('level',n))
  .replace(/(\d+)(?=英尺|米| feet| meters)/g,(_,n)=>read('altitude',n));
 if(cn)return text
  .replace(/云际三二零/g,'云际'+read('flight','320')).replace(/N二四机位/g,read('identifier','N24')+'机位')
  .replace(/阿尔法一六/g,'Alpha幺六').replace(/八六布拉沃/g,'八六Bravo')
  .replace(/(?:巡航高度)?三万三千英尺/g,'高度层三三洞')
  .replace(/四边一千二百五十英尺/g,'四边幺两五洞英尺') // explicit circuit call, digit by digit
  .replace(/[零〇一二两三四五六七八九]{2,}|[零一二七](?=机位)/g,n=>n.replace(/[零〇一二七]/g,c=>({零:'洞',〇:'洞',一:'幺',二:'两',七:'拐'})[c]));
 return text.replace(/Cloudline three two zero/gi,'Cloudline '+read('flight','320'))
  .replace(/one thousand two hundred fifty feet/gi,'one two five zero feet')
  .replace(/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|thousand|hundred)\b/gi,w=>({thousand:'TOU-SAND',hundred:'HUN-dred'})[w.toLowerCase()]??en[words.indexOf(w.toLowerCase())]);
}

// Edge reads upper-case abbreviations and hyphens literally.
export function synthesisText(spoken){
 const render=['zero','one','too','tree','fower','fife','six','seven','eight','niner','thousand','hundred','decimal'];
 return [...en,'TOU-SAND','HUN-dred','DAY-SEE-MAL'].reduce((s,w,i)=>s.replaceAll(w,render[i]),spoken);
}
