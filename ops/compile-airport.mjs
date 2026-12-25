// Independent surveyed airports. The input list, not a previous edition,
// defines the entire scene, including the canonical contact mesh.
import {writeGenerated} from './lib/generated-file.mjs';
import {readFile,mkdir,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const root=new URL('../',import.meta.url);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const encode=value=>JSON.stringify(value)+'\n';
export async function compileAirport(name,{check=false}={}){
 const dir=new URL('assets/airports/'+name+'/',import.meta.url);
 const {inputs,resourceDir,...edition}=JSON.parse(await readFile(new URL('source-lock.json',dir)));
 const input={};
 for(const [key,digest] of Object.entries(inputs)){
  const bytes=await readFile(new URL(key+'.json',dir));
  if(hash(bytes)!==digest)throw Error('Airport input mismatch '+key);
  input[key]=JSON.parse(bytes);
 }
 const {airfield,movement,stands,coast,link,region,structures,surface,sources}=input;
 const {airportId,layoutId,revision}=edition,era=layoutId.split('/').at(-1);
 const prefix='assets/cities/'+airportId+'/'+era+'/';
 const features=[...movement,...coast,...stands];
 const ids=new Set();
 for(const f of [...features,...airfield.runways,...airfield.navigation,...surface.resources]){
  if(ids.has(f.id)||!sources.some(s=>s.id===f.sourceId))throw Error('Invalid feature '+f.id);
  ids.add(f.id);
 }
 const end=airfield.runways.flatMap(r=>r.ends).find(e=>e.id===edition.defaultRunwayId);
 const {origin,elevationM}=surface.terrain.coordinateFrame;
 if(origin.longitude!==(end.threshold??end).longitude||origin.latitude!==(end.threshold??end).latitude||end.elevationM!==elevationM)throw Error('Terrain frame mismatch');
 const data={schemaVersion:1,...edition,...airfield,osm:{coordinates:'WGS84 longitude,latitude',attribution:'© OpenStreetMap contributors (ODbL)',features},
  resources:surface.resources,structures,link,region,sources,compilerVersion:'survey-1'};
 const semanticHash=hash(encode(data));
 const files=[];
 async function emit(path,bytes){
  const url=new URL(path,root);
  if(check){
   if(!(await readFile(url)).equals(Buffer.from(bytes)))throw Error('Stale airport output '+path);
  }else{
   await mkdir(new URL('.',url),{recursive:true});await writeGenerated(url,bytes);
  }
 }
 async function asset(folder,file,record,path){
  const url=new URL('assets/'+resourceDir+'/'+folder+'/'+file,import.meta.url);
  if((await stat(url)).size!==record.bytes)throw Error('Resource length '+file);
  const bytes=await readFile(url);
  if(hash(bytes)!==record.sha256)throw Error('Resource digest '+file);
  await emit('public/'+path,bytes);
 }
 for(const record of [...surface.resources,{...surface.terrain,kind:'terrain',layoutId,semanticHash}]){
  const path=prefix+record.file;
  await asset('resources',record.file,record,path);files.push({...record,path});
 }
 if(region)for(const record of [region.core,...region.cells])await asset('region',record.path.split('/').at(-1),record,record.path);
 const identity={layoutId,revision,compilerVersion:data.compilerVersion,semanticHash,files};
 const manifestHash=hash(encode(identity)),manifestPath=prefix+'manifest.json';
 await emit('public/'+manifestPath,encode({...identity,sha256:manifestHash,tiles:[]}));
 const bytes=encode({...data,semanticHash,manifestHash,manifestPath});
 await emit('public/'+prefix+'airport.json',bytes);
 await emit('game/src/airports/data/'+airportId+'.json',bytes);
 return {layoutId,manifestHash,semanticHash};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(await compileAirport(process.argv[2],{check:process.argv.includes('--check')}));
