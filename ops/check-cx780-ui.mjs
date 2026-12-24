import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {cx780PilotInput} from '../game/tests/helpers/cx780-pilot.mjs';
import {checkEnglishUI} from './check-english-ui.mjs';
import {connect} from './cdp.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';

// --brakes=controlled|hot|fire selects the fixed-step browser scene.
const brakes=process.argv.find(a=>a.startsWith('--brakes='))?.split('=')[1];
if(brakes){
 const {checkBrakes}=await import('./check-cx780-brakes.mjs');
 await checkBrakes(brakes);
}else await checkFlight();

async function checkFlight(){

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
  remaining:s.cx780?.remainingM,touchdown:s.touchdown,attitude:[s.yaw,s.roll,s.airData.groundTrack],engines:s.engines.map(e=>[e.n1,e.thrustN,e.reversePosition,e.master])};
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
async function listenStop(language){
 const prefix='/cx780/speech/'+language+'/stop-hot-';
 await b.waitFor(`(()=>{const a=window.__flightSim.audioStats().rescue;
  return a.src.includes('${prefix}')&&a.playing&&a.elapsed>.2&&a.rms>.001;
 })()`,20000);
 report[language+'Audio']=await b.evaluate(`({audio:window.__flightSim.audioStats().rescue,
  caption:document.querySelector('.cx780-stop-caption')?.innerText})`);
 assert.ok(report[language+'Audio'].caption);
 assert.equal(/\p{Script=Han}/u.test(report[language+'Audio'].caption),language==='zh');
}

