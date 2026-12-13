import {evidenceDirectory} from './qa/run.mjs';
const output = await evidenceDirectory('check-hongkong-menu-ui', 'hongkong');
import assert from 'node:assert/strict';import{writeFile}from'node:fs/promises';
import{connect}from'./cdp.mjs';import{chooseMapAirport}from'./airport-selection.mjs';
const url=process.argv[2],b=await connect(url,1280,800),report={url};
async function click(selector){await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await b.click(selector);}
try{
 await b.waitFor('!!document.querySelector(".stage-tabs")&&!!window.__flightSim',60000);
 if(await b.evaluate('document.documentElement.lang!=="en"'))await click('.language-switch');
 await click('[data-stage-id="airline"]');
 if(!await b.evaluate('!!document.querySelector("[data-city-id=hong-kong] circle:last-of-type")'))await click('.map-zoom');
 report.globalMarkersBeforeSelection=await b.evaluate('document.querySelectorAll("[data-city-id=hong-kong]").length');assert.equal(report.globalMarkersBeforeSelection,1);
 await chooseMapAirport(b,'hongkong');await b.waitFor('!!document.querySelector("[data-practice-runway]")');
 const read=()=>b.evaluate('({language:document.documentElement.lang,text:document.querySelector(".map-airport-card").innerText,options:[...document.querySelector("[data-practice-runway]").options].map(o=>({id:o.value,text:o.textContent})),markers:document.querySelectorAll("[data-city-id=hong-kong]").length,missing:window.__flightSim.missingTranslations(),scripts:[...document.scripts].filter(s=>s.type==="module").map(s=>s.src)})');
 report.english=await read();assert.equal(report.english.options.length,6);
 assert.deepEqual(report.english.options.map(o=>o.id).sort(),['07C','07L','07R','25C','25L','25R']);
 assert(report.english.options.every(o=>/3800\s*m/.test(o.text)&&!o.text.includes('4225')));
 assert(!/\p{Script=Han}/u.test(report.english.text));assert.deepEqual(report.english.missing,[]);
 await b.screenshot(`${output}/final-menu-en.png`);await click('.language-switch');report.chinese=await read();assert(report.chinese.text.includes('香港'));await b.screenshot(`${output}/final-menu-zh.png`);await click('.language-switch');
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error');assert.deepEqual(report.errors,[]);console.log(JSON.stringify(report));
}catch(error){report.failure=error.message;throw error;}finally{await writeFile(`${output}/final-menu-report.json`,JSON.stringify(report,null,2));await b.close();}
