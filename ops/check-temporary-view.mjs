// Use a same-origin frame at (0,0) with a button below it for headless shells
// where opening a second tab does not move focus. Keep the paused smoke target
// with --smoke, then pass its id as --resume=<id> to finish the same flight.
import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {evidenceDirectory} from './qa/run.mjs';

const evidence=await evidenceDirectory('check-temporary-view','views');
const started=Date.now(),log=(...args)=>console.log(Date.now()-started,...args);
const framed=process.argv.includes('--framed'),smoke=process.argv.includes('--smoke');
const fromFocus=process.argv.includes('--from-focus');
const existing=process.argv.find(a=>a.startsWith('--resume='))?.split('=')[1];
const b=await connect(process.argv[2],1100,framed?712:680,existing,fromFocus?.45:.65);
const scope=expr=>framed?`((window,document)=>(${expr}))(frames[0],frames[0].document)`:expr;
const read=expr=>b.evaluate(scope(expr)),wait=(expr,timeout)=>b.waitFor(scope(expr),timeout);
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
const tab=()=>b.key('Tab','Tab'),up=()=>b.key('Tab','Tab','keyUp');
const repeat=()=>b.send('Input.dispatchKeyEvent',{type:'keyDown',code:'Tab',key:'Tab',windowsVirtualKeyCode:9,autoRepeat:true});
const mouse=(type,{x,y})=>b.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
async function point(selector){
 const p=await read(`(()=>{
  const el=document.querySelector('${selector}');
  el.scrollIntoView({block:'nearest'});
  const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
  return el.contains(document.elementFromPoint(x,y))?{x,y}:null;
 })()`);
 assert(p,'Cannot reach '+selector);
 return p;
}
async function click(selector){
 const p=await point(selector);
 await mouse('mousePressed',p);
 await mouse('mouseReleased',p);
}
const sim='window.__flightSim',view=sim+'.viewStats()',state=sim+'.snapshot()';
async function mode(name){
 await wait(`${view}.mode==='${name}'&&document.querySelector('.stage').dataset.activeView==='${name}'`);
}
async function cockpit(){
 await mode('cockpit');
 assert(await read(`${view}.selection.mode==='cockpit'&&!document.querySelector('.external-camera-input')&&
  ['.cockpit-rig .pfd','.cockpit-stick-panel .stick-pad','#throttle','.toolbar','.cockpit-footer'].every(s=>document.querySelector(s)?.checkVisibility())`));
}
async function outside(){
 await mode('exterior');
 assert(await read(`${view}.selection.mode==='cockpit'&&${sim}.aircraftStats().visible&&
  !!document.querySelector('.external-camera-input')&&!document.querySelector(
  '.cockpit-rig,.stick-pad,.touch-controls,.flight-controls,.external-instruments,.external-flight-data,.external-control-deck,.toolbar,.cockpit-footer')`));
}
async function startFlight(){
 await wait('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);
 if(fromFocus&&await read('document.documentElement.lang!=="en"'))await click('.language-switch');
 await click('[data-stage-id="training"]');
 await click('[data-level-id="ils-approach"]');
 await click('.enter-level');
 await wait('!!document.querySelector(".flight-card .primary-button:enabled")',60000);
 await click('[data-view-mode="exterior"]');
 await mode('exterior');
 await click('.flight-card .primary-button');
 await wait(state+'.time>0');
 await cockpit();
 log('Loaded cockpit');
}
async function shortFlight(){
 const selection=await read(view+'.selection'),stick=await point('.cockpit-stick-panel .stick-pad');
 await mouse('mousePressed',stick);
 await mouse('mouseMoved',{x:stick.x+12,y:stick.y});
 await wait(state+'.stickRoll>0');
 await tab();
 await outside();
 await mouse('mouseReleased',stick);
 const before=await read(view+'.displayed.azimuth');
 await mouse('mousePressed',stick);
 const moved={x:stick.x+150,y:stick.y-60};
 await mouse('mouseMoved',moved);
 await wait(`Math.abs(${view}.displayed.azimuth-${before})>.8`);
 const orbit=await read(view+'.displayed');
 for(let i=0;i<4;i++)await repeat();
 await outside();
 assert.deepEqual(await read(view+'.displayed'),orbit);
 await b.screenshot(evidence+'/held.png');
 await up();
 await cockpit();
 await mouse('mouseMoved',stick);
 await mouse('mouseReleased',stick);
 assert.deepEqual(await read(view+'.selection'),selection);
 assert(await read(`${state}.stickPitch===0&&${state}.stickRoll===0`));
 await tap('KeyP','p');
 await wait('!!document.querySelector(".pause-menu")');
 await b.screenshot(evidence+'/restored.png');
 log('Hold, drag, repeat, release and crossing pointer capture passed',orbit.azimuth);
}
async function controls(){
 await b.send('Emulation.setDeviceMetricsOverride',{width:960,height:framed?632:600,deviceScaleFactor:.4,mobile:false});
 await wait('!!document.querySelector(".pause-menu")');
 await tap('KeyH','h');
 await wait('document.activeElement.id==="help-title"');
 await tap('Tab','Tab');
 assert(await read('document.activeElement.matches(".close-help")'));
 for(const type of ['keyDown','keyUp'])await b.send('Input.dispatchKeyEvent',{type,modifiers:8,key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 assert(await read('document.activeElement.matches(".help-panel .cabin-motion-toggle,.help-panel .primary-button")'));
 await tap('Escape','Escape');
 await wait('!!document.querySelector(".pause-menu")');
 await tap('KeyP','p');
 await wait(state+'.playing');
 // Discard the roll induced by the stick before the held camera was engaged.
 await tap('KeyK','k');
 await cockpit();
 await tap('Digit2','2');
 await mode('exterior');
 await click('.external-instruments-toggle');
 await wait('!!document.querySelector(".external-flight-data")');
 await tap('Tab','Tab');
 await mode('exterior');
 assert(await read(view+'.selection.mode==="exterior"'));
 await tap('Digit1','1');
 await cockpit();
 await tab();
 await outside();
 await tap('KeyP','p');
 await wait('!!document.querySelector(".pause-menu")');
 await cockpit();
 await tap('KeyP','p');
 await repeat();
 await cockpit();
 await up();
 log('Menu navigation, manual views and pause passed');
}
async function focusAndRetry(){
 // In a frame, focus the host button while keeping the outer window active.
 if(!framed)await b.send('Emulation.setFocusEmulationEnabled',{enabled:false});
 await wait('document.hasFocus()');
 await tab();
 await outside();
 const time=await read(state+'.time');
 if(framed)await b.click('button');
 const other=framed?null:await b.send('Target.createTarget',{url:'about:blank'});
 try{
  await wait(`!document.hasFocus()&&${state}.playing&&${state}.time>${time}`);
 }finally{
  if(other)await b.send('Target.closeTarget',{targetId:other.targetId});
  if(other)await b.send('Page.bringToFront');
 }
 await cockpit();
 if(framed){
  assert(await b.evaluate('document.activeElement.matches("button")'));
  for(const type of ['keyDown','keyUp'])await b.send('Input.dispatchKeyEvent',{type,modifiers:8,key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 }
 await wait('document.hasFocus()');
 await repeat();
 await cockpit();
 await click('[data-view-mode="exterior"]');
 await up();
 await mode('exterior');
 assert(await read('!!document.querySelector(".external-flight-data")&&!document.querySelector(".external-instruments")'));
 log('Blur, continued physics, late release and instrument preference passed');
 await tap('KeyK','k');
 await cockpit();
 await tap('Digit2','2');
 await mode('exterior');
 await click('.retry-button');
 await cockpit();
 await tab();
 await outside();
 await tap('KeyK','k');
 await up();
 await cockpit();
 await b.screenshot(evidence+'/retry.png');
 log('Stage and full retry passed');
}
async function replay(){
 // Fly a nose-down input to settlement. Use only the actual recorded attempt.
 await b.key('ArrowUp','ArrowUp');
 try{await wait('!!'+state+'.result',90000);}
 finally{await b.key('ArrowUp','ArrowUp','keyUp');}
 if(await read(sim+'.failurePresentation()?.active'))await tap('Space',' ');
 await wait(`!!document.querySelector('.level-result')&&${view}.mode.startsWith('replay-')`,60000);
 for(const visible of [false,true]){
  await tab();
  await wait(`!!document.querySelector('.level-result')===${visible}`);
  await repeat();
  await up();
  assert.equal(await read('!!document.querySelector(".level-result")'),visible);
  assert(!await read('!!document.querySelector(".external-camera-input")'));
 }
 await b.screenshot(evidence+'/report.png');
 log('Replay report toggled once per press');
}
let retain=false;
try{
 if(!existing)await startFlight();
 if(fromFocus){
  await click('[data-view-mode="exterior"]');
  await click('.external-instruments-toggle');
  await click('[data-view-mode="cockpit"]');
  await cockpit();
 }else{
  if(!existing)await shortFlight();
  if(smoke){retain=true;log('Resume target',b.target.id);}
  else await controls();
 }
 if(!retain){await focusAndRetry();await replay();}
 assert.equal(b.events.filter(e=>e.method==='Runtime.exceptionThrown').length,0);
}catch(error){
 log(await read(`[document.body.innerText.slice(-200),document.activeElement?.className,${sim}?.viewStats()?.mode,${sim}?.snapshot().time]`).catch(()=>null));
 await b.screenshot(evidence+'/failure.png').catch(()=>{});
 throw error;
}finally{
 if(retain)b.disconnect();
 else await b.close();
}
