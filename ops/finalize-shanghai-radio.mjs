// Keep script timing/version tied to the shared recorded phrase performances.
import{readFile,writeFile}from'node:fs/promises';import{createHash}from'node:crypto';
const airport=process.argv[2];if(!['hongqiao','pudong'].includes(airport))throw Error('Specify Shanghai airport');
const path=new URL('../game/src/comms/'+airport+'-radio.json',import.meta.url),pack=JSON.parse(await readFile(path)),catalogue=JSON.parse(await readFile(new URL('../game/src/comms/phrase-catalogue.json',import.meta.url))),records=[];
for(const lang of['zh','en'])for(const[event,lines]of Object.entries(pack[lang]))for(const[i,[role,text]]of lines.entries()){
 const clip=`${airport}-${event}-${i}`,plans=(lang==='zh'?['e','g','h','j','xiaoxiao']:[role==='pilot'?'guy':'aria']).map(actor=>catalogue.clips[`${lang}:${actor}:${clip}`]);if(plans.some(p=>!p||p.text!==text))throw Error('Incomplete Shanghai radio '+clip);pack.durations[lang][clip]=Math.max(...plans.map(p=>p.budget));records.push(plans.map(p=>p.source.sha256));
}
pack.version=createHash('sha256').update(JSON.stringify([pack.zh,pack.en,pack.durations,records])).digest('hex').slice(0,20);await writeFile(path,JSON.stringify(pack,null,2)+'\n');console.log('Shanghai phrase timings and version finalized');
