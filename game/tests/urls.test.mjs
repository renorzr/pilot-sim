import test from 'node:test';import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const hasArtwork=existsSync(new URL('../../authoring/brand/cloudline_air_icon.svg',import.meta.url));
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

test('brand SVGs are self-contained and keep the site prefix',{skip:!hasArtwork},async()=>{
 const {readFile}=await import('node:fs/promises');
 const load=name=>readFile(new URL('../../public/assets/brand/cloudline_air_'+name+'.svg',import.meta.url),'utf8');
 // Compare geometry in source order, ignoring XML indentation only.
 const emblem=svg=>[
  svg.match(/viewBox="[^"]+"/)[0],
  svg.match(/<g [^>]+>/)[0],
  ...svg.match(/<path [^>]+>/g).slice(0,3).map(tag=>tag.replace(/\s+/g,' '))
 ];
 for(const name of ['icon','horizontal']){
  const master=await readFile(new URL('../../authoring/brand/cloudline_air_'+name+'.svg',import.meta.url),'utf8');
  assert.deepEqual(emblem(await load(name)),emblem(master));
 }
 const standard=await load('horizontal');
 assert.equal(await load('horizontal_white'),standard.replace(/#(?:A8D7E5|2587B9|102C46)/g,'#FFFFFF'));
 for(const name of ['icon','horizontal','horizontal_white']){
  const svg=await load(name);
  assert.doesNotMatch(svg,/<(?:text|style|image|use)\b|href=|url\(/);
  assert.match(svg,/role="img" aria-label="云际/);
  assert.equal(svg.match(/<path\b/g).length,name==='icon'?3:5);
  const path='assets/brand/cloudline_air_'+name+'.svg';
  for(const base of ['/','/pilot-sim/'])assert.equal(siteUrl(path,base),base+path);
 }
});

test('brand entry points link to the published SVG files',{skip:!hasArtwork},async()=>{
 const {readFile}=await import('node:fs/promises');
 const entry=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const brand=new URL('../public/assets/brand/',import.meta.url);
 const review=await readFile(new URL('review.html',brand),'utf8');
 // Vite adds the deployment base to root-relative HTML assets.
 const icon=entry.match(/<link\b[^>]*rel="icon"[^>]*>/)?.[0];
 assert.match(icon,/type="image\/svg\+xml"/);
 assert.match(icon,/href="\/assets\/brand\/cloudline_air_icon\.svg"/);
 const expected=new Set(['cloudline_air_icon.svg','cloudline_air_horizontal.svg','cloudline_air_horizontal_white.svg']);
 for(const attr of ['src','href']){
  const paths=Array.from(review.matchAll(new RegExp(attr+'="([^"]+)"','g')),m=>m[1]);
  assert.deepEqual(new Set(paths),expected);
 }
 for(const name of expected)assert.match(await readFile(new URL(name,brand),'utf8'),/^<svg\b/);
});

test('brand SVGs stay on the game site when deployment redirects data packs',async()=>{
 const {resolveAssetUrl}=await import('../src/urls.js');
 const {default:release}=await import('../src/asset-packs.js');
 for(const [base,origin] of [['/','/_flight-assets'],['/pilot-sim/',release.origin]]){
  for(const variant of ['icon','horizontal','horizontal_white']){
   const path='assets/brand/cloudline_air_'+variant+'.svg';
   assert.equal(resolveAssetUrl(path,base,origin),base+path);
  }
 }
});

test('Vite emits the favicon under both hosting bases',{skip:!hasArtwork},async()=>{
 const {build}=await import('vite');
 for(const base of ['/','/pilot-sim/']){
  // Only process the real entry HTML, leaving the game bundle to site checks.
  const {output}=await build({root:new URL('../',import.meta.url).pathname,configFile:false,base,logLevel:'error',
   build:{write:false,copyPublicDir:false,rollupOptions:{external:['/src/main.jsx']}}});
  const html=output.find(asset=>asset.fileName==='index.html').source;
  assert.ok(html.includes('href="'+base+'assets/brand/cloudline_air_icon.svg"'));
 }
});
