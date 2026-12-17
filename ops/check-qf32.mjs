import {readRadio} from './lib/radio-pronunciation.mjs';
import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import{createHash}from'node:crypto';
import script from'../game/src/history/qf32/radio-script.json'with{type:'json'};
import assets from'../game/src/history/qf32/voice-assets.json'with{type:'json'};
import{qf32Cast,qf32MediaReady}from'../game/src/history/qf32/media.js';
assert(qf32MediaReady());let count=0;
for(const lang of['zh','en'])for(const[key,line]of Object.entries(script)){
 const c=assets.clips[lang][key];assert.equal(c.text,line[lang]);assert.equal(c.role,line.role);assert.equal(c.channel,line.channel);assert.equal(c.actor,qf32Cast[lang][line.actor]);assert.equal(c.spokenText,line.channel==='vhf'?line[lang]
  .replaceAll(lang==='zh'?'32':'three two',readRadio('flight','32',lang))
  .replace(lang==='zh'?'20C':'two zero centre',readRadio('runway','20C',lang)):line[lang]);assert(c.duration>.3&&c.duration<24);assert(c.path.startsWith('assets/radio/qf32/'+lang+'/'));assert(!c.path.includes('..'));assert.equal(c.provider,lang==='zh'&&c.actor!=='xiaoxiao'?'s2.1-pro-free':'edge-tts');
 const data=await readFile(new URL('../public/'+c.path,import.meta.url));assert.equal(data.length,c.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),c.sha256);assert(c.path.includes(c.sha256.slice(0,16)));count++;
}
console.log(`QF32: ${count} original fixed-cast bilingual clips, explicit callsign pronunciation, measured durations, roles and hashes verified.`);
