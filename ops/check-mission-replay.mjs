import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import {chooseAirportPractice} from './airport-selection.mjs';
import assert from 'node:assert/strict';

import {connect} from './cdp.mjs';
const evidence = await evidenceDirectory('check-mission-replay', 'check-mission-replay');
const url=process.argv[2]||'http://127.0.0.1:18094/',level=process.argv[3]||'takeoff',existing=process.argv[4]&&process.argv[4]!=='-'?process.argv[4]:null,failure=process.argv[5]==='failure',started=Date.now(),b=await connect(url,1100,680,existing),report={url,level,failureScenario:failure};
const logbook=process.argv[5]==='logbook';
const wait=ms=>new Promise(r=>setTimeout(r,ms)),tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
const snapshot=()=>b.evaluate('window.__flightSim.snapshot()');
const realAirport=level.endsWith('-landing')&&level!=='short-landing';
async function click(selector){await b.evaluate('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"nearest"})');await b.click(selector);}
async function attribution(){return b.evaluate('(()=>{const e=document.querySelector(".airport-attribution");if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {height:r.height,width:r.width,top:r.top,bottom:r.bottom,cssTop:s.top,text:e.textContent};})()');}
async function checkUtilities(viewports){
 const language='.replay-utilities .language-switch',sound='.replay-utilities button:nth-child(2)',screen='.replay-utilities button:last-child';
 const lang=code=>b.waitFor('document.documentElement.lang==='+JSON.stringify(code));
 async function enter(selector){
  assert(await b.evaluate('document.activeElement===document.querySelector('+JSON.stringify(selector)+')'),'Clicked button lost focus: '+selector);
  await tap('Enter','Enter');
 }
 async function bounds(width,height,panel,english,fullscreen){
  const layout=await b.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>{
   const buttons=[...document.querySelectorAll('.replay-utilities button')];
   const rect=e=>e.getBoundingClientRect().toJSON();
   resolve({width:innerWidth,height:innerHeight,panel:!!document.querySelector('.level-result'),
    english:document.documentElement.lang==='en',fullscreen:!!document.fullscreenElement,
    languages:document.querySelectorAll('.language-switch').length,
    obstacles:[...document.querySelectorAll('.level-result,.close-result,.radio-caption,.failure-caption')].map(rect),
    buttons:buttons.map(e=>{
     const r=rect(e);
     const hits=[.15,.5,.85].every(x=>[.15,.5,.85].every(y=>e.contains(document.elementFromPoint(r.x+x*r.width,r.y+y*r.height))));
     return {...r,hits,label:e.getAttribute('aria-label'),position:getComputedStyle(e).position};
    })});
  }))`);
  report.layouts.push(layout);
  assert.deepEqual([layout.width,layout.height,layout.panel,layout.english,layout.fullscreen,layout.languages],[width,height,panel,english,fullscreen,1]);
  assert.deepEqual(layout.buttons.map(r=>r.label),english?['Switch to Chinese','Mute','Fullscreen']:['切换至英语','静音','全屏']);
  for(const [i,r] of layout.buttons.entries()){
   assert(r.hits&&r.position==='static'&&r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.right<=width&&r.bottom<=height,JSON.stringify(r));
   for(const other of [...layout.buttons.slice(i+1),...layout.obstacles]){
    assert(Math.max(other.left-r.right,r.left-other.right,other.top-r.bottom,r.top-other.bottom)>=4,'Insufficient clearance for '+r.label);
   }
  }
 }
 report.layouts=[];
 for(const [width,height] of viewports){
  await b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:width>1000 ? .45 : 1,mobile:false});
  for(const panel of [true,false]){
   if(!panel)await b.click('.close-result');
   for(const english of [false,true]){
    const start=Date.now(),check=full=>bounds(width,height,panel,english,full);
    await check(false);
    const capture=Date.now();
    await b.screenshot(evidence+'/utilities-'+width+'-'+(panel?'report':'replay')+'-'+(english?'en':'zh')+'.png');
    const captureMs=Date.now()-capture;
    await b.click(sound);
    await b.waitFor('window.__flightSim.audioStats().soundscape.audible===false');
    await enter(sound);
    await b.waitFor('window.__flightSim.audioStats().soundscape.audible===true');
    await b.click(screen);
    await b.waitFor('!!document.fullscreenElement');
    await check(true);
    await enter(screen);
    await b.waitFor('!document.fullscreenElement');
    await check(false);
    await b.click(language);
    await lang(english?'zh-CN':'en');
    if(english){
     await enter(language);await lang('en');
     await enter(language);await lang('zh-CN');
    }
    await writeEvidence(evidence+'/utilities-layouts.json',JSON.stringify(report.layouts,null,2));
    console.log('Utilities',width,{panel,english,captureMs,ms:Date.now()-start});
   }
  }
  await b.click('.replay-panel-toggle');
  await bounds(width,height,true,false,false);
 }
 await b.restartMission();
 await b.waitFor('window.__flightSim.snapshot().playing&&!!document.querySelector(".toolbar .pause-button:enabled")');
 assert(await b.evaluate('!document.querySelector(".replay-utilities")&&!!document.querySelector(".toolbar .sound-button")&&!!document.querySelector(".toolbar .fullscreen-button")'));
 await b.click('.stage > .language-switch');await lang('en');
 await b.click('.stage > .language-switch');await lang('zh-CN');
 assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
}
async function checkPanel(paused){
 const sample=()=>b.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>{
  const sim=window.__flightSim,r=sim.replay(),v=sim.viewStats(),canvas=document.querySelector('.airport-world canvas');
  const rect=canvas.getBoundingClientRect(),toggle=document.querySelector('.replay-panel-toggle');
  window.__replayLoadQA.panelCanvas??=canvas;
  resolve({sameCanvas:window.__replayLoadQA.panelCanvas===canvas,bounds:[rect.x,rect.y,rect.width,rect.height,canvas.width,canvas.height],
   panel:!!document.querySelector('.level-result'),expanded:toggle.getAttribute('aria-expanded'),focus:document.activeElement===toggle,
   index:r.index,cycles:r.cycles,reveal:r.revealId,elapsed:r.elapsed,time:r.recordedTime,paused:r.paused,loading:r.loading,
   position:v.position,orientation:v.orientation,fov:v.fov,projection:v.projection,distance:v.distance,phase:v.replayShot?.phase});
 }))`);
 const frames=[await sample()];
 if(paused)await b.screenshot(`${evidence}/replay-paused-open.png`);
 await click('.view-replay');frames.push(await sample());
 if(paused)await b.screenshot(`${evidence}/replay-paused-hidden.png`);
 await b.click('.replay-panel-toggle');frames.push(await sample());
 await b.click('.close-result');frames.push(await sample());
 await tap('Tab','Tab');frames.push(await sample());
 await tap('Tab','Tab');frames.push(await sample());
 await b.click('.replay-panel-toggle');frames.push(await sample());
 const first=frames[0];
 assert.equal(first.projection.length,16);
 for(const [i,f] of frames.entries()){
  assert(f.sameCanvas&&!f.loading);
  assert.equal(f.paused,paused);assert.equal(f.panel,i%2===0);
  assert.equal(f.expanded,String(f.panel));if(!f.panel)assert(f.focus);
  assert(Math.abs(f.projection[8])<1e-10);
  assert.deepEqual(f.bounds,first.bounds);
  if(paused){
   for(const key of ['index','cycles','reveal','time','elapsed','position','orientation','fov','projection','distance'])
    assert.deepEqual(f[key],first[key],key);
  }else if(i){
   const prev=frames[i-1];
   if(prev.reveal===f.reveal)assert(f.elapsed>prev.elapsed);
   else assert.equal(f.index,(prev.index+1)%report.replay.count);
  }
 }
 return frames;
}
async function checkSmallPanel(){
 const layout=await b.evaluate(`(()=>{
  const el=document.querySelector('.level-result'),r=el.getBoundingClientRect();
  const f=document.querySelector('.replay-footer').getBoundingClientRect();
  return {center:[r.x+r.width/2,r.y+r.height/2],bottom:r.bottom,footer:f.y,width:r.width,
   overflow:el.scrollWidth-el.clientWidth,scroll:el.scrollHeight-el.clientHeight,buttons:el.querySelectorAll('button,a').length};
 })()`);
 assert(Math.abs(layout.center[0]-370)<1&&Math.abs(layout.center[1]-195)<1);
 assert(layout.width<=740&&layout.bottom<=layout.footer&&layout.overflow===0);
 const reachable=await b.evaluate(`(()=>{
  const controls=document.querySelectorAll('.level-result button,.level-result a,.replay-footer button,.replay-footer input');
  return [...controls].map(el=>{
   el.scrollIntoView({block:'nearest'});
   const r=el.getBoundingClientRect();
   return !el.disabled&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  });
 })()`);
 assert(reachable.every(Boolean),'Unreachable result or footer action: '+reachable);
 return {...layout,reachable};
}
async function checkTouchPanel(){
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 try{
  await b.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  for(const selector of ['.close-result','.replay-panel-toggle']){
   const point=await b.evaluate(`(()=>{
    const el=document.querySelector(${JSON.stringify(selector)});
    el.scrollIntoView({block:'nearest'});
    const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};
   })()`);
   await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
   await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await b.waitFor('!!document.querySelector(".level-result")==='+(selector==='.replay-panel-toggle'));
  }
  return await checkSmallPanel();
 }finally{
  await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 }
}
async function cut(selector){
 // Software WebGL can spend seconds drawing a frame. Check the loader against
 // actual replay frames and canvas residency rather than CDP round-trip time.
 const start=await b.evaluate('(()=>{const q=window.__replayLoadQA;q.canvas=document.querySelector(".airport-world canvas");return q.frames.length;})()'),started=Date.now();
 await b.click(selector);await b.waitFor('!window.__flightSim.replay().loading',30000);
 const observation=await b.evaluate('(()=>{const q=window.__replayLoadQA,f=q.frames.slice('+start+');return {frames:f.length,loadingFrames:f.filter(r=>r.loading).length,sameCanvas:q.canvas===document.querySelector(".airport-world canvas"),worlds:document.querySelectorAll(".airport-world").length};})()');
 observation.elapsedMs=Date.now()-started;assert(observation.sameCanvas);assert.equal(observation.worlds,1);assert(observation.loadingFrames<=1,'Resident cut waited through several replay frames');return observation;
}

