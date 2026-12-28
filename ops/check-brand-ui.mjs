import {AIRLINE_AIRCRAFT} from '../game/src/missions/aircraft-selection.js';
import {selectFleet} from './fleet-selection.mjs';
import assert from 'node:assert/strict';
import {checkEnglishUI} from './check-english-ui.mjs';
import {connect} from './cdp.mjs';

const url=process.argv[2]||'http://127.0.0.1:18083/';
const checks={icons,menu,flight,touch};
const modes=process.argv[3]?[process.argv[3]]:['icons','menu','flight'];
let b;
const review=new URL('assets/brand/review.html',url).href;

const start=Date.now();
const log=(...args)=>console.log(Date.now()-start,'ms',...args);
const read=selector=>'document.querySelector('+JSON.stringify(selector)+')';
const wait=sel=>b.waitFor('!!'+read(sel),60000);
const waitForBriefing=sel=>b.waitFor('!document.querySelector(".entry-transition")&&!!'+read(sel),60000);
const size=async(width,height)=>{
 await b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
};
async function target(sel){
 await wait(sel);
 await b.evaluate(read(sel)+'.scrollIntoView({block:"nearest",behavior:"instant"})');
 const hit=await b.evaluate(`(()=>{
  const e=${read(sel)},r=e.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
  return !e.disabled&&e.contains(at)?null:{rect:r.toJSON(),at:at?.outerHTML.slice(0,100)};
 })()`);
 assert.equal(hit,null,sel);
}
async function click(sel){await target(sel);await b.click(sel);}
async function language(en){
 if(await b.evaluate('document.documentElement.lang==="en"')!==en)await click('.language-switch');
 await b.waitFor('document.title.startsWith("'+(en?'Cloudline':'云际')+'")');
}
async function mark(sel){
 await b.waitFor(read(sel)+'?.naturalWidth>0');
 const rect=await b.evaluate(read(sel)+'.getBoundingClientRect().toJSON()');
 assert(rect.width>0&&rect.left>=0&&rect.top>=0&&await b.evaluate(rect.right+'<=innerWidth&&'+rect.bottom+'<=innerHeight'),sel);
}
async function menu(){
 await language(false);
 await language(true);
 await b.send('Page.reload');
 await b.waitFor('document.title.startsWith("Cloudline") && !!document.querySelector(".home-menu") && document.activeElement.matches(".home-actions h1")');
 await checkEnglishUI(b,'saved English');
 await b.key('Tab','Tab');await b.key('Tab','Tab','keyUp');
 assert(await b.evaluate('document.activeElement.matches(".home-start")'));
 for(const [width,height] of [[1280,800],[667,375],[375,812]]){
  await size(width,height);
  for(const en of [false,true]){
   await click('[data-stage-id=training]');
   await language(en);
   if(en)await checkEnglishUI(b,'training');
   await mark('.cloudline-mark img');
   assert.equal(await b.evaluate(read('.cloudline-mark')+'.textContent'),en?'CLOUDLINE':'云际CLOUDLINE');
   await click('.menu-home');
   await click('[data-stage-id=history]');
   assert.match(await b.evaluate(read('[data-level-id=history-us1549]')+'.textContent'),en?/US Airways/:/全美航空/);
   if(en)await checkEnglishUI(b,'history');
   await click('.menu-home');
   await click('[data-stage-id=airline]');
   if(width<=500)await wait('.stacked-map');
   await mark('.cloudline-mark img');
   if(en)await checkEnglishUI(b,'route planner');
   assert.equal(await b.evaluate(read('.fleet-caption span')+'.textContent'),en?'CLOUDLINE AIR':'云际航空 CLOUDLINE AIR');
   for(const sel of ['.map-zoom','[data-practice-runway]','.swap-airports','[data-route-runway]','.fleet-next','.enter-flight'])await target(sel);
   assert(await b.evaluate('document.querySelector(".level-select").scrollWidth<=document.querySelector(".level-select").clientWidth+1'));
   log(width,height,en?'en':'zh','menu and planner');
   await click('.menu-home');
  }
 }
 await size(1280,800);
 await click('[data-stage-id=airline]');
 for(const id of [...AIRLINE_AIRCRAFT.map(p=>p.model),'a320']){
  const state=await selectFleet(b,{model:id});
  await checkEnglishUI(b,id+' liveries');
  assert.equal(state.livery,id==='a320'?'yunji':'yunji-'+id);
  assert.match(await b.evaluate(read('.fleet-caption span')+'.textContent'),/^CLOUDLINE AIR(?: · A330-342)?$/);
  const historical={'a321-211':['ural-vq-boz-2019','Ural Airlines VQ-BOZ · 2019'],'737-300':['taca-n75356','TACA N75356 · 1988']}[id];
  if(historical){
   await selectFleet(b,{livery:historical[0]});
   assert.equal(await b.evaluate(read('.fleet-caption span')+'.textContent'),historical[1]);
   await selectFleet(b,{livery:state.livery});
  }
 }
 await click('.swap-airports');
 await click('.enter-flight');
 await waitForBriefing('.briefing-card');
 await checkEnglishUI(b,'route briefing');
 log('flight briefing opened');
}
async function icons(){
 await wait('.icons');
 assert(await b.evaluate(`Promise.all([...document.images].map(i=>i.decode())).then(()=>[16,32].every(n=>{
  const i=document.querySelector('img[width="'+n+'"]'),c=document.createElement('canvas');
  c.width=c.height=n;
  const ctx=c.getContext('2d');ctx.drawImage(i,0,0,n,n);
  const pixels=ctx.getImageData(0,0,n,n).data;
  return i.width===n&&['168,215,229','37,135,185','16,44,70'].every(rgb=>pixels.some((v,j)=>j%4===3&&v>200&&pixels.slice(j-3,j).join()===rgb));
 }))`));
 log('all SVGs decoded, three colours at 16 and 32px');
}
async function flight(){
 await size(844,390);
 await click('[data-stage-id=training]');
 await language(true);
 await click('[data-level-id=a380-landing]');
 await b.evaluate(`new Promise(resolve=>{
 const observer=new MutationObserver(()=>{
  const card=document.querySelector('.briefing-card');
  if(!card)return;
  if(card.querySelector('progress'))console.info('brand-loading',!!card.querySelector('.game-icon'),card.querySelector('.primary-button').disabled);
  if(!card.querySelector('.primary-button').disabled)observer.disconnect();
 });
 observer.observe(document.body,{subtree:true,childList:true,attributes:true});resolve(true);
 })`);
 await click('.enter-level');
 await waitForBriefing('.briefing-card .primary-button:enabled');
 assert(b.events.some(e=>e.method==='Runtime.consoleAPICalled'&&e.params.args.map(a=>a.value).join(' ')==='brand-loading true true'));
 log('A380 ready, loading interlock observed');
 await checkEnglishUI(b,'A380 briefing');
 await click('.briefing-card .text-button');
 await wait('.help-panel');
 await checkEnglishUI(b,'help');
 await click('.close-help');
 await size(390,844);
 await wait('.briefing-card .primary-button:enabled');
 assert(!await b.evaluate('document.querySelector(".stage").inert'));
 await size(844,390);
 await click('.briefing-card .primary-button');
 await b.waitFor('window.__flightSim.snapshot().playing');
 await b.key('KeyX','x');await b.key('KeyX','x','keyUp');
 await b.key('ArrowUp','ArrowUp');
 try{await b.waitFor('!!window.__flightSim.snapshot().result',120000);}
 finally{await b.key('ArrowUp','ArrowUp','keyUp');}
 log('training result');
 await b.waitFor('!!document.querySelector(".failure-skip,.level-result")');
 if(await b.evaluate('!!document.querySelector(".failure-skip")'))await click('.failure-skip');
 await wait('.level-result');
 for(const [width,height] of [[844,390],[1280,800]]){
  await size(width,height);
  for(const en of [false,true]){
   await language(en);
   if(en)await checkEnglishUI(b,'training result');
   await b.evaluate(read('.level-result .game-icon')+'.scrollIntoView({block:"nearest"})');
   await mark('.level-result .game-icon');
   await target('.level-result .back-to-levels');
   await target('.level-result .primary-button');
  }
 }
 await click('.level-result .primary-button');
 await b.waitFor('window.__flightSim.snapshot().playing&&!window.__flightSim.snapshot().result');
 await click('.level-menu-button');
 await wait('.level-select');
 assert(!await b.evaluate('!!document.querySelector(".game-name small")'));
 log('retry and return');
}
async function touch(){
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true});
 const tap=async sel=>{
  await target(sel);
  const point=await b.evaluate(`(()=>{const r=${read(sel)}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 await size(360,780);
 await tap('[data-stage-id=airline]');
 await wait('.stacked-map');
 const before=await b.evaluate(read('.enter-flight')+'.dataset.routeId');
 await tap('.swap-airports');
 await b.waitFor(read('.enter-flight')+'.dataset.routeId!=='+JSON.stringify(before));
 await size(568,320);
 await tap('.enter-flight');
 await waitForBriefing('.briefing-card');
 log('touch route swap and briefing');
}

for(const mode of modes){
 assert(Object.hasOwn(checks,mode),'Expected icons, menu, flight or touch');
 b=await connect(mode==='icons'?review:url,1024,640);
 try{
  if(mode!=='icons')await wait('.home-menu');
  await checks[mode]();
 }catch(error){
  log(await b.evaluate('[document.title,document.querySelector(".flight-card")?.innerText,window.__flightSim?.snapshot().time]'));
  throw error;
 }finally{await b.close();}
}
