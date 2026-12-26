import assert from 'node:assert/strict';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';
import {setTimeout as delay} from 'node:timers/promises';

import {chooseAirportPractice} from './airport-selection.mjs';
import {PHASES} from '../game/src/flight.js';
import {t} from '../game/src/i18n/index.js';
import {connect} from './cdp.mjs';
const evidence = await evidenceDirectory('check-approach', 'check-approach');
const url=process.argv[2]||'http://127.0.0.1:18083/';
const mode=process.argv[3];
const lax=mode==='lax-7R'||mode==='lax-default';
const b=await connect(url,mode==='lax-7R'?1280:1024,mode==='lax-7R'?800:640),samples={};
const prefix=`${evidence}/${mode||'physics-full'}`;
const snap=()=>b.evaluate('window.__flightSim.snapshot()');
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
const wait=(condition,timeout)=>b.waitFor(`(()=>{const s=window.__flightSim.snapshot();return ${condition};})()`,timeout);

async function click(selector){
 await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
 await b.click(selector);
}

async function checkChallenge(variant){
 const wait=(expr,timeout)=>b.waitFor(`((s)=>s.result||(${expr}))(window.__flightSim.snapshot())`,timeout);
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
   await click('.goaround-button');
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
}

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
   await click('.goaround-button');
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
async function checkLax(runway){
 const started=Date.now(),elapsed=()=>Math.round((Date.now()-started)/1000);
 async function verify(stage,kind){
  for(const lang of ['zh','en']){
   if(await b.evaluate('document.documentElement.lang.slice(0,2)')!==lang)await b.click('.language-switch');
   await b.waitFor(`document.documentElement.lang.startsWith('${lang}') && !!document.querySelector('.atc-clearance .clearance-values')`);
   const ui=await b.evaluate(`(()=>{
    const text=selector=>document.querySelector(selector).innerText.trim();
    const s=__flightSim.snapshot();
    const atc=document.querySelector('.atc-clearance');
    return {top:text('.current-level-title'),panel:text('.procedure-heading b'),rwy:text('.procedure-heading span'),
     atc:atc.querySelector('strong')?.innerText.trim()??atc.getAttribute('aria-label'),values:text('.clearance-values'),
     id:s.levelId,phase:s.phase,time:s.time,practice:!!s.mission.practice,clearance:s.atc.clearance};
   })()`);
   console.log(elapsed(),stage,lang,ui);
   samples[stage+'-'+lang]=ui;
   const title=lang==='zh'?`12 · 洛杉矶 · ${runway} 进近着陆`:`12 · Los Angeles · Runway ${runway} arrival`;
   assert.equal(ui.id,'lax-landing');
   assert.equal(ui.practice,stage==='retry');
   assert.equal(ui.top,title+(ui.practice?t(' · 阶段练习',lang):''));
   assert.equal(ui.panel,t(PHASES[ui.phase],lang));
   assert.equal(ui.rwy,'RWY '+runway);
   assert.equal(ui.clearance.kind,kind);
   assert.equal(ui.atc,t(ui.clearance.label,lang));
   if(kind==='approach'){
    assert.ok(ui.atc.endsWith(' '+runway));
    assert.ok(ui.values.includes(t('按进近 / 滑翔路径飞行',lang)));
   }
   if(kind==='route'){
    assert.equal(ui.phase,'crosswind');
    assert.equal(ui.clearance.leg,1);
   }
   if(stage==='return')await b.screenshot(`${prefix}-${stage}-${lang}.png`);
  }
 }
 try{
  await b.waitFor('!!document.querySelector(".stage-tabs")',90000);
  await chooseAirportPractice(b,'lax-landing',{runway:runway==='7R'?runway:undefined});
  console.log(elapsed(),'loading LAX');
  await b.waitFor('!!document.querySelector(".flight-card .primary-button:not(:disabled)")',180000);
  console.log(elapsed(),'ready');
  await b.click('[data-view-mode="exterior"]');
  await b.click('.flight-card .primary-button');
  if(await b.evaluate('!!document.querySelector(".skip-intro")'))await b.click('.skip-intro');
  await wait('s.time>.2',60000);
  await verify('approach','approach');
  if(runway==='25R')return;
  await tap('KeyA','a');
  await click('.goaround-button');
  await wait('s.goAround && s.autoPilot && s.atc.clearance.kind==="heading"',15000);
  await verify('climb','heading');
  if(await b.evaluate("document.querySelector('.external-instruments-toggle').ariaPressed==='true'"))await b.click('.external-instruments-toggle');
  const p=await b.evaluate('(()=>{const r=document.querySelector(".fast-forward-button").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()');
  await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});
  await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y-210,button:'left',buttons:1});
  await wait('s.y*3.28084>s.goAroundStartAltitude+320',90000);
  await tap('KeyL','l');
  await wait('s.phase==="crosswind" || s.result',240000);
  await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',buttons:0,clickCount:1});
  // Hold the same crosswind leg for both captures even on slow renderers.
  await tap('KeyP','p');
  await wait('!s.playing && s.atc.clearance.leg===1',30000);
  await verify('return','route');
  await tap('KeyP','p');
  await wait('s.playing',15000);
  await tap('KeyK','k');
  await wait('s.mission.practice && s.playing && s.atc.clearance.leg===1',60000);
  await verify('retry','route');
 }catch(error){
  console.error(await b.evaluate('document.body.innerText.slice(0,850)'));
  console.error('Last LAX stage:',Object.keys(samples).at(-1));
  throw error;
 }finally{
  console.log('elapsed seconds',elapsed());
  await writeEvidence(prefix+'.json',JSON.stringify(samples,null,2));
  await b.close();
 }
}

if(lax){
 await checkLax(mode==='lax-7R'?'7R':'25R');
}else if(mode==='wind-normal'||mode==='wind-strong'){
 await checkWind(mode==='wind-strong');
}else if(!mode||mode==='standard'||mode==='late'){
 await checkChallenge(mode||'standard');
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
