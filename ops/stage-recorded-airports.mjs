// Preserve published digests. Never regenerate a recording from the current graph.
import {writeGenerated} from './lib/generated-file.mjs';
import {readFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const root=new URL('../',import.meta.url);
const read=path=>readFile(new URL(path,root)),json=async path=>JSON.parse(await read(path));
const digest=b=>createHash('sha256').update(b).digest('hex');
const src='ops/assets/hongkong/',data='game/src/airports/data/hongkong-';
const aliases={'2010-v2':'hongkong-2010-v1','2010-v1':'hongkong-2010-legacy-v1','modern-v1':'hongkong-legacy-v1','modern-v2':'hongkong-legacy-v2','modern-v3':'hongkong-legacy-v3'};
export async function stageRecordedAirports({check=false}={}){
 async function emit(path,bytes){
  const url=new URL(path,root);
  if(check){if(!(await readFile(url)).equals(Buffer.from(bytes)))throw Error('Stale archive '+path);return;}
  await mkdir(new URL('.',url),{recursive:true});await writeGenerated(url,bytes);
 }
 const ground=(await json(data+'ground.json')).airports,bridges=await json(data+'bridge-revisions.json'),districts=await json(data+'neighborhoods.json');
 const catalogue=[];
 for(const [era,id] of Object.entries(aliases)){
  const raw=await read(data+era+'.json'),layout=JSON.parse(raw),manifest=await json(src+'archive/'+era+'.json');
  const {sha256,tiles,...identity}=manifest;
  if(sha256!==layout.manifestHash||digest(JSON.stringify(identity)+'\n')!==sha256||manifest.semanticHash!==layout.semanticHash)throw Error('Frozen manifest mismatch '+era);
  const folder=layout.manifestPath.slice(0,-'manifest.json'.length);
  await emit('public/'+layout.manifestPath,JSON.stringify(manifest)+'\n');
  await emit('public/'+folder+'airport.json',raw);
  let dem;
  for(const record of manifest.files){
   const bytes=await read(src+'resources/'+record.file);
   if(bytes.length!==record.bytes||digest(bytes)!==record.sha256)throw Error('Frozen asset '+record.file);
   if(record.kind==='dem')dem=JSON.parse(bytes);
   await emit('public/'+record.path,bytes);
  }
  const regional=era==='modern-v3',key=regional?'vhhh/modern-v2':layout.layoutId;
  const structures={bridges:bridges[key],neighborhood:districts[key]};
  if(regional){
   Object.assign(structures,{frontages:['way/772085062','way/155502514'],bays:{'bridge/way/1113030492':[19,17],'bridge/way/1113030456':[17,15],'bridge/way/1113030494':[17,12]}});
   layout.region={...await json(data+'region.json'),origin:[113.9,22.3]};
   layout.link=await json(src+'archive/roads.json');
  }
  for(const f of layout.osm.features)if(f.architecture)f.architecture.generator=f.architecture.generator.replace(/^hk-/,'');
  const source=regional?'hongkong':id,routes={};
  for(const [frame,route] of Object.entries(ground))if(frame.split('@')[0]===source)routes[id+frame.slice(source.length)]=route;
  const bytes=JSON.stringify({layout:{...layout,structures},dem,routes})+'\n';
  const path=folder+'recording.json';
  await emit('public/'+path,bytes);
  catalogue.push({id,airportId:layout.airportId,layoutId:layout.layoutId,path,bytes:Buffer.byteLength(bytes),sha256:digest(bytes)});
 }
 // The committed catalogue pins every complete historical package.
 // A changed graph or geometry must never silently overwrite an edition.
 if((await read('game/src/replay/recorded-airports.json')).toString()!==JSON.stringify(catalogue,null,2)+'\n')
  throw Error('Recorded airport digest changed');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await stageRecordedAirports({check:process.argv.includes('--check')});
