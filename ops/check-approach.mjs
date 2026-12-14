import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

import {connect} from './cdp.mjs';
const evidence = await evidenceDirectory('check-approach', 'check-approach');
const url=process.argv[2]||'http://127.0.0.1:18083/';
const b=await connect(url,1024,640),samples={};
const mode=process.argv[3];
const prefix=`${evidence}/${mode||'physics-full'}`;
const snap=()=>b.evaluate('window.__flightSim.snapshot()');
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
const wait=(condition,timeout)=>b.waitFor(`(()=>{const s=window.__flightSim.snapshot();return ${condition};})()`,timeout);

async function checkWind(strong){
 const lesson=strong?'crosswind':'ils-approach',timeline=[];
 const started=Date.now();
 let sampler,reading=false;
 try{
  await b.waitFor('!!window.__flightSim && !!document.querySelector(".stage-tabs")',60000);
  await b.evaluate(`document.querySelector('[data-level-id="${lesson}"]').scrollIntoView({block:"nearest"})`);
  await b.click(`[data-level-id="${lesson}"]`);
  await b.click('.enter-level');
  await b.waitFor('!!document.querySelector(".flight-card .primary-button:not(:disabled)")',60000);
  assert.equal((await snap()).levelId,lesson);
  samples.readySeconds=(Date.now()-started)/1000;
  await b.click('.flight-card .primary-button');
  await tap('KeyI','i');await tap('KeyA','a');
  await wait('s.autoPilot && s.apprArmed && s.time>1');
  await tap('KeyX','x');
  sampler=setInterval(async()=>{
   if(reading)return;
   reading=true;
   try{
    const row=await b.evaluate(`(()=>{const s=window.__flightSim.snapshot();return {
     time:s.time,wind:s.airData.wind,strength:s.airData.approachWindStrength,loc:s.locDeviation,gs:s.glideDeviation,
     ias:s.airData.ias*1.94384,warning:s.warning,visible:document.querySelector('.instruction')?.textContent}})()`);
    timeline.push(row);
   }catch(e){samples.readError=e.message;}
   finally{reading=false;}
  },500);
  await wait('s.locCaptured',60000);
  await tap('KeyG','g');await tap('KeyB','b');await tap('KeyM','m');await tap('KeyM','m');
  for(const [flaps,limit] of [[1,229],[2,199],[3,184],[4,176]].slice(0,strong?3:4)){
   await wait(`s.speed*1.94384<${limit}`,60000);
   await tap('KeyF','f');
   assert.equal((await snap()).flaps,flaps);
  }
  await wait('s.gearPosition>.98 && Math.abs(s.flapPosition-s.landingConfig)<.05',30000);
  await tap('KeyC','c');assert((await snap()).landingChecklistConfirmed);
  await wait('s.autoPilot && s.locCaptured && s.gsCaptured',60000);
  samples.captured=await snap();
  if(strong){
   const deadline=performance.now()+90000;
   while(!samples.deviation&&performance.now()<deadline){
    samples.deviation=await b.evaluate(`(()=>{
     const s=window.__flightSim.snapshot(),visible=document.querySelector('.instruction')?.textContent;
     return s.airData.approachWindStrength>5&&s.approachMonitor?.speed.active&&
      /指示空速超差|indicated airspeed out of tolerance/.test(visible)?{...s,visible}:null;
    })()`);
    if(!samples.deviation)await delay(200);
   }
   assert(samples.deviation,'Sustained IAS excursion never appeared in the cockpit status');
   await tap('KeyT','t');
   await wait('s.goAround && s.positiveClimbCalled && s.verticalSpeed>1 && !s.approachMonitor',25000);
   await tap('KeyG','g');
   await wait('s.goAround && s.verticalSpeed>1 && s.gearPosition<.02 && s.y>s.goAroundStartAltitude/3.28084+60',30000);
   samples.goAround=await snap();
   assert(!samples.goAround.locCaptured&&!samples.goAround.gsCaptured);
   console.log('Crosswind: sustained IAS deviation at',samples.deviation.time.toFixed(1),'s, TOGA and positive climb verified.');
  }else{
   await wait('s.gates.some(g=>g.height===1000)',180000);
   samples.gate1000=await snap();
   assert(samples.gate1000.autoPilot&&samples.gate1000.gates.find(g=>g.height===1000).passed);
   await wait('s.gates.some(g=>g.height===500)',90000);
   samples.gate500=await snap();
   assert(samples.gate500.autoPilot&&samples.gate500.gates.find(g=>g.height===500).passed);
   assert(timeline.some(row=>row.strength>.5));
   console.log('ILS: AP1 / LOC / G/S active and both stable gates passed in the seeded wind.');
  }
  const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||(e.method==='Log.entryAdded'&&e.params.entry.level==='error'));
  assert.deepEqual(errors,[]);
 }finally{
  clearInterval(sampler);
  try{samples.last=await snap();samples.browserErrors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||(e.method==='Log.entryAdded'&&e.params.entry.level==='error'));}catch{}
  await writeEvidence(`${prefix}-progress.json`,JSON.stringify({url,lesson,elapsedSeconds:(Date.now()-started)/1000,samples,timeline},null,2));
  await b.close();
 }
}
if(mode==='wind-normal'||mode==='wind-strong'){
 await checkWind(mode==='wind-strong');
}else{

try{
 await b.waitFor('window.__flightSim && !document.querySelector(".primary-button").disabled',30000);
 assert.equal((await snap()).scenario,'full');assert.equal((await snap()).autoPilot,false);
 await b.screenshot(`${prefix}-briefing.png`);
 await b.click('.flight-card .primary-button');
 await tap('KeyI','i');await tap('KeyA','a');
 await b.waitFor('window.__flightSim.snapshot().locCaptured && window.__flightSim.snapshot().gsCaptured',30000);
 await b.click('[aria-label="目标速度增加"]');
 assert.equal((await snap()).speedMode,'selected');
 await b.click('.fcu-label');assert.equal((await snap()).speedMode,'managed');
 await tap('KeyF','f');assert.equal((await snap()).flaps,2);
 await tap('KeyG','g');await tap('KeyB','b');await tap('KeyM','m');await tap('KeyM','m');
 await b.waitFor('window.__flightSim.snapshot().speed*1.94384<185',30000);
 await tap('KeyF','f');assert.equal((await snap()).flaps,3);
 await b.waitFor('window.__flightSim.snapshot().speed*1.94384<177',30000);
 await tap('KeyF','f');assert.equal((await snap()).flaps,4);
 await b.waitFor('window.__flightSim.snapshot().gearPosition>.98 && window.__flightSim.snapshot().flapPosition>3.95',30000);
 await tap('KeyC','c');assert.equal((await snap()).landingChecklistConfirmed,true);
 await b.screenshot(`${prefix}-ils.png`);
 samples.configured=await snap();
 await tap('KeyX','x');assert.equal((await snap()).timeScale,2);
 console.log('APPR/ILS, FCU speed, timed flaps/gear, checklist and 2x verified.');
 await b.waitFor('window.__flightSim.snapshot().gates.some(g=>g.height===1000)',240000);
 await b.waitFor('window.__flightSim.snapshot().timeScale===1');
 samples.gate1000=await snap();assert(samples.gate1000.gates.find(g=>g.height===1000).passed);
 assert.equal(samples.gate1000.timeScale,1);
 await b.screenshot(`${prefix}-1000.png`);
 console.log('Full approach: 1000 ft gate stable; normal time restored.');
 await b.waitFor('window.__flightSim.snapshot().gates.some(g=>g.height===500)',120000);
 samples.gate500=await snap();assert(samples.gate500.gates.find(g=>g.height===500).passed);
 await b.waitFor('!window.__flightSim.snapshot().autoPilot && (window.__flightSim.snapshot().y-2.8)*3.28084<200',60000);
 console.log('500 ft gate stable; AP disconnected below 200 ft.');
 await b.waitFor('(window.__flightSim.snapshot().y-2.8)*3.28084<32',50000);
 await b.key('ShiftLeft','Shift');await b.key('ArrowDown','ArrowDown');
 await b.waitFor('window.__flightSim.snapshot().pitch>.09 || window.__flightSim.snapshot().landed',15000);
 await b.key('ArrowDown','ArrowDown','keyUp');await b.key('ShiftLeft','Shift','keyUp');
 await tap('KeyZ','z');
 await b.waitFor('window.__flightSim.snapshot().landed || window.__flightSim.snapshot().result',30000);
 let s=await snap();assert.equal(s.landed,true,JSON.stringify(s.result));
 await tap('KeyV','v');
 await b.waitFor('window.__flightSim.snapshot().speed*1.94384<70',30000);await tap('KeyV','v');
 await b.waitFor('window.__flightSim.snapshot().result',30000);
 samples.landing=await snap();assert.equal(samples.landing.result.title,'平安落地');assert(samples.landing.result.success);
 await b.screenshot(`${prefix}-result.png`);
 console.log('Complete full approach and manual landing passed:',samples.landing.result.score);

 const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||(e.method==='Log.entryAdded'&&e.params.entry.level==='error'));
 assert.deepEqual(errors,[]);
 await writeEvidence(`${prefix}-check.json`,JSON.stringify({url,viewport:{width:1024,height:640},samples,errors},null,2));
 console.log('A320 landing browser checks passed; run check-goaround.mjs separately.');
}finally{await writeEvidence(`${prefix}-progress.json`,JSON.stringify({url,samples},null,2));await b.close();}
}
