import {verifiedDigest} from '../../ops/lib/asset-validation-context.mjs';
import {randomUUID} from 'node:crypto';
import {mapSources} from './map-sources.mjs';
import {mkdir,readFile,copyFile,rename,rm} from 'node:fs/promises';
const directory=new URL('../../public/assets/maps/',import.meta.url);
await mkdir(directory,{recursive:true});
const city=JSON.parse(await readFile(new URL('../src/airports/data/lax-city-physics.json',import.meta.url),'utf8'));
if(city.provisional||city.buildings.length<500)throw new Error('LAX city source/layout must be finalized before release');
for(const [name,source] of mapSources){
 const from=new URL('../src/airports/data/'+source,import.meta.url),to=new URL(name,directory);
 let same=false;
 try{same=verifiedDigest(from)===verifiedDigest(to);}catch(e){if(e.code!=='ENOENT')throw e;}
 if(!same){
  const tmp=new URL(name+'.'+randomUUID(),directory);
  try{await copyFile(from,tmp);await rename(tmp,to);}finally{await rm(tmp,{force:true});}
 }
}
