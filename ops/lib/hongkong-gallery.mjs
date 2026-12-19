import {surveyedAirport} from '../../game/src/airports/registry.js';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {projectRoot} from '../qa/run.mjs';
import {sceneFingerprint,sha256} from './hongkong-fingerprint.mjs';
import {views,apronViews,galleryViews,editions} from '../../game/src/airports/hongkong-review-views.js';
import {ARCHITECTURE_VERSION} from '../../game/src/airports/airport-architecture.js';

export const assets=join(projectRoot,'public/assets');
export const current='hongkong-review-current';
export const archive='hongkong-review-v2';
export const recovery='Rebuild with npm --prefix game run review:hongkong, serve with python3 -m http.server 18943 --bind 127.0.0.1 --directory qa/hongkong-review and run node ops/check-hongkong-scenery-ui.mjs http://127.0.0.1:18943/ then node ops/build-hongkong-gallery.mjs <QA_RUN_ID>.';
const airports={};
for(const [edition,key] of Object.entries({modern:'hongkong','2010':'hongkong-2010-v2','modern-v1':'hongkong-modern-v1','2010-v1':'hongkong-2010-v1'})){
 const layout=JSON.parse(await readFile(join(projectRoot,'game/src/airports/data',key+'.json')));
 airports[edition]=surveyedAirport(layout,{},{id:key});
}
export const identity={architectureGenerator:ARCHITECTURE_VERSION,sceneFingerprint:sceneFingerprint(projectRoot)};
export const scenes=editions.map(edition=>{
 const {layoutId,manifestHash,semanticHash}=airports[edition].data;
 return {edition,layoutId,manifestHash,semanticHash};
});
export function expect(name,actual,expected){
 if(actual!==expected)throw Error(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function match(name,record,fields){
 for(const [key,value] of Object.entries(fields))expect(name+' '+key,record?.[key],value);
}
function checkCamera(file,camera,edition,shot){
 match(file+' camera',camera,{near:0.5,far:30000,fov:42});
 const airport=airports[edition];
 const close=(key,value,expected,tolerance=1e-5)=>{
  if(!Number.isFinite(value)||Math.abs(value-expected)>tolerance)throw Error(`${file} camera.${key}: expected ${expected}, got ${value}`);
 };
 // Native scrollbars may consume up to 20 CSS pixels.
 close('aspect',camera.aspect,1270/(960*.76),.015);
 for(const [i,key] of ['position','target'].entries()){
  const [lon,lat,height]=(views[shot]||apronViews[shot])[i],{x,z}=airport.project(lon,lat);
  expect(file+' '+key+' length',camera[key]?.length,3);
  [x,height-airport.elevationM,z].forEach((n,k)=>close(key+'['+k+']',camera[key][k],n));
 }
}
export async function validateImages(dir,images,{capture=false,archived=false}={}){
 assert(Array.isArray(images),dir+' missing image records');
 // Archive records are pinned by the entire manifest digest, independent
 // of future changes to the live view list.
 const plan=archived?images:galleryViews;
 const expectedFiles=plan.map(v=>v.file);
 const actualFiles=(await readdir(dir)).filter(name=>name.endsWith('.png'));
 for(const file of expectedFiles)if(!actualFiles.includes(file))throw Error(join(dir,file)+': expected PNG, got missing file');
 for(const file of actualFiles)if(!expectedFiles.includes(file))throw Error(join(dir,file)+': unexpected PNG');
 for(const [i,view] of plan.entries()){
  const image=images[i],{file,edition,shot}=view;
  match(file,image,view);
  if(!archived){
   const scene=scenes.find(s=>s.edition===edition);
   match(file,image,{...scene,...identity});
   checkCamera(file,image.camera,edition,shot);
   if(capture){
    match(file,image,{ready:true});
    match(file+' runtime',image.sceneStats,{layoutId:scene.layoutId,manifestHash:scene.manifestHash,active:true});
    expect(file+' visible detail ready',image.sceneStats.blocks?.ready,true);
    assert(!image.error&&image.triangles>0&&image.sceneStats.visibleTiles>0,file+' incomplete render');
   }
  }
  const bytes=await readFile(join(dir,file));
  expect(file+' bytes',bytes.length,image.bytes);
  expect(file+' SHA-256',sha256(bytes),image.sha256);
  expect(file+' PNG',bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  if(!archived){
   expect(file+' width',bytes.readUInt32BE(16),1280);
   expect(file+' height',bytes.readUInt32BE(20),960);
  }
 }
 expect(dir+' records',images.length,plan.length);
}

export async function checkGallery(dir,archived=false){
 const raw=await readFile(join(dir,'manifest.json'));
 const manifest=JSON.parse(raw);
 if(archived){
  // Freeze the original v2 layouts, cameras, generator and PNG hashes together.
  expect(dir+' manifest.json SHA-256',sha256(raw),'9061b08e82e7d9350eb9f86b1bae5dd71fa4a52d219d9b3e5cc1ad5f0bf9c4c3');
 }else{
  match(dir+' manifest.json',manifest,{version:2,...identity});
  expect(dir+' scenes',manifest.scenes?.length,scenes.length);
  for(const [i,scene] of scenes.entries())match(dir+' '+scene.edition,manifest.scenes[i],scene);
  assert(manifest.runId&&manifest.browser&&Number.isFinite(Date.parse(manifest.capturedAt)),dir+' missing capture provenance');
 }
 await validateImages(dir,manifest.images,{archived});
 const html=await readFile(join(dir,'index.html'),'utf8');
 const refs=(text,attr)=>[...text.matchAll(new RegExp(attr+'="([^"]+)"','g'))].map(m=>m[1]);
 const navigation=refs(html.match(/<nav>(.*?)<\/nav>/s)?.[1]||'','href');
 const files=manifest.images.map(i=>i.file).sort();
 assert.deepEqual(refs(html,'src').sort(),files);
 const links=refs(html,'href');
 assert.deepEqual(links.filter(f=>f.endsWith('.png')).sort(),files.flatMap(f=>[f,f]));
 assert(links.includes('manifest.json'),dir+' missing manifest.json link');
 for(const base of ['https://review.example/','https://review.example/pilot-sim/']){
  const gallery=new URL('assets/'+(archived?archive:current)+'/index.html',base);
  assert.deepEqual(navigation.map(href=>new URL(href,gallery).href),[new URL('hongkong-review.html',base).href,base]);
 }
 console.log(dir+': '+files.length+' original PNGs and links verified');
}
