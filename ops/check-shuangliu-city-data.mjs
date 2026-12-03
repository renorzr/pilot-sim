// Included outputs are verified offline; Python/source access is optional.
import assert from'node:assert/strict';
import{readFile}from'node:fs/promises';
import{createHash}from'node:crypto';
const root=new URL('../public/assets/cities/shuangliu/',import.meta.url),m=JSON.parse(await readFile(new URL('buildings-v1.json',root))),i=JSON.parse(await readFile(new URL('imagery-v1.json',root)));
assert.equal(m.airportId,'shuangliu');assert.equal(m.formatVersion,3);assert(m.buildings>100000);assert.equal(m.sourceCounts.osm+m.sourceCounts.eab,m.buildings);assert.equal(m.tiles.reduce((n,t)=>n+t.count,0),m.buildings);assert.equal(Object.values(m.heightSources).reduce((n,v)=>n+v,0),m.buildings);assert.equal(m.provenance.osm.license,'ODbL-1.0');assert.equal(m.provenance.footprints.license,'CC-BY-4.0');assert.equal(i.sourceNativeGsdM,10);assert(m.imagery.includes('2026-05-05'));assert.equal(i.tiles.length,36);assert(i.captureDates.every(d=>d.startsWith('2026-05-05')));assert(!i.seaMask&&!i.coastMask);
for(const r of[m,i.regional,i.overview,...i.tiles]){assert(r.path.startsWith('assets/cities/shuangliu/'));const b=await readFile(new URL('../public/'+r.path,import.meta.url));assert.equal(b.length,r.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),r.sha256);}
console.log('Shuangliu continuous city:',m.buildings,'buildings,',m.tiles.length,'source chunks; 10 m satellite levels and source hashes verified');