try{
 await b.send('Emulation.setDeviceMetricsOverride',realAirport?{width:800,height:500,deviceScaleFactor:.35,mobile:false}:{width:1100,height:680,deviceScaleFactor:.6,mobile:false});
 if(!existing){
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);
 if(await b.evaluate('document.documentElement.lang!=="zh-CN"'))await b.click('.language-switch');
 if(realAirport)await chooseAirportPractice(b,level);else{await click('[data-stage-id="training"]');await click('[data-level-id="'+level+'"]');await click('.enter-level');}
 await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',300000);
 if(realAirport)await click('[data-view-mode="exterior"]');
 await click('.flight-card .primary-button');
 if(level==='takeoff'&&!failure)await tap('KeyF','f');
 if(realAirport){
  await b.waitFor('!!document.querySelector(".skip-intro")',10000);await click('.skip-intro');
  // A real overhead orbit limits the visible city footprint on software GPUs.
  const p=await b.evaluate('(()=>{for(let y=90;y<350;y+=20)for(let x=260;x<730;x+=20)if(document.elementFromPoint(x,y)?.classList.contains("external-camera-input"))return{x,y};})()');
  if(p){await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y+230,button:'left',buttons:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y+230,button:'left',buttons:0,clickCount:1});}
 }
 // Observe the real aircraft and move the visible virtual stick with a genuine
 // captured pointer. This helper never assigns flight state or completed results.
 const box=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');
 await b.evaluate('window.addEventListener("pointerdown",e=>window.__replayPointerId=e.pointerId,{capture:true,once:true})');
 await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...box,button:'left',buttons:1,clickCount:1});
 await b.evaluate(`(()=>{const failure=${failure},held=new Set(),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const key=(code,on)=>{if(on===held.has(code))return;on?held.add(code):held.delete(code);window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,bubbles:true,cancelable:true}));},tap=code=>{key(code,true);key(code,false);};
 window.__replayPilot={active:true};function tick(){const s=window.__flightSim.snapshot();if(!window.__replayPilot.active||s.result){window.__replayPilot.active=false;for(const code of held)key(code,false);return;}
 if(s.playing){let p=0;if(failure)p=-1;else if(!s.airborne){key('KeyW',s.throttle<1);p=s.speed*1.94384>=125&&s.pitch<.2?1:0;}else{key('KeyW',false);if(s.gear&&s.verticalSpeed>.5)tap('KeyG');p=clamp((.22-s.pitch)*8-s.pitchRate*3,-.5,.5);}
 const e=document.querySelector('.stick-pad'),r=e.getBoundingClientRect();e.dispatchEvent(new PointerEvent('pointermove',{pointerId:window.__replayPointerId,pointerType:'mouse',clientX:r.x+r.width/2,clientY:r.y+(p+1)*r.height/2,buttons:1,bubbles:true}));}
 requestAnimationFrame(tick);}requestAnimationFrame(tick);})()`);
 console.log('Real '+level+' UI flight engaged');
 }else{
  await b.waitFor('!!window.__flightSim.snapshot().result',600000);
  if(await b.evaluate('document.documentElement.lang!=="zh-CN"'))await b.click('.language-switch');
  if(await b.evaluate('window.__flightSim.replay()?.paused'))await b.click('.replay-pause');
  if(!await b.evaluate('!!document.querySelector(".level-result")'))await b.click('.replay-panel-toggle');
  console.log('Continuing the retained actual UI flight result');
 }
 await b.evaluate(`(()=>{
  const q=window.__replayLoadQA={samples:[],frames:[],start:null,cuts:[]};
  function tick(){
   const sim=window.__flightSim,r=sim?.replay();
   if(r){
    const time=performance.now(),last=q.frames.at(-1),fade=document.querySelector('.replay-fade');
    const frame={time,gap:last?time-last.time:0,loading:r.loading,index:r.index,cycles:r.cycles,elapsed:r.elapsed,
     recordedTime:r.recordedTime,target:r.airportId,opacity:fade?Number(getComputedStyle(fade).opacity):null,
     preparedAirport:sim.prefetch()?.airportId,...sim.frameStats()};
    if(last&&(last.index!==r.index||last.cycles!==r.cycles)){
     if(q.cuts.length>=50)q.cuts.shift();
     q.cuts.push({time,frames:q.frames.filter(f=>time-f.time<=500)});
    }
    for(const cut of q.cuts){
     if(cut.end!==undefined)continue;
     cut.frames.push(frame);
     if(!r.loading)cut.ready??=time;
     if(time-cut.ready>=500)cut.end=time;
    }
    q.frames.push(frame);if(q.frames.length>1000)q.frames.shift();
    if(r.loading&&q.start===null)q.start=time;
    if(!r.loading&&q.start!==null){q.samples.push(time-q.start);q.start=null;}
   }
   requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
 })()`);
 await b.waitFor('!!window.__flightSim.snapshot().result',realAirport?600000:240000);report.result=await snapshot();assert.equal(report.result.result.success,!failure,JSON.stringify(report.result.result));
 await b.waitFor('!!document.querySelector(".result-active .level-result")&&window.__flightSim.replay()?.elapsed>.8',60000);
 report.recording=await b.evaluate('window.__flightSim.recording()');report.replay=await b.evaluate('window.__flightSim.replay()');assert(report.recording.frames>(failure?100:400));assert(report.recording.events.some(e=>e.type===(failure?'failure':'takeoff')));assert(report.recording.sealed);assert(report.replay.count>=(failure?1:2));
 if(['toolbar','toolbar-narrow'].includes(process.argv[5])){
  console.log('Replay ready',Date.now()-started);
  await checkUtilities(process.argv[5]==='toolbar-narrow'?[[740,390]]:[[2067,1123],[740,390]]);
  report.passed=true;
  console.log('Replay utilities passed',Date.now()-started);
 }else if(logbook){
  // Use a clean QA origin. This check observes only results earned by the UI pilot.
  const read=()=>b.evaluate('JSON.parse(localStorage.getItem("pilot-sim.completed.v1"))');
  const rows=await read(),s=report.result;
  assert(s.result.levelCleared&&s.airborneSeconds>0&&s.airborneMeters>0);
  assert.equal(rows.length,1);
  assert.equal(rows[0].id,level);assert.equal(rows[0].score,s.result.score);
  assert.equal(rows[0].seconds,s.airborneSeconds);assert.equal(rows[0].meters,s.airborneMeters);
  await b.screenshot(evidence+'/logbook-result.png');
  await b.click('.close-result');await b.waitFor('!document.querySelector(".level-result")');
  await tap('Tab','Tab');await b.waitFor('!!document.querySelector(".level-result")');
  await b.click('.replay-next');
  await b.waitFor('window.__flightSim.replay().index!=='+report.replay.index+'&&!window.__flightSim.replay().loading');
  assert.deepEqual(await read(),rows);
  await tap('KeyK','k');await b.waitFor('window.__flightSim.snapshot().mission.practice&&!window.__flightSim.replay()');
  assert.deepEqual(await read(),rows);
  await b.send('Page.reload');await b.waitFor('!!document.querySelector(".home-menu")',60000);
  await click('[data-stage-id=records]');await b.waitFor('!!document.querySelector(".log-completed button")');
  assert.deepEqual(await read(),rows);
  assert.equal(await b.evaluate('document.querySelectorAll(".log-completed button").length'),1);
  assert.equal(await b.evaluate('document.querySelectorAll(".log-starts button").length'),1);
  assert.equal(await b.evaluate('document.querySelectorAll(".log-scores button").length'),1);
  const metrics=await b.evaluate('[...document.querySelectorAll(".log-summary strong")].map(e=>e.innerText)');
  assert.equal(metrics[0],'1');assert(!metrics.includes('—'));
  await b.screenshot(evidence+'/logbook-reload.png');
  await click('.log-completed button');await b.waitFor('!!document.querySelector(".level-tile.selected")');
  assert.equal(await b.evaluate('document.querySelector(".level-tile.selected").dataset.levelId'),level);
  assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
  report.passed=true;
  console.log('Logbook verified',JSON.stringify({metrics,frames:report.recording.frames,ms:Date.now()-started}));
 }else{
 report.director=await b.evaluate('window.__flightSim.replayDirector()');assert(report.director.plannedClips>0);assert(report.director.reports.some(r=>r.candidates.length>1));report.initialShot=await b.evaluate('window.__flightSim.viewStats().replayShot');
 report.sound=await b.evaluate('window.__flightSim.audioStats().soundscape');assert(report.sound?.audible);
 assert(!await b.evaluate('!!document.querySelector(".cockpit-rig,.external-instruments,.cockpit-footer,.touch-controls,.view-selector")'));
 assert(!await b.evaluate('/全程回放|Full.flight replay/.test(document.body.innerText)'));
 report.attribution=await attribution();if(realAirport){assert(report.attribution);assert(report.attribution.height<40,'Source credit stretched to '+report.attribution.height+'px');}
 await b.screenshot(`${evidence}/replay-results-open.png`);
 const panelStart=Date.now();
 report.playingPanel=await checkPanel(false);
 report.playingPanelMs=Date.now()-panelStart;
 console.log('Replay loaded and playing panel checked',Date.now()-started,report.playingPanelMs);
 await b.click('.close-result');assert(!await b.evaluate('!!document.querySelector(".level-result")'));await b.screenshot(`${evidence}/replay-results-hidden.png`);
 await tap('Tab','Tab');assert(await b.evaluate('!!document.querySelector(".level-result")'));
 await b.click('.replay-pause');const paused=await b.evaluate('window.__flightSim.replay()');await wait(700);assert.equal((await b.evaluate('window.__flightSim.replay()')).elapsed,paused.elapsed);assert((await b.evaluate('window.__flightSim.replay()')).paused);
 const pausedStart=Date.now();
 report.pausedPanel=await checkPanel(true);
 report.pausedPanelMs=Date.now()-pausedStart;
 const progress=await b.evaluate('document.querySelector(".replay-progress").getAttribute("aria-valuenow")');
 assert.equal(Number(progress),Math.round(100*paused.elapsed/paused.duration));
 report.cutObservations=[await cut('.replay-next')];assert.equal((await b.evaluate('window.__flightSim.replay()')).elapsed,0);
 report.cutObservations.push(await cut('.replay-previous'));await b.click('.replay-pause');await b.waitFor('window.__flightSim.replay().elapsed>.8',30000);
 const physical=await snapshot();assert.deepEqual(physical,report.result);assert.equal((await b.evaluate('window.__flightSim.recording()')).frames,report.recording.frames);
 await tap('Escape','Escape');assert(await b.evaluate('!!document.querySelector(".level-select")'));const before=await b.evaluate('window.__flightSim.replay()');await wait(600);assert.equal((await b.evaluate('window.__flightSim.replay()')).elapsed,before.elapsed);
 await tap('Escape','Escape');await b.waitFor('!!document.querySelector(".replay-footer")',10000);
 await b.click('.language-switch');await b.waitFor('document.documentElement.lang==="en"',10000);assert.deepEqual(await b.evaluate('document.body.innerText.split("\\n").filter(x=>/\\p{Script=Han}/u.test(x))'),[]);report.missingTranslations=await b.evaluate('window.__flightSim.missingTranslations()');assert.deepEqual(report.missingTranslations,[]);await b.screenshot(`${evidence}/replay-results-en.png`);
 await b.send('Emulation.setDeviceMetricsOverride',{width:740,height:390,deviceScaleFactor:1,mobile:false});await wait(500);report.smallAttribution=await attribution();if(realAirport)assert(report.smallAttribution.height<40);await b.screenshot(`${evidence}/replay-results-small.png`);
 report.bounds=await b.evaluate('(()=>{const q=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right};};return {panel:q(".level-result"),footer:q(".replay-footer"),stage:q(".stage")}})()');assert(report.bounds.panel.bottom<=report.bounds.footer.y+2);assert(report.bounds.footer.right<=740);
 report.smallPanel=await checkSmallPanel();
 await b.screenshot(`${evidence}/replay-results-small-actions.png`);
 report.touchPanel=await checkTouchPanel();
 await b.click('.language-switch');await b.click('.replay-panel-toggle');
 const cycle=(await b.evaluate('window.__flightSim.replay()')).cycles;await b.waitFor('window.__flightSim.replay().cycles>'+cycle,120000);report.loop=await b.evaluate('window.__flightSim.replay()');const completedDirector=await b.evaluate('window.__flightSim.replayDirector()');assert.equal(completedDirector.reports.find(r=>r.index===report.director.reports[0].index).selected,report.director.reports[0].selected);report.completedDirector=completedDirector;report.loadingSamplesMs=await b.evaluate('window.__replayLoadQA.samples');assert(report.cutObservations.every(c=>c.loadingFrames<=1));
 report.cuts=await b.evaluate('window.__replayLoadQA.cuts');
 for(const cut of report.cuts){
  const gaps=cut.frames.map(f=>f.gap).sort((a,b)=>a-b);
  cut.p95Ms=gaps[Math.ceil(gaps.length*.95)-1];
  cut.maxMs=gaps.at(-1);
  // A reveal can be composited between two slow rAF callbacks. Report
  // consecutive black observations separately from the loader hold.
  cut.blackMs=cut.frames.reduce((sum,f,i,frames)=>sum+(f.opacity>=.999&&frames[i-1]?.opacity>=.999?f.gap:0),0);
  cut.loadingBlackMs=cut.frames.reduce((sum,f,i,frames)=>{
   const prev=frames[i-1];
   return sum+(prev?.time>=cut.time&&prev.loading&&prev.opacity>=.999?f.gap:0);
  },0);
 }
 if(failure){
  await b.click('.replay-panel-toggle');await click('.level-result .primary-button');
  await b.waitFor('!window.__flightSim.snapshot().result&&!window.__flightSim.replay()',10000);
  assert.equal((await b.evaluate('window.__flightSim.recording()')).attempts,2);
  assert((await b.evaluate('window.__flightSim.recording()')).frames>=report.recording.frames);
  await tap('KeyP','p');
  await b.waitFor('!!document.querySelector(".pause-menu")&&!window.__flightSim.snapshot().playing');
  await b.click('.pause-menu .menu-primary');
  await b.waitFor('window.__flightSim.snapshot().playing&&!!document.querySelector(".retry-button:enabled")');
 }
 await b.restartMission();await b.waitFor('!window.__flightSim.snapshot().result&&!window.__flightSim.replay()',10000);assert.equal((await b.evaluate('window.__flightSim.recording()')).attempts,1);assert((await b.evaluate('window.__flightSim.recording()')).frames<50);
 report.errors=b.events.filter(e=>(e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||e.method==='Log.entryAdded'&&e.params.entry.level==='error')&&(e.params.timestamp??e.params.entry?.timestamp??started)>=started);assert.deepEqual(report.errors,[]);report.passed=true;console.log('Actual mission replay UI passed',JSON.stringify({frames:report.recording.frames,bytes:report.recording.bytes,clips:report.replay.count}));
 }
}catch(error){report.failure=error.stack;await b.screenshot(`${evidence}/replay-browser-failure.png`).catch(()=>{});throw error;}
finally{report.target=b.target.id;await writeEvidence(`${evidence}/replay-`+(failure?'failure-':'')+'browser.json',JSON.stringify(report,null,2));if(report.passed)await b.close();else console.log('Retained browser target',b.target.id);}
