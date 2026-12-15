#!/usr/bin/env node
// Deterministic offline compiler. Runtime consumes independent full snapshots.
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve,dirname} from 'node:path';
export const HONGKONG_COMPILER_VERSION='1.0.0';
export const hashBytes=value=>createHash('sha256').update(value).digest('hex');
export const jsonBytes=value=>JSON.stringify(value)+'\n';
const root=new URL('../',import.meta.url),source=new URL('ops/assets/hongkong/',root);
export function expandHongkong(base,patch,baseHash=hashBytes(jsonBytes(base))){
 if(base.schema!==1||patch&&patch.schema!==1)throw Error('Unsupported HK source schema');
 if(patch&&patch.baseHash!==baseHash)throw Error('Hong Kong patch baseHash mismatch');
 const entities=structuredClone(base.entities),applied=new Set();
 for(const change of patch?.operations||[]){
  if(applied.has(change.id))throw Error('Duplicate patch target '+change.id);applied.add(change.id);
  if(!change.sourceId)throw Error('Patch operation has no source');
  const exists=Object.hasOwn(entities,change.id);
  if(change.op==='add'&&exists||change.op!=='add'&&!exists)throw Error('Invalid patch target '+change.id);
  if(change.op==='remove')delete entities[change.id];
  else if(['add','replace'].includes(change.op)){if(change.value?.id!==change.id)throw Error('Entity ID mismatch');entities[change.id]=structuredClone(change.value);}
  else throw Error('Unknown patch operation '+change.op);
 }
 const layout={...structuredClone(base),...(patch?Object.fromEntries(['layoutId','revision','airportId','defaultRunwayId','observationDate','magneticVariationDeg'].map(k=>[k,patch[k]])):{}),entities};
 const ids=new Set(),runways=[],features=[],navigation=[],resources=[];
 for(const[id,e]of Object.entries(entities).sort(([a],[b])=>a.localeCompare(b,'en'))){
  if(!id||id!==e.id||ids.has(e.id))throw Error('Duplicate/mismatched entity ID '+id);ids.add(e.id);
  if(!e.sourceId)throw Error('Entity has no source '+id);
  if(e.type==='runway')runways.push(e);else if(e.type==='feature')features.push(e);else if(e.type==='navigation')navigation.push(e);else if(e.type==='resource')resources.push(e);else throw Error('Unknown entity type '+id);
 }
 const ends=new Map();for(const r of runways){if(!r.physicalId||r.ends.length!==2||!Number.isFinite(r.widthM)||r.widthM<1)throw Error('Invalid runway '+r.id);for(const e of r.ends){if(ends.has(e.id))throw Error('Duplicate runway end '+e.id);ends.set(e.id,r.physicalId);for(const q of [e,e.threshold])if(!q||!Number.isFinite(q.latitude)||!Number.isFinite(q.longitude))throw Error('Invalid threshold '+r.id);if(!(e.declaredDistances.lda>2000))throw Error('Invalid declared distance');}}
 if(!ends.has(layout.defaultRunwayId))throw Error('Missing default runway');
 for(const n of navigation)if(ends.get(n.runwayEndId)!==n.runwayPhysicalId)throw Error('Dangling navigation runway '+n.id);
 for(const end of ends.keys())if(!navigation.some(n=>n.runwayEndId===end))throw Error('Missing navigation '+end);
 if(!features.some(f=>f.tags?.water==='sea')||!features.some(f=>f.tags?.aeroway==='parking_position'))throw Error('Incomplete coastline/ground snapshot');
 for(const f of features){if(!Array.isArray(f.geometry)||!f.geometry.length||!f.geometry.every(p=>p.length===2&&p.every(Number.isFinite)))throw Error('Invalid map coordinates '+f.id);for(const ref of f.references||[])if(!ids.has(ref))throw Error('Dangling ground reference '+f.id);}
 return{schemaVersion:1,layoutId:layout.layoutId,revision:layout.revision,airportId:layout.airportId,defaultRunwayId:layout.defaultRunwayId,observationDate:layout.observationDate,magneticVariationDeg:layout.magneticVariationDeg,airport:layout.airport,runways,osm:{coordinates:'WGS84 longitude,latitude',attribution:'CAD Hong Kong; USGS Landsat; © OpenStreetMap contributors (modern only)',features},navigation,resources,compilerVersion:HONGKONG_COMPILER_VERSION,baseHash,patchHash:patch?hashBytes(jsonBytes(patch)):null};
}
export async function compileHongkong({check=false,bootstrap=false}={}){
 const lock=JSON.parse(await readFile(new URL('source-lock.json',source)));
 const outputs=[];
 async function emit(path,bytes){bytes=typeof bytes==='string'?Buffer.from(bytes):bytes;let existing;try{existing=await readFile(path);}catch(e){if(e.code!=='ENOENT')throw e;}if(existing?.equals(bytes))return;if(check)throw Error('Stale Hong Kong output '+path.pathname);await mkdir(new URL('.',path),{recursive:true});await writeFile(path,bytes);}
 const audio=JSON.parse(await readFile(new URL('radio-assets.json',source)));
 for(const f of audio.assets){const bytes=await readFile(new URL('resources/'+f.file,source));if(bytes.length!==f.bytes||hashBytes(bytes)!==f.sha256)throw Error('Corrupt HK radio asset');await emit(new URL('public/'+f.path,root),bytes);}
 for(const revision of [1,2]){
 const baseBytes=await readFile(new URL(`layouts/base-2010-v${revision}.json`,source)),base=JSON.parse(baseBytes),patch=JSON.parse(await readFile(new URL(`layouts/modern-v${revision}.patch.json`,source))),revisionLock=revision===1?lock:lock.revisions.v2;
 const baseHash=hashBytes(baseBytes);if(baseHash!==revisionLock.baselineSha256||hashBytes(jsonBytes(patch))!==revisionLock.patchSha256)throw Error('Hong Kong source lock mismatch');
 for(const change of revision===2?[null,patch,'link']: [null,patch]){
  const snapshot=expandHongkong(base,change==='link'?patch:change,baseHash);
  if(change==='link'){
   const bytes=await readFile(new URL('layouts/modern-v3.patch.json',source));
   const link=JSON.parse(bytes),parent=hashBytes(jsonBytes(snapshot));
   if(hashBytes(bytes)!==lock.revisions.v3.patchSha256||link.sha256!==lock.sources.find(s=>s.id==='osm-modern').sha256||parent!==lock.revisions.v3.parentSemanticHash)throw Error('Hong Kong link source mismatch');
   Object.assign(snapshot,{layoutId:'vhhh/modern-v3',revision:3,baseHash:parent,patchHash:hashBytes(bytes),link});
   // Hole numbers refer to the verified, immutable v2 parent only.
   const sea=snapshot.osm.features.find(f=>f.id==='sea/0');
   sea.holes[195]=link.islandRing;
   sea.holes=sea.holes.filter((_,i)=>!link.removeBridgePixels.includes(i));
   const terminal=snapshot.osm.features.find(f=>f.id==='way/536254041');
   terminal.architecture={generator:'hk-roof-v2',profile:'port-wave',bayM:42,eaveM:18,riseM:7};
  }
  const era=snapshot.layoutId.split('/')[1];
  for(const e of [...snapshot.runways,...snapshot.osm.features,...snapshot.navigation,...snapshot.resources]){if(!lock.sources.some(s=>s.id===e.sourceId))throw Error('Unregistered source '+e.sourceId);if(e.architecture?.sourceId&&!lock.sources.some(s=>s.id===e.architecture.sourceId))throw Error('Unregistered architecture source '+e.architecture.sourceId);}
  snapshot.semanticHash=hashBytes(jsonBytes(snapshot));
  const files=[];
  for(const r of snapshot.resources){
   const bytes=await readFile(new URL('resources/'+r.file,source));if(bytes.length!==r.bytes||hashBytes(bytes)!==r.sha256)throw Error('Corrupt HK source resource '+r.file);
   const path=`assets/cities/hongkong/${r.kind==='dem'?'shared':era}/${r.file}`;files.push({...r,path});await emit(new URL('public/'+path,root),bytes);
  }
  if(!bootstrap||change!=='link'){
   const meta=JSON.parse(await readFile(new URL(`resources/${era}-terrain.json`,source)));
   if(meta.layoutId!==snapshot.layoutId||meta.semanticHash!==snapshot.semanticHash)throw Error('Stale HK terrain coordinate frame');
   const bytes=await readFile(new URL('resources/'+meta.file,source));if(hashBytes(bytes)!==meta.sha256||bytes.length!==meta.bytes)throw Error('Corrupt HK terrain resource');
   const path=`assets/cities/hongkong/${era}/${meta.file}`;files.push({...meta,kind:'terrain',path});await emit(new URL('public/'+path,root),bytes);
  }
  const identity={layoutId:snapshot.layoutId,revision:snapshot.revision,baseHash:snapshot.baseHash,patchHash:snapshot.patchHash,compilerVersion:HONGKONG_COMPILER_VERSION,semanticHash:snapshot.semanticHash,files};
  const manifest={...identity,sha256:hashBytes(jsonBytes(identity)),tiles:[]};snapshot.manifestHash=manifest.sha256;snapshot.manifestPath=`assets/cities/hongkong/${era}/manifest.json`;
  snapshot.sources=lock.sources.filter(s=>[...snapshot.runways,...snapshot.osm.features,...snapshot.navigation,...snapshot.resources].some(e=>e.sourceId===s.id||e.architecture?.sourceId===s.id||e.geometrySourceId===s.id));
  await emit(new URL(`game/src/airports/data/hongkong-${era}.json`,root),jsonBytes(snapshot));
  await emit(new URL('public/'+snapshot.manifestPath,root),jsonBytes(manifest));
  // The same complete semantic/collision source is available for attribution.
  await emit(new URL(`public/assets/cities/hongkong/${era}/airport.json`,root),jsonBytes(snapshot));
  outputs.push({layoutId:snapshot.layoutId,semanticHash:snapshot.semanticHash,manifestHash:manifest.sha256,bytes:files.reduce((n,f)=>n+f.bytes,0)});
 }
 }
 const region=JSON.parse(await readFile(new URL('game/src/airports/data/hongkong-region.json',root)));
 for(const record of [region.core,...region.cells]){
  const bytes=await readFile(new URL('region/'+record.path.split('/').pop(),source));
  if(bytes.length!==record.bytes||hashBytes(bytes)!==record.sha256)throw Error('Corrupt regional tile '+record.path);
  await emit(new URL('public/'+record.path,root),bytes);
 }
 return outputs;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){try{console.log(await compileHongkong({check:process.argv.includes('--check'),bootstrap:process.argv.includes('--bootstrap')}));}catch(e){console.error(e.message);process.exitCode=1;}}
