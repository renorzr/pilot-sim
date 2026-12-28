import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import {chooseAirportPractice} from './airport-selection.mjs';
import assert from'node:assert/strict';

import{connect}from'./cdp.mjs';
const evidence = await evidenceDirectory('check-airport-presentation', 'check-airport-presentation');
const b=await connect(process.argv[2]||'http://127.0.0.1:18085/',1280,800),samples={};
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');},snapshot=()=>b.evaluate('window.__flightSim.snapshot()'),presentation=()=>b.evaluate('window.__flightSim.airportPresentation()');
const pose=s=>Object.fromEntries(['x','y','z','yaw','pitch','roll','speed','verticalSpeed','velocity','gearPosition','flapPosition','autoPilot','autoThrust','apprArmed','engines','gates','time'].map(k=>[k,s[k]]));
async function level(id){await chooseAirportPractice(b,id);await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',90000);await b.click('[data-view-mode="exterior"]');await b.click('.flight-card .primary-button');await b.waitFor('window.__flightSim.viewStats().mode==="intro"&&!!document.querySelector(".skip-intro")',60000);}
async function pauseIntro(){await tap('KeyP','p');await b.waitFor('!window.__flightSim.snapshot().playing');const before=await snapshot(),camera=await b.evaluate('window.__flightSim.viewStats().position'),clock=await presentation();await b.evaluate('new Promise(r=>setTimeout(r,500))');assert.deepEqual(await snapshot(),before);assert.deepEqual(await b.evaluate('window.__flightSim.viewStats().position'),camera);assert.deepEqual(await presentation(),clock);return before;}
// Pause locks skip and retry. Check the pose before resuming, since the
// simulation may already be advancing when the next exterior frame arrives.
async function skipFromPause(before){
 assert.deepEqual(pose(await snapshot()),pose(before));
 assert(await b.evaluate('document.querySelector(".skip-intro").disabled'));
 await tap('KeyP','p');
 await b.waitFor('!!document.querySelector(".skip-intro:enabled")');
 await b.click('.skip-intro');
 await b.waitFor('window.__flightSim.viewStats().mode==="exterior"&&!!document.querySelector(".external-camera-input")&&!document.querySelector(".airport-intro")');
 await tap('KeyP','p');
 await b.waitFor('!window.__flightSim.snapshot().playing');
}
try{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);if(await b.evaluate('document.documentElement.lang!=="en"'))await b.click('.language-switch');await level('daxing-takeoff');const departure=await pauseIntro();assert.equal(await b.evaluate('window.__flightSim.viewStats().selection.mode'),'cockpit');assert(await b.evaluate('!document.querySelector(".external-camera-input")'));await b.screenshot(`${evidence}/airport-presentation-exterior-departure.png`);await tap('Digit1','1');assert.equal(await b.evaluate('window.__flightSim.viewStats().mode'),'intro');await tap('Digit2','2');await skipFromPause(departure);samples.departure={state:await snapshot(),camera:await b.evaluate('window.__flightSim.viewStats()')};
 await b.click('.level-menu-button');await level('daxing-landing');await b.waitFor('window.__flightSim.airportPresentation().elapsed>.1');const arrival=await pauseIntro();assert.equal(arrival.time,0);assert.equal(arrival.gearPosition,0);assert.equal(arrival.flapPosition,0);await tap('KeyG','g');await tap('KeyF','f');await tap('ArrowDown','ArrowDown');assert.deepEqual(pose(await snapshot()),pose(arrival));await tap('Digit1','1');await b.waitFor('window.__flightSim.viewStats().selection.mode==="cockpit"');assert.equal(await b.evaluate('window.__flightSim.viewStats().mode'),'intro');await tap('Digit2','2');await b.click('.language-switch');await b.screenshot(`${evidence}/airport-presentation-exterior-arrival.png`);assert.deepEqual(await b.evaluate('window.__flightSim.missingTranslations()'),[]);await skipFromPause(arrival);const distance=await b.evaluate('window.__flightSim.viewStats().selection.distance');await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:790,y:300,deltaY:120,deltaX:0});await b.waitFor('window.__flightSim.viewStats().selection.distance>'+distance);samples.arrival={state:await snapshot(),presentation:await presentation(),camera:await b.evaluate('window.__flightSim.viewStats()')};
 await tap('KeyP','p');await b.waitFor('!!document.querySelector(".retry-button:enabled")');
 await b.restartMission();await b.waitFor('window.__flightSim.viewStats().mode==="intro"&&window.__flightSim.airportPresentation().active');await b.waitFor('!window.__flightSim.airportPresentation().active&&window.__flightSim.viewStats().mode==="cockpit"&&window.__flightSim.snapshot().time>0',90000);await tap('KeyP','p');assert.equal((await presentation()).elapsed,10);assert.equal(await b.evaluate('window.__flightSim.viewStats().selection.distance'),85);samples.automatic={state:await snapshot(),presentation:await presentation(),camera:await b.evaluate('window.__flightSim.viewStats()')};await b.screenshot(`${evidence}/airport-presentation-restarted-cockpit.png`);
 samples.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(samples.errors,[]);console.log('Airport presentation in exterior view passed: departure, arrival, pause, skip, mode switching, automatic return and restored wheel input');
}catch(e){samples.failure=e.message;await b.screenshot(`${evidence}/airport-presentation-failure.png`).catch(()=>{});throw e;}finally{await writeEvidence(`${evidence}/airport-presentation.json`,JSON.stringify(samples,null,2));await b.close();}
