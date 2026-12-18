import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {chooseMapAirport} from './airport-selection.mjs';
import {AIRPORTS} from '../game/src/airports/registry.js';
import {AIRLINE_ROUTES} from '../game/src/missions/catalog.js';

const base=new URL(process.argv[2]);
assert(['localhost','127.0.0.1'].includes(base.hostname));
const requested=process.argv.slice(3);
const routes=requested.length?AIRLINE_ROUTES.filter(r=>requested.includes(r.id)):AIRLINE_ROUTES;
if(requested.length)assert.equal(routes.length,requested.length);
const b=await connect(base.href,1440,900);
async function click(selector){
 await b.evaluate(`document.querySelector('${selector}').scrollIntoView({block:"center"})`);
 await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
 await b.click(selector);
}
async function toggle(scope){
 const selector='[data-lighting='+scope+']';
 const pressed=s=>`document.querySelector('${s}')?.ariaPressed==="true"`;
 assert(await b.evaluate(pressed(selector)),scope+' should default to day');
 await click(selector+':last-child');
 await b.waitFor(pressed(selector+':last-child'));
 await click(selector);
 await b.waitFor(pressed(selector));
}
try{
 await b.waitFor('!!document.querySelector(".stage-tabs")',90000);
 await click('[data-stage-id=airline]');
 await b.waitFor('!!document.querySelector(".world-route-map")');
 for(const {id} of AIRPORTS.filter(a=>routes.some(r=>r.origin===a.id))){
  await click('[data-route-slot=origin]');
  await chooseMapAirport(b,id);
  for(const mode of ['takeoff','landing']){
   assert(await b.evaluate(`!!document.querySelector('[data-level-id="${id}-${mode}"]:enabled')`),id+' '+mode);
  }
  await toggle('practice');
  console.log(id,'practice');
  for(const route of routes.filter(r=>r.origin===id)){
   await click('[data-route-slot=destination]');
   await chooseMapAirport(b,route.destination);
   assert.equal(await b.evaluate('document.querySelector(".enter-flight:enabled")?.dataset.routeId'),route.id);
   const events='.route-events input';
   const random='document.querySelectorAll("[data-lighting=route]:disabled").length===2';
   await b.waitFor(random);
   const label='document.querySelector("[data-lighting=route]").parentElement.querySelector("span").textContent';
   assert.equal(await b.evaluate(label),await b.evaluate('document.documentElement.lang==="en"')?'Random time of day':'时段随机');
   await click(events);
   await toggle('route');
   await click('[data-lighting=route]:last-child');
   await click(events);
   await b.waitFor(random);
   await click(events);
   await b.waitFor('document.querySelector("[data-lighting=route]:last-child:enabled")?.ariaPressed==="true"');
   await click('[data-lighting=route]');
   await click(events);
   console.log(route.id,'route');
  }
 }
 await b.send("Emulation.setDeviceMetricsOverride",{width:1000,height:620,deviceScaleFactor:1,mobile:false});
 const english=await b.evaluate('document.documentElement.lang==="en"');
 await click(".language-switch");
 const text=english?"时段随机":"Random time of day";
 await b.waitFor('document.querySelector("[data-lighting=route]:disabled")?.parentElement.innerText.includes('+JSON.stringify(text)+")");
 console.log("alternate language",text);
}finally{await b.close();}
