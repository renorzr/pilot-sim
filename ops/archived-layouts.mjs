#!/usr/bin/env node
// Deterministic offline compiler. Runtime consumes independent full snapshots.
import {createHash} from 'node:crypto';
export const HONGKONG_COMPILER_VERSION='1.0.0';
export const hashBytes=value=>createHash('sha256').update(value).digest('hex');
export const jsonBytes=value=>JSON.stringify(value)+'\n';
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
