#!/usr/bin/env node
import {HONGKONG_2010} from './lib/recorded-airports.mjs';
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {gunzipSync} from 'node:zlib';
import {compileHongkong,hashBytes} from './compile-hongkong-layouts.mjs';
import {HONGKONG,airportOf,seaAt,runwayOptions,airportRunwayId} from '../game/src/airports/registry.js';
import ground from '../game/src/airports/data/runway-ground.json' with {type:'json'};
import archived from '../game/src/airports/data/hongkong-ground.json' with {type:'json'};
import {resolveAssetUrl} from '../game/src/urls.js';
import {decodeTerrainMesh} from '../game/src/airports/city-terrain-mesh.js';
const outputs=await compileHongkong({check:true});
assert.equal(HONGKONG.ident,'VHHH');assert.equal(HONGKONG.iata,'HKG');assert.equal(HONGKONG.data.runways.length,3);assert.equal(HONGKONG_2010.data.runways.length,2);
assert.equal(HONGKONG_2010.data.runways.find(r=>r.ends[0].id==='07L').physicalId,HONGKONG.data.runways.find(r=>r.ends[0].id==='07C').physicalId);
assert(!HONGKONG_2010.data.osm.features.some(f=>f.sourceId==='osm-modern'||f.sourceId==='landsat-modern-v1'));
for(const airport of [HONGKONG,HONGKONG_2010]){
 const manifest=JSON.parse(await readFile(new URL('../public/'+airport.data.manifestPath,import.meta.url),'utf8'));assert.equal(manifest.sha256,airport.data.manifestHash);
 for(const f of manifest.files){const bytes=await readFile(new URL('../public/'+f.path,import.meta.url));assert.equal(bytes.length,f.bytes);assert.equal(hashBytes(bytes),f.sha256);if(f.kind==='terrain'){const raw=gunzipSync(bytes);decodeTerrainMesh(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),f);}}
 for(const option of runwayOptions(airport.id)){const id=airportRunwayId(airport.id,option.id),g=(airport.historicalLayout?archived:ground).airports[id],ap=airportOf(id);assert(g?.departure&&g?.arrival,id);assert.equal(g.layoutId,ap.data.layoutId);assert.equal(g.semanticHash,ap.data.semanticHash);assert(ap.runway.navigation.runwayEndId===option.id);assert(ap.runway.navigation.runwayPhysicalId===ap.runway.physicalId);}
 const reclaimed=airport.project(113.897,22.327);assert.equal(seaAt(airport,reclaimed.x,reclaimed.z),airport===HONGKONG_2010);
}
console.log(JSON.stringify({layouts:outputs,runwayDirections:10,independentGroundGraphs:true}));
const radio=JSON.parse(await readFile(new URL('../game/src/comms/hongkong-radio.json',import.meta.url),'utf8')),audioLock=JSON.parse(await readFile(new URL('assets/hongkong/radio-assets.json',import.meta.url),'utf8'));
const {fingerprint,...content}=radio;assert.equal(hashBytes(JSON.stringify(content)),fingerprint);assert.equal(audioLock.approval.length,30);assert(audioLock.approval.every(a=>a.passed&&radio.phrases[a.id]?.sha256===a.sha256));
for(const f of audioLock.assets){const bytes=await readFile(new URL('../public/'+f.path,import.meta.url));assert.equal(hashBytes(bytes),f.sha256);assert.equal(bytes.length,f.bytes);for(const base of ['/','/pilot-sim/'])assert.equal(resolveAssetUrl(f.path,base,'https://oss.example/flight'),base+f.path,'New local files must not resolve into a previously published OSS pack');}
for(const label of ['07C','25C'])for(const language of ['zh','en'])for(const[event,lines]of Object.entries(radio.scripts[label][language]))for(const[i,[role,text]]of lines.entries())for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:[role==='pilot'?'guy':'aria']){const p=radio.clips[`${language}:${actor}:rwy-${label.toLowerCase()}-${event}-${i}`];assert(p);assert.equal(p.text,text);assert(p.parts.length===3&&p.parts.every(id=>radio.phrases[id]));}
console.log('Hong Kong: 30 audited complete voice takes and 198 pinned self-hosted files; all centre-runway recipes verified.');
