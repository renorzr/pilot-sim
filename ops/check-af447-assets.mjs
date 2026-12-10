import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import assets from '../game/src/history/af447/voice-assets.json' with {type:'json'};
import script from '../game/src/history/af447/radio-script.json' with {type:'json'};
import {af447MediaReady,af447Cast,AF447_RUNTIME_CLIPS} from '../game/src/history/af447/media.js';
assert(af447MediaReady(),'AF447 fixed-cast bilingual speech is incomplete');
for(const lang of ['zh','en'])for(const [key,line]of AF447_RUNTIME_CLIPS.map(key=>[key,script[key]])){
 const c=assets.clips[lang][key];assert.equal(c.text,line[lang]);assert.equal(c.spokenText,line[lang]);assert.equal(c.actor,af447Cast[lang][line.actor]);assert.equal(c.role,line.role);assert.equal(c.channel,line.channel);assert(c.duration>.3&&c.duration<24);assert(c.path.startsWith('assets/history/af447/speech/'+lang+'/')&&!c.path.includes('..'));
 const b=await readFile(new URL('../public/'+c.path,import.meta.url));assert.equal(b.length,c.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),c.sha256);
}
console.log('AF447 runtime media verified; archival teaching recordings are not required for entry.');
