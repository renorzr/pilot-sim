import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {connect} from './cdp.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';

const url=process.argv[2]||'http://127.0.0.1:18947/';
const output=await evidenceDirectory('cx780-input','cx780');
const b=await connect(url,1080,660);
// Keep the real WebGL path on software-only hosts at a landscape framebuffer size.
await b.send('Emulation.setDeviceMetricsOverride',{width:1080,height:660,deviceScaleFactor:.65,mobile:false});
const replayOnly=process.argv.includes('--replay-only');
const started=performance.now(),report={url,replayOnly,checkpoints:[]};
const snap='window.__flightSim.snapshot()';
const read=()=>b.evaluate(snap);
const tap=async(code,key=code.slice(-1).toLowerCase())=>{
 await b.key(code,key);await b.key(code,key,'keyUp');
};
async function click(selector){
 await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
 await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
 await b.click(selector);
}
async function mark(label){
 const s=await read(),value={label,wallSeconds:(performance.now()-started)/1000,time:s.time,
  position:[s.x,s.y,s.z],stage:s.cx780?.stage,result:s.result,groundSpeed:s.airData.groundSpeed,
  remaining:s.cx780?.remainingM,engines:s.engines.map(e=>[e.n1,e.thrustN,e.reversePosition,e.master])};
 report.checkpoints.push(value);console.log(JSON.stringify(value));
 await writeEvidence(`${output}/flight.json`,JSON.stringify(report,null,2));
}
const wait=(condition,ms=95000)=>b.waitFor(`(()=>{const s=${snap};return ${condition};})()`,ms);
const choose=async()=>{
 if(!await b.evaluate('!!document.querySelector(".level-select")'))await click('.level-menu-button');
 await click('[data-stage-id="history"]');
 await click('[data-level-id="history-cx780"]');
 await b.waitFor('!document.querySelector(".enter-level")?.disabled');
 await click('.enter-level');
 for(let i=0;i<12;i++){
  try{
   await b.waitFor('!!document.querySelector(".briefing-card .primary-button:not(:disabled)")',6000);
   break;
  }catch(error){
   const status=await b.evaluate(`({ui:document.querySelector('.briefing-card')?.innerText.slice(0,240),
    resources:performance.getEntriesByType('resource').filter(e=>e.name.includes('hongkong')||e.name.includes('a330-342')).map(e=>[e.name,e.responseStatus,e.encodedBodySize,Math.round(e.duration)]),
    scenery:window.__flightSim.stats()})`);
   console.log(JSON.stringify({phase:'briefing-loading',attempt:i,...status,scenery:{calls:status.scenery?.calls,city:status.scenery?.city}}));
   if(i===11||status.ui?.includes('失败'))throw error;
  }
 }
 const s=await read();
 assert.equal(s.airportLayout.layoutId,'vhhh/2010-v2');
 assert.equal(s.aircraft.livery,'cathay-bhll-2010');
};
async function start(){
 await click('.briefing-card .primary-button');
 await wait('s.playing&&s.time>0',25000);
}
async function listen(language){
 const audio=await b.evaluate(`new Promise((resolve,reject)=>{
  const began=performance.now();
  let decoded=null;
  function sample(){
   const a=window.__flightSim.audioStats();
   if(a.language==='${language}'&&a.radioClip?.startsWith('cx780-')&&a.radioReadyState>=2&&a.played>0){
    decoded=a;
    if(a.radioTime>.1&&a.radioSignalRms>0){resolve(a);return;}
   }
   if(performance.now()-began>13000){
    if(decoded)resolve(decoded);
    else resolve(null);
    return;
   }
   requestAnimationFrame(sample);
  }
  sample();
 })`);
 if(!audio){report[language+'Audio']={available:false};return;}
 assert.match(audio.radioSrc,new RegExp('/cx780/speech/'+language+'/'));
 report[language+'Audio']={clip:audio.radioClip,time:audio.radioTime,rms:audio.radioSignalRms,
  played:audio.played,duration:audio.radioDuration,readyState:audio.radioReadyState,contextState:audio.contextState};
}

async function checkReplay(){
 const ready='(()=>{const r=window.__flightSim.replay();return r?.count>0&&!r.planning&&!r.loading&&Number.isFinite(r.recordedTime);})()';
 await b.waitFor(ready,90000);
 await tap('KeyP');
 const before=await b.evaluate('window.__flightSim.replay()');
 assert.ok(before.count>0&&!before.planning);
 await tap('ArrowRight','ArrowRight');
 await b.waitFor(ready,30000);
 const after=await b.evaluate('window.__flightSim.replay()');
 assert.ok(after.count>0&&Number.isFinite(after.recordedTime));
 if(before.count>1)assert.notEqual(after.index,before.index);
 const recording=await b.evaluate('window.__flightSim.recording()');
 assert.ok(recording.frames>100&&recording.sealed);
 report.replay={before,after,recording};
}

