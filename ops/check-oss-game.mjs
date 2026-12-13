// Native UI/keyboard smoke check of a production build using pinned OSS data.
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import release from '../game/src/asset-packs.js';
import {connect} from './cdp.mjs';
import {chooseAirportPractice} from './airport-selection.mjs';
const evidence = await evidenceDirectory('check-oss-game', 'check-oss-game');
await mkdir(`${evidence}/oss-game`,{recursive:true});
const b=await connect(process.argv[2]||'http://127.0.0.1:18089/',1280,800);let report={};
try{await b.send('Network.enable');await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',120000);await chooseAirportPractice(b,'kansai-landing');await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',240000);await b.screenshot(`${evidence}/oss-game/game-briefing.png`);
 await b.click('.flight-card .primary-button');await b.waitFor('!!document.querySelector(".skip-intro")||window.__flightSim.snapshot().time>.2',90000);if(await b.evaluate('!!document.querySelector(".skip-intro")'))await b.click('.skip-intro');await b.waitFor('window.__flightSim.snapshot().time>.2',120000);await b.key('KeyP','p');await b.key('KeyP','p','keyUp');
 report.stats=await b.evaluate('window.__flightSim.stats()');assert(report.stats.city.blocks>1000000);await b.screenshot(`${evidence}/oss-game/game.png`);
 report.requests=b.events.filter(e=>e.method==='Network.requestWillBeSent').map(e=>e.params.request.url).filter(u=>u.includes('/packs/'));assert(report.requests.some(u=>u.includes('/packs/cities/kansai/')));assert(report.requests.every(u=>u.startsWith(release.origin+'/')));
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(report.errors,[]);console.log('Native UI/keyboard Kansai approach loads pinned OSS scenery',report.stats.city.blocks);
}catch(e){report.failure=e.message;report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');await b.screenshot(`${evidence}/oss-game/game-failure.png`).catch(()=>{});throw e;}finally{await writeEvidence(`${evidence}/oss-game/game.json`,JSON.stringify(report,null,2));await b.close();}
