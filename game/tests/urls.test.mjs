import test from 'node:test';import assert from 'node:assert/strict';
import {siteUrl} from '../src/urls.js';
test('runtime images, textures, radio resolve under a project-site prefix',()=>{
 for(const path of ['assets/cockpit-frame.png','assets/aircraft/skyline-320.glb','assets/cities/lax/overview.webp','assets/cities/lax/imagery.json','assets/maps/lax-city-source.json','assets/asphalt.jpg','assets/radio/dual-0.mp3?v=123','assets/radio/en/dual-0.mp3?v=456','assets/cockpit-frame-fcu.svg?v=inset-fit-4']){
  assert.equal(siteUrl(path,'/pilot-sim/'),'/pilot-sim/'+path);
  assert.equal(siteUrl('/'+path,'/pilot-sim'),'/pilot-sim/'+path);
 }
});
test('root-hosted development keeps the existing asset locations',()=>{
 assert.equal(siteUrl('assets/sky.jpg'),'/assets/sky.jpg');
 assert.equal(siteUrl('/assets/cockpit-frame-fcu.svg','/'),'/assets/cockpit-frame-fcu.svg');
});

test('OSS pack URLs pin versions and preserve query strings across root and Pages hosting',async()=>{
 const {resolveAssetUrl}=await import('../src/urls.js');
 const packs=[{prefix:'assets/radio/en/',path:'packs/radio/en/v2/'},{prefix:'assets/radio/',path:'packs/radio/v1/'},{prefix:'assets/cities/kansai/',path:'packs/cities/kansai/v3/'}];
 for(const base of ['/','/pilot-sim/']){
 assert.equal(resolveAssetUrl('assets/cities/kansai/data.bin.gz?v=123',base,'https://oss.test/flight/',packs),'https://oss.test/flight/packs/cities/kansai/v3/data.bin.gz?v=123');
 assert.equal(resolveAssetUrl('assets/radio/en/call.mp3',base,'https://oss.test/flight',packs),'https://oss.test/flight/packs/radio/en/v2/call.mp3');
 assert.equal(resolveAssetUrl('assets/sky.jpg',base,'https://oss.test/flight',packs),base+'assets/sky.jpg');
 assert.equal(resolveAssetUrl('assets/cities/kansai/data.bin.gz',base,'',packs),base+'assets/cities/kansai/data.bin.gz');
 }
 assert.equal(resolveAssetUrl('blob:cached','/','https://oss.test',packs),'blob:cached');
});

test('same-origin versioned packs bypass frozen legacy paths without moving small media',async()=>{
 const {resolveAssetUrl}=await import('../src/urls.js');
 const packs=[{prefix:'assets/cities/pudong/',path:'packs/cities/pudong/current-sha/'},{prefix:'assets/radio/',path:'packs/radio/current-sha/'}];
 for(const base of ['/','/pilot-sim/']){
  assert.equal(resolveAssetUrl('assets/cities/pudong/buildings-v1.bin.gz?v=1',base,'/_flight-assets/',packs),'/_flight-assets/packs/cities/pudong/current-sha/buildings-v1.bin.gz?v=1');
  assert.equal(resolveAssetUrl('assets/radio/call.mp3',base,'/_flight-assets',packs),'/_flight-assets/packs/radio/current-sha/call.mp3');
  assert.equal(resolveAssetUrl('assets/aircraft/model.glb',base,'/_flight-assets',packs),base+'assets/aircraft/model.glb');
 }
});
