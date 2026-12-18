import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {chooseMapAirport} from './airport-selection.mjs';
import {AIRPORTS} from '../game/src/airports/registry.js';
import {AIRLINE_ROUTES} from '../game/src/missions/catalog.js';

const base=new URL(process.argv[2]);
assert(['localhost','127.0.0.1'].includes(base.hostname));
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
 for(const {id} of AIRPORTS){
  await click('[data-route-slot=origin]');
  await chooseMapAirport(b,id);
  for(const mode of ['takeoff','landing']){
   assert(await b.evaluate(`!!document.querySelector('[data-level-id="${id}-${mode}"]:enabled')`),id+' '+mode);
  }
  await toggle('practice');
  console.log(id,'practice');
  for(const route of AIRLINE_ROUTES.filter(r=>r.origin===id)){
   await click('[data-route-slot=destination]');
   await chooseMapAirport(b,route.destination);
   assert.equal(await b.evaluate('document.querySelector(".enter-flight:enabled")?.dataset.routeId'),route.id);
   await toggle('route');
   console.log(route.id,'route');
  }
 }
}finally{await b.close();}
