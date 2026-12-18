// Default frames use the same directed graph as the alternate runways.
// Hong Kong's versioned layouts are built by build-hongkong-ground.
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {AIRPORTS} from '../game/src/airports/registry.js';
import {departureOf} from '../game/src/missions/ground.js';
import {buildRunwayGround} from './lib/runway-ground.mjs';

const outputDirectory=process.env.PILOT_TAXI_OUTPUT||new URL('../game/src/airports/data/',import.meta.url).pathname;
await mkdir(outputDirectory,{recursive:true});
for(const airport of AIRPORTS){
 if(airport.sceneryFamily==='hongkong'||process.env.PILOT_TAXI_AIRPORT&&airport.id!==process.env.PILOT_TAXI_AIRPORT)continue;
 const {arrival}=buildRunwayGround(airport,airport,departureOf(airport.id));
 if(!arrival)throw new Error(airport.id+': no connected arrivals');
 await writeFile(resolve(outputDirectory,airport.id+'-arrival.json'),JSON.stringify(arrival,null,2)+'\n');
 console.log(airport.id,arrival.exits.length);
}
