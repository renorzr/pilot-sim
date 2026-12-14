import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';

const url=process.argv[2]||'http://127.0.0.1:18083/',variant=process.argv[3]||'standard';
const evidence=await evidenceDirectory('check-approach','check-approach');
const b=await connect(url,1024,640),samples={};
const snap=()=>b.evaluate('window.__flightSim.snapshot()');
const wait=(expr,timeout)=>b.waitFor(`((s)=>s.result||(${expr}))(window.__flightSim.snapshot())`,timeout);
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
let accelerated=false;
async function accelerate(on){
 if(on===accelerated)return;
 if(!on){await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:0,y:0,button:'left',buttons:0});}
 else{
  const p=await b.evaluate('(()=>{const r=document.querySelector(".fast-forward-button").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()');
  await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});
  await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y-210,button:'left',buttons:1});
 }
 accelerated=on;
}
const click=async selector=>{
 await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
 await b.click(selector);
};
try{
 await b.send('Network.enable');
 await b.waitFor('!!document.querySelector("[data-level-id=ils-approach]")',60000);
 await click('[data-level-id="ils-approach"]');
 await click('.enter-level');
 await b.waitFor('!!document.querySelector(".flight-card .primary-button:not(:disabled)")',90000);
 if(variant==='late')await click('.briefing-config[aria-label="ILS 进近起点"] button:last-child');
 const start=await snap();assert.equal(start.arrival.start,variant);assert(!start.apprArmed&&!start.locCaptured&&!start.gsCaptured);
 await click('.flight-card .primary-button');
 await tap('KeyI','i');await tap('KeyA','a');
 samples.armed=await snap();assert(samples.armed.apprArmed&&!samples.armed.locCaptured&&!samples.armed.gsCaptured);
 if(variant==='late'){
  await wait('s.ilsCapture?.reason',5000);
  samples.late=await snap();assert(!samples.late.locCaptured&&!samples.late.gsCaptured);
  await tap('KeyT','t');
  samples.toga=await snap();assert(samples.toga.goAround&&samples.toga.throttle===1);
  await wait('s.y > '+(samples.toga.y+95),90000);
  await tap('KeyL','l');
  await wait('s.mission.recovery?.stage==="return"',120000);
  samples.return=await snap();assert(samples.return.route?.recovery&&samples.return.approachAttempts.length===1);
 }
 const deadline=Date.now()+480000;
 while(Date.now()<deadline){
  const s=await snap();assert(!s.result,JSON.stringify(s.result));
  if(s.gates.length===2){samples.gates=s;break;}
  if(s.mode==='landing'&&!s.goAround||s.route?.recovery&&s.route.index>=2){
   const speed=s.speed*1.94384;
   if(s.mode==='landing'&&!s.apprArmed)await tap('KeyI','i');
   if(speed<[225,198,183,175][s.flaps])await tap('KeyF','f');
   if(!s.gear&&speed<240)await tap('KeyG','g');
   if(s.z<7400&&!s.spoilersArmed)await tap('KeyB','b');
   if(s.z<7400&&s.autoBrake==='OFF')await tap('KeyM','m');
   if(s.spoilersArmed&&s.gearPosition>.98&&s.flapPosition>3.95&&!s.landingChecklistConfirmed)await tap('KeyC','c');
   if(s.locCaptured&&s.gsCaptured&&!samples.capture)samples.capture=s;
  }
  await accelerate(variant==='late'&&s.mode==='enroute'&&s.route?.index<3);
  if(!accelerated&&s.timeScale===1&&(s.y-2.8)*3.28084>1050)await tap('KeyX','x');
  await new Promise(resolve=>setTimeout(resolve,350));
 }
 assert(samples.capture,'Expected physical LOC and G/S capture');
 assert(samples.gates?.gates.every(g=>g.passed&&!g.preset),JSON.stringify(samples.gates?.gates));
 assert((await b.evaluate('window.__flightSim.stats().calls'))>0);
 await b.screenshot(`${evidence}/${variant}-gates.png`);
 console.log(variant,samples.gates.gates);
}finally{
 await accelerate(false).catch(()=>{});
 samples.last=await snap().catch(()=>null);
 const requests=b.events.filter(e=>['Network.responseReceived','Network.loadingFailed'].includes(e.method))
  .map(e=>({url:e.params.response?.url,status:e.params.response?.status,error:e.params.errorText}));
 await writeEvidence(`${evidence}/${variant}.json`,JSON.stringify({samples,requests},null,2));
 await b.close();
}
