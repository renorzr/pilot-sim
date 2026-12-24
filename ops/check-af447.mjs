// Browser acceptance: read-only telemetry for feedback, real input events only.
// Run against a stable local static build, with full WebGL rendering and audio.
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';import {createVisibleRecoveryPilot,visibleObservation} from '../game/tests/helpers/af447-visible-pilot.mjs';
const url=process.argv[2]||'http://127.0.0.1:18109/',out=await evidenceDirectory('check-af447', 'af447/browser', {output:process.env.PILOT_QA_OUTPUT});await mkdir(out,{recursive:true});
const b=await connect('about:blank',1280,720),report={url,paths:[],loads:[],errors:[],audio:[]},held=new Set();let touchActive=false;
await b.send('Network.enable');
const persist=()=>writeEvidence(out+'/partial.json',JSON.stringify(report,null,2));
const snap=()=>b.evaluate('window.__flightSim.snapshot()');
async function diagnostic(){return b.evaluate(`({readyState:document.readyState,loading:document.querySelector('.loading-progress')?.textContent,briefing:document.querySelector('.briefing-card')?.textContent,stats:window.__flightSim?.stats(),aircraft:window.__flightSim?.aircraftStats(),audio:window.__flightSim?.audioStats(),resources:performance.getEntriesByType('resource').map(r=>({url:r.name,ms:r.duration,bytes:r.transferSize,decoded:r.decodedBodySize}))})`);}

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function click(selector){await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await b.click(selector);}
async function hold(code,key,on){if(on===held.has(code))return;await b.key(code,key,on?'keyDown':'keyUp');on?held.add(code):held.delete(code);}
async function tap(code,key){await b.key(code,key);await b.key(code,key,'keyUp');}
async function release(){for(const code of [...held])await hold(code,code==='KeyW'?'w':code==='KeyS'?'s':code,false);await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:1,y:1,button:'left',clickCount:1});if(touchActive){await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});touchActive=false;}}
async function choose(mode){
 if(!await b.evaluate('!!document.querySelector(".level-select")'))await click('.level-menu-button');
 await click('[data-stage-id="history"]');await click('[data-level-id="history-af447"]');
 assert(!await b.evaluate('document.querySelector(".enter-level").disabled'),'AF447 must have complete media');await click('.enter-level');
 const at=Date.now();console.log('Loading AF447 '+mode);await b.waitFor('window.__flightSim.snapshot().af447&&!!document.querySelector(".briefing-card .primary-button")&&!document.querySelector(".briefing-card .primary-button").disabled',120000);
 report.loads.push({mode,ms:Date.now()-at,stats:await b.evaluate('window.__flightSim.stats()')});
 await click('[data-af447-mode="'+mode+'"]');await click('[data-view-mode="cockpit"]');
 await b.waitFor('!document.querySelector(".briefing-card .primary-button").disabled');
 const brief=await b.evaluate('document.querySelector(".briefing-card").textContent');assert(/持续失真|remain distorted/.test(brief));assert(/IAS|Mach/.test(brief));await b.screenshot(out+'/'+mode+'-briefing.png');await click('.briefing-card .primary-button');
 await b.waitFor('window.__flightSim.snapshot().playing');assert.equal((await snap()).af447.mode,mode);const panel=await b.evaluate('document.querySelector(".af447-panel").textContent');assert(!/ADR [123]|迎角|稳定确认|恢复|AoA|Stability|restored/.test(panel));
}
async function fly(mode,inputKind){
 console.log('Flying '+mode+' with '+inputKind);const started=Date.now(),trace=[];const path={mode,inputKind,trace};report.paths.push(path);let first=true,lastSample=-5;const pilot=createVisibleRecoveryPilot();
 await b.waitFor('window.__flightSim.snapshot().playing&&!document.querySelector(".briefing-card")');
 const el=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()');
 while(Date.now()-started<220000){
  const s=await snap();if(s.result){await release();Object.assign(path,{elapsedMs:Date.now()-started,result:s.result});await persist();assert(s.result.physicalSuccess,JSON.stringify(s.result));return;}
  if(s.time-lastSample>=2){lastSample=s.time;trace.push({time:s.time,alpha:s.airData.alpha,ias:s.speed*1.94384,measured:s.airDataSensors.sources.map(x=>x.ias*1.94384),y:s.y,thrust:s.totalThrustN,stable:s.af447.stableSeconds,pitch:s.pitch,vs:s.verticalSpeed,stick:s.stickPitch,damage:s.flightEnvelope.damage.structure,input:path.lastInput});report.audio.push({mode,inputKind,time:s.time,stats:await b.evaluate('window.__flightSim.audioStats()')});await persist();}
  // Restrict the controller input before calling it: truth is post-flight evidence only.
  const u=pilot(visibleObservation(s));path.lastInput=u;
  assert.equal(s.airDataSensors.phase,'unreliable');assert.equal(s.radio.active,null);assert.equal(s.radio.pending.length,0);
  if(inputKind==='keyboard'){
   // Closed-loop pulse input, with no artificial acceleration of simulation time.
   const target=u.stick.pitch,roll=u.stick.roll;
   await hold('ArrowUp','ArrowUp',target<-.045);await hold('ArrowDown','ArrowDown',target>.045);
   await hold('ArrowLeft','ArrowLeft',roll<-.035);await hold('ArrowRight','ArrowRight',roll>.035);
   await hold('ShiftLeft','Shift',Math.abs(target)<.3&&Math.abs(roll)<.3);
  }else{
   const x=el.x+el.w*(u.stick.roll+1)/2,y=el.y+el.h*(u.stick.pitch+1)/2;
   if(first){path.pointerHit=await b.evaluate(`(()=>{const e=document.elementFromPoint(${x},${y});return{tag:e?.tagName,className:e?.className,onStick:!!e?.closest('.stick-pad')}})()`);await persist();assert(path.pointerHit.onStick,'The real stick must be unobstructed: '+JSON.stringify(path.pointerHit));}
   if(inputKind==='touch'){await b.send('Input.dispatchTouchEvent',{type:first?'touchStart':'touchMove',touchPoints:[{x,y,id:1,radiusX:3,radiusY:3}]});touchActive=true;}
   else await b.send('Input.dispatchMouseEvent',{type:first?'mousePressed':'mouseMoved',x,y,button:'left',buttons:1,clickCount:first?1:0});
   first=false;
  }
  await hold('KeyW','w',u.throttle>0);await hold('KeyS','s',u.throttle<0);
  await sleep(90);
 }
 throw Error(mode+' did not recover within bounded browser check');
}
try{
 await b.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});await b.send('Page.navigate',{url});await b.waitFor('!!window.__flightSim&&!!document.querySelector(".level-select")',120000);
 if(!process.env.AF447_ENGLISH_ONLY){
 if(!process.env.AF447_SKIP_GUIDED){await choose('guided');assert(!await b.evaluate('!!document.querySelector(".af447-teaching")'));await tap('KeyX','x');assert.equal((await snap()).timeScale,1);await hold('ArrowUp','ArrowUp',true);await sleep(180);await hold('ArrowUp','ArrowUp',false);await fly('guided','pointer');await b.screenshot(out+'/guided-complete.png');await click('.back-to-levels');}
 await choose('challenge');assert(!await b.evaluate('!!document.querySelector(".af447-teaching")'));assert((await snap()).airData.stalled);
 // Pointer and touch share the exact same stick normalization as the keyboard.
 await b.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:false});await b.send('Emulation.setTouchEmulationEnabled',{enabled:true});await fly('challenge','touch');await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});await b.screenshot(out+'/challenge-complete.png');
 await click('.back-to-levels');await choose('challenge');await fly('challenge','keyboard');
 await click('.back-to-levels');await choose('challenge');
 await b.restartMission();await b.waitFor('!window.__flightSim.snapshot().result&&window.__flightSim.snapshot().af447.mode==="challenge"');assert((await snap()).airData.stalled);assert((await snap()).airDataSensors.age<59);
 // Deliberate dive uses actual stick input until real swept ocean contact.
 await hold('ArrowUp','ArrowUp',true);await hold('KeyW','w',true);await b.waitFor('!!window.__flightSim.snapshot().result',180000);await release();const failed=await snap();assert.equal(failed.result.reason,'water');assert.equal(failed.impact.type,'water');report.failure={...failed.result,damage:failed.flightEnvelope.damage};assert(failed.flightEnvelope.damage.structure>.1,'A real dive must cause overspeed damage');
 await b.restartMission();await b.waitFor('!window.__flightSim.snapshot().result');await tap('KeyP','p');await click('[data-view-mode="exterior"]');await b.screenshot(out+'/a330-exterior.png');
 await b.send('Page.reload',{ignoreCache:true});await b.waitFor('!!window.__flightSim&&!!document.querySelector(".level-select")',120000);report.progress=await b.evaluate('JSON.parse(localStorage.getItem("pilot-sim.history.us1549.v1"))');for(const mode of ['guided','challenge'])assert(report.progress.records['history-af447:'+mode+':2']);
 }
 await click('[data-stage-id="history"]');await click('[data-level-id="history-af447"]');if(await b.evaluate('document.querySelector(".language-switch").textContent.trim()==="EN"'))await click('.language-switch');await b.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:false});await b.screenshot(out+'/english-landscape.png');
 await click('.enter-level');await b.waitFor('!!document.querySelector("[data-af447-mode]")');await click('[data-af447-mode="challenge"]');await b.waitFor('!document.querySelector(".briefing-card .primary-button").disabled');await b.screenshot(out+'/english-briefing.png');await click('.briefing-card .primary-button');
 await fly('challenge','pointer');await b.screenshot(out+'/english-flight.png');
 const played=report.audio.filter(a=>a.stats?.calloutSrc?.includes('/call-stall.mp3')&&a.stats.calloutTime>0&&!a.stats.calloutPaused);assert(played.length,'Onboard STALL recording must actually play');
 assert(!report.audio.some(a=>a.stats?.radioSourceUrl?.includes('/history/af447/')),'No archival teaching dialogue may play');report.warningAudio=played;
 report.passed=true;
}catch(error){report.error=error.stack;report.diagnostic=await diagnostic().catch(e=>({error:e.message}));report.state=await snap().catch(()=>null);await release().catch(()=>{});await b.screenshot(out+'/failure.png').catch(()=>{});process.exitCode=1;}
report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');if(report.errors.length){report.passed=false;process.exitCode=1;}
const requests=new Map();
for(const event of b.events){const p=event.params;if(event.method==='Network.requestWillBeSent')requests.set(p.requestId,{url:p.request.url,started:p.timestamp});
 if(event.method==='Network.responseReceived'){const r=requests.get(p.requestId);if(r)Object.assign(r,{status:p.response.status,mime:p.response.mimeType,cache:!!(p.response.fromDiskCache||p.response.fromServiceWorker),responseAt:p.timestamp});}
 if(event.method==='Network.loadingFinished'){const r=requests.get(p.requestId);if(r)Object.assign(r,{bytes:p.encodedDataLength,downloadMs:(p.timestamp-r.started)*1000,finished:true});}
 if(event.method==='Network.loadingFailed'){const r=requests.get(p.requestId);if(r)Object.assign(r,{failed:p.errorText});}}
report.requests=[...requests.values()];
await writeEvidence(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,error:report.error,errors:report.errors.length,paths:report.paths.length}));await b.close();