try{
 await b.send('Network.enable');
 await b.send('Network.setBlockedURLs',{urls:['https://*']});
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',65000);
 await choose();
 await mark('briefing');
 await start();
 if(replayOnly){
  await tap('KeyA');
  await b.key('ArrowUp','ArrowUp');
  await wait('!!s.result',45000);
  await b.key('ArrowUp','ArrowUp','keyUp');
  assert.equal((await read()).result.success,false);
  await mark('replay-source-failure');
  await tap('Space',' ');
  await checkReplay();
 }else{
  await tap('KeyG');
  await tap('KeyB');
  await tap('KeyU');
  await listen('zh');
  await wait('s.z<1450||!!s.result',150000);
  await tap('KeyZ');
  await wait('s.z<1050||!!s.result');
  await tap('KeyF');
  // Keep the native pointer captured, and feed the pilot's small steering
  // corrections through the stick's normal DOM PointerEvent handler.
  const pad=await b.evaluate(`(()=>{
   const el=document.querySelector('.cockpit-stick-panel .stick-pad'),r=el.getBoundingClientRect();
   el.addEventListener('pointerdown',event=>{el.dataset.qaPointer=event.pointerId;},{once:true});
   return{x:r.x+r.width*.5,y:r.y+r.height*.5};
  })()`);
  await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...pad,button:'left',buttons:1,clickCount:1});
  const rollout=await b.evaluate(`new Promise(resolve=>{
   const start=performance.now(),steering=[];
   const el=document.querySelector('.cockpit-stick-panel .stick-pad'),pointer=Number(el.dataset.qaPointer);
   if(!el.hasPointerCapture(pointer)){resolve({capture:false});return;}
   let landed=false,measuredReverse=null;
   const key=(type,code,value)=>window.dispatchEvent(new KeyboardEvent(type,{code,key:value,bubbles:true,cancelable:true}));
   function step(){
    const s=${snap};
    if(s.result||s.cx780.stage==='stopped'||performance.now()-start>120000){
     resolve({capture:true,reverse:measuredReverse,stage:s.cx780.stage,result:s.result,steering});return;
    }
    if(s.landed){
     if(!landed){
      landed=true;key('keydown','Space',' ');key('keydown','KeyV','v');key('keyup','KeyV','v');
     }
     if(s.engines[0].reversePosition>.95)measuredReverse??=s.engines.map(e=>[e.thrustN,e.reversePosition,e.reverseFault]);
     const steer=s.airData.groundSpeed<1?0:Math.max(-.55,Math.min(.55,-s.x*.027-s.yaw*2.8-s.velocity.x*.13));
     const rect=el.getBoundingClientRect();
     el.dispatchEvent(new PointerEvent('pointermove',{pointerId:pointer,pointerType:'mouse',buttons:1,bubbles:true,
      clientX:rect.x+rect.width*(1+steer)*.5,clientY:rect.y+rect.height*.5}));
     if(steering.length<60)steering.push([s.time,s.x,s.velocity.x,s.yaw,s.stickRoll,steer]);
    }
    requestAnimationFrame(step);
   }
   step();
  })`);
  await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',...pad,button:'left',clickCount:1});
  report.rolloutSteering=rollout.steering;
  assert.ok(rollout.capture,'The actual stick must receive and capture the pointer');
  assert.equal(rollout.result,null,rollout.result?.title);
  assert.equal(rollout.stage,'stopped');
  assert.ok(rollout.reverse?.[0][0]<0);
  assert.equal(rollout.reverse[1][1],0);
  assert.equal(rollout.reverse[1][2],true);
  report.touchdown=(await read()).touchdown;
  await mark('stopped');
  await tap('KeyY');
  await b.key('Space',' ','keyUp');
  await tap('KeyJ');
  await tap('KeyN');
  await wait("s.cx780.stage==='evac-ready'||!!s.result");
  await click('.cx780-panel button:nth-last-of-type(2)');
  await wait('s.cx780.evacuation>0||!!s.result');
  await mark('evacuation');
  await wait('!!s.result',260000);
  assert.equal((await read()).result.title,'撤离完成');
  await mark('success');
  await b.waitFor('!!document.querySelector("#result-title")');
  const progress=await b.evaluate('JSON.parse(localStorage.getItem("pilot-sim.history.us1549.v1"))');
  assert.ok(progress.records['history-cx780:challenge:1'].bestScore>0);
  await checkReplay();
  await tap('KeyK');
  await wait('s.mission.practice&&!s.result');
  const retry=await read();
  assert.equal(retry.cx780.stage,'evac-ready');
  assert.ok(retry.cx780.brakeTemp>300);
  assert.ok(retry.engines.every(e=>!e.master));
  await mark('practice-retry');

  await choose();
  await click('.language-switch');
  await start();
  await tap('KeyU');
  await listen('en');
  await wait('s.z<1450||!!s.result',150000);
  await tap('KeyZ');
  await wait('s.z<1050||!!s.result');
  await tap('KeyF');
  await wait('!!s.result',120000);
  assert.equal((await read()).cx780.failure,'gear');
  await mark('failure-without-gear');
  assert.deepEqual(await b.evaluate('JSON.parse(localStorage.getItem("pilot-sim.history.us1549.v1"))'),progress);
 }
 report.runtimeErrors=b.events.filter(e=>e.method==='Runtime.exceptionThrown').map(e=>e.params.exceptionDetails.text);
 assert.deepEqual(report.runtimeErrors,[]);
}catch(error){
 report.error=error.message;
 report.failedRequests=b.events.filter(e=>e.method==='Network.loadingFailed'||e.method==='Network.responseReceived'&&e.params.response.status>=400).slice(-30);
 report.console=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error').slice(-15);
 await mark('failure-diagnostic').catch(()=>{});
 await b.screenshot(`${output}/diagnostic.png`).catch(()=>{});
 throw error;
}finally{
 await writeEvidence(`${output}/flight.json`,JSON.stringify(report,null,2));
 await b.close();
}
