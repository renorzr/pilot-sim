// Read-only observations and real UI input against a stable static build.
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';
import {createVisibleRecoveryPilot,visibleObservation} from '../game/tests/helpers/af447-visible-pilot.mjs';
const url=process.argv[2],out=await evidenceDirectory('check-af447-presentation', 'af447/presentation', {output:process.env.PILOT_QA_OUTPUT});await mkdir(out,{recursive:true});
const b=await connect('about:blank',844,390),report={url};await b.send('Network.enable');
const snap=()=>b.evaluate('window.__flightSim.snapshot()');
async function click(selector){await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await b.click(selector);}
async function tap(code,key){await b.key(code,key);await b.key(code,key,'keyUp');}
async function enter(){if(!await b.evaluate('!!document.querySelector(".level-select")'))await click('.level-menu-button');await b.waitFor('!!document.querySelector(".level-select")');await click('[data-stage-id="history"]');await click('[data-level-id="history-af447"]');await click('.enter-level');await b.waitFor('!!document.querySelector("[data-af447-mode]")&&!document.querySelector(".briefing-card .primary-button").disabled',120000);await click('[data-af447-mode="challenge"]');await click('[data-view-mode="cockpit"]');await b.waitFor('!!document.querySelector(".pfd")');await b.waitFor('!document.querySelector(".briefing-card .primary-button").disabled');}
try{
 await b.send('Page.navigate',{url});await b.waitFor('!!window.__flightSim&&!!document.querySelector(".level-select")',120000);await enter();
 if(process.env.AF447_REPLAY_ONLY){
  await click('.briefing-card .primary-button');await b.waitFor('window.__flightSim.snapshot().playing');await b.key('ArrowUp','ArrowUp');await b.key('KeyW','w');await b.waitFor('!!window.__flightSim.snapshot().result',180000);await b.key('ArrowUp','ArrowUp','keyUp');await b.key('KeyW','w','keyUp');const failed=await snap();assert.equal(failed.result.reason,'water');assert(failed.flightEnvelope.damage.structure>.1);report.replayFailure={...failed.result,damage:failed.flightEnvelope.damage.structure};
 }else{
 let brief=await b.evaluate('document.querySelector(".briefing-card").textContent');if(!brief.includes('持续失真')){await click('.language-switch');brief=await b.evaluate('document.querySelector(".briefing-card").textContent');}assert(brief.includes('持续失真'));assert(brief.includes('真实IAS或Mach'));report.chineseBriefing=brief;
 await click('.briefing-card .primary-button');await b.waitFor('window.__flightSim.snapshot().playing');await tap('KeyP','p');await b.waitFor('!window.__flightSim.snapshot().playing');
 const s=await snap();assert(s.airData.stalled);assert(s.airDataSensors.sources.every(x=>!x.valid));
 report.cockpit=await b.evaluate('({pfd:document.querySelector(".pfd").getAttribute("aria-label"),fcu:[...document.querySelectorAll(".fcu-selection:first-child output")].map(x=>x.textContent),disabled:[...document.querySelectorAll(".fcu-selection:first-child button")].every(x=>x.disabled)})');
 assert(report.cockpit.pfd.includes('SPD INVALID'));assert.deepEqual(report.cockpit.fcu,['---']);assert(report.cockpit.disabled);
 await click('[data-view-mode="exterior"]');await b.waitFor('!!document.querySelector("[data-external-metric=IAS]")');assert.equal(await b.evaluate('document.querySelector("[data-external-metric=IAS]").textContent'),'SPD INVALID');assert(await b.evaluate('!!document.querySelector("[data-external-metric=GS]")'));
 report.exteriorStick=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect(),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height*.075);return{onStick:!!e?.closest(".stick-pad"),className:e?.className}})()');assert(report.exteriorStick.onStick,'Exterior stick must not be covered by aircraft status');report.exteriorLayout=await b.evaluate('(()=>{const p=document.querySelector(".af447-panel").getBoundingClientRect(),i=document.querySelector("[data-external-metric=IAS]").getBoundingClientRect(),s=document.querySelector(".stick-pad").getBoundingClientRect(),overlap=r=>p.left<r.right&&p.right>r.left&&p.top<r.bottom&&p.bottom>r.top;return{coversIas:overlap(i),coversStick:overlap(s)}})()');assert(!report.exteriorLayout.coversIas&&!report.exteriorLayout.coversStick);await b.screenshot(out+'/exterior-invalid.png');await click('.external-instruments-toggle');await b.waitFor('!!document.querySelector(".external-instruments .pfd")');assert((await b.evaluate('document.querySelector(".external-instruments .pfd").getAttribute("aria-label")')).includes('SPD INVALID'));await b.screenshot(out+'/expanded-invalid.png');
 await tap('KeyH','h');const help=await b.evaluate('document.querySelector(".help-panel").textContent');assert(!/连续稳定20秒|失速改出|空速恢复|只加推力|降低迎角/.test(help));await click('.close-help');
 await enter();await click('.language-switch');report.englishBriefing=await b.evaluate('document.querySelector(".briefing-card").textContent');assert(report.englishBriefing.includes('remain distorted throughout both modes'));assert(report.englishBriefing.includes('irreversible damage'));assert(report.englishBriefing.includes('19°'));await b.screenshot(out+'/english-briefing.png');
 // Real delayed response: hold the prior aft input for 60 s, then attempt
 // recovery from visible instruments. No result/pose/clock setters are used.
 await click('[data-view-mode="cockpit"]');await click('.briefing-card .primary-button');await b.waitFor('window.__flightSim.snapshot().playing');
 const pad=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()'),pilot=createVisibleRecoveryPilot(),started=Date.now();let first=true,thrust=0,last=-2;
 report.delayed={delay:60,trace:[]};
 while(Date.now()-started<240000){
  const state=await snap();if(state.result){report.delayed.result=state.result;report.delayed.damage=state.flightEnvelope.damage;break;}
  if(state.time-last>=2){last=state.time;report.delayed.trace.push({time:state.time,y:state.y,alpha:state.airData.alpha,ias:state.airData.ias,warning:state.stallWarning,damage:state.flightEnvelope.damage.structure});await writeEvidence(out+'/partial.json',JSON.stringify(report,null,2));}
  const u=state.time<60?{stick:{pitch:.12,roll:0},throttle:0}:pilot(visibleObservation(state));
  const x=pad.x+pad.w*(u.stick.roll+1)/2,y=pad.y+pad.h*(u.stick.pitch+1)/2;await b.send('Input.dispatchMouseEvent',{type:first?'mousePressed':'mouseMoved',x,y,button:'left',buttons:1,clickCount:first?1:0});first=false;
  if(thrust!==u.throttle){if(thrust)await b.key(thrust>0?'KeyW':'KeyS',thrust>0?'w':'s','keyUp');thrust=u.throttle;if(thrust)await b.key(thrust>0?'KeyW':'KeyS',thrust>0?'w':'s');}
  await new Promise(r=>setTimeout(r,90));
 }
 await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:1,y:1,button:'left',clickCount:1});if(thrust)await b.key(thrust>0?'KeyW':'KeyS',thrust>0?'w':'s','keyUp');
 assert.equal(report.delayed.result?.reason,'water');assert.equal(report.delayed.result?.success,false);
 }
 await b.waitFor('!!document.querySelector(".replay-footer")');if(await b.evaluate('!!document.querySelector(".failure-skip")'))await click('.failure-skip');
 const ready='(()=>{const r=window.__flightSim.replay();return r?.count&&!r.planning&&!r.loading&&r.elapsed>.3})()';await b.waitFor(ready,30000);await click('.replay-next');await b.waitFor(ready,30000);await click('.replay-previous');await b.waitFor(ready,30000);report.replay=await b.evaluate('window.__flightSim.replay()');assert((await b.evaluate('window.__flightSim.recording().frames'))>1000);await b.screenshot(out+'/delayed-replay.png');
 await b.restartMission();await b.waitFor('!window.__flightSim.snapshot().result');const retry=await snap();assert.equal(retry.af447.mode,'challenge');assert.equal(retry.flightEnvelope.damage.structure,0);assert.equal(retry.af447.stableSeconds,0);assert(retry.airDataSensors.age<59);assert.equal(retry.airDataSensors.phase,'unreliable');assert.equal(retry.radio.active,null);if(retry.playing)await tap('KeyP','p');report.retry={age:retry.airDataSensors.age,damage:retry.flightEnvelope.damage.structure};
 report.passed=true;
}catch(error){report.error=error.stack;report.state=await snap().catch(()=>null);await b.screenshot(out+'/failure.png').catch(()=>{});process.exitCode=1;}
report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');if(report.errors.length){report.passed=false;process.exitCode=1;}
report.responses=b.events.filter(e=>e.method==='Network.responseReceived').map(e=>({url:e.params.response.url,status:e.params.response.status,mime:e.params.response.mimeType}));
await writeEvidence(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,error:report.error,errors:report.errors.length}));await b.close();
