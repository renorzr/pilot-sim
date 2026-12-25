import {writeGenerated} from './lib/generated-file.mjs';
import {createHash} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import {AIRPORTS,airportOf,airportRunwayId,runwayOptions} from '../game/src/airports/registry.js';
import {departureOf} from '../game/src/missions/ground.js';
import {buildRunwayGround,standSeed} from './lib/runway-ground.mjs';

const target=new URL('../game/src/airports/data/runway-ground.json',import.meta.url);
const filter=process.env.PILOT_RUNWAY_AIRPORT;
const pack=filter?JSON.parse(await readFile(target,'utf8')):{schema:1,airports:{}};
async function emit(url,bytes){
 if(process.argv.includes('--check')){
  if(!(await readFile(url)).equals(bytes))throw Error('Stale runway ground routes '+url.pathname);
 }else{
  await mkdir(new URL('.',url),{recursive:true});
  await writeGenerated(url,bytes);
 }
}
async function connectedStands(base,airport,player){
 const records=[];
 for(const feature of base.data.osm.features){
  if(feature.tags.aeroway!=='parking_position')continue;
  const ref=feature.tags.ref,primary=ref===base.data.defaultStand;
  const route=primary?player:buildRunwayGround(airport,base,standSeed(base,ref),base.groundOptions);
  const record={ref,sourceId:feature.id,maxSpanM:feature.maxSpanM,departure:!!route.departure,arrival:!!route.arrival};
  if(!record.departure&&!record.arrival)throw Error(airport.id+': disconnected '+ref);
  if(!primary){
   const bytes=Buffer.from(JSON.stringify({...route,semanticHash:base.data.semanticHash})+'\n');
   const sha256=createHash('sha256').update(bytes).digest('hex');
   const path=base.data.manifestPath.replace('manifest.json','stands/'+sha256+'.json');
   await emit(new URL('../public/'+path,import.meta.url),bytes);
   Object.assign(record,{path,sha256,bytes:bytes.length});
  }
  records.push(record);
 }
 return records;
}
for(const base of AIRPORTS){
 if(filter&&base.id!==filter)continue;
 for(const option of runwayOptions(base.id)){
  if(!base.data.defaultStand&&option.id===base.runway.id)continue;
  const id=airportRunwayId(base.id,option.id),started=Date.now();
  const result=buildRunwayGround(airportOf(id),base,base.data.defaultStand?standSeed(base):departureOf(base.id),base.groundOptions);
  if(base.data.defaultStand){
   if(!result.departure)throw Error(id+': no connected departure');
   const {layoutId,revision,semanticHash}=base.data;
   Object.assign(result,{layoutId,revision,semanticHash});
   result.stands=await connectedStands(base,airportOf(id),result);
  }
  if(!result.arrival)throw Error(id+': no connected arrivals');
  pack.airports[id]=result;
  console.log(id,result.departure?'DEP':'—','ARR',result.unavailable||'',Date.now()-started+'ms');
 }
}
await emit(target,Buffer.from(JSON.stringify(pack)+'\n'));
