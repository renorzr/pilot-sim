import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
const output = await evidenceDirectory('check-hongkong-menu-ui', 'hongkong');
import assert from 'node:assert/strict';
import{connect}from'./cdp.mjs';import{chooseMapAirport}from'./airport-selection.mjs';
const url=process.argv[2],b=await connect(url,1280,800),report={url,history:{}};
const retired=[
 {id:'hongkong-2010-v1-landing',en:'Hong Kong · 2010 RWY 07L approach',zh:'香港 · 2010 年 07L 进近'},
 {id:'hongkong-2010-v1-takeoff',en:'Hong Kong · 2010 RWY 07L departure',zh:'香港 · 2010 年 07L 起飞'},
];
async function checkHistory(language){
 const menu=await b.evaluate(`({
  language:document.documentElement.lang,
  text:document.querySelector('.level-select').innerText,
  entries:[...document.querySelectorAll('.level-grid [data-level-id]')].map(tile=>({
   id:tile.dataset.levelId,title:tile.querySelector('strong').textContent
  }))
 })`);
 assert.equal(menu.language,language==='zh'?'zh-CN':'en');
 for(const entry of retired){
  assert(!menu.entries.some(tile=>tile.id===entry.id),entry.id);
  assert(!menu.text.includes(entry[language]),entry[language]);
 }
 const cx780=menu.entries.find(tile=>tile.id==='history-cx780');
 assert.match(cx780?.title??'',language==='zh'?/国泰780/:/Cathay 780/);
 report.history[language]=menu.entries;
}
async function click(selector){await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await b.click(selector);}
try{
 await b.waitFor('!!document.querySelector(".stage-tabs")&&!!window.__flightSim',60000);
 if(await b.evaluate('document.documentElement.lang!=="en"'))await click('.language-switch');
 await click('[data-stage-id="history"]');
 await checkHistory('en');
 await click('.language-switch');await checkHistory('zh');await click('.language-switch');
 await click('[data-level-id="history-cx780"]');
 await b.waitFor('!!document.querySelector(".enter-level:not(:disabled)")');
 await click('.enter-level');
 await b.waitFor('!!document.querySelector(".briefing-card .primary-button:not(:disabled)")',60000);
 await click('.briefing-card .primary-button');
 await b.waitFor('window.__flightSim.snapshot().playing&&window.__flightSim.snapshot().time>0',25000);
 report.cx780=await b.evaluate(`(()=>{
  const state=window.__flightSim.snapshot();
  return {id:state.levelId,layout:state.airportLayout.layoutId,runway:state.runwayId,time:state.time};
 })()`);
 assert.equal(report.cx780.id,'history-cx780');
 assert.equal(report.cx780.layout,'vhhh/2010-v2');
 assert.equal(report.cx780.runway,'07L');
 await click('.level-menu-button');await click('[data-stage-id="airline"]');
 if(!await b.evaluate('!!document.querySelector("[data-city-id=hong-kong] circle:last-of-type")'))await click('.map-zoom');
 report.globalMarkersBeforeSelection=await b.evaluate('document.querySelectorAll("[data-city-id=hong-kong]").length');assert.equal(report.globalMarkersBeforeSelection,1);
 await click('[data-route-slot="origin"]');await chooseMapAirport(b,'hongkong');await b.waitFor('!!document.querySelector("[data-practice-runway]")');
 const read=()=>b.evaluate('({language:document.documentElement.lang,text:document.querySelector(".map-airport-card").innerText,options:[...document.querySelector("[data-practice-runway]").options].map(o=>({id:o.value,text:o.textContent})),markers:document.querySelectorAll("[data-city-id=hong-kong]").length,missing:window.__flightSim.missingTranslations(),scripts:[...document.scripts].filter(s=>s.type==="module").map(s=>s.src)})');
 report.english=await read();assert.equal(report.english.options.length,6);
 assert.deepEqual(report.english.options.map(o=>o.id).sort(),['07C','07L','07R','25C','25L','25R']);
 assert(report.english.options.every(o=>/3800\s*m/.test(o.text)&&!o.text.includes('4225')));
 assert(!/\p{Script=Han}/u.test(report.english.text));assert.deepEqual(report.english.missing,[]);
 await b.screenshot(`${output}/final-menu-en.png`);await click('.language-switch');report.chinese=await read();assert(report.chinese.text.includes('香港'));await b.screenshot(`${output}/final-menu-zh.png`);await click('.language-switch');
 report.practices=await b.evaluate(`[...document.querySelectorAll('.airport-practice-actions [data-level-id]:not(:disabled)')].map(button=>button.dataset.levelId)`);
 for(const id of ['hongkong-takeoff','hongkong-landing'])assert(report.practices.includes(id),id);
 await click('[data-route-slot="destination"]');await chooseMapAirport(b,'changi');
 await b.waitFor('!!document.querySelector("[data-route-id=hkg-sin]:not(:disabled)")');
 report.route='hkg-sin';
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error');assert.deepEqual(report.errors,[]);console.log(JSON.stringify(report));
}catch(error){
 report.failure=error.message;
 report.browser=await b.evaluate(`({
  text:document.body.innerText.slice(0,1200),
  city:window.__flightSim?.stats()?.city,
  resources:performance.getEntriesByType('resource').filter(entry=>entry.name.includes('hongkong')).map(entry=>({
   url:entry.name,status:entry.responseStatus,bytes:entry.encodedBodySize,ms:Math.round(entry.duration)
  }))
 })`).catch(()=>null);
 report.events=b.events.slice(-60);
 throw error;
}finally{await writeEvidence(`${output}/final-menu-report.json`,JSON.stringify(report,null,2));await b.close();}
