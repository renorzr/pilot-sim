#!/usr/bin/env node
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {HONGKONG_LAYOUTS} from '../game/src/airports/hongkong-layouts.js';
import {HONGKONG_ARCHITECTURE_VERSION} from '../game/src/airports/hongkong-architecture.js';
const root=new URL('../public/assets/hongkong-review-v2/',import.meta.url),m=JSON.parse(await readFile(new URL('manifest.json',root)));
assert.equal(m.version,1);assert.equal(m.architectureGenerator,HONGKONG_ARCHITECTURE_VERSION);assert.equal(m.images.length,20);
for(const scene of m.scenes){const layout=HONGKONG_LAYOUTS[scene.layoutId];assert.equal(scene.manifestHash,layout.manifestHash);assert.equal(scene.semanticHash,layout.semanticHash);}
const html=await readFile(new URL('index.html',root),'utf8');
for(const image of m.images){assert(/^(?:modern|2010)(?:-v1)?-[a-z-]+\.png$/.test(image.file));const bytes=await readFile(new URL(image.file,root));assert.equal(bytes.length,image.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),image.sha256);assert(html.includes(image.file));assert.equal(image.camera.far,30000);}
for(const edition of ['modern','2010'])for(const shot of ['overview','terminal','gate','satellite','lantau','east','west'])assert(m.images.some(i=>i.edition===edition&&i.shot===shot&&i.mode==='lit'));
console.log(`Hong Kong gallery: ${m.images.length} original captures, both eras, source and camera identities verified.`);
