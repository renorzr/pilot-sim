import {readFile,writeFile} from 'node:fs/promises';
import {AIRPORTS,airportOf,airportRunwayId,runwayOptions} from '../game/src/airports/registry.js';
import {departureOf} from '../game/src/missions/ground.js';
import {buildRunwayGround} from './lib/runway-ground.mjs';

const target=new URL('../game/src/airports/data/runway-ground.json',import.meta.url);
const filter=process.env.PILOT_RUNWAY_AIRPORT;
const pack=filter?JSON.parse(await readFile(target,'utf8')):{schema:1,airports:{}};
for(const base of AIRPORTS){
 if(base.sceneryFamily==='hongkong'||filter&&base.id!==filter)continue;
 for(const option of runwayOptions(base.id)){
  if(option.id===base.runway.id)continue;
  const id=airportRunwayId(base.id,option.id),started=Date.now();
  const result=buildRunwayGround(airportOf(id),base,departureOf(base.id));
  if(!result.arrival)throw Error(id+': no connected arrivals');
  pack.airports[id]=result;
  console.log(id,result.departure?'DEP':'—','ARR',result.unavailable||'',Date.now()-started+'ms');
 }
}
await writeFile(target,JSON.stringify(pack)+'\n');
