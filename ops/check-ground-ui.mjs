import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import {chooseAirportPractice} from './airport-selection.mjs';
import assert from 'node:assert/strict';

import {connect}from './cdp.mjs';
const evidence = await evidenceDirectory('check-ground-ui', 'check-ground-ui');
const b=await connect(process.argv[2]||'http://127.0.0.1:18084/',800,500),samples={},sleep=ms=>new Promise(r=>setTimeout(r,ms));
const snap=()=>b.evaluate('window.__flightSim.snapshot()'),tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
try{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);if(await b.evaluate('document.documentElement.lang!=="zh-CN"'))await b.click('.language-switch');
 await chooseAirportPractice(b,'daxing-takeoff');
 // A cold city load may spend longer than a minute preparing models on
 // software WebGL. Track actual progress and fail on a stall or load error.
 const start=Date.now();
 let last=start,progress='';
 while(true){
  const card=await b.evaluate(`({ready:document.querySelector('.flight-card .primary-button')?.disabled===false,
   progress:document.querySelector('.airport-loading')?.innerText,error:document.querySelector('.flight-card [role=alert]')?.innerText})`);
  if(card.error)throw Error(card.error);
  if(card.ready)break;
  if(card.progress&&card.progress!==progress){
   progress=card.progress;last=Date.now();
   console.log(last-start,progress.replaceAll('\n',' '));
  }
  if(Date.now()-last>60000||Date.now()-start>180000)throw Error('Airport preparation stalled at '+progress);
  await sleep(500);
 }
 console.log('Airport ready in',Date.now()-start,'ms');await b.evaluate('document.querySelector(".flight-card .primary-button").scrollIntoView({block:"nearest"})');await b.click('.flight-card .primary-button');
 // Read audio and flight together. Capturing a WebGL screenshot can take
 // longer than the whole preparation exchange on a software renderer.
 const initial=await b.evaluate(`new Promise((resolve,reject)=>{
  const limit=performance.now()+20000;
  function sample(){
   if(performance.now()>limit)return reject(Error("No preparation playback"));
   const clip=window.__flightSim.audioStats().radioClip,state=window.__flightSim.snapshot();
   if(state.time>0&&(clip||state.time>5))resolve({state,clip});
   else requestAnimationFrame(sample);
  }
  sample();
 })`);
 samples.chinese=initial.state;samples.preparationClip=initial.clip;
 assert.equal(samples.chinese.ground.stage,'gate');assert(samples.chinese.engines.every(e=>e.status==='off'));
 assert.match(initial.clip,/^ground-preparation-/);
 await tap('KeyP','p');
 const paused=(await snap()).time;
 await b.screenshot(`${evidence}/ground-intro-zh-paused.png`);
 await sleep(600);assert.equal((await snap()).time,paused);assert(await b.evaluate('window.__flightSim.audioStats().radioPaused'));
 await b.click('.language-switch');
 if(await b.evaluate('!!document.querySelector(".skip-intro")'))await b.click('.skip-intro');
 await tap('KeyP','p');
 // Gate preparation plus the 54 s Daxing push exceeds a 60 s wall
 // clock. Observe each handoff separately. A focused taxi retry can use
 // the public pushback skip without jumping over manual taxi.
 await b.waitFor('!!document.querySelector(".skip-pushback")',45000);
 if(process.env.PILOT_QA_SKIP_PUSHBACK==='1')await b.click('.skip-pushback');
 await b.waitFor('window.__flightSim.snapshot().ground.stage==="taxi"',90000);
 await b.waitFor('window.__flightSim.audioStats().radioClip?.startsWith("ground-taxi-")',10000);
 console.log('English taxi clearance at', (await snap()).time);
 await b.key('KeyW','w');await b.waitFor('window.__flightSim.snapshot().throttle>=.16');await b.key('KeyW','w','keyUp');await b.waitFor('window.__flightSim.snapshot().airData.groundSpeed>.5');await b.key('ArrowRight','ArrowRight');await b.waitFor('window.__flightSim.snapshot().stickRoll>.3');await b.key('ArrowRight','ArrowRight','keyUp');await b.waitFor('Math.abs(window.__flightSim.snapshot().stickRoll)<.01');await tap('KeyZ','z');await b.key('Space',' ');await b.waitFor('window.__flightSim.snapshot().airData.groundSpeed<.1');
 console.log('Stopped at', (await snap()).time);
 const hint=await b.evaluate(`(()=>{
  const panel=document.querySelector('.ground-panel'),text=panel.querySelector('.ground-hint');
  const a=panel.getBoundingClientRect(),b=text.getBoundingClientRect();
  return {text:text.innerText,visible:b.height>0&&b.top>=a.top&&b.bottom<=a.bottom&&text.scrollWidth<=panel.clientWidth};
 })()`);
 assert.match(hint.text,/25–30 kt/);assert(hint.visible);
 samples.taxi=await snap();assert(samples.taxi.yaw>1.57);assert(!samples.taxi.result);assert.deepEqual(await b.evaluate('window.__flightSim.missingTranslations()'),[]);assert.deepEqual(await b.evaluate('document.body.innerText.split("\\n").filter(s=>/\\p{Script=Han}/u.test(s))'),[]);
 await b.screenshot(`${evidence}/ground-nav-en.png`);await b.click('.toolbar-actions button');await b.screenshot(`${evidence}/ground-nav-clear.png`);await b.key('Space',' ','keyUp');await tap('KeyP','p');
 samples.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(samples.errors,[]);console.log('Production ground UI, bilingual audio, pause and keyboard controls passed');
}catch(e){samples.failure={message:e.message,state:await snap().catch(()=>null)};await b.screenshot(`${evidence}/ground-ui-failure.png`).catch(()=>{});throw e;}
finally{await writeEvidence(`${evidence}/ground-ui-browser.json`,JSON.stringify(samples,null,2));await b.close();}
