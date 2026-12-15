#!/usr/bin/env node
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {archive,assets,checkGallery,current,recovery} from './lib/hongkong-gallery.mjs';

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
