import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';

import {connect} from './cdp.mjs';
import {chooseAirportPractice,chooseMapAirport} from './airport-selection.mjs';
import {AIRPORTS} from '../game/src/airports/registry.js';
import {AIRLINE_ROUTES} from '../game/src/missions/catalog.js';
const evidence = await evidenceDirectory('check-airline-map', 'check-airline-map');
const url=process.argv[2]||'http://127.0.0.1:18082/',b=await connect(url,1360,820),report={url};
const settle=()=>b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
async function click(selector){
 await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await settle();
 const hit=await b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e===h||e.contains(h);})()`);
 assert(hit,'Occluded click: '+selector);await b.click(selector);await settle();
}
const routeId=()=>b.evaluate('document.querySelector(".enter-flight").dataset.routeId');
const viewport=()=>b.evaluate('JSON.stringify([...document.querySelectorAll("[data-city-id] circle:last-of-type")].map(e=>[e.getAttribute("cx"),e.getAttribute("cy")]))');
async function english(){assert.deepEqual(await b.evaluate('document.body.innerText.split("\\n").filter(s=>/\\p{Script=Han}/u.test(s))'),[]);assert.deepEqual(await b.evaluate('window.__flightSim.missingTranslations()'),[]);}
try{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',120000);
 if(await b.evaluate('document.documentElement.lang!=="zh-CN"'))await click('.language-switch');
 await click('[data-stage-id=airline]');await b.waitFor('!!document.querySelector(".world-route-map")');
 if(await b.evaluate('!!JSON.parse(localStorage.getItem("pilot-sim.airline-map.v1"))?.bounds'))await click('.map-zoom');
 assert.equal(await b.evaluate('document.querySelectorAll(".airline-mode-tabs,[data-airline-mode]").length'),0);
 async function focused(){
  const pins=await b.evaluate(`(()=>{
   const panel=document.querySelector('.route-panel').getBoundingClientRect();
   return [...document.querySelectorAll('[data-pin] circle:last-of-type')].filter(el=>{
    const r=el.getBoundingClientRect();return r.left>=0&&r.right<panel.left&&r.top>=0&&r.bottom<innerHeight;
   }).length;
  })()`);
  assert.equal(pins,2,'Both endpoints must fit beside the panel');
 }
 for(const airport of AIRPORTS){
  await chooseMapAirport(b,airport.id);
  assert.equal(await b.evaluate('document.querySelector(".practice-entry").dataset.selectedAirport'),airport.id);
  assert.equal(await b.evaluate('document.querySelectorAll(".practice-entry [data-level-id]").length'),2);
 }
 await click('[data-route-slot=origin]');
 await click('.airport-search input');
 await b.send('Input.insertText',{text:'成都'});
 await b.waitFor('!!document.querySelector("[data-airport-option=shuangliu]")');
 await click('[data-airport-option=shuangliu]');
 assert(await b.evaluate('document.querySelector("[data-city-id=shanghai]").dataset.reachable==="true"'));
 await click('[data-city-id=shanghai] circle:last-of-type');
 assert.equal(await b.evaluate('document.querySelectorAll("[data-airport-option]").length'),2);
 await click('[data-airport-option=hongqiao]');
 assert.equal(await routeId(),'ctu-sha');await focused();
 await b.screenshot(`${evidence}/desktop-zh.png`);
 await click('.language-switch');await english();await settle();
 await click('[data-route-slot=origin]');assert.equal(await b.evaluate('document.querySelectorAll("[data-set-endpoint]").length'),0);
 for(const route of AIRLINE_ROUTES){await chooseMapAirport(b,route.origin);await chooseMapAirport(b,route.destination);assert.equal(await routeId(),route.id);await focused();}
 report.routes=AIRLINE_ROUTES.length;console.log(AIRLINE_ROUTES.length+' routes and automatic focus passed');
 await click('.map-zoom');
 // Keyboard and pointer selection use the same alternating endpoint flow.
 await b.evaluate('document.querySelector("[data-city-id=new-york]").focus()');await b.key('Enter','Enter');await b.key('Enter','Enter','keyUp');await settle();assert(await b.evaluate('!!document.querySelector("[data-airport-option=jfk]")'));await click('[data-airport-option=jfk]');assert.equal(await b.evaluate('document.querySelector(".practice-entry").dataset.selectedAirport'),'jfk');
 await click('[data-airport-id=lax] circle:last-of-type');assert.equal(await routeId(),'jfk-lax');await click('.swap-airports');assert.equal(await routeId(),'lax-jfk');
 await focused();const detail=await viewport();await click('.map-zoom');assert.notEqual(await viewport(),detail);
 await b.screenshot(`${evidence}/desktop-en.png`);
 for(const [width,height]of[[844,390],[700,390]]){
  await b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await settle();
  for(const ap of AIRPORTS){await chooseMapAirport(b,ap.id);assert.equal(await b.evaluate('document.querySelector(".practice-entry").dataset.selectedAirport'),ap.id);}
  await click('.practice-entry summary');
  for(const action of ['takeoff','landing']){
   const sel='.practice-entry [data-level-id$="-'+action+'"]';
   await b.evaluate(`document.querySelector('${sel}').scrollIntoView({block:'nearest'})`);await settle();
   assert(await b.evaluate(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect();return r.top>=0&&r.bottom<=document.querySelector('.enter-flight').getBoundingClientRect().top;})()`));
  }
  await click('.practice-entry summary');
  await b.evaluate('document.querySelector(".enter-flight").scrollIntoView({block:"nearest"})');await settle();
  const rect=await b.evaluate('document.querySelector(".enter-flight").getBoundingClientRect().toJSON()');assert(rect.top>=0&&rect.bottom<=height&&rect.right<=width);await english();await b.screenshot(`${evidence}/${width}-en.png`);await click('.language-switch');await b.screenshot(`${evidence}/${width}-zh.png`);await click('.language-switch');
 }
 await b.send('Emulation.setDeviceMetricsOverride',{width:1360,height:820,deviceScaleFactor:1,mobile:false});await settle();
 await click('[data-route-slot=origin]');await chooseMapAirport(b,'xiaoshan');const plannedRoute=await routeId();
 for(const id of['xiaoshan-takeoff','xiaoshan-landing']){
  await chooseAirportPractice(b,id);await b.waitFor(`window.__flightSim.snapshot().levelId===${JSON.stringify(id)}&&!!document.querySelector('.briefing-card')`,120000);
  await b.screenshot(`${evidence}/${id}-brief.png`);await click('.level-menu-button');await b.waitFor('!!document.querySelector(".world-route-map")');assert.equal(await routeId(),plannedRoute);assert.equal(await b.evaluate('document.querySelector(".practice-entry").dataset.selectedAirport'),'xiaoshan');
 }
 await click('.enter-flight');await b.waitFor(`window.__flightSim.snapshot().levelId===${JSON.stringify(plannedRoute)}&&!!document.querySelector('.briefing-card')`,120000);report.actualBriefing=await b.evaluate('window.__flightSim.snapshot().levelId');
 await click('.edit-route');
 assert.equal(await routeId(),plannedRoute);
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(report.errors,[]);report.passed=true;console.log('Unified map: '+AIRLINE_ROUTES.length+' routes, multi-airport cities, EN/ZH, 3 landscape sizes, both practices and route return passed');
}catch(e){report.error=e.message;await b.screenshot(`${evidence}/failed.png`).catch(()=>{});throw e;}
finally{await writeEvidence(`${evidence}/browser.json`,JSON.stringify(report,null,2));await b.close();}
