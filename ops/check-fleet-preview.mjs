// Run against a stable build in a clean CDP profile. Optional model IDs let
// expensive software-rendered checks resume in batches using the same tab.
import assert from 'node:assert/strict';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';
import {connect} from './cdp.mjs';
import {selectFleet} from './fleet-selection.mjs';
import {aircraftIdentity,aircraftResources} from '../game/src/aircraft/catalog.js';
import {AIRLINE_AIRCRAFT,airlineLiveries} from '../game/src/missions/aircraft-selection.js';

const [url,...batch]=process.argv.slice(2);
const output=await evidenceDirectory('fleet-preview','fleet');
const models=AIRLINE_AIRCRAFT.map(p=>p.model);
const compact=batch[0]==='briefing';
const b=await connect(url,compact?960:1200,compact?600:750,process.env.PILOT_QA_TARGET_ID,compact ? .5 : 1);
const view='document.querySelector(".fleet-preview")',canvas=view+'.querySelector("canvas")';
const wait=sel=>b.waitFor('!!document.querySelector('+JSON.stringify(sel)+')',60000);
const tick=()=>b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
const yaw=()=>b.evaluate('Number('+canvas+'.dataset.yaw)');
const route=()=>b.evaluate(`JSON.stringify([document.querySelector('.enter-flight').dataset.routeId,
 [...document.querySelectorAll('[data-route-runway]')].map(s=>s.value),
 document.querySelector('.world-route-map>path').getAttribute('transform'),
 document.querySelector('[data-route-slot][aria-pressed=true]').dataset.routeSlot,
 localStorage.getItem('pilot-sim.airline-map.v1')])`);
