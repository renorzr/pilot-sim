// Real keyboard/pointer input only. Run one scenario per invocation for focused retries.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {connect} from './cdp.mjs';

const [url='http://127.0.0.1:18083/',scenario='approach']=process.argv.slice(2);
const level={approach:'short-landing',takeoff:'takeoff',history:'history-af447',replay:'short-landing'}[scenario];
assert(level);
const start=Date.now(),b=await connect(url,1000,600);
const state=()=>b.evaluate(`(()=>{
 const s=__flightSim.snapshot(),r=__flightSim.recording();
 return {level:s.levelId,time:s.time,playing:s.playing,throttle:s.throttle,ga:s.goAround,
  checkpoint:s.checkpointLabel,attempt:r.attempts,approaches:s.approachAttempts?.length??0,
  radio:s.radio.fired.goaround,result:!!s.result,panel:!!document.querySelector('.level-result'),
  replay:!!__flightSim.replay(),paused:__flightSim.replay()?.paused,help:!!document.querySelector('.help-panel')};
})()`);
const wait=expr=>b.waitFor('(()=>{const s=__flightSim.snapshot();return '+expr+'})()',60000);
const tap=async(code,key=code.at(-1).toLowerCase())=>{
 await b.key(code,key);await b.key(code,key,'keyUp');
};
async function click(selector){
 await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
 await b.click(selector);
}
async function checkKeys(label){
 const before=await state();
 const compare=async()=>{
  const after=await state();
  if(before.playing){assert(after.time>=before.time);after.time=before.time;}
  assert.deepEqual(after,before,label);
 };
 await delay(300);await compare(); // no-input control
 for(const key of ['t','r']){
  const code='Key'+key.toUpperCase();
  await tap(code);await compare();
  await b.key(code,key);await delay(650);
  for(let i=0;i<3;i++)await b.send('Input.dispatchKeyEvent',{type:'keyDown',code,key,autoRepeat:true});
  await compare();await b.key(code,key,'keyUp');
  for(let i=0;i<3;i++)await tap(code);
  await compare();
 }
 if(before.playing)assert((await state()).time>before.time);
 console.log(label,before);
}
try{
 await b.waitFor('window.__flightSim && !!document.querySelector(".level-select")',90000);
 if(scenario==='history')await click('[data-stage-id="history"]');
 else await click('[data-stage-id="training"]');
 await click('[data-level-id="'+level+'"]');await click('.enter-level');
 await wait('s.levelId==="'+level+'" && document.querySelector(".briefing-card .primary-button")?.disabled===false');
 if(scenario==='history')await click('[data-af447-mode="challenge"]');
 await click('[data-view-mode="cockpit"]');
 await click('.briefing-card .primary-button');await wait('s.playing && s.time>.15');
 console.log('ready ms',Date.now()-start);
 if(scenario!=='replay'){
  await tap('KeyP');await wait('!s.playing');await checkKeys('paused');
  await tap('KeyP');await wait('s.playing');await checkKeys('running');
 }
 if(scenario==='approach'){
  await b.advanceThrust();
  const ga=await state();
  assert(ga.ga&&ga.radio&&ga.approaches===1&&ga.checkpoint==='复飞起点');
  await tap('KeyW');await delay(400);await tap('KeyK');
  await wait('s.goAround && s.mission.practice');
  assert.equal((await state()).attempt,ga.attempt+1);
  assert.equal((await state()).approaches,1);
  await b.restartMission();await wait('s.playing&&!s.goAround&&!s.approachAttempts?.length');
  assert.equal((await state()).attempt,1);
  await click('.goaround-button');await wait('s.goAround&&s.approachAttempts.length===1');
 }else if(scenario==='takeoff'){
  await tap('KeyH');await b.waitFor('!!document.querySelector(".help-panel")');
  await checkKeys('help');await tap('KeyH');await tap('KeyP');await wait('s.playing');
  await b.advanceThrust();assert(!(await state()).ga);
  await b.key('KeyS','s');await wait('s.throttle<.8');await b.key('KeyS','s','keyUp');
  // Start clear of the thumb so a click at mid-travel always moves the lever.
  await tap('KeyZ');await wait('s.throttle===0');
  await b.click('#throttle');await wait('Math.abs(s.throttle-.5)<.04');
 }else if(scenario==='replay'){
  await tap('KeyK');await wait('s.playing&&s.mission.practice');
  assert.equal((await state()).attempt,2);
  await b.key('ArrowUp','ArrowUp');
  await b.waitFor('!!__flightSim.snapshot().result',180000);
  await b.key('ArrowUp','ArrowUp','keyUp');
  if(await b.evaluate('!!document.querySelector(".failure-skip")'))await tap('Space',' ');
  await b.waitFor('__flightSim.replay()?.elapsed>0 && !!document.querySelector(".level-result")',60000);
  await checkKeys('result');
  await tap('Tab','Tab');await tap('KeyP');await b.waitFor('__flightSim.replay()?.paused');
  assert(!(await state()).panel);await checkKeys('paused replay');
  await tap('KeyP');await b.waitFor('!__flightSim.replay()?.paused');await checkKeys('running replay');
  await b.restartMission();await wait('s.playing&&!s.result&&!__flightSim.replay()');
  assert.equal((await state()).attempt,1);
 }
 assert.equal(b.events.filter(e=>e.method==='Runtime.exceptionThrown').length,0);
 console.log('passed',scenario,Date.now()-start,'ms',await state());
}catch(error){
 console.error(await state().catch(()=>null),await b.evaluate('document.body.innerText.slice(-450)'));
 throw error;
}finally{await b.close();}
