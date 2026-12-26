// Run against a local game and a Chromium CDP endpoint (see cdp.mjs).
// Exercise native activation on keyup as well as the input sampled by physics.
import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';

const b=await connect(process.argv[2],1200,750,null,.5);
const sim='window.__flightSim.snapshot()';
const tap=async(code,key=code)=>{
 await b.key(code,key);
 await b.key(code,key,'keyUp');
};
const focused=selector=>b.evaluate(`document.activeElement.matches(${JSON.stringify(selector)})`);
const click=async selector=>{
 await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
 await b.click(selector);
};
async function brake(){
 await b.key('Space',' ');
 try{
  await b.waitFor(sim+'.brake');
  const t=await b.evaluate(sim+'.time');
  await b.waitFor(sim+'.time>'+t+'+.1');
  assert(await b.evaluate(sim+'.brake'));
 }finally{await b.key('Space',' ','keyUp');}
 await b.waitFor('!'+sim+'.brake');
}
try{
 await b.waitFor('window.__flightSim && !!document.querySelector(".stage-tabs")',60000);
 await click('[data-stage-id="training"]');
 await click('[data-level-id="short-landing"]');
 await click('.enter-level');
 await b.waitFor('!!document.querySelector(".flight-card .primary-button:enabled")',60000);
 await click('.flight-card .primary-button');
 await b.waitFor(sim+'.playing && '+sim+'.airborne');
 assert(await focused('body'));

 await click('.task-details summary');
 assert(await focused('body'));
 await brake();
 assert(await b.evaluate('document.querySelector(".task-details").open'));
 // Native Tab reaches retry. Space must not restore its checkpoint.
 await tap('Tab');
 assert(await focused('.stage-retry'));
 await brake();
 assert(!await b.evaluate(sim+'.mission.practice'));
 assert(await focused('body'));

 await b.key('Space',' ');
 await b.key('ArrowRight','ArrowRight');
 await b.waitFor(sim+'.brake && '+sim+'.stickRoll>.1');
 await tap('KeyP','p');
 await b.waitFor('!!document.querySelector(".pause-menu")');
 await tap('Tab');
 assert(await focused('.pause-menu .menu-primary'));
 await b.key('Space',' ','keyUp');
 await b.key('ArrowRight','ArrowRight','keyUp');
 assert(!await b.evaluate(sim+'.playing'));
 await tap('Enter');
 await b.waitFor(sim+'.playing && !'+sim+'.brake && '+sim+'.stickRoll===0');
 assert(await focused('body'));
 await brake();
 console.log('Flight controls retained after expanding details, Tab, pause and resume.');
}finally{await b.close();}
