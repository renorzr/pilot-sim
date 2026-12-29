import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';

import {connect} from './cdp.mjs';
import {setLanguage,t} from '../game/src/i18n/index.js';
import {historyCovers,trainingCovers,trainingOrder,trainingStages} from '../game/src/missions/menu-catalog.js';
import {taxiRange,TAXI_SPEED_POLICY} from '../game/src/missions/taxi-speed.js';
import {KT} from '../game/src/sim/constants.js';
import {LEVELS,TRAINING_MISSIONS,HISTORICAL_MISSIONS} from '../game/src/missions/catalog.js';
import {emergencyIds,flyEmergency} from './check-emergency-training.mjs';
const evidence = await evidenceDirectory('check-levels', 'check-levels');
const url=process.argv[2]||'http://127.0.0.1:18083/',mode=process.argv[3]||'menu';
const started=Date.now(),compact=process.argv.includes('--compact');
const portrait={width:390,height:844,deviceScaleFactor:2};
const viewport=process.argv.includes('--portrait')?portrait:
 {width:compact?800:1024,height:compact?500:640,deviceScaleFactor:process.argv.includes('--swiftshader')?.5:1};
const b=await connect(url,viewport.width,viewport.height,null,viewport.deviceScaleFactor),samples={};
const snap=()=>b.evaluate('window.__flightSim.snapshot()');
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
const choose=async id=>{
 if(!await b.evaluate('!!document.querySelector(".level-select")'))await b.click('.level-menu-button');
 await b.evaluate(`document.querySelector('[data-level-id="${id}"]').scrollIntoView({block:'nearest'})`);await b.click(`[data-level-id="${id}"]`);await b.click('.enter-level');
 await waitForBriefing(id);assert.equal((await snap()).levelId,id);
};
const start=async()=>{await b.evaluate('document.querySelector(".flight-card .primary-button").scrollIntoView({block:"nearest"})');await b.click('.flight-card .primary-button');};
async function takeoff(){
 await start();await tap('KeyF','f');await b.advanceThrust();assert.equal((await snap()).throttle,1);
 await b.waitFor('window.__flightSim.snapshot().speed*1.94384>=125',120000);
 await b.key('ArrowDown','ArrowDown');await b.waitFor('window.__flightSim.snapshot().pitch>.195',20000);
 await b.key('ArrowDown','ArrowDown','keyUp');
 await b.waitFor('window.__flightSim.snapshot().airborne && window.__flightSim.snapshot().verticalSpeed>.5',30000);await tap('KeyG','g');
}
async function taxiSpeed(){
 await choose('taxi');
 const briefing=await b.evaluate('document.querySelector(".briefing-card").innerText');
 assert(briefing.includes(taxiRange));
 await b.screenshot(evidence+'/taxi-briefing.png');
 await start();
 await b.waitFor('window.__flightSim.snapshot().playing');
 if(process.argv.includes('--swiftshader')){
  // Use the normal overhead view to keep the ground in frame on software GL.
  await b.click('[data-view-mode=exterior]');
  const p=await b.evaluate(`(()=>{
   for(let y=90;y<innerHeight-50;y+=20)for(let x=100;x<innerWidth-30;x+=20)
    if(document.elementFromPoint(x,y)?.classList.contains('external-camera-input'))return {x,y};
  })()`);
  assert(p);
  await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});
  await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y+230,button:'left',buttons:1});
  await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y+230,button:'left',buttons:0,clickCount:1});
 }
 // Continue straight through the first bend to exercise recovery off route.
 await b.key('KeyW','w');
 await b.waitFor('window.__flightSim.snapshot().throttle>=.17');
 await b.key('KeyW','w','keyUp');
 const deadline=Date.now()+180000;
 while(Date.now()<deadline){
  const frame=await b.evaluate(`(()=>{
   const sim=window.__flightSim,s=sim.snapshot(),a=sim.audioStats(),line=s.radio.active;
   if(s.result)return {failure:s.result.title};
   if(line?.event!=='ground-speed'||line.role!=='tower'||a.radioClip!==line.clip||!a.radioEffect)return null;
   return {time:s.time,gs:s.airData.groundSpeed*${KT},clip:a.radioClip,rms:a.radioSignalRms,
    caption:document.querySelector('.radio-caption.tower')?.innerText};
  })()`);
  assert(!frame?.failure,frame?.failure);
  if(frame?.caption&&frame.rms>0){samples.warning=frame;break;}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert(samples.warning?.gs>TAXI_SPEED_POLICY.reminderKt,'Expected audible tower warning above the GS limit');
 assert(samples.warning.caption.includes(taxiRange));
 assert.match(samples.warning.caption,/减速|reduce speed/i);
 await b.screenshot(evidence+'/taxi-warning.png');
 await b.waitFor('window.__flightSim.snapshot().taxiAssessment?.penalty>0',60000);
 await tap('KeyZ','z');
 await b.key('Space',' ');
 await b.waitFor('window.__flightSim.snapshot().airData.groundSpeed<.05',30000);
 const stopped=await snap();
 await b.key('Space',' ','keyUp');
 assert(stopped.brake&&!stopped.result&&!stopped.ground.speedReminderSeconds);
 assert.equal(stopped.taxiAssessment.penalty,TAXI_SPEED_POLICY.points);
 assert.equal(stopped.taxiAssessment.events.length,1);
 assert(!stopped.radio.pending.some(line=>line.event==='ground-speed'));
 samples.stopped={time:stopped.time,gs:stopped.airData.groundSpeed*KT,assessment:stopped.taxiAssessment};
 await b.screenshot(evidence+'/taxi-stopped.png');
 console.log('Taxi warning and braking',samples,(Date.now()-started)/1000,'s');
}
const waitForCenteredTile=()=>b.waitFor(`(()=>{
 const center=e=>e.getBoundingClientRect().x+e.getBoundingClientRect().width/2;
 return Math.abs(center(document.querySelector('.level-grid'))-center(document.querySelector('.level-tile.selected')))<1;
})()`);
async function flightReturn(){
 await b.send('Emulation.setDeviceMetricsOverride',{width:740,height:370,deviceScaleFactor:1,mobile:false});
 const click=async selector=>{
  await b.waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
  await b.evaluate('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"nearest"})');
  await b.click(selector);
 };
 const position=()=>b.evaluate(`[document.querySelector('.category-list [aria-pressed=true]').textContent,
  document.querySelector('.level-tile.selected').dataset.levelId,
  document.querySelector('.level-grid').scrollLeft,document.querySelector('.detail-scroll').scrollTop]`);
 await click('.category-list button:first-child');
 await click('[data-level-id=takeoff]');
 await waitForCenteredTile();
 await b.evaluate('document.querySelector(".detail-scroll").scrollBy(0,48)');
 await b.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
 const before=await position();
 assert(before[2]>=0);
 const maxScroll=await b.evaluate('document.querySelector(".detail-scroll").scrollHeight-document.querySelector(".detail-scroll").clientHeight');
 assert.equal(before[3],Math.min(48,maxScroll));
 await click('.practice');await click('.confirm-panel .menu-primary');
 await b.waitFor('!document.querySelector(".entry-transition")&&!!document.querySelector(".briefing-card .primary-button:enabled")');
 assert.equal((await snap()).mission.practice,true);
 await start();await b.waitFor('window.__flightSim.snapshot().playing');
 await click('.level-menu-button');await b.waitFor('!!document.querySelector(".catalog")');
 assert.deepEqual(await position(),before);
 await click('.enter-level');await click('.confirm-panel footer button:first-child');
 assert.deepEqual(await position(),before);
 await click('.enter-level');await click('.confirm-panel .menu-primary');
 await b.waitFor('!document.querySelector(".entry-transition")&&!!document.querySelector(".briefing-card .primary-button:enabled")');
 assert.equal((await snap()).mission.practice,false);
 console.log('Practice, flight return and switch confirmation OK',before);
 await takeoff();
 await b.waitFor('!!document.querySelector(".level-result .next-level")',120000);
 samples.takeoff=await snap();assert(samples.takeoff.result.levelCleared);
 await click('.replay-menu');await b.waitFor('!!document.querySelector(".catalog")');
 assert.deepEqual(await position(),before);
 await b.waitFor('!!document.querySelector("[data-level-id=takeoff] .tile-stars")');
 const best=await b.evaluate('JSON.parse(localStorage.getItem("pilot-sim.training.v1")).levels.takeoff');
 assert((await b.evaluate('document.querySelector(".detail-scroll").innerText')).includes(t(`本机最高 ${best.bestScore} 分 · ${best.stars} 星`)));
 await b.screenshot(evidence+'/flight-return.png');
 await click('.category-list button:first-child');
 assert(await b.evaluate('!!document.querySelector("[data-level-id=taxi] .tile-recommended")'));
 await click('.category-list button:last-child');
 await click('.menu-home');await click('[data-stage-id=records]');await click('.log-completed button');
 assert.equal((await position())[1],'takeoff');
 console.log('Scored takeoff, result return and explicit logbook navigation OK');
}
async function waitForBriefing(id){
 const start=Date.now();
 let lastChange=start,previous='',lastReport=0;
 while(Date.now()-start<300000){
  const {ready,progress,error}=await b.evaluate(`(()=>{
   const card=document.querySelector('.briefing-card');
   return {ready:!document.querySelector('.entry-transition')&&!!card?.querySelector('.primary-button:enabled'),
    progress:card?.querySelector('.airport-loading')?.innerText,
    error:document.querySelector('.cloud-menu [role=alert]')?.textContent||
     card?.querySelector('.primary-button:disabled')&&!card.querySelector('.airport-loading')&&card.querySelector('.card-description')?.textContent};
  })()`);
  if(error)throw Error(id+' '+error);
  if(ready)return;
  const now=Date.now();
  if(progress!==previous){
   previous=progress;lastChange=now;
   if(progress&&now-lastReport>10000){
    console.log(id,now-start,progress.replaceAll('\n',' '));lastReport=now;
   }
  }
  if(now-lastChange>60000)break;
  await new Promise(resolve=>setTimeout(resolve,300));
 }
 throw Error(id+' briefing not ready: '+previous);
}
async function historyLogbookReturn(level){
 // Record a genuine start, then make the event invisible in the saved category.
 await b.click('.enter-level');
 await waitForBriefing(level.id);
 await start();
 await b.waitFor('window.__flightSim.snapshot().playing');
 await b.click('.level-menu-button');
 await b.waitFor('!!document.querySelector(".page-history")');
 const other=level.category==='历史改编'?2:3;
 await b.click('.category-list button:nth-child('+other+')');
 await b.waitFor(`!document.querySelector('[data-level-id="${level.id}"]')`);
 await b.click('.menu-home');
 await b.click('[data-stage-id=records]');
 await b.waitFor(`document.querySelector('.log-starts button')?.textContent.includes(${JSON.stringify(t(level.title))})`);
 await b.evaluate('document.querySelector(".log-starts button").scrollIntoView({block:"center"})');
 await b.click('.log-starts button');
 await b.waitFor(`document.querySelector('.level-tile.selected')?.dataset.levelId==='${level.id}'`);
 await waitForCenteredTile();
 assert(await b.evaluate('document.querySelector(".category-list button").ariaPressed==="true"'));
 assert.equal(await b.evaluate('document.querySelector(".detail-scroll h2").textContent'),t(level.title));
 console.log(level.id,'logbook target overrides saved filter OK');
}
async function catalogEntries(history){
 const began=Date.now(),list=history?HISTORICAL_MISSIONS:TRAINING_MISSIONS;
 if(history){
  await b.click('.menu-home');await b.click('[data-stage-id=history]');
 }
 const visible=()=>b.evaluate('[...document.querySelectorAll(".level-tile")].map(el=>el.dataset.levelId)');
 assert.deepEqual(await visible(),history?list.map(l=>l.id):trainingOrder);
 const [from,to]=process.argv.slice(4).filter(arg=>!arg.startsWith('--'));
 const first=from?list.findIndex(l=>l.id===from):0;
 assert(first>=0);
 samples.entries=[];
 const end=to?list.findIndex(l=>l.id===to)+1:list.length;
 assert(end>first);
 // Check both layouts while the same airport is resident, before loading the next one.
 const sizes=mode==='history-covers'&&viewport!==portrait?[viewport,portrait]:[viewport];
 for(const l of list.slice(first,end))for(const size of sizes){
  if(mode==='history-covers'){
   await b.send('Emulation.setDeviceMetricsOverride',{...size,mobile:size===portrait});
   await b.send('Emulation.setTouchEmulationEnabled',{enabled:size===portrait});
   await waitForCenteredTile();
  }
  const selector='[data-level-id="'+l.id+'"]';
  await b.evaluate(`document.querySelector('${selector}').scrollIntoView({block:"nearest"})`);
  await b.click(selector);
  await b.waitFor(`document.querySelector('${selector}').ariaPressed==='true'`);
  const detail=await b.evaluate(`(()=>{
   const q=s=>document.querySelector('.level-detail '+s);
   return {title:q('h2').textContent,meta:q('.mission-meta').textContent,
    objectives:document.querySelectorAll('.detail-scroll li').length,
    date:q('time')?.dateTime,ready:!q('.enter-level').disabled,
    art:!!q('img'),titleFirst:q('.detail-scroll').firstElementChild===q('h2'),
    titleOffset:q('h2').getBoundingClientRect().top-q('.detail-scroll').getBoundingClientRect().top};
  })()`);
  assert(detail.ready&&detail.title.endsWith(t(l.title)));
  assert(detail.meta.includes(l.aircraftModel.toUpperCase())&&detail.meta.includes(t(l.duration))&&detail.meta.includes(t('难度 '+l.difficulty+' / 3')));
  assert.equal(detail.objectives,l.objectives.length);
  if(history){
   assert.equal(detail.date,l.eventDate);
   assert(await b.evaluate(`document.querySelector('.detail-scroll').textContent.includes(${JSON.stringify(t(l.goal))})&&
    document.querySelectorAll('.historical-records b').length>0`));
  }else{
   assert(!detail.art&&detail.titleFirst&&detail.titleOffset<24);
   assert(detail.title.startsWith(String(l.order).padStart(2,'0')));
   const stage=trainingStages.findIndex(([,ids])=>ids.includes(l.id));
   assert.equal(await b.evaluate('[...document.querySelectorAll(".category-list button")].findIndex(el=>el.ariaPressed==="true")'),stage);
  }
  await b.waitFor(`document.querySelector('${selector}.selected img.mission-scene')?.naturalWidth>0`);
  const covers=history?historyCovers:trainingCovers;
  assert((await b.evaluate(`document.querySelector('${selector} img').src`)).endsWith('/assets/brand/'+covers[l.id]+'.webp'));
  const view=()=>b.evaluate(`[document.querySelector('.category-list [aria-pressed=true]').textContent,
   document.querySelector('.level-grid').scrollLeft,document.querySelector('.detail-scroll').scrollTop]`);
  if(history&&l===list.at(-1)){
   await b.click('.category-list button:nth-child(2)');
   await b.evaluate('document.querySelector(".detail-scroll").scrollBy(0,72)');
  }
  await waitForCenteredTile();
  if(history){
   const cover=await b.evaluate(`(async()=>{
    const tile=document.querySelector('.level-tile.selected'),img=tile.querySelector('img');
    await img.decode();
    const box=img.getBoundingClientRect(),label=tile.querySelector('.tile-label').getBoundingClientRect();
    return {date:tile.querySelector('time').dateTime,fit:getComputedStyle(img).objectFit,
     clear:img.naturalWidth>=box.width&&img.naturalHeight>=box.height,
     visible:box.height>0&&box.bottom<=label.top+1&&tile.scrollHeight<=tile.clientHeight+1};
   })()`);
   assert.deepEqual(cover,{date:l.eventDate,fit:'contain',clear:true,visible:true});
   await b.screenshot(evidence+'/'+l.id+'-'+size.width+'.png');
  }
  if(l.id==='ils-approach'){
   assert(await b.evaluate('!!document.querySelector(".optional-challenge")&&!document.querySelector("[data-level-id=ils-loss]")'));
  }
  const before=await view();
  await b.click('.enter-level');
  if(await b.evaluate('!!document.querySelector(".confirm-panel")'))await b.click('.confirm-panel .menu-primary');
  await waitForBriefing(l.id);
  const s=await snap();
  assert.equal(s.levelId,l.id);assert(!s.playing);
  if(l.id==='autopilot'){
   // Switching the V/S readout to a selector must leave all four controls laid out.
   assert.equal(await b.evaluate(`[...document.querySelectorAll('.fcu-physical .fcu-step-buttons button')]
    .filter(button=>button.offsetWidth&&button.offsetHeight&&!button.disabled).length`),8);
  }
  if(l.id==='night-landing')assert.equal(s.timeOfDay,'night');
  assert.equal(await b.evaluate('document.querySelector(".briefing-card h1").textContent'),t(l.title));
  if(history){
   const groups=await b.evaluate('[...document.querySelectorAll(".briefing-config")].map(g=>g.querySelectorAll("button").length)');
   const expected={historical:[3],qf32:[2,3],sichuan:[2,3],af447:[2],cx780:[],taca110:[2,4],ural178:[2]};
   assert.deepEqual(groups,expected[l.scenario]);
   if(l.kind==='cx780')assert(await b.evaluate('!!document.querySelector(".cx780-briefing")'));
   if(mode==='history-catalog')for(const [index,count] of groups.entries()){
    const buttons='.briefing-config:nth-child('+ (index+1)+' of .briefing-config) button';
    for(let i=count;i>=1;i--){
     const option=buttons+':nth-child('+i+')';
     await b.evaluate(`document.querySelector('${option}').scrollIntoView({block:'center'})`);
     await b.click(option);
     if(['qf32','sichuan'].includes(l.kind)&&index===1&&i===3){
      await b.waitFor('window.__flightSim.snapshot().mission.practice===true');
     }else await b.waitFor(`document.querySelector('${option}').classList.contains('selected')`);
    }
   }
  }
  if(mode==='training-starts'){
   await start();
   await b.waitFor('window.__flightSim.snapshot().playing');
   if(await b.evaluate('!!document.querySelector(".skip-intro")'))await b.click('.skip-intro');
   await b.waitFor('!window.__flightSim.airportPresentation()?.active && window.__flightSim.snapshot().time>0');
   const live=await snap();
   assert(live.playing&&!live.result&&!live.mission.practice);
   assert.equal(live.levelId,l.id);assert.equal(live.aircraft.model,'a320');
   assert.equal(live.airportId,l.airportId??'training');
   assert((await b.evaluate('document.querySelector(".current-level-title").textContent')).startsWith(String(l.order).padStart(2,'0')));
  }
  await b.click('.level-menu-button');
  await b.waitFor(`document.querySelector('${selector}').ariaPressed==='true'`);
  await waitForCenteredTile();
  assert.deepEqual(await view(),before);
  samples.entries.push(mode==='history-covers'?{id:l.id,width:size.width}:l.id);
  console.log(Date.now()-began,l.id,size.width,'ready, briefing and return OK');
 }
 if(history&&process.argv.includes('--logbook'))await historyLogbookReturn(list[end-1]);
}
try{
 await b.waitFor('window.__flightSim && !!document.querySelector(".home-menu")',60000);await b.click('[data-stage-id=training]');
 console.log('Curriculum loaded:',mode,(Date.now()-started)/1000,'s');
 assert.equal(await b.evaluate('document.querySelectorAll(".level-tile").length'),TRAINING_MISSIONS.length);
 if(emergencyIds.includes(mode))await flyEmergency(b,mode,evidence);
 else if(mode==='taxi-speed')await taxiSpeed();
 else if(['return','training-catalog','training-starts','history-catalog','history-covers'].includes(mode)){
  setLanguage(await b.evaluate('document.documentElement.lang==="en"?"en":"zh"'));
  if(mode==='return')await flightReturn();
  else await catalogEntries(mode.startsWith('history-'));
 }else if(mode==='menu'){
  await b.screenshot(`${evidence}/levels-browser-menu.png`);
  for(const id of LEVELS.map(l=>l.id)){await choose(id);assert.equal((await snap()).playing,false);}
  await choose('takeoff');await takeoff();await b.waitFor('window.__flightSim.snapshot().result',120000);
  samples.takeoff=await snap();assert(samples.takeoff.result.levelCleared,JSON.stringify(samples.takeoff.result));
  await b.waitFor('JSON.parse(localStorage.getItem("pilot-sim.training.v1")).levels.takeoff');
  await b.screenshot(`${evidence}/levels-normal-result.png`);
  await b.click('.next-level');assert.equal((await snap()).levelId,'handling');
  await b.send('Page.reload');await b.waitFor('window.__flightSim && !!document.querySelector(".home-menu")',60000);await b.click('[data-stage-id=training]');
  assert.equal((await snap()).levelId,'handling');
  await b.waitFor('document.querySelector(".level-tile.selected")?.dataset.levelId==="handling"');
  assert(await b.evaluate('document.querySelector("[data-level-id=takeoff]").classList.contains("completed")'));
  const cards=await b.evaluate('[...document.querySelectorAll(".level-tile")].map(el=>({id:el.dataset.levelId,done:el.classList.contains("completed"),recommended:!!el.querySelector(".tile-recommended")}))');
  assert.deepEqual(cards.filter(c=>c.recommended).map(c=>c.id),cards.filter(c=>!c.done).slice(0,1).map(c=>c.id));
  await b.screenshot(`${evidence}/levels-progress.png`);console.log('Training catalog, normal takeoff, next-level flow and persisted recommendation passed.');
 }else if(mode==='smoke'){
  await b.screenshot(`${evidence}/levels-production-menu.png`);
  for(const id of LEVELS.map(l=>l.id))await choose(id);
  await b.screenshot(`${evidence}/levels-production.png`);await choose('autopilot');await start();await tap('KeyA','a');assert((await snap()).autoPilot);await tap('KeyP','p');assert.equal((await snap()).playing,false);
  console.log('Published curriculum, all level briefings, physical presets and controls loaded.');
 }
 const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||(e.method==='Log.entryAdded'&&e.params.entry.level==='error'));assert.equal(errors.length,0,JSON.stringify(errors.slice(0,2)).slice(0,650));
 await writeEvidence(`${evidence}/levels-${mode}-check.json`,JSON.stringify({url,viewport,samples,errors},null,2));
}catch(error){samples.failure={message:error.message,state:await snap().catch(()=>null),body:await b.evaluate('document.body.innerText.slice(0,2000)').catch(()=>null),events:b.events.filter(e=>e.method==='Runtime.exceptionThrown')};await b.screenshot(`${evidence}/levels-${mode}-failure.png`).catch(()=>{});throw error;}finally{await writeEvidence(`${evidence}/levels-${mode}-progress.json`,JSON.stringify({url,samples},null,2));await b.close();}
