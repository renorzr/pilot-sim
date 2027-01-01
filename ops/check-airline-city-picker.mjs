// Run against a stable build in a clean CDP profile. Pass URL and optionally
// one or more of portrait, landscape, desktop to retry individual viewports.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {connect} from './cdp.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';
import {AIRPORTS,runwayOptions} from '../game/src/airports/registry.js';
import {PLANNER_KEY} from '../game/src/airports/airline-planner.js';
import {AIRLINE_ROUTES} from '../game/src/missions/catalog.js';
import {routeAircraft} from '../game/src/missions/airline-dispatch.js';
import {dispatchAvailability} from '../game/src/missions/aircraft-selection.js';

const [url='http://127.0.0.1:18083/',...requested]=process.argv.slice(2);
const sizes={portrait:[390,844],landscape:[568,300],desktop:[1280,800]};
const output=await evidenceDirectory('check-airline-city-picker','check-airline-city-picker');
const airport=id=>AIRPORTS.find(a=>a.id===id);
const input='.airport-search input';
const option=id=>'[data-airport-option="'+id+'"]';
const endpoint=slot=>'[data-route-slot='+slot+']';
const city=id=>'[data-city-id="'+id+'"] .marker-label';

// Observe native events without changing the application's handlers or state.
function observe(){
 const events=window.pickerEvents=[];
 const name=e=>e?.closest('[data-airport-option]')?.dataset.airportOption||e?.classList?.[0]||e?.tagName;
 for(const type of ['pointerdown','pointercancel','pointerup','focusin','focusout','click']){
  document.addEventListener(type,e=>events.push({type,target:name(e.target),focus:name(document.activeElement),at:performance.now()}),true);
 }
 let popup=null;
 new MutationObserver(()=>{
  const next=document.querySelector('.airport-results');
  if(next!==popup)events.push({type:next?'open':'close',at:performance.now()});
  popup=next;
 }).observe(document.body,{childList:true,subtree:true});
}

