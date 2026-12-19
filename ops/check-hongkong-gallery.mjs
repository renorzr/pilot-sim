#!/usr/bin/env node
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {archive,assets,checkGallery,current,recovery,scenes,validateImages} from './lib/hongkong-gallery.mjs';

const review=await readFile(new URL('../game/hongkong-review.html',import.meta.url),'utf8');
for(const name of [current,archive]){
 try{
  if(!review.includes(`href="./assets/${name}/index.html"`))throw Error('hongkong-review.html missing link to '+name);
  await checkGallery(join(assets,name),name===archive);
 }catch(error){
  console.error(name,error.message);
  console.error(name===archive?'Restore the pinned archive with git restore -- public/assets/'+archive:recovery);
  process.exitCode=1;
 }
}

// Keep the fixed comparison outside the replaceable live batch. Only the
// four paired Hong Kong cameras have to match the active review entry.
const reference=join(assets,'hongkong-apron-reference');
const baseline=JSON.parse(await readFile(join(reference,'manifest.json')));
const live=JSON.parse(await readFile(join(assets,current,'manifest.json')));
assert.deepEqual(baseline.images.map(i=>i.shot),['n24','fork','door18','b7','108','taxi']);
await validateImages(reference,baseline.images,{archived:true});
const page=await readFile(join(reference,'index.html'),'utf8');
assert((await readFile(join(assets,current,'index.html'),'utf8')).includes('../hongkong-apron-reference/index.html'));
for(const item of baseline.images){
 assert(page.includes('src="'+item.file+'"')&&page.includes('href="'+item.file+'"'));
 if(item.layoutId){
  const match=live.images.find(i=>i.file===item.file);
  // The immutable reference predates the independent ordinary layout.
  assert.equal(item.layoutId,'vhhh/modern-v3');
  assert.equal(match.layoutId,scenes.find(scene=>scene.edition==='modern').layoutId);
  assert.deepEqual(match.camera,item.camera);
  assert(page.includes('src="../'+current+'/'+item.file+'"'));
 }
}
