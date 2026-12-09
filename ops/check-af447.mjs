// Browser acceptance: read-only telemetry for feedback, real input events only.
// Run against a stable local static build, with full WebGL rendering and audio.
import assert from 'node:assert/strict';import {mkdir,writeFile} from 'node:fs/promises';
import {connect} from './cdp.mjs';import {recoveryPilot} from '../game/tests/helpers/af447-pilot.mjs';
const url=process.argv[2]||'http://127.0.0.1:18109/',out=process.env.PILOT_QA_OUTPUT||'qa/af447/browser';await mkdir(out,{recursive:true});
const b=await connect('about:blank',1280,720),report={url,paths:[],loads:[],errors:[],audio:[]},held=new Set();let touchActive=false;
await b.send('Network.enable');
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
 await b.screenshot(out+'/'+mode+'-briefing.png');await click('.briefing-card .primary-button');
 await b.waitFor('window.__flightSim.snapshot().playing');assert.equal((await snap()).af447.mode,mode);
}
async function fly(mode,inputKind){
 console.log('Flying '+mode+' with '+inputKind);const started=Date.now(),trace=[];let first=true,lastSample=-5;let bounds;
 const el=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()');
 while(Date.now()-started<220000){
  const s=await snap();if(s.result){await release();assert(s.result.physicalSuccess,JSON.stringify(s.result));report.paths.push({mode,inputKind,elapsedMs:Date.now()-started,trace,result:s.result});return;}
  if(s.time-lastSample>=5){lastSample=s.time;trace.push({time:s.time,alpha:s.airData.alpha,ias:s.speed*1.94384,measured:s.airDataSensors.sources.map(x=>x.ias*1.94384),y:s.y,thrust:s.totalThrustN,stable:s.af447.stableSeconds});report.audio.push({mode,inputKind,time:s.time,stats:await b.evaluate('window.__flightSim.audioStats()')});}
  const u=recoveryPilot(s,inputKind==='touch'?'attitude':'alpha');
  if(inputKind==='keyboard'){
   // Closed-loop pulse input, with no artificial acceleration of simulation time.
   const target=u.stick.pitch,roll=u.stick.roll;
   await hold('ArrowUp','ArrowUp',target<-.045);await hold('ArrowDown','ArrowDown',target>.045);
   await hold('ArrowLeft','ArrowLeft',roll<-.035);await hold('ArrowRight','ArrowRight',roll>.035);
   await hold('ShiftLeft','Shift',Math.abs(target)<.3&&Math.abs(roll)<.3);
  }else{
   const x=el.x+el.w*(u.stick.roll+1)/2,y=el.y+el.h*(u.stick.pitch+1)/2;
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
 await choose('guided');assert(await b.evaluate('!!document.querySelector(".af447-teaching")'));await tap('KeyX','x');assert.equal((await snap()).timeScale,1);await hold('ArrowUp','ArrowUp',true);await sleep(180);await hold('ArrowUp','ArrowUp',false);await fly('guided','pointer');await b.screenshot(out+'/guided-complete.png');
 await click('.back-to-levels');await choose('challenge');assert(!await b.evaluate('!!document.querySelector(".af447-teaching")'));assert((await snap()).airData.stalled);
 // Pointer and touch share the exact same stick normalization as the keyboard.
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true});await fly('challenge','touch');await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});await b.screenshot(out+'/challenge-complete.png');
 await click('.back-to-levels');await choose('guided');await fly('guided','keyboard');
 await click('.back-to-levels');await choose('challenge');
 await tap('KeyR','r');await b.waitFor('!window.__flightSim.snapshot().result&&window.__flightSim.snapshot().af447.mode==="challenge"');assert((await snap()).airData.stalled);assert((await snap()).airDataSensors.age<44);
 // Deliberate dive uses actual stick input until real swept ocean contact.
 await hold('ArrowUp','ArrowUp',true);await hold('KeyW','w',true);await b.waitFor('!!window.__flightSim.snapshot().result',180000);await release();const failed=await snap();assert.equal(failed.result.reason,'water');assert.equal(failed.impact.type,'water');report.failure=failed.result;
 await tap('KeyR','r');await b.waitFor('!window.__flightSim.snapshot().result');await tap('KeyP','p');await click('[data-view-mode="exterior"]');await b.screenshot(out+'/a330-exterior.png');
 await b.send('Page.reload',{ignoreCache:true});await b.waitFor('!!window.__flightSim&&!!document.querySelector(".level-select")',120000);report.progress=await b.evaluate('JSON.parse(localStorage.getItem("pilot-sim.history.us1549.v1"))');for(const mode of ['guided','challenge'])assert(report.progress.records['history-af447:'+mode+':1']);
 await click('[data-stage-id="history"]');await click('[data-level-id="history-af447"]');await click('.language-switch');await b.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:false});await b.screenshot(out+'/english-landscape.png');
 await click('.enter-level');await b.waitFor('!!document.querySelector("[data-af447-mode]")');await click('[data-af447-mode="guided"]');await b.waitFor('!document.querySelector(".briefing-card .primary-button").disabled');await b.screenshot(out+'/english-briefing.png');await click('.briefing-card .primary-button');
 await b.waitFor('(()=>{const a=window.__flightSim.audioStats();return a.language==="en"&&a.radioTime>.3&&!a.radioPaused&&a.radioSignalRms>.00001})()',20000);report.englishAudio=await b.evaluate('window.__flightSim.audioStats()');await b.screenshot(out+'/english-flight.png');await tap('KeyP','p');
 const played=report.audio.filter(a=>a.stats?.radioTime>.3&&!a.stats.radioPaused&&a.stats.radioSourceUrl?.includes('/history/af447/'));assert(played.length,'Original AF447 audio must actually play');assert(played.some(a=>a.stats.radioSignalRms>.00001),'Rendered audio must have a nonzero signal');
 report.passed=true;
}catch(error){report.error=error.stack;report.diagnostic=await diagnostic().catch(e=>({error:e.message}));report.state=await snap().catch(()=>null);await release().catch(()=>{});await b.screenshot(out+'/failure.png').catch(()=>{});process.exitCode=1;}
report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');if(report.errors.length){report.passed=false;process.exitCode=1;}
const requests=new Map();
for(const event of b.events){const p=event.params;if(event.method==='Network.requestWillBeSent')requests.set(p.requestId,{url:p.request.url,started:p.timestamp});
 if(event.method==='Network.responseReceived'){const r=requests.get(p.requestId);if(r)Object.assign(r,{status:p.response.status,mime:p.response.mimeType,cache:!!(p.response.fromDiskCache||p.response.fromServiceWorker),responseAt:p.timestamp});}
 if(event.method==='Network.loadingFinished'){const r=requests.get(p.requestId);if(r)Object.assign(r,{bytes:p.encodedDataLength,downloadMs:(p.timestamp-r.started)*1000,finished:true});}
 if(event.method==='Network.loadingFailed'){const r=requests.get(p.requestId);if(r)Object.assign(r,{failed:p.errorText});}}
report.requests=[...requests.values()];
await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,error:report.error,errors:report.errors.length,paths:report.paths.length}));await b.close();