async function run(mode){
 const [width,height]=sizes[mode],touch=mode!=='desktop',start=Date.now();
 const b=await connect('about:blank',width,height);
 const {send,evaluate:read}=b,report={mode,width,height,hits:[],picks:[],briefings:[]};
 const tick=()=>read('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
 const key=async code=>{await b.key(code,code);await b.key(code,code,'keyUp');await tick();};
 const finger=(type,point)=>send('Input.dispatchTouchEvent',{type,touchPoints:point?[point]:[]});
 const wait=selector=>b.waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
 const saved=()=>read('JSON.parse(localStorage.getItem('+JSON.stringify(PLANNER_KEY)+'))');
 const writes=()=>b.events.filter(e=>e.method==='DOMStorage.domStorageItemUpdated'&&e.params.key===PLANNER_KEY).length;
 const open=()=>read('!!document.querySelector(".airport-results")');
 const shot=name=>b.screenshot(output+'/'+mode+'-'+name+'.png');
 async function tap(selector){
  await wait(selector);
  // Never scroll the popup into place for the game. Its rows must already hit.
  if(!selector.startsWith('[data-airport-option')&&!selector.startsWith('.airport-results')){
   await read('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"nearest"})');
   await tick();
  }
  const hit=await read(`(()=>{
   const el=document.querySelector(${JSON.stringify(selector)}),r=el.getBoundingClientRect();
   const x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);
   const popup=document.querySelector('.airport-results')?.getBoundingClientRect();
   const footer=document.querySelector('.wizard-footer')?.getBoundingClientRect().top;
   return {x,y,tag:h?.tagName,inside:el.contains(h),bottom:popup?.bottom,footer};
  })()`);
  report.hits.push({selector,...hit});
  assert(hit.inside,'Missed '+selector+' '+JSON.stringify(hit));
  if(hit.bottom)assert(hit.bottom<=hit.footer,'List clipped at footer');
  const {x,y}=hit;
  if(touch){
   await finger('touchStart',{x,y});await finger('touchEnd');
  }else await b.click(selector);
  await tick();
 }
 async function pick(slot,id,activate=()=>tap(option(id)),single=false){
  const before=await saved(),count=writes(),offset=await read('pickerEvents.length');
  const other=slot==='origin'?'destination':'origin';
  const pair={origin:before.origin,destination:before.destination,[slot]:id};
  if(before[other]===id)pair[other]=before[slot];
  const route=AIRLINE_ROUTES.find(r=>r.origin===pair.origin&&r.destination===pair.destination);
  assert(route);
  await activate();
  await tick();
  const events=await read('pickerEvents.slice('+offset+')');
  const after=await saved();
  report.picks.push({slot,id,before,after,events,writes:writes()-count});
  assert.equal(writes()-count,1,'Planner commits for '+id);
  assert.equal(events.filter(e=>e.type==='click').length,1);
  if(!single){
   assert.equal(events.find(e=>e.type==='click').target,id);
   assert(events.findIndex(e=>e.type==='close')>events.findIndex(e=>e.type==='click'));
  }
  assert(!await open());
  assert.deepEqual([after.origin,after.destination,after.focused],[pair.origin,pair.destination,id]);
  const ui=await read(`(()=>{
   const q=s=>document.querySelector(s);
   return {codes:[...document.querySelectorAll('.flight-stop strong')].map(e=>e.textContent),
    slot:q('.flight-stop[aria-pressed=true]').dataset.routeSlot,route:q('.wizard-next').dataset.routeId,
    practice:q('.practice-entry').dataset.selectedAirport,runways:[...q('[data-practice-runway]').options].map(o=>o.value),
    pins:[...document.querySelectorAll('[data-pin]')].map(p=>p.dataset.pin),line:!!q('.route-line')};
  })()`);
  assert.deepEqual(ui.codes,[airport(pair.origin).iata,airport(pair.destination).iata]);
  assert.equal(ui.slot,other);assert.equal(ui.route,route.id);
  assert.equal(ui.practice,id);assert.deepEqual(ui.runways,runwayOptions(id).map(r=>r.id));
  assert.equal(ui.line,slot==='destination');
  if(ui.line)assert.deepEqual(ui.pins.sort(),[pair.origin,pair.destination].sort());
  console.log(mode,slot,id,route.id);
 }
 async function search(text,ids){
  await tap(input);
  await send('Input.insertText',{text});await tick();
  assert.deepEqual(await read('[...document.querySelectorAll("[data-airport-option]")].map(e=>e.dataset.airportOption)'),ids);
 }
 async function dropdown(slot){
  const count=writes();
  await tap(endpoint(slot));
  assert.equal(await read('document.querySelector(".airport-search input").value'),'');
  assert.equal(await read('document.querySelectorAll("[data-airport-option]").length'),AIRPORTS.length);
  const {x,top,bottom}=await read(`(()=>{const r=document.querySelector('.airport-results').getBoundingClientRect();
   return {x:r.x+r.width/2,top:r.top,bottom:r.bottom}})()`);
  for(let n=0;n<10;n++){
   if(touch){
    await finger('touchStart',{x,y:bottom-14});
    for(let i=1;i<=5;i++)await finger('touchMove',{x,y:bottom-14-(bottom-top-26)*i/5});
    await delay(90);await finger('touchEnd');
   }else await send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y:(top+bottom)/2,deltaX:0,deltaY:600});
   await tick();
   if(await read(`(()=>{const e=document.querySelector('.airport-results');return e&&e.scrollTop>0&&e.scrollTop+e.clientHeight>=e.scrollHeight-1})()`))break;
  }
  assert(await open());assert.equal(writes(),count,'Opening or scrolling must not select');
  assert(await read('document.querySelector(".airport-results").scrollTop>0'));
  await pick(slot,'pudong');
 }
 async function settings(route){
  await tap('.wizard-next');await wait('.fleet-page');
  assert((await read('document.querySelector(".fleet-page header p").textContent')).includes(airport(route.origin).iata+' → '+airport(route.destination).iata));
  assert(await read('!!document.querySelector("[data-fleet-model=a320]:enabled[aria-pressed=true]")'));
  await tap('.wizard-next');await wait('.flight-settings');
  const available=routeAircraft(route,'a320');
  assert(available.available);
  const rows=await read(`[...document.querySelectorAll('[data-route-runway]')].map(e=>[e.dataset.routeRunway,...Array.from(e.options,o=>o.value)])`);
  assert.deepEqual(rows,['origin','destination'].map(k=>[route[k],'random',...available[k]]));
  assert.equal(await read('document.querySelector(".enter-flight").dataset.routeId'),route.id);
 }
 async function briefing(route){
  const launch=Date.now();
  await tap('.enter-flight');
  await b.waitFor('!!document.querySelector(".brief-route")&&!document.querySelector(".entry-transition")',60000);
  const brief=await read(`(()=>{
   const {levelId,runways}=window.__flightSim.snapshot();
   return {levelId,runways,stops:[...document.querySelectorAll('.brief-route strong')].map(e=>[e.textContent,e.parentElement.querySelector('small').textContent])};
  })()`);
  report.briefings.push({...brief,ms:Date.now()-launch});
  assert.equal(brief.levelId,route.id);
  for(const [i,id] of [route.origin,route.destination].entries()){
   assert.equal(brief.stops[i][0],airport(id).iata);
   assert(brief.stops[i][1].includes(airport(id).ident+' · RWY '+brief.runways[id]+' ·'));
  }
  assert(dispatchAvailability(route,'a320',{runways:brief.runways}).available);
  assert(!await read('!!document.querySelector(".dispatch-warning,.retry-airport")'));
  await shot(route.id);
 }
 try{
  if(touch){
   await send('Emulation.setDeviceMetricsOverride',{width,height,mobile:true,deviceScaleFactor:1});
   await send('Emulation.setTouchEmulationEnabled',{enabled:true});
  }
  await send('DOMStorage.enable');
  await send('Page.navigate',{url});await wait('[data-stage-id=airline]');
  if((await read('document.documentElement.lang==="en"'))!==!touch)await tap('.language-switch');
  await tap('[data-stage-id=airline]');await wait('.world-route-map');
  await read('('+observe+')()');
  await tap('.map-zoom');
  await pick('origin','lax',()=>tap(city('los-angeles')),true);
  await tap(city('new-york'));
  if(!touch){
   await key('Escape');assert(!await open());
   assert(await read('document.activeElement.matches(".airport-search input")'));
   const count=writes();
   await search('Shanghai',['hongqiao','pudong']);
   await tap('.map-zoom');
   assert(!await open());assert.equal(writes(),count);
   assert.equal(await read('document.querySelector(".airport-search input").value'),'');
   await tap(city('new-york'));await key('ArrowDown');
   assert.equal(await read('document.activeElement.dataset.airportOption'),'lga');
   await pick('destination','lga',()=>key('Enter'));
  }else await pick('destination','lga');
  await tap('.map-zoom');await tap(city('shanghai'));
  await tap('.airport-results b');assert(await open(),'Internal focus dismissed list');
  await shot('shanghai');await pick('origin','pudong');
  const query=touch?'上海':'Shanghai',ids=['hongqiao','pudong'];
  await search(query,ids);await pick('destination','hongqiao');
  await search(query,ids);await pick('origin','hongqiao');
  await dropdown('origin');await dropdown('destination');
  await search(query,ids);await pick('origin','pudong');
  const edit=mode==='portrait';
  if(edit){
   await search('纽约',['jfk','lga']);await pick('destination','jfk');
  }
  const route=AIRLINE_ROUTES.find(r=>r.id===(edit?'pvg-jfk':'pvg-sha'));
  await settings(route);
  await tap('.wizard-back');await tap('.wizard-back');
  assert.equal(await read('document.querySelector(".wizard-next").dataset.routeId'),route.id);
  await settings(route);
  if(edit){
   await key('Tab');await key('ArrowDown');
   assert.equal(await read('document.activeElement.dataset.setting'),'origin');
   await key('Tab');await key('ArrowDown');
   assert.equal(await read('document.activeElement.dataset.setting'),'destination');
  }
  await briefing(route);
  if(edit){
   await tap('.edit-route');await wait('.flight-settings');
   const original=await read('document.querySelector("[data-setting=origin]").value');
   assert.notEqual(original,'random');
   assert.notEqual(await read('document.querySelector("[data-setting=destination]").value'),'random');
   await tap('.wizard-steps button:first-child');
   await tap(endpoint('destination'));await search('纽约',['jfk','lga']);
   await pick('destination','lga');
   const changed=AIRLINE_ROUTES.find(r=>r.id==='pvg-lga');
   await settings(changed);
   assert.deepEqual(await read('[...document.querySelectorAll("[data-route-runway]")].map(e=>e.value)'),[original,'random']);
   await briefing(changed);
   assert.equal(report.briefings[1].runways.pudong,original);
  }
  assert.equal(b.events.filter(e=>e.method==='Runtime.exceptionThrown').length,0);
  report.passed=true;
 }catch(error){
  report.error=error.message;report.events=await read('window.pickerEvents?.slice(-16)');
  await shot('failed');throw error;
 }finally{
  report.ms=Date.now()-start;
  await b.close();
  await writeEvidence(output+'/'+mode+'.json',JSON.stringify(report,null,2));
  console.log(mode,report.passed?'passed':'failed',report.ms+'ms');
 }
}
for(const mode of requested.length?requested:Object.keys(sizes))await run(mode);
