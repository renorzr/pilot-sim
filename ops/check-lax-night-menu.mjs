import {connect} from './cdp.mjs';
import {chooseMapAirport} from './airport-selection.mjs';
import assert from 'node:assert/strict';

const url=new URL(process.argv[2]);
assert(['127.0.0.1','localhost'].includes(url.hostname));
const b=await connect(url.href,1000,620);
const click=async selector=>{
 await b.evaluate(`document.querySelector('${selector}').scrollIntoView({block:"center"})`);
 await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
 await b.click(selector);
};
try{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',90000);
 await click('[data-stage-id=airline]');
 await b.waitFor('!!document.querySelector(".world-route-map")');
 if(process.argv[3]==='retry'){
  await chooseMapAirport(b,'lax');
 }else for(const [airport,code] of [['pudong','pvg'],['hongqiao','sha']]){
  for(const outbound of [true,false]){
   await click('[data-route-slot=origin]');
   await chooseMapAirport(b,outbound?'lax':airport);
   await chooseMapAirport(b,outbound?airport:'lax');
   const route=outbound?'lax-'+code:code+'-lax';
   assert.equal(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId'),route);
   if(await b.evaluate('document.querySelector(".route-events input").checked'))await click('.route-events input');
   assert.equal(await b.evaluate('document.querySelector("[data-lighting=route]").ariaPressed'),'true');
   await click('[data-lighting=route]:last-child');
   await b.waitFor('document.querySelector("[data-lighting=route]:last-child").ariaPressed==="true"');
   console.log(route,'day → night');
  }
 }
 assert.equal(await b.evaluate('document.querySelector("[data-lighting=practice]").ariaPressed'),'true');
 await click('[data-lighting=practice]:last-child');
 await click('[data-level-id=lax-landing]');
 await b.waitFor('document.querySelector(".flight-card .primary-button")?.disabled===false',300000);
 await click('.flight-card .primary-button');
 const skipIntro=async()=>{
  if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');
 };
 await skipIntro();
 const moving='__flightSim.snapshot().time>0';
 await b.waitFor(moving,120000);
 for(const code of ['KeyK','restart']){
  assert.equal(await b.evaluate('__flightSim.snapshot().timeOfDay'),'night');
  await b.waitFor('__flightSim.snapshot().time>6',120000);
  const before=await b.evaluate('__flightSim.snapshot().time');
  if(code==='restart')await b.click('.retry-button');
  else{await b.key(code,'k');await b.key(code,'k','keyUp');}
  const after=await b.evaluate('__flightSim.snapshot().time');
  console.log({before,after});
  assert(after<before);
  await skipIntro();
  await b.waitFor(moving,120000);
  assert.equal(await b.evaluate('__flightSim.snapshot().timeOfDay'),'night');
  console.log(code,'night');
 }
}finally{await b.close();}
