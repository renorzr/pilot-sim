import {mapSources} from './map-sources.mjs';
import {mkdir,copyFile,readFile} from 'node:fs/promises';
const directory=new URL('../../public/assets/maps/',import.meta.url);
await mkdir(directory,{recursive:true});
const city=JSON.parse(await readFile(new URL('../src/airports/data/lax-city-physics.json',import.meta.url),'utf8'));
if(city.provisional||city.buildings.length<500)throw new Error('LAX city source/layout must be finalized before release');
for(const [name,source] of mapSources){
 await copyFile(new URL('../src/airports/data/'+source,import.meta.url),new URL(name,directory));
}
