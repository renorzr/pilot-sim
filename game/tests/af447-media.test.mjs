import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import * as THREE from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createFlight,advanceFlight} from '../src/flight.js';import {createAircraftVisual} from '../src/aircraft/visual.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';import {af447MediaReady,af447Clip,af447Cast,queueAf447} from '../src/history/af447/media.js';
import script from '../src/history/af447/radio-script.json' with {type:'json'};import {t} from '../src/i18n/index.js';
test('all original fixed-role bilingual recordings have exact text, hashes, durations and translated captions',async()=>{
 assert(af447MediaReady());for(const lang of ['zh','en'])for(const [key,line]of Object.entries(script)){const c=af447Clip(key,lang),data=await readFile(new URL('../../public/'+c.path,import.meta.url));assert.equal(c.actor,af447Cast[lang][line.actor]);assert.equal(c.text,line[lang]);assert.equal(c.spokenText,line[lang]);assert(c.duration>.3);assert.equal(data.length,c.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),c.sha256);assert.equal(t(line.zh,'en'),line.en);}
 const s=createFlight(null,{levelId:'history-af447'});queueAf447(s,'recognize');queueAf447(s,'recognize');assert.equal(s.radio.pending.filter(x=>x.clip==='af447-recognize').length,0);const cast=[s.radio.pilotVoice,s.radio.copilotVoice];assert.deepEqual(cast,['h','g']);
});
test('A330 has original widebody geometry, own UVs and all animated systems, renderer never writes simulation',async()=>{
 const s=createFlight(null,{levelId:'history-af447'}),d=aircraftDefinition(s),b=await readFile(new URL('../../public/'+d.visual.assetVersions[s.aircraft.assetVersion].path,import.meta.url));const gltf=await new Promise((resolve,reject)=>new GLTFLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'',resolve,reject));
 assert.equal(gltf.scene.getObjectByName('SkylineA330').userData.uvLayout,'a330-uv1');const visual=createAircraftVisual({THREE,scene:gltf.scene,appearance:s.aircraft});
 try{const original=structuredClone(s);visual.update(s,0);assert.deepEqual(s,original);const stats=visual.stats();assert(stats.triangles>20000&&stats.triangles<100000);assert(stats.draws<90);const width=stats.bounds.max[0]-stats.bounds.min[0],length=stats.bounds.max[2]-stats.bounds.min[2];assert(width>=60&&width<61);assert(length>58&&length<60);
  for(const name of ['MainGear_L','MainGear_R','NoseGear','NoseSteering','Flap_L_0','Flap_R_1','Slat_L','Aileron_R','Elevator_L','Rudder','Fan_L','Fan_R','Reverse_L','Reverse_R'])assert(visual.group.getObjectByName(name),name);
  const before=visual.stats().fanAngles;advanceFlight(s,{},.1);visual.update(s,.1);assert(visual.stats().fanAngles.L>before.L);const fan=visual.stats().fanAngles;visual.update(s,0);assert.deepEqual(visual.stats().fanAngles,fan);
 }finally{visual.dispose();}
});