async function flyManual(){
 await tap('KeyU');
 await tap('KeyB');
 const stickBounds=`(()=>{
  const el=document.querySelector('.cockpit-stick-panel .stick-pad'),r=el.getBoundingClientRect();
  return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width/2,h:r.height/2};
 })()`;
 const pad=await b.evaluate(stickBounds);
 const center={x:pad.x,y:pad.y};
 for(let attempt=0;attempt<3;attempt++){
  Object.assign(pad,await b.evaluate(stickBounds));Object.assign(center,{x:pad.x,y:pad.y});
  await b.send('Input.dispatchMouseEvent',{type:'mousePressed',x:pad.x+pad.w*.15,y:pad.y,button:'left',buttons:1,clickCount:1});
  try{await wait('s.stickRoll>.07',2000);break;}
  catch(error){
   await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',...center,button:'left',clickCount:1});
   if(attempt===2)throw error;
  }
 }
 let lastRudder=0,gear=false,rightStep=0,idle=false,flaps=false,rolling=false,reverse=null,crab=null,approach=null,bank=0,decrabAt=null;
 const readPilot=()=>b.evaluate(`(()=>{
  const {aircraft,time,x,y,z,airborne,landed,pitch,roll,rollRate,yaw,pitchRate,velocity,
    airData,gearPosition,engines,autoPilot,locCaptured,cx780,result,controls,stickPitch,stickRoll,touchdown}=${snap};
  return {aircraft,time,x,y,z,airborne,landed,pitch,roll,rollRate,yaw,pitchRate,velocity,airData,gearPosition,
    engines,autoPilot,locCaptured,cx780:{stage:cx780.stage,brakeTemp:cx780.brakeTemp},
    result,controls,stickPitch,stickRoll,touchdown};
 })()`);
 let issued=null;
 const samples=[],deadline=performance.now()+260000;
 report.manualSamples=samples;
 try{
  while(performance.now()<deadline){
   const s=await readPilot();
   if(s.result)return {samples,reverse,crab,approach,bank,decrabAt};
   if(s.controls.rudder<-.1&&!s.touchdown)decrabAt??=s.time;
   assert.equal(s.autoPilot,false);
   assert.equal(s.locCaptured,false);
   if(!gear&&s.z<10400){await tap('KeyG');gear=true;}
   if(rightStep===0&&s.time>12){await tap('KeyN');rightStep++;}
   if(rightStep===1&&s.time>17){
    assert.equal(s.engines[1].master,false);
    assert.equal(s.engines[1].fuelFlow,0);
    await mark('right-master-off');
    await tap('KeyN');rightStep++;
   }
   if(rightStep===2&&s.time>23){
    assert.equal(s.engines[1].master,true);
    assert.equal(s.engines[1].meterPosition,.043);
    assert.ok(s.engines[1].n1<20);
    await mark('right-master-on');
    rightStep++;
   }
   if(!idle&&s.z<1850){await tap('KeyZ');idle=true;}
   if(!flaps&&s.z<1400){await tap('KeyF');flaps=true;}
   if(s.cx780.stage==='approach')approach??={time:s.time,x:s.x,z:s.z,track:s.airData.groundTrack};
   bank=Math.max(bank,Math.abs(s.roll));
   if(s.z<600&&s.z>300)crab={time:s.time,yaw:s.yaw,track:s.airData.groundTrack};
   if(s.landed&&!rolling){
    await b.key('Space',' ');await tap('KeyV');rolling=true;
    await mark('touchdown');
   }
   if(s.engines[0].reversePosition>.95)reverse??=s.engines.map(e=>[e.thrustN,e.reversePosition,e.reverseFault]);
   const {stick,rudder}=cx780PilotInput(s);
   if(rudder!==lastRudder){
    await b.key('KeyQ','q',rudder?'keyDown':'keyUp');lastRudder=rudder;
   }
   const point={x:pad.x+pad.w*stick.roll,y:pad.y+pad.h*stick.pitch};
   const neutral=Math.hypot(s.stickPitch,s.stickRoll)<.02;
   if(issued&&s.time-issued.time>.22&&neutral&&Math.hypot(issued.pitch,issued.roll)>.08){
    await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',...center,button:'left',clickCount:1});
    await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',buttons:1,clickCount:1});
   }else await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',...point,buttons:1});
   issued={...stick,time:s.time};
   if(!samples.length||s.time-samples.at(-1).time>=1)samples.push({time:s.time,x:s.x,y:s.y,z:s.z,
    yaw:s.yaw,roll:s.roll,track:s.airData.groundTrack,pitch:s.pitch,stick:[s.stickPitch,s.stickRoll],command:[stick.pitch,stick.roll],rudder:s.controls.rudder,brakeTemp:s.cx780.brakeTemp});

   await new Promise(r=>setTimeout(r,30));
  }
  report.pilotSamples=samples;
  throw new Error('Manual flight did not reach a result');
 }finally{
  await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',...center,button:'left',clickCount:1});
  await b.key('Space',' ','keyUp');
  if(lastRudder)await b.key('KeyQ','q','keyUp');
 }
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
 if(await b.evaluate('document.documentElement.lang==="en"'))await click('.language-switch');
 await choose();
 await mark('briefing');
 await start();
 if(replayOnly){
  const language=async en=>{
   if(await b.evaluate('document.documentElement.lang==="en"')!==en)await click('.language-switch');
   await b.waitFor('document.documentElement.lang==='+JSON.stringify(en?'en':'zh-CN'));
   if(en)await checkEnglishUI(b,'CX780');
  };
  await language(true);
  await language(false);
  await b.key('ArrowUp','ArrowUp');
  await wait('!!s.result',45000);
  await b.key('ArrowUp','ArrowUp','keyUp');
  assert.equal((await read()).result.success,false);
  await mark('replay-source-failure');
  await tap('Space',' ');
  await checkReplay();
  await b.waitFor('!!document.querySelector(".level-result .primary-button")');
  const button='.level-result .primary-button';
  for(const en of [true,false,true]){
   await language(en);
   assert.equal(await b.evaluate('document.querySelector(".level-result .primary-button").textContent'),en?'Restart Mission':'重飞本关');
  }
  await click(button);
  await wait('s.playing&&!s.result&&!s.mission.practice&&s.levelId==="history-cx780"');
  await mark('restart-mission');
 }else{
  await wait('s.time>=12',40000);
  const neutral=await read();
  assert.equal(neutral.autoPilot,false);
  assert.equal(neutral.apprArmed,false);
  assert.equal(neutral.locCaptured,false);
  assert.equal(neutral.gsCaptured,false);
  assert.ok(neutral.x<-800&&Math.abs(neutral.airData.groundTrack)>.15);
  await mark('neutral');
  await b.restartMission();
  await wait('s.playing&&s.time<2',12000);
  const pilot=await flyManual();
  report.pilot=pilot;
  await mark('stop-result');
  const stopped=await read();
  assert.equal(stopped.result?.levelCleared,true,stopped.result?.title);
  assert.ok(stopped.cx780.stoppedSeconds>=2-1e-6&&stopped.cx780.stoppedSeconds<2.02);
  assert.ok(stopped.result.remainingM>0);
  assert.ok(pilot.bank>.08&&pilot.approach&&pilot.crab?.yaw>.035);
  assert.ok(Math.abs(pilot.crab.track)<.025&&Math.abs(stopped.touchdown.headingError)<pilot.crab.yaw*.8);
  assert.ok(Math.abs(stopped.touchdown.lateralSpeed)<3);
  assert.ok(pilot.samples.some(s=>Math.abs(s.stick[1])>.07),'Native pointer must apply nonzero lateral stick input');
  assert.ok(pilot.decrabAt!==null&&pilot.decrabAt<stopped.touchdown.time);
  assert.ok(pilot.reverse?.[0][0]<0);
  assert.equal(pilot.reverse[1][1],0);
  assert.equal(pilot.reverse[1][2],true);
  await b.waitFor('!!document.querySelector("#result-title")');
  const progress=await b.evaluate('JSON.parse(localStorage.getItem("pilot-sim.history.us1549.v1"))');
  assert.ok(progress.records['history-cx780:challenge:2'].bestScore>0);
  await listenStop('zh');
  await click('.language-switch');
  await listenStop('en');
  assert.equal((await read()).time,stopped.time);
  assert.equal(await b.evaluate('document.querySelector("#result-title").textContent.includes("Brakes overheated")'),true);
  await checkReplay();
  await b.waitFor('!window.__flightSim.audioStats().rescue.id',25000);
  const finished=await b.evaluate('window.__flightSim.audioStats().rescue.playRequests');
  await tap('KeyP');await tap('ArrowRight','ArrowRight');
  await new Promise(r=>setTimeout(r,700));
  assert.equal(await b.evaluate('window.__flightSim.audioStats().rescue.playRequests'),finished);
  await tap('KeyK');
  await wait('s.mission.practice&&!s.result');
  assert.equal((await read()).cx780.stage,'approach');
  assert.equal(await b.evaluate('window.__flightSim.audioStats().rescue.id'),null);
  await mark('practice-retry');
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
}
