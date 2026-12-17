import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';

import {connect}from './cdp.mjs';
const evidence = await evidenceDirectory('check-exterior', 'check-exterior');
const b=await connect(process.argv[2]||'http://127.0.0.1:18083/',1280,800),samples={};
const snap=()=>b.evaluate('window.__flightSim.snapshot()'),tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');},sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pose=s=>Object.fromEntries(['x','y','z','pitch','roll','yaw','speed','verticalSpeed','gearPosition','flapPosition','autoPilot','apprArmed','engines','systems'].map(k=>[k,s[k]]));
async function clean(){assert.deepEqual(await b.evaluate('document.body.innerText.split("\\n").filter(s=>/\\p{Script=Han}/u.test(s))'),[]);assert.deepEqual(await b.evaluate('window.__flightSim.missingTranslations()'),[]);}
async function checkInstruments(mode, expanded){
 const cockpit=mode==='cockpit';
 await b.waitFor(`document.querySelector('.stage').dataset.activeView==='${mode}'&&window.__flightSim.viewStats().mode==='${mode}'`);
 const state=await b.evaluate(`(async()=>{
  const visible=async selector=>{
   const el=document.querySelector(selector);
   if(!el?.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false;
   return new Promise(resolve=>{
    const observer=new IntersectionObserver(([entry])=>{
     observer.disconnect();
     resolve(entry.intersectionRatio>0);
    });
    observer.observe(el);
   });
  };
  const root='${cockpit?'.cockpit-rig':'.external-instruments'}';
  return {
   pressed:document.querySelector('.external-instruments-toggle')?.getAttribute('aria-pressed')??null,
   expanded:document.querySelector('.stage').classList.contains('instruments-expanded'),
   panel:!!document.querySelector('.external-instruments'),
   pfd:await visible(root+' .pfd'),
   fcu:await visible(root+' .fcu-panel'),
   metrics:await visible('.external-flight-data [data-external-metric="IAS"]')
  };
 })()`);
 assert.deepEqual(state,{
  pressed:cockpit?null:String(expanded),expanded:!cockpit&&expanded,panel:!cockpit&&expanded,
  pfd:cockpit||expanded,fcu:cockpit||expanded,metrics:!cockpit&&!expanded
 },mode);
}
async function checkCompactControls(){
 assert(await b.evaluate(`['.external-instruments-toggle','.external-control-deck .stick-pad','#throttle'].every(selector=>{
  const el=document.querySelector(selector);
  const r=el.getBoundingClientRect();
  return !el.disabled&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
 })`),'Compact controls must be reachable');
}
try{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);if(await b.evaluate('document.documentElement.lang!=="en"'))await b.click('.language-switch');await b.click('[data-level-id="ils-approach"]');await b.click('.enter-level');await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',60000);await b.click('[data-view-mode="exterior"]');await b.click('.flight-card .primary-button');await b.waitFor('window.__flightSim.snapshot().time>1',60000);await tap('KeyP','p');await clean();assert(await b.evaluate('!!document.querySelector(".external-paused")&&!document.querySelector(".flight-card")'));const before=pose(await snap());samples.paused=await snap();assert.equal(await b.evaluate('document.querySelectorAll("[data-view-mode]").length'),2);
 await checkInstruments('exterior',true);
 await b.screenshot(`${evidence}/exterior-instruments.png`);
 await b.send('Emulation.setDeviceMetricsOverride',{width:640,height:400,deviceScaleFactor:1,mobile:false});
 await checkInstruments('exterior',true);
 await checkCompactControls();
 await b.click('.external-instruments-toggle');
 await checkInstruments('exterior',false);
 await b.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await b.click('[data-view-mode="cockpit"]');
 await checkInstruments('cockpit',false);
 await b.click('[data-view-mode="exterior"]');
 await checkInstruments('exterior',false);
 await clean();
 await b.screenshot(`${evidence}/exterior-follow.png`);
 await b.click('.external-instruments-toggle');
 await checkInstruments('exterior',true);
 for(const [key,mode]of[['Digit1','cockpit'],['Digit2','exterior']]){
  await tap(key,key.slice(-1));
  await checkInstruments(mode,true);
  assert.deepEqual(pose(await snap()),before);const a=await b.evaluate('window.__flightSim.aircraftStats()');assert.equal(a.visible,mode!=='cockpit');await clean();const listener=await b.evaluate('window.__flightSim.audioStats().soundscape.listener');assert.equal(listener.exterior,mode!=='cockpit');}
 await tap('Digit3','3');assert.equal(await b.evaluate('window.__flightSim.viewStats().mode'),'exterior');const initialView=await b.evaluate('window.__flightSim.viewStats()'),fan=await b.evaluate('window.__flightSim.aircraftStats().fanAngles');await b.send('Input.dispatchMouseEvent',{type:'mousePressed',x:790,y:280,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1030,y:310,button:'left',buttons:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:1030,y:310,button:'left',buttons:0,clickCount:1});await sleep(700);samples.orbit=await b.evaluate('window.__flightSim.viewStats()');assert(Math.abs(samples.orbit.selection.azimuth-initialView.selection.azimuth)>.5);assert.deepEqual(pose(await snap()),before);assert.deepEqual(await b.evaluate('window.__flightSim.aircraftStats().fanAngles'),fan);await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:790,y:280,deltaY:100,deltaX:0});await sleep(100);assert((await b.evaluate('window.__flightSim.viewStats().selection.distance'))>85);await b.screenshot(`${evidence}/exterior-orbit.png`);const pinchBefore=await b.evaluate('window.__flightSim.viewStats().selection.distance');await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:790,y:280,id:1},{x:890,y:280,id:2}]});await b.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:740,y:280,id:1},{x:940,y:280,id:2}]});await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});assert((await b.evaluate('window.__flightSim.viewStats().selection.distance'))<pinchBefore-10);assert.deepEqual(pose(await snap()),before);await b.send('Input.dispatchMouseEvent',{type:'mousePressed',x:790,y:280,button:'left',buttons:1,clickCount:2});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:790,y:280,button:'left',buttons:0,clickCount:2});await b.waitFor('window.__flightSim.viewStats().selection.distance===85&&window.__flightSim.viewStats().selection.azimuth===0&&window.__flightSim.viewStats().selection.elevation===.23');
 await tap('Digit2','2');await tap('KeyP','p');await b.key('ArrowRight','ArrowRight');await b.waitFor('window.__flightSim.snapshot().roll>'+JSON.stringify(samples.paused.roll+.008),30000);await b.key('ArrowRight','ArrowRight','keyUp');const banked=await snap();assert(banked.roll>samples.paused.roll+.005);assert(!banked.autoPilot);await b.waitFor('Math.abs(window.__flightSim.snapshot().stickRoll)<.01',10000);await tap('KeyG','g');await tap('KeyF','f');await b.waitFor('window.__flightSim.snapshot().gearPosition>.1&&window.__flightSim.snapshot().flapPosition>.1',20000);samples.actuators=await b.evaluate('window.__flightSim.aircraftStats()');const actual=await snap();assert(Math.abs(samples.actuators.gearPosition-actual.gearPosition)<.02);assert(Math.abs(samples.actuators.flapPosition-actual.flapPosition)<.02);await tap('KeyP','p');await clean();await b.screenshot(`${evidence}/exterior-configuration.png`);
 await b.send('Emulation.setDeviceMetricsOverride',{width:640,height:400,deviceScaleFactor:1,mobile:false});await clean();await b.screenshot(`${evidence}/exterior-compact.png`);const r=await b.evaluate('document.querySelector(".external-control-deck").getBoundingClientRect().toJSON()');assert(r.left>=0&&r.bottom<=400);assert(await b.evaluate('(()=>{const deck=document.querySelector(".external-control-deck").getBoundingClientRect();return [...document.querySelectorAll(".external-control-deck button")].every(el=>{const r=el.getBoundingClientRect();return r.left>=deck.left-1&&r.right<=deck.right+1})})()'));assert(await b.evaluate('document.querySelector("#throttle").getBoundingClientRect().height>30'));await tap('KeyP','p');await b.waitFor('window.__flightSim.snapshot().playing');await b.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await b.waitFor('!!document.querySelector(".orientation-dialog")&&!window.__flightSim.snapshot().playing');const frozen=await snap();assert(await b.evaluate('document.querySelector(".stage").inert'));assert.equal(frozen.stickPitch,0);assert.equal(frozen.stickRoll,0);await sleep(400);assert.deepEqual(await snap(),frozen);for(const[code,key]of[['KeyP','p'],['KeyG','g'],['KeyT','t'],['ArrowDown','ArrowDown']])await tap(code,key);assert.deepEqual(await snap(),frozen);await clean();await b.screenshot(`${evidence}/exterior-portrait.png`);await b.click('.orientation-language');assert(await b.evaluate('document.querySelector("#orientation-title").textContent.includes("横屏")'));await b.click('.orientation-language');await clean();await b.send('Emulation.setDeviceMetricsOverride',{width:640,height:400,deviceScaleFactor:1,mobile:false});await b.waitFor('!document.querySelector(".orientation-dialog")');assert(!(await snap()).playing);assert.deepEqual(pose(await snap()),pose(frozen));await tap('KeyP','p');await b.waitFor('window.__flightSim.snapshot().time>'+JSON.stringify(frozen.time+.1));await tap('KeyP','p');samples.stats=await b.evaluate('window.__flightSim.stats()');assert(samples.stats.calls<130);await tap('Digit1','1');samples.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(samples.errors,[]);console.log('External views, paused orbit, controls, animation and EN UI passed',samples.stats);
}catch(e){samples.failure={message:e.message,state:await snap().catch(()=>null),events:b.events};await b.screenshot(`${evidence}/exterior-failure.png`).catch(()=>{});throw e;}finally{await writeEvidence(`${evidence}/exterior-browser.json`,JSON.stringify(samples,null,2));await b.close();}
