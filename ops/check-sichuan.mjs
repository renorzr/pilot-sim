import {readRadio} from './lib/radio-pronunciation.mjs';
import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import{createHash}from'node:crypto';
import script from'../game/src/history/sichuan/radio-script.json'with{type:'json'};import assets from'../game/src/history/sichuan/voice-assets.json'with{type:'json'};import failure from'../game/src/history/sichuan/failure-assets.json'with{type:'json'};import{sichuanCast,sichuanMediaReady}from'../game/src/history/sichuan/media.js';import data from'../game/src/airports/data/shuangliu.json'with{type:'json'};
assert(sichuanMediaReady());let count=0;
for(const lang of['zh','en'])for(const[key,line]of Object.entries(script)){
 const c=assets.clips[lang][key];assert.equal(c.text,line[lang]);assert.equal(c.spokenText,line.channel==='vhf'?line[lang]
  .replaceAll(lang==='zh'?'八六三三':'eight six three three',readRadio('flight','8633',lang))
  .replace(lang==='zh'?'零二右':'zero two right',readRadio('runway','02R',lang)):line[lang]);assert.equal(c.actor,sichuanCast[lang][line.actor]);assert.equal(c.role,line.role);assert.equal(c.channel,line.channel);assert(c.duration>.3&&c.duration<24);assert(c.path.startsWith('assets/radio/sichuan/'+lang+'/')&&!c.path.includes('..'));const b=await readFile(new URL('../public/'+c.path,import.meta.url));assert.equal(b.length,c.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),c.sha256);count++;
}
for(const c of Object.values(failure)){const b=await readFile(new URL('../public/'+c.path,import.meta.url));assert.equal(b.length,c.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),c.sha256);assert(c.events.every(e=>!e.text.includes('坠毁')));}
assert.equal(data.airport.ident,'ZUUU');assert(data.runways.some(r=>r.ends.some(e=>e.id==='02R')));assert(data.osm.features.length>100);assert.equal(data.dem.heights.length,data.dem.columns*data.dem.rows);assert(data.dem.heights.every(Number.isFinite));assert(Math.max(...data.dem.heights)>5500);
console.log(`Sichuan 8633: ${count} fixed-cast bilingual clips, two non-crash black-scene mixes, A319/02R source geography and DEM verified.`);
const incap=JSON.parse(await readFile(new URL('../game/src/history/sichuan/incapacitation-assets.json',import.meta.url)));
for(const language of ['zh','en'])for(const asset of Object.values(incap.clips[language])){const b=await readFile(new URL('../public/'+asset.path,import.meta.url));assert.equal(b.length,asset.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),asset.sha256);assert(asset.duration>=9.5&&asset.duration<10);assert.equal(asset.events.length,0,'unconscious montage has no captions');for(const source of asset.sources)await readFile(new URL('../public/'+source.path,import.meta.url));}
console.log('Four bilingual incapacitation sound mixes and original source recordings verified.');
