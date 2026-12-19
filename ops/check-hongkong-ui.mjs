#!/usr/bin/env node
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
const output = await evidenceDirectory('check-hongkong-ui', 'hongkong');
// Static-build UI/network/render checks; no simulation pose/state writes.
import assert from 'node:assert/strict';import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';import {chooseAirportPractice} from './airport-selection.mjs';
const url=process.argv[2]||'http://127.0.0.1:18941/',b=await connect('about:blank',1280,800),report={url,samples:[]};await mkdir(`${output}`,{recursive:true});
const settle=()=>b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
async function click(selector){await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await settle();await b.click(selector);}
async function choose(id){
 if(!await b.evaluate('!!document.querySelector(".level-select")'))await click('.level-menu-button');
 if(id==='history-cx780'){await click('[data-stage-id="history"]');await click(`[data-level-id="${id}"]`);await click('.enter-level');}
 else await chooseAirportPractice(b,id);
}
async function sample(id){
 const historical=id==='history-cx780';
 const at=performance.now(),eventsAt=b.events.length;await choose(id);await b.waitFor('!!document.querySelector(".flight-card .primary-button:not(:disabled)")',60000);
 const readyMs=performance.now()-at,layout=historical?'vhhh/2010-v2':'vhhh/modern-v4';
 assert.equal(await b.evaluate('window.__flightSim.snapshot().airportLayout.layoutId'),layout);
 await click('[data-view-mode="exterior"]');await click('.flight-card .primary-button');
 if(historical)assert.equal(await b.evaluate('window.__flightSim.snapshot().airportLayout.runwayFrame'), 'hongkong-2010-v1');
 if(!historical){
  await b.waitFor('!!document.querySelector(".skip-intro")',15000);await tap('KeyP','p');await b.screenshot(`${output}/${report.samples.length}-modern-v4-intro.png`);
  if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');
  if(!await b.evaluate('window.__flightSim.snapshot().playing'))await tap('KeyP','p');
 }
 await b.waitFor('window.__flightSim.snapshot().time>.1',15000);if(await b.evaluate('window.__flightSim.snapshot().playing'))await tap('KeyP','p');await settle();
 const value=await b.evaluate('({state:window.__flightSim.snapshot(),stats:window.__flightSim.stats(),audio:window.__flightSim.audioStats(),missing:window.__flightSim.missingTranslations(),text:document.body.innerText,source:document.querySelector(".airport-attribution")?.href,sourceText:document.querySelector(".airport-attribution")?.textContent})');
 report.pendingSample={id,readyMs,stats:value.stats};assert(readyMs<60000,'Selected layout must become ready within the frozen 60 s budget');assert.equal(value.stats.city.layoutId,layout);assert.equal(value.stats.city.manifestHash,value.state.airportLayout.manifestHash);assert(value.stats.calls<150);assert(value.stats.city.gpuBytes<64*1024*1024);assert(value.stats.city.sourceBytes<2*1024*1024);assert.deepEqual(value.missing,[]);
 console.log(JSON.stringify({phase:'ready',id,readyMs,calls:value.stats.calls,city:value.stats.city}));await writeEvidence(`${output}/ui-report.json`,JSON.stringify(report,null,2));
 if(await b.evaluate('document.documentElement.lang==="en"'))assert(!/\p{Script=Han}/u.test(value.text));
 const sourceResponse=await fetch(value.source);assert(sourceResponse.ok);assert.equal((await sourceResponse.json()).layoutId,layout);
 assert.match(value.sourceText,layout.startsWith('vhhh/2010-')?/2010.*(?:two runways|双跑道)/:/Modern.*three runways|现代.*三跑道/,'Visible era attribution must match the selected layout');
 assert.match(value.sourceText,/OpenStreetMap.*ODbL/,'Both eras retain their actual OSM-derived source credit');
 if(!historical&&!report.samples.length) {
  const loaded=b.events.filter(e=>e.method==='Network.requestWillBeSent').map(e=>e.params.request.url);
  assert(!loaded.some(path=>/recorded-airports-|recording\.json|modern-v[123]\/|2010-v\d+\//.test(path)), 'Modern cold start requested an archived package');
 }
 const requests=b.events.slice(eventsAt).filter(e=>e.method==='Network.requestWillBeSent'&&e.params.request.url.includes('/assets/cities/hongkong/')).map(e=>e.params.request.url);assert(requests.length>0);assert(requests.every(path=>new URL(path).origin===new URL(url).origin&&(!path.includes('/2010-v2/')||layout==='vhhh/2010-v2')&&(!path.includes('/modern-v4/')||layout==='vhhh/modern-v4')));
 if(historical){
  assert(!value.stats.city.region);
  assert(!requests.some(path=>path.includes('/hongkong/region/')));
 }else{
  const region=value.stats.city.region;
  assert(region&&region.buildings>700&&region.errors===0);
  assert(region.resident<=10);
 }
 // Observe real playing frames at the default stand/approach view. GPU bytes
 // remain the loader's full geometry/texture estimate, not hardware telemetry.
 await tap('KeyP','p');const frames=await b.evaluate(`new Promise(resolve=>{const deltas=[],calls=[];let last;function sample(now){if(last!==undefined){deltas.push(now-last);calls.push(window.__flightSim.stats().calls);}last=now;if(deltas.length<60)requestAnimationFrame(sample);else{const sorted=[...deltas].sort((a,b)=>a-b);resolve({count:deltas.length,meanMs:deltas.reduce((a,b)=>a+b,0)/deltas.length,p50Ms:sorted[30],p95Ms:sorted[57],maxMs:sorted.at(-1),minCalls:Math.min(...calls),maxCalls:Math.max(...calls),playing:window.__flightSim.snapshot().playing});}}requestAnimationFrame(sample);})`);report.pendingSample.frames=frames;await writeEvidence(`${output}/ui-report.json`,JSON.stringify(report,null,2));assert(frames.playing);assert(frames.maxCalls<150,`Running-frame draw calls ${frames.maxCalls} exceed the frozen budget`);await tap('KeyP','p');
 const resourceEntries=await b.evaluate(`performance.getEntriesByType('resource').map(r=>({url:r.name,encodedBodyBytes:r.encodedBodySize,transferBytes:r.transferSize,durationMs:r.duration}))`);
 const scripts=resourceEntries.filter(r=>/\.js$/.test(r.url));
 const traffic={appBytes:0,nearBytes:0};
 for(const r of scripts){
  assert.equal(new URL(r.url).origin,new URL(url).origin);
  traffic[r.url.includes('/city-near-')?'nearBytes':'appBytes']+=r.encodedBodyBytes;
 }
 const metrics=await b.send('Performance.getMetrics');report.samples.push({id,layout,readyMs,stats:value.stats,audio:value.audio,requests,frames,traffic,resourceEntries,networkFinishedBytes:b.events.filter(e=>e.method==='Network.loadingFinished').reduce((n,e)=>n+e.params.encodedDataLength,0),frameEndStats:await b.evaluate('window.__flightSim.stats()'),metrics:metrics.metrics});if(report.coldCache&&report.samples.length<=(process.argv.includes('--stand')?1:2)){assert.equal(value.stats.city.restoredTiles,0);assert(value.stats.city.cache.misses>0);}if(report.coldCache&&report.samples.length===3)assert(value.stats.city.restoredTiles>0);
 await writeEvidence(`${output}/ui-report.json`,JSON.stringify(report,null,2));
 await b.screenshot(`${output}/${report.samples.length}-${layout.split('/')[1]}-exterior.png`);
}
try{
 const isolated=process.argv.includes('--isolated-modern');
 await b.send('Network.enable');await b.send('Performance.enable');
 const blocked=['https://*'];
 if(isolated)blocked.push('*recorded-airports-*','*/recording.json*','*/2010-v*/*','*/modern-v1/*','*/modern-v2/*','*/modern-v3/*');
 await b.send('Network.setBlockedURLs',{urls:blocked});
 // Arm network observation before any modulepreload or audio prefetch.
 if(process.env.PILOT_HK_COLD==='1')await b.send('Network.clearBrowserCache');
 await b.send('Page.navigate',{url});
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);
 if(await b.evaluate('document.documentElement.lang!=="en"'))await click('.language-switch');
 if(process.env.PILOT_HK_COLD==='1'){
  report.coldCache=await b.evaluate(`(async()=>{if(!(await indexedDB.databases()).some(db=>db.name==='pilot-sim-city-cache'))return {removed:0};return new Promise((resolve,reject)=>{const request=indexedDB.open('pilot-sim-city-cache',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result;if(!db.objectStoreNames.contains('entries')){db.close();resolve({removed:0});return;}let removed=0;const tx=db.transaction('entries','readwrite'),store=tx.objectStore('entries'),cursor=store.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;if(String(c.value.airport).startsWith('hongkong')){c.delete();removed++;}c.continue();};tx.oncomplete=()=>{db.close();resolve({removed});};tx.onerror=()=>reject(tx.error);};});})()`);
 }

 if(isolated){
  await chooseAirportPractice(b,'hongkong-takeoff');
  await b.waitFor('!!document.querySelector(".flight-card .primary-button:not(:disabled)")',60000);
  const state=await b.evaluate('window.__flightSim.snapshot()');
  assert.equal(state.airportLayout.layoutId,'vhhh/modern-v4');
  assert.equal(state.ground.stand,'N24');
  const requests=b.events.filter(e=>e.method==='Network.requestWillBeSent').map(e=>e.params.request.url);
  assert(!requests.some(path=>/recorded-airports-|recording\.json|modern-v[123]\/|2010-v\d+\//.test(path)));
  assert(requests.some(path=>path.includes('/modern-v4/manifest.json')));
  const rejected=b.events.filter(e=>e.method==='Network.responseReceived'&&e.params.response.status>=400||
   e.method==='Network.loadingFailed'&&!e.params.canceled);
  report.isolated={requests,rejected};
  assert.equal(rejected.length,0);
  console.log('N24 ready with archived layout packages blocked, requests:',requests.length);
 }else if(process.argv.includes('--stand')){
  await sample('hongkong-takeoff');
  await b.send('Page.reload');
  await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);
  await sample('hongkong-takeoff');
  assert(report.samples[1].stats.city.restoredTiles>0);
 }else if(process.argv.includes('--cx780')){
  await sample('history-cx780');
  const state=await b.evaluate('window.__flightSim.snapshot()');
  assert.equal(state.airportId,'hongkong-2010-v1');
  assert.equal(state.runwayId,'07L');
 }else if(process.env.PILOT_HK_RETURN==='1'){
  // Resume the interrupted warm switch with a populated browser profile.
  // Enter a modern briefing first so both transitions use the real menu.
  assert(!report.coldCache);
  await chooseAirportPractice(b,'hongkong-takeoff');
  await b.waitFor('!!document.querySelector(".flight-card .primary-button:not(:disabled)")',60000);
  const first=await b.evaluate('window.__flightSim.stats().city');
  assert.equal(first.layoutId,'vhhh/modern-v4');
  await sample('history-cx780');await sample('hongkong-takeoff');
  assert.equal(report.samples[1].stats.city.neighborhoodHash,first.neighborhoodHash);
  assert.notEqual(report.samples[0].stats.city.neighborhoodHash,first.neighborhoodHash);
  assert(report.samples[1].stats.city.restoredTiles>0);
 }else{
 await sample('hongkong-takeoff');await sample('history-cx780');await sample('hongkong-takeoff');
 // Ordinary practice preserves the single HKG airport and offers all six ends.
 await click('.level-menu-button');await chooseAirportPractice(b,'hongkong-landing');await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',60000);
 await click('.language-switch');await b.screenshot(`${output}/modern-briefing-zh.png`);await click('.language-switch');
 await click('.level-menu-button');await sample('history-cx780');
 }
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.equal(report.errors.length,0,report.errors[0]?.params.entry?.text);console.log(JSON.stringify(report.samples.map(s=>({id:s.id,readyMs:s.readyMs,city:s.stats.city,calls:s.stats.calls})),null,2));
}catch(error){report.failure=error.message;report.events=b.events.slice(-80);await b.screenshot(`${output}/ui-failure.png`).catch(()=>{});throw error;}finally{await writeEvidence(`${output}/ui-report.json`,JSON.stringify(report,null,2));await b.close();}
