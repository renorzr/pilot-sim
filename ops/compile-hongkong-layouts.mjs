#!/usr/bin/env node
// Deterministic offline compiler. Runtime consumes independent full snapshots.
import {standDirectory,layoutDirectories} from './lib/hongkong-outputs.mjs';
import {writeGenerated,finishGenerated} from './lib/generated-file.mjs';
import {readFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
export const hashBytes=value=>createHash('sha256').update(value).digest('hex');
const root=new URL('../',import.meta.url),source=new URL('ops/assets/hongkong/',root);
export async function compileHongkong({check=false}={}){
 const {compileAirport}=await import('./compile-airport.mjs');
 const {stageRecordedAirports}=await import('./stage-recorded-airports.mjs');
 const outputs=[await compileAirport('hkg',{check})];
 await stageRecordedAirports({check});
 async function emit(path,bytes){
  if(check){
   if(!(await readFile(path)).equals(bytes))throw Error('Stale Hong Kong output '+path.pathname);
   return;
  }
  await mkdir(new URL('.',path),{recursive:true});
  await writeGenerated(path,bytes);
 }
 const audio=JSON.parse(await readFile(new URL('radio-assets.json',source)));
 for(const f of audio.assets){const bytes=await readFile(new URL('resources/'+f.file,source));if(bytes.length!==f.bytes||hashBytes(bytes)!==f.sha256)throw Error('Corrupt HK radio asset');await emit(new URL('public/'+f.path,root),bytes);}
 if(!check)await finishGenerated(layoutDirectories,standDirectory);
 return outputs;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){try{console.log(await compileHongkong({check:process.argv.includes('--check')}));}catch(e){console.error(e.message);process.exitCode=1;}}