const shot=name=>b.screenshot(output+'/'+name+'.png');
const mouse=(type,x,y,clickCount=1)=>b.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount});
async function check(model,livery){
 const identity=aircraftIdentity({model,livery});
 await b.waitFor(canvas+'?.dataset.appearance==='+JSON.stringify(identity));
 const rendered=await b.evaluate(`[...${view}.querySelectorAll('.fleet-caption>*')].map(e=>e.textContent)`);
 assert.equal(rendered[0],model.toUpperCase());
 assert(rendered[1].length);
 assert.equal(await b.evaluate(view+'.dataset.livery'),livery);
 const {paint}=aircraftResources({model,livery});
 assert(await b.evaluate('performance.getEntriesByName(new URL('+JSON.stringify(paint.url)+',location).href).some(r=>r.decodedBodySize>0)'));
 return identity;
}
const cloudline=model=>model==='a320'?'yunji':'yunji-'+model;
const pose=()=>b.evaluate(`[Number(${canvas}.dataset.yaw),Number(${canvas}.dataset.elevation)]`);
// The appearance attribute is committed immediately after the first render.
// Observe it before the next animation frame, including for cached models.
async function observeFrames(){
 await b.evaluate(`(()=>{
  window.firstFleetFrame=null;
  new MutationObserver(records=>{
   for(const {target:c} of records){
    const {appearance,yaw,elevation}=c.dataset;
    if(!appearance)continue;
    window.firstFleetFrame={appearance,yaw:+yaw,elevation:+elevation,png:c.toDataURL()};
   }
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-appearance']});
 })()`);
}
async function initial(model,name){
 const identity=await check(model,cloudline(model));
 const first=await b.evaluate('window.firstFleetFrame');
 assert.equal(first.appearance,identity);
 assert.equal(first.yaw,2.45);
 assert.equal(first.elevation,.17);
 if(name)await writeEvidence(output+'/'+name+'-first.png',Buffer.from(first.png.split(',')[1],'base64'));
 console.log('first',identity,first.yaw,first.elevation);
}
async function rotation(){
 const samples=await b.evaluate(`new Promise(resolve=>{
  const frames=[];
  function sample(time){
   frames.push([time,Number(${canvas}.dataset.yaw)]);
   if(frames.length===8)resolve(frames);
   else requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
 })`);
 // Same 100ms cap as the renderer for frames stalled by software WebGL.
 let elapsed=0;
 for(let i=1;i<samples.length;i++)elapsed+=Math.min(100,samples[i][0]-samples[i-1][0]);
 const rate=(samples.at(-1)[1]-samples[0][1])/elapsed;
 console.log('yaw/ms',rate,{elapsed});
 assert(Math.abs(rate-.00006)<.0000002);
}
async function interaction(model){
 const start=Date.now(),livery=cloudline(model);
 await selectFleet(b,{model});
 await initial(model,model);
 const loaded=Date.now()-start;
 const before=await route();
 const {x,y,width}=await b.evaluate(`(()=>{const r=${canvas}.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,width:r.width}})()`);
 await shot(model);
 await rotation();
 await mouse('mousePressed',x,y);
 await tick();
 const [first,pitch]=await pose();
 await mouse('mouseMoved',x+45,y+16);
 await tick();
 const [held,raised]=await pose();
 assert(Math.abs(held-first-90*Math.PI/width)<.00002);
 assert(Math.abs(raised-pitch-16*.009)<.00002);
 await tick();assert.deepEqual(await pose(),[held,raised]);
 await mouse('mouseReleased',x+45,y+16);
 await tick();
 const resumed=await yaw();assert(resumed>held&&resumed-held<.15);
 // A drag back to its origin followed by another click is not a double tap.
 await mouse('mousePressed',x,y);await mouse('mouseMoved',x-40,y);
 await mouse('mouseMoved',x,y);await mouse('mouseReleased',x,y);
 await mouse('mousePressed',x,y,2);await mouse('mouseReleased',x,y,2);
 await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:1});
 await tick();assert.equal(await b.evaluate(view+'.dataset.livery'),livery);
 await new Promise(r=>setTimeout(r,470));
 const ids=airlineLiveries(model).map(p=>p.id),index=ids.indexOf(livery);
 for(let i=1;i<ids.length;i++){
  const angle=await yaw();
  await Promise.all([1,2].flatMap(n=>[mouse('mousePressed',x,y,n),mouse('mouseReleased',x,y,n)]));
  const next=ids[(index+i)%ids.length];
  const identity=await check(model,next);
  const changed=await b.evaluate('window.firstFleetFrame');
  assert.equal(changed.appearance,identity);
  assert.equal(changed.elevation,raised);
  assert(Math.abs(changed.yaw-angle)<.05);
 }
 await b.click('.fleet-next');
 await initial(models[(models.indexOf(model)+1)%models.length]);
 await b.click('.fleet-prev');
 await initial(model,model+'-return');
 assert.equal(await route(),before);
 console.log(model,{loaded,total:Date.now()-start,held,resumed,ids});
}
async function cancelDrag(){
 const previous=await route();
 const {x,y}=await b.evaluate(`(()=>{const r=${canvas}.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true});
 try{
  await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await b.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:300,y}]});
  await b.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
 }finally{await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});}
 await tick();
 const released=await yaw();
 await tick();assert(await yaw()>released);
 await check('a319','yunji-a319');
 assert.equal(await route(),previous);
}
async function airport(code){
 await b.click('.airport-search input');
 await b.send('Input.insertText',{text:code});
 await b.key('Enter','Enter');await b.key('Enter','Enter','keyUp');
 await tick();
}
async function dispatch(){
 await b.click('[data-route-slot=origin]');await airport('PKX');await airport('HKG');
 await b.click('[data-route-slot=destination]');
 await b.click('.map-zoom');
 const marker='[data-city-id="hong-kong"]';
 await wait(marker);
 for(const model of ['a380','737-300']){
  await selectFleet(b,{model});
  const allowed=model!=='a380';
  assert.equal(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId'),'pkx-hkg');
  assert.equal(await b.evaluate('document.querySelector(".enter-flight").disabled'),!allowed);
  assert.equal(await b.evaluate('document.querySelector(\''+marker+'\').dataset.reachable'),String(allowed));
  assert.equal(await b.evaluate('!!document.querySelector(".route-panel>.dispatch-warning")'),!allowed);
  if(!allowed)assert.match(await b.evaluate('document.querySelector(".route-panel>.dispatch-warning").innerText'),/HKG.*A380/);
 }
 await b.click('.swap-airports');
 console.log('dispatch and marker updated');
}
// Check the state consumed by App.start without starting the flight.
async function briefing(model){
 const start=Date.now(),base=model==='a320'?'yunji':'yunji-'+model;
 const paints=airlineLiveries(model),next=paints[(paints.findIndex(p=>p.id===base)+1)%paints.length];
 const saved=await route();
 const current=await b.evaluate(canvas+'.dataset.appearance');
 if(current!==aircraftIdentity({model,livery:next.id})){
  await selectFleet(b,{model,livery:base});
  if(paints.length>1){
   const {x,y}=await b.evaluate(`(()=>{const r=${canvas}.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   // Queue input in order without waiting for rendering between taps.
   await Promise.all([1,2].flatMap(n=>[mouse('mousePressed',x,y,n),mouse('mouseReleased',x,y,n)]));
  }
 }
 const expected=await check(model,next.id);
 assert.equal(await route(),saved);
 const caption=await b.evaluate(view+'.querySelector(".fleet-caption span").textContent');
 assert.equal(caption,next.name==='云际'?'云际航空 CLOUDLINE AIR':next.name);
 console.log('preview',expected,caption,Date.now()-start);
 await b.click('.enter-flight');
 if(await b.evaluate('!!document.querySelector(".confirm-panel")'))await b.click('.confirm-panel .menu-primary');
 await wait('.dispatch-card');
 assert.equal(await b.evaluate('document.querySelectorAll(".fleet-model canvas").length'),0);
 assert.equal(await b.evaluate('document.querySelector("[data-briefing-model]").dataset.briefingModel'),model);
 assert.equal(await b.evaluate('document.querySelector("[data-briefing-model] span:nth-child(2) b").textContent'),next.name);
 await b.waitFor('!!document.querySelector(".briefing-card .primary-button:enabled,.briefing-card [role=alert]")',150000);
 assert.equal(await b.evaluate('document.querySelector(".briefing-card [role=alert]")?.innerText'),undefined);
 const [id,flight,visual,size,playing]=await b.evaluate(`(()=>{
  const s=window.__flightSim.snapshot(),v=window.__flightSim.aircraftStats();
  return [s.levelId,s.aircraft,v?.appearance,v?.texture?.width,s.playing];
 })()`);
 assert.equal(id,JSON.parse(saved)[0]);
 assert.equal(playing,false);
 assert.equal(aircraftIdentity(flight),expected);
 assert.equal(aircraftIdentity(visual),expected);
 assert.equal(size,2048);
 console.log('briefing',id,aircraftIdentity(flight),aircraftIdentity(visual),size,{playing},Date.now()-start);
 await b.click('.edit-route');
 await wait('.fleet-model');
 await check(model,next.id);
 assert.equal(await route(),saved);
 console.log('edit preserved',model,Date.now()-start);
}
try{
 console.log('target',b.target.id);
 await observeFrames();
 if(!process.env.PILOT_QA_TARGET_ID){
  await wait('[data-stage-id=airline]');await b.click('[data-stage-id=airline]');
 }
 await b.evaluate('performance.setResourceTimingBufferSize(3000)');
 if(await b.evaluate('!!document.querySelector(".edit-route")'))await b.click('.edit-route');
 await wait('.fleet-preview');
 assert.equal(await b.evaluate('document.querySelectorAll(".fleet-preview select,.fleet-preview img,[data-airline-aircraft],[data-airline-livery]").length'),0);
 if(!['briefing','dispatch'].includes(batch[0])){
  assert(await b.evaluate(view+'.querySelector(":scope>small")===null'));
  for(const selector of ['.fleet-prev','.fleet-next']){
   const {x,y}=await b.evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return{x:r.x+3,y:r.y+3}})()`);
   await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
   assert(await b.evaluate(`(()=>{
    const e=document.querySelector('${selector}'),css=getComputedStyle(e),arrow=getComputedStyle(e,'::before');
    return e.matches(':hover')&&e.getAttribute('aria-label')&&e.offsetWidth>=40&&e.offsetHeight>=40&&
      css.backgroundColor==='rgba(0, 0, 0, 0)'&&css.borderWidth==='0px'&&arrow.borderInlineEndWidth==='11px';
   })()`));
  }
  for(const model of batch.length?batch.filter(id=>id!=='dispatch'):models)await interaction(model);
 }
 if(!batch.length||batch.includes('dispatch')){
  await selectFleet(b,{model:models[0]});
  await b.click('.fleet-prev');await check(models.at(-1),'yunji-737-300');
  await b.click('.fleet-next');await check(models[0],'yunji-a319');
  await cancelDrag();
  await selectFleet(b,{livery:'sichuan-b6419-2018'});
  await b.click('.menu-home');await b.click('[data-stage-id=airline]');
  await wait('.fleet-model');await check('a319','sichuan-b6419-2018');
  await selectFleet(b,{livery:'yunji-a319'});
  if(await b.evaluate('document.documentElement.lang!=="en"'))await b.click('.language-switch');
  await b.send('Emulation.setDeviceMetricsOverride',{width:667,height:375,deviceScaleFactor:1,mobile:false});
  await b.evaluate(view+'.scrollIntoView({block:"center"})');
  await tick();await shot('compact');
  assert(await b.evaluate(`(()=>{const e=${view};return e.scrollWidth<=e.clientWidth+1&&!/\\p{Script=Han}/u.test(e.innerText)})()`));
  await b.send('Emulation.setDeviceMetricsOverride',{width:1200,height:750,deviceScaleFactor:1,mobile:false});
  await tick();await b.click('.language-switch');
  await dispatch();
 }
 if(!batch.length||batch[0]==='briefing'){
  if(await b.evaluate('document.documentElement.lang==="en"'))await b.click('.language-switch');
  const selected=batch.length>1?batch.slice(1):models;
  // HKG departures exclude the A380 and 747. Use PKX for the full fleet.
  const [from,to]=selected.some(id=>id==='a380'||id==='b747-400')?['PKX','HGH']:['HKG','PKX'];
  const routeId=(from+'-'+to).toLowerCase();
  if(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId')!==routeId){
   await b.click('[data-route-slot=origin]');await airport(from);await airport(to);
  }
  assert.equal(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId'),routeId);
  for(const model of selected)await briefing(model);
 }
 assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
}catch(error){
 await shot('failure');
 console.error(await b.evaluate('document.body.innerText.slice(-500)'));
 throw error;
}finally{
 if(process.env.PILOT_QA_KEEP)b.disconnect();else await b.close();
}
