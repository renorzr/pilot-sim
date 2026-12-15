#!/usr/bin/env node
// Authoring only. Normal builds verify the committed mesh hashes offline.
import {evidenceDirectory} from './qa/run.mjs';
import {writeFile} from 'node:fs/promises';
import {HONGKONG,HONGKONG_2010} from '../game/src/airports/registry.js';
import {vertexHeight,terrainConfig} from '../game/src/terrain/heightfield.js';
import {spawnSync} from 'node:child_process';
const output = await evidenceDirectory('build-hongkong-terrain', 'hongkong');
for(const airport of process.argv.includes('--modern-only')?[HONGKONG]:[HONGKONG,HONGKONG_2010]){
 const config=terrainConfig(airport.id),heights=[];
 for(let j=0;j<=config.rows;j++)for(let i=0;i<=config.columns;i++)heights.push(vertexHeight(Math.fround(-config.width/2+i*config.width/config.columns),Math.fround(-config.depth/2+j*config.depth/config.rows),airport.id));
 await writeFile(output+'/terrain-grid-'+airport.id+'.json',JSON.stringify({config,heights,layoutId:airport.data.layoutId,semanticHash:airport.data.semanticHash,airportId:airport.id,origin:airport.unproject(0,0),heading:airport.runway.heading,elevationM:airport.elevationM,sea:airport.data.osm.features.filter(f=>f.tags.water==='sea')}));
 const command=process.env.PILOT_HK_PYTHON||'python3',r=spawnSync(command,[new URL('build-hongkong-terrain.py',import.meta.url).pathname,airport.id],{stdio:'inherit'});if(r.status!==0)throw Error('Hong Kong terrain compilation failed');
}
