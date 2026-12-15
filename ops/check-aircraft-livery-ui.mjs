// Real menus, controls and an actual failed flight produce the replay. No pose,
// engine, clock or result setters are used. Run against a completed static build
// (a simultaneous Vite authoring rebuild would reset its menu through HMR).
import {evidenceDirectory, retainEvidence, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';
import {captureRenderedFrame} from './lib/capture-rendered-frame.mjs';
const url=process.argv[2]||'http://127.0.0.1:18101/',output=await evidenceDirectory('check-aircraft-livery-ui', 'liveries/game', {output:process.env.PILOT_QA_OUTPUT});
await mkdir(output,{recursive:true});
const b=await connect('about:blank',1000,600),report={url,target:b.target.id};
const snapshot=()=>b.evaluate('window.__flightSim.snapshot()');
const click=async selector=>{await b.evaluate('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest"})');await b.click(selector);};
// Same software-GPU endurance approach as check-us1549-ui: rendering alone is
// suppressed between captures. Flight integration, scenery contacts, clocks,
// input events and appearance resources continue normally.
const raster=async on=>b.evaluate(`(()=>{if(!window.__liveryRaster){const state=window.__liveryRaster={on:true,originals:{}},p=WebGL2RenderingContext.prototype;for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){state.originals[k]=p[k];p[k]=function(...args){if(state.on)return state.originals[k].apply(this,args);};}}window.__liveryRaster.on=${!!on};})()`);
const finalScreenshot=path=>captureRenderedFrame(b,path);
const check=async stage=>{
 const value=await b.evaluate('({flight:window.__flightSim.snapshot().aircraft,visual:window.__flightSim.aircraftStats(),presentation:window.__flightSim.airportPresentation()?.visual?.aircraft,replay:window.__flightSim.replay()})');
 assert.equal(value.flight.definitionVersion,1);assert.equal(value.visual.appearance.definitionVersion,value.flight.definitionVersion);
 assert.equal(value.flight.livery,'us-airways-n106us-2009');assert.equal(value.visual.appearance.livery,value.flight.livery);assert.equal(value.visual.appearance.variant,'wingtip-fence');assert.equal(value.visual.texture.width,2048);assert(value.visual.texture.compressed);if(value.presentation)assert.deepEqual(value.presentation,value.flight);report[stage]=value;
};
// --covers checks only the two menu entries, with continuous rendering.
const historyOnly=process.argv.includes('--history-cover');
const ordinary=process.argv.find(arg=>arg.startsWith('--ordinary='))?.split('=')[1];
const covers=ordinary||historyOnly||process.argv.includes('--covers');
async function ordinaryCover(model='a320'){
 const started=Date.now();
 await b.waitFor('!!window.__flightSim&&!!document.querySelector("[data-stage-id=airline]")',90000);
 await click('[data-stage-id=airline]');
 await b.waitFor('!!document.querySelector(".enter-flight[data-route-id]")');
 if(ordinary){
  const index=await b.evaluate(`(()=>{const e=document.querySelector('[data-airline-aircraft]');e.focus();return [...e.options].findIndex(o=>o.value===${JSON.stringify(model)})})()`);
  assert(index>=0,model);
  for(const key of ['Home',...Array(index).fill('ArrowDown'),'Enter']){
   await b.key(key,key);await b.key(key,key,'keyUp');
  }
  await b.waitFor(`!!document.querySelector('.enter-flight[data-selected-model="${model}"]:enabled')`);
 }
 report.route=await b.evaluate('document.querySelector(".enter-flight").dataset.routeId');
 await click('.enter-flight[data-route-id]');
 await b.waitFor('!!document.querySelector(".briefing-card .primary-button:enabled")',120000);
 await click('[data-view-mode=exterior]');
 await b.waitFor('!!document.querySelector(".external-camera-input")');
 const flight=(await snapshot()).aircraft,visual=await b.evaluate('window.__flightSim.aircraftStats()');
 assert.equal(flight.model,model);assert.equal(flight.livery,model==='a320'?'yunji':'yunji-'+model);assert.equal(flight.liveryVersion,2);
 assert.deepEqual(visual.appearance,flight);if(model==='a320')assert.equal(flight.variant,'sharklet');assert(visual.texture.compressed);
 report.ordinary={flight,visual,readyMs:Date.now()-started};
 console.log(model,report.route,report.ordinary.readyMs,'ms to briefing');
 // The briefing obscures the aircraft. Start normally and leave the camera
 // outside for one rendered frame after any airport introduction.
 await click('.briefing-card .primary-button');
 await b.waitFor('window.__flightSim.snapshot().playing');
 if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');
 await b.waitFor('!document.querySelector(".briefing-card")&&!window.__flightSim.airportPresentation()?.active',60000);
 await click('[data-view-mode=exterior]');
 await b.waitFor('!!document.querySelector(".external-camera-input")');
 await b.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 if(ordinary){
  report.sides=[];
  for(const [side,dx,dy] of [['left',224,-34],['right',-448,0]]){
   const x=dx>0?420:725,y=275;
   for(const [type,fraction] of [['mousePressed',0],['mouseMoved',1],['mouseReleased',1]]){
    await b.send('Input.dispatchMouseEvent',{type,x:x+dx*fraction,y:y+dy*fraction,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
   }
   const sign=dx>0?-1:1;
   await b.waitFor(`Math.abs(window.__flightSim.viewStats().selection.azimuth - ${sign}*Math.PI/2)<.02`);
   // Read the foreground WebGL canvas in the same frame as the game draw.
   // Page.captureScreenshot can stall the compositor during continuous flight.
   const frame=await b.evaluate(`new Promise(resolve=>{
    let count=0;
    function capture(){
     if(++count<6)return requestAnimationFrame(capture);
     resolve(document.querySelector('.airport-world[aria-hidden="false"] canvas').toDataURL());
    }
    requestAnimationFrame(capture);
   })`);
   assert(frame.length>5000,'missing exterior pixels');
   report.sides.push(await b.evaluate('window.__flightSim.viewStats().selection'));
   await writeEvidence(output+'/'+model+'-'+side+'.png',Buffer.from(frame.split(',')[1],'base64'));
  }
  return;
 }
 await b.screenshot(output+'/ordinary.png');
 await b.send('Page.reload');await b.waitFor('!!document.querySelector(".level-select")',90000);
}
try{
 await b.send('Emulation.setDeviceMetricsOverride',{width:1000,height:600,deviceScaleFactor:.5,mobile:false});await b.send('Page.navigate',{url});
 if(covers&&!historyOnly)await ordinaryCover(ordinary);
 if(!ordinary){
 await b.waitFor('!!window.__flightSim&&!!document.querySelector("[data-stage-id=history]")',90000);
 await click('[data-stage-id=history]');await b.waitFor('document.querySelector("[data-stage-id=history]").getAttribute("aria-selected")==="true"',60000);
 await click('[data-level-id=history-us1549]');await click('.enter-level');await b.waitFor('!!window.__flightSim.snapshot().historical',60000);
 await b.waitFor('!!document.querySelector(".briefing-card .primary-button")&&!document.querySelector(".briefing-card .primary-button").disabled',300000);
 await click('[data-view-mode=exterior]');await check('cover');await b.screenshot(output+'/cover.png');
 if(!covers){
 await raster(false);report.rasterSuppressedBetweenCaptures=true;
 await click('.briefing-card .primary-button');await b.waitFor('!!document.querySelector(".skip-intro")',60000);await click('.skip-intro');
 await b.waitFor('!window.__flightSim.airportPresentation()?.active&&window.__flightSim.snapshot().time>=2',60000);await check('live');
 await click('[data-history-early]');await b.waitFor('window.__flightSim.snapshot().historical.controlSource==="player"');
 await b.key('ArrowUp','ArrowUp');await b.waitFor('!!window.__flightSim.snapshot().result',120000);await b.key('ArrowUp','ArrowUp','keyUp');report.result=(await snapshot()).result;
 await b.waitFor('!!document.querySelector(".failure-skip")',60000);await click('.failure-skip');
 await b.waitFor('window.__flightSim.replay()?.count>0&&!window.__flightSim.replay().loading',180000);await check('replay');await raster(true);await b.screenshot(output+'/replay.png');
 await b.waitFor('!!document.querySelector(".history-final-practice")',60000);await click('.history-final-practice');
 await b.waitFor('window.__flightSim.snapshot().historical?.finalPractice',60000);await check('finalPractice');await finalScreenshot(output+'/final-practice.png');
 }
 }
 report.passed=true;
}catch(error){report.error=error.stack;report.state=await snapshot().catch(()=>null);await b.key('ArrowUp','ArrowUp','keyUp').catch(()=>{});if(!covers)await raster(true).catch(()=>{});if(!ordinary)await b.screenshot(output+'/failure.png').catch(()=>{});process.exitCode=1;}
report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error');
if(report.errors.length){report.passed=false;process.exitCode=1;}
await writeEvidence(output+'/browser.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,error:report.error,errors:report.errors.length,target:b.target.id}));await retainEvidence({type:'browser-target', id:b.target.id});b.disconnect();
