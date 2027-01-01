import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';

const url=process.argv[2]||'http://127.0.0.1:18083/';
const checks={relative,relativePortrait,dual,ground,portrait,temporary,phoneViews,landscape,rails,axes,brake,throttle,interruptions,exterior,ownership,device,background,english,desktop,replay};
const selected=process.argv.slice(3);
const model=process.env.PILOT_STICK_MODEL||'a320';
assert(['a320','737-300'].includes(model));
if(model==='737-300')assert(selected.length&&selected.every(name=>['relative','relativePortrait','dual'].includes(name)));
if(selected.includes('ground'))assert.equal(selected.length,1);
// The failure/replay scenario consumes the flight and needs its opening radio.
if(selected.includes('replay'))assert.equal(selected.length,1,'Run replay separately');
for(const name of selected)assert(Object.hasOwn(checks,name),name);
const evidence=await evidenceDirectory('check-pitch','check-pitch');
const start=Date.now(),b=await connect(url,390,844),samples={};
const pad='.touch-controls .stick-pad';
const leverSelector='.touch-controls #throttle';
const query=selector=>'document.querySelector('+JSON.stringify(selector)+')';
const touch=(type,...touchPoints)=>b.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints});
const point=(selector,x=.5,y=.5,id=1)=>b.evaluate(`(()=>{
 const r=${query(selector)}.getBoundingClientRect();
 return {x:r.left+r.width*${x},y:r.top+r.height*${y},id:${id}};
})()`);
const offset=(origin,dx,dy)=>({...origin,x:origin.x+dx,y:origin.y+dy});
async function deflect(target,dx=20,dy=-15){
 await touch('Start',offset(target,-dx,-dy));
 await touch('Move',target);
}
const key=async(code,value)=>{await b.key(code,value);await b.key(code,value,'keyUp');};
const size=(width,height)=>b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:Number(process.env.PILOT_TOUCH_DPR||1),mobile:true,
 screenOrientation:width>height?{type:'landscapePrimary',angle:90}:{type:'portraitPrimary',angle:0}});
const read=()=>b.evaluate(`(({time,stickPitch,stickRoll,pitchRate,rollRate,pitch,roll,throttle,brake,playing,result})=>
 ({time,stickPitch,stickRoll,pitchRate,rollRate,pitch,roll,throttle,brake,playing,result:result?.title,
 x:scrollX,y:scrollY,view:window.__flightSim.viewStats().selection.revision}))(window.__flightSim.snapshot())`);
async function check(name,condition){
 await b.waitFor(`(s=>${condition})(window.__flightSim.snapshot())`,10000);
 const s=await read();
 assert(!s.result,s.result);
 samples[name]=s;
 console.log(Date.now()-start,name,s.stickPitch.toFixed(2),s.stickRoll.toFixed(2),s.brake,s.throttle);
 return s;
}
const center=(name,extra='true')=>check(name,'s.stickPitch===0&&s.stickRoll===0&&'+extra);
async function click(selector){
 await b.waitFor('!!'+query(selector),60000);
 await b.evaluate(query(selector)+'.scrollIntoView({block:"nearest",inline:"center",behavior:"instant"})');
 console.log(Date.now()-start,selector);
 if(await b.evaluate("matchMedia('(pointer: coarse)').matches")){
  await touch('Start',await point(selector));
  await touch('End');
 }else await b.click(selector);
}
async function layout(selector){
 const targets=[pad,'.touch-controls>button',selector,'.pause-button',await b.evaluate('!!document.querySelector(".cockpit-rig")')?'.autopilot-status':'.external-instruments-toggle',
  '.flap-buttons button:last-child','.switches>button','.systems-pair button','.detent-buttons button',
  '.view-selector button','.language-switch','.toolbar-actions button','.cockpit-footer button'];
 const misses=await b.evaluate(`(()=>{
  const stage=document.querySelector('.stage').getBoundingClientRect();
  return ${JSON.stringify(targets)}.filter(selector=>{
   const elements=[...document.querySelectorAll(selector)];
   return !elements.length||elements.some(el=>{
    const r=el.getBoundingClientRect();
    return r.width<20||r.height<20||r.top<stage.top||r.bottom>stage.bottom+.5||r.left<stage.left||r.right>stage.right+.5
     ||!el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
   });
  });
 })()`);
 assert.deepEqual(misses,[],'Unreachable controls: '+misses);
 const overlaps=await b.evaluate(`(()=>{
  const rect=e=>e.getBoundingClientRect();
  const controls=[...document.querySelectorAll('.touch-controls .stick-pad,.touch-controls>button,.touch-controls .controls')];
  return [...document.querySelectorAll('.flight-task,.flight-comms,.external-instruments,.external-flight-data,.scenery')].filter(el=>{
   const a=rect(el);
   return controls.some(control=>{
    const c=rect(control);
    return Math.min(c.right,a.right)-Math.max(c.left,a.left)>1&&Math.min(c.bottom,a.bottom)-Math.max(c.top,a.top)>1;
   });
  }).map(el=>el.className);
 })()`);
 assert.deepEqual(overlaps,[]);
}
async function portrait(){
 await layout('#throttle');
 await b.screenshot(evidence+'/portrait.png');
 assert(await b.evaluate('document.querySelector(".cockpit-rig .pfd").getBoundingClientRect().height>40'),'Missing cockpit instruments');
 console.log(Date.now()-start,'portrait captured');
 await throttle();
 await key('KeyK','k');
 const stick=await point(pad,.56,.5),brakes=await point('.touch-controls>button',.5,.5,2);
 await deflect(stick);
 await touch('Start',stick,brakes);
 const before=await check('rotating','s.stickRoll>.1&&s.brake');
 await size(844,390);
 const after=await center('rotated','s.playing&&!s.brake&&s.time>'+before.time);
 assert.equal(after.throttle,before.throttle);
 assert.equal(after.view,before.view);
 await touch('End');
 await layout('#throttle');
 await b.screenshot(evidence+'/rotated.png');
 await size(390,844);
 await center('returned','s.playing&&s.time>'+after.time);
 await click('.pause-button');
 const paused=await center('paused','!s.playing');
 for(const [w,h] of [[844,390],[390,844]]){
  await size(w,h);
  await b.waitFor('!!document.querySelector(".pause-menu")');
  const s=await read();
  assert.equal(s.time,paused.time);
  assert.equal(s.playing,false);
 }
 await click('.pause-menu .menu-primary');
 await check('resumed','s.playing&&s.time>'+paused.time);
}
async function temporary(){
 await size(390,844);
 const cockpit='document.querySelector(".stage.touch-flight[data-active-view=cockpit] .touch-controls")';
 await b.waitFor('!!'+cockpit);
 await deflect(await point(pad,.56,.5));
 const before=await check('before-tab','s.stickRoll>.1');
 await b.key('Tab','Tab');
 await b.waitFor(`window.__flightSim.viewStats().mode==='exterior'&&
  !!document.querySelector('.external-camera-input')&&!document.querySelector('.touch-controls,.cockpit-footer,.toolbar')`);
 await center('tab','s.playing');
 await touch('End');
 await size(844,390);
 await b.waitFor('!!'+cockpit);
 await b.key('Tab','Tab','keyUp');
 const restored=await center('tab-rotated','s.playing&&s.time>'+before.time);
 assert.equal(restored.view,before.view);
 assert.equal(restored.throttle,before.throttle);
 await layout('#throttle');
 await click('[data-view-mode=exterior]');
 await b.waitFor('!!document.querySelector(".external-camera-input")');
 const outside=await read();
 await click('.pause-button');
 const paused=await center('outside-paused','!s.playing');
 await size(390,844);
 await b.waitFor('!!document.querySelector(".pause-menu")');
 const rotated=await read();
 assert.equal(rotated.time,paused.time);
 assert.equal(rotated.playing,false);
 await click('.pause-menu .menu-primary');
 const resumed=await center('outside-resumed','s.playing&&s.time>'+paused.time);
 assert.equal(resumed.view,outside.view);
 await hit('.external-camera-input');
 await layout('#throttle');
}
async function phoneViews(){
 await size(390,844);
 await click('[data-view-mode=exterior]');
 await b.waitFor('!!document.querySelector(".external-camera-input")');
 await deflect(await point(pad,.55,.46));
 await check('exterior-stick','s.stickRoll>.08&&s.stickPitch<-.06');
 await touch('End');
 await center('exterior-return');
 await click('.external-instruments-toggle');
 await b.waitFor('!!document.querySelector(".external-instruments")');
 await expandedLayout([[390,844],[390,660]]);
 await click('.external-instruments-toggle');
 await click('[data-view-mode=cockpit]');
}
// Stage retry resets the selected camera to the cockpit.
async function retryExterior(){
 await key('KeyK','k');
 await b.waitFor('!!document.querySelector(".cockpit-rig")');
 await key('Digit2','2');
 await b.waitFor('!!document.querySelector(".external-camera-input")');
}
async function independentPanels(){
 await hit('.external-instruments .pfd');
 assert(await b.evaluate(`(()=>{
  const panel=document.querySelector('.external-instruments');
  return panel.scrollWidth<=panel.clientWidth+1&&panel.scrollHeight<=panel.clientHeight+1;
 })()`),'Instrument labels clipped');
 assert.equal(await b.evaluate('document.querySelectorAll(".fcu-panel").length'),0);
 const mode=await b.evaluate('window.__flightSim.snapshot().autoPilot');
 await click('.autopilot-toggle');
 await b.waitFor('!!document.querySelector(".touch-autopilot")');
 assert.equal(await b.evaluate('document.querySelectorAll(".fcu-panel").length'),1);
 assert(await b.evaluate(`(()=>{
  const metrics=[...document.querySelectorAll('.external-metrics output')];
  return metrics.length===4&&metrics.every(el=>el.clientWidth&&el.clientHeight&&el.innerText);
 })()`),'Missing flight data alongside autopilot');
 await hit('.touch-autopilot .fcu-step-buttons button');
 await layout('#throttle');
 await click('.autopilot-toggle');
 await b.waitFor('!document.querySelector(".touch-autopilot")');
 assert.equal(await b.evaluate('window.__flightSim.snapshot().autoPilot'),mode);
 await click('.external-instruments-toggle');
 await b.waitFor('!!document.querySelector(".external-instruments")');
}
async function expandedLayout(sizes){
 for(const [w,h] of sizes){
  if(w===932)await b.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:44,right:34,bottom:20}});
  if(w===568)await b.send('Emulation.setSafeAreaInsetsOverride',{insets:{}});
  await size(w,h);
  await layout('#throttle');
  if(w===932)assert(await b.evaluate('document.querySelector(".stage").getBoundingClientRect().left===44'));
  await independentPanels();
  console.log(Date.now()-start,'expanded',w,h);
  if(w!==390||h===844)await b.screenshot(evidence+'/expanded-'+w+'-'+h+'.png');
  await retryExterior();
  if(!await b.evaluate('!!document.querySelector(".external-instruments")'))await click('.external-instruments-toggle');
 }
}
async function hit(selector){
 const p=await point(selector);
 assert(await b.evaluate(query(selector)+'.contains(document.elementFromPoint('+p.x+','+p.y+'))'),selector);
}
async function landscape(){
 await click('[data-view-mode=exterior]');
 await b.waitFor('!!document.querySelector(".external-camera-input")');
 await click('.external-instruments-toggle');
 await b.waitFor('!!document.querySelector(".external-instruments")');
 await expandedLayout([[932,390],[568,320]]);
 await click('.external-instruments-toggle');
 await b.waitFor('!!document.querySelector(".external-flight-data")');
 await layout('#throttle');
 await hit('.external-camera-input');
 await click('[data-view-mode=cockpit]');
 await b.waitFor('!!document.querySelector(".cockpit-rig")');
 await layout('#throttle');
 assert(!await b.evaluate('!!document.querySelector(".external-instruments-toggle,.autopilot-toggle")'));
 await click('[data-open-panel=fcu]');
 await b.waitFor('!!document.querySelector(".instrument-zoom .fcu-step-buttons")');
 await layout('#throttle');
 await click('.zoom-close');
}
// An exterior percentage height on the inner panel used to let the
// checklist paint through the next row, despite a correctly sized rail.
async function rails(){
 await click('[data-view-mode=exterior]');
 await b.waitFor('!!document.querySelector(".external-camera-input")');
 await click('.external-instruments-toggle');
 await b.waitFor('!!document.querySelector(".external-instruments")');
 for(const [w,h] of [[390,844],[932,390],[568,320]]){
  await size(w,h);
  if(w===568){
   await click('.stage .language-switch');
   await b.waitFor('document.documentElement.lang==="en"');
  }
  await retryExterior();
  const bounds=await b.evaluate(`new Promise(resolve=>{
   const until=performance.now()+15000;
   function measure(){
    if(!document.querySelector('.flight-comms .radio-caption')){
     if(performance.now()>until)return resolve(null);
     requestAnimationFrame(measure);
     return;
    }
    const rect=s=>document.querySelector(s)?.getBoundingClientRect();
    const panel=rect('.task-panel'),line=rect('.instruction'),rail=rect('.flight-task');
    const caption=rect('.radio-caption'),controls=rect('.touch-controls .controls');
    resolve({height:panel.height,gap:Math.max(line.top-panel.bottom,panel.top-line.bottom),
     width:rail.width,panelWidth:panel.width,captionBottom:caption.bottom,controlTop:controls.top});
   }
   measure();
  })`);
  assert(bounds,'No live caption');
  console.log(Date.now()-start,w,bounds);
  assert(bounds.height>35&&bounds.gap>=0&&bounds.panelWidth<=bounds.width+.5);
  assert(bounds.captionBottom<=bounds.controlTop);
  await layout('#throttle');
  if(w===568)await b.screenshot(evidence+'/rails.png');
 }
 await click('.stage .language-switch');
 await click('.external-instruments-toggle');
 await click('[data-view-mode=cockpit]');
}
// Match the physical stick from the simulator, including eased intermediate frames.
// Read all UI fields together so a mixed pitch/roll frame cannot pass.
async function meter(pitch,roll,dragging){
 const target=JSON.stringify({pitch,roll,dragging});
 await b.waitFor(`(({pitch,roll,dragging})=>{
  const s=window.__flightSim.snapshot(),meter=document.querySelector('.stick-meter');
  const pad=document.querySelector('.touch-controls .stick-pad'),dot=meter?.querySelector('.stick-pad-position');
  if(!dot||!!pad.querySelector('circle')!==dragging||!!pad.querySelector('line')!==dragging)return false;
  if(meter.getBoundingClientRect().bottom>pad.getBoundingClientRect().top)return false;
  const en=document.documentElement.lang==='en';
  function matches(axis,actual,target,position,negative,positive){
   const output=meter.querySelector('[data-stick-axis="'+axis+'"]'),label=output.parentElement;
   const percent=Math.round(actual*100),direction=percent===0?(en?'Neutral':'中立'):percent>0?positive:negative;
   return Math.abs(actual-target)<.002&&Math.abs(parseFloat(dot.style[position])-(50+42*actual))<.1
    &&output.textContent===Math.abs(percent)+'%'&&label.querySelector('small').textContent===direction
    &&label.scrollWidth<=label.clientWidth+1&&output.getBoundingClientRect().width>0;
  }
  return matches('pitch',s.stickPitch,pitch,'top',en?'Nose down':'低头',en?'Nose up':'抬头')
   &&matches('roll',s.stickRoll,roll,'left',en?'Left':'左',en?'Right':'右');
 })(${target})`,6000);
}
async function relativePortrait(){await relative(true);}
async function relative(portrait=false){
 if((await read()).time>3)await restartControls();
 const name=model+(portrait?'-portrait':'-landscape');
 const [w,h]=portrait?[390,844]:[844,390];
 await size(w,h);
 await b.waitFor(`innerWidth===${w}&&innerHeight===${h}&&!!${query(pad)}`);
 await meter(0,0,false);
 const origins=[await point(pad,.23,.75),await point(pad,.94,.15)];
 for(const [i,origin] of origins.entries()){
  await touch('Start',origin);
  await meter(0,0,true);
  // Sample the committed readout together with its source, before it settles.
  const transition=b.evaluate(`new Promise(resolve=>{
   const dot=document.querySelector('.stick-plot .stick-pad-position');
   // Physics can advance again between App's setState and React's DOM commit.
   const recent=[];
   function sample(){
    const {stickPitch,stickRoll,time}=window.__flightSim.snapshot();
    recent.push({pitch:stickPitch,roll:stickRoll,time});
    if(recent.length>4)recent.shift();
   }
   let id;
   function tick(){sample();id=requestAnimationFrame(tick);}
   tick();
   const observe=new MutationObserver(()=>{
    observe.disconnect();
    cancelAnimationFrame(id);
    sample();
    resolve({recent,x:parseFloat(dot.style.left),y:parseFloat(dot.style.top),
     labels:[...document.querySelectorAll('[data-stick-axis]')].map(o=>o.textContent)});
   });
   observe.observe(dot,{attributes:true,attributeFilter:['style']});
  })`);
  await touch('Move',offset(origin,30,-20));
  await meter(-.16,.32,true);
  const line=await b.evaluate(`(()=>{
   const l=document.querySelector('.stick-pad line'),r=l.getBoundingClientRect();
   const p=l.closest('.stick-pad').getBoundingClientRect();
   return {x:r.left,y:r.bottom,width:r.width,height:r.height,outside:r.right>p.right||r.top<p.top};
  })()`);
  assert(Math.abs(line.x-origin.x)<1&&Math.abs(line.y-origin.y)<1);
  assert(Math.abs(line.width-30)<1&&Math.abs(line.height-20)<1);
  assert.equal(line.outside,i===1);
  const frame=await transition;
  const match=frame.recent.find(s=>Math.abs(frame.x-50-s.roll*42)<.01&&Math.abs(frame.y-50-s.pitch*42)<.01);
  assert(match,JSON.stringify(frame));
  assert.deepEqual(frame.labels,[match.pitch,match.roll].map(v=>Math.abs(Math.round(v*100))+'%'));
  samples[name+i]={origin,line,frame,...await read()};
  console.log(Date.now()-start,name,i,line);
  if(i===1){
   if(model==='a320')await b.screenshot(evidence+'/'+name+'.png');
   await touch('Move',offset(origin,90,-70));
   await meter(-1,1,true);
   await touch('Move',offset(origin,-40,30));
   await meter(.32,-.52,true);
   await touch('Cancel');
  }else{
   await touch('End');
  }

  await meter(0,0,false);
 }
 await writeEvidence(evidence+'/pitch-direction.json',JSON.stringify({url,model,samples},null,2));
 await restartControls();
 await dual(portrait);
}
// Historical checkpoints can retain a previous test's bank and descent.
async function restartControls(){
 if(model==='a320')return key('KeyK','k');
 await b.click('.more-toggle');
 await b.waitFor('!!document.querySelector(".touch-utilities .retry-button")');
 await b.click('.touch-utilities .retry-button');
 await b.waitFor('window.__flightSim.snapshot().playing&&window.__flightSim.snapshot().time<5');
}
async function dual(portrait=false){
 const name=model+(portrait?'-portrait':'-landscape');
 const [w,h]=portrait?[390,844]:[844,390];
 await throttle();
 await meter(0,0,false);
 await restartControls();
 const origin=await point(pad),finger=offset(origin,20,0);
 const lever=await point(leverSelector,.5,.38,2);
 await touch('Start',origin);
 await touch('Move',finger);
 await touch('Start',finger,lever);
 await meter(0,.16,true);
 const before=await read();
 await size(h,w);
 await meter(0,0,false);
 await touch('Move',offset(finger,30,30),offset(lever,0,30));
 await touch('End');
 await meter(0,0,false);
 await center(name+'-rotate','s.playing&&s.time>'+before.time+'&&s.throttle==='+before.throttle);
 const fresh=await point(pad,.35,.35);
 await touch('Start',fresh);
 await meter(0,0,true);
 await touch('Move',offset(fresh,-20,20));
 await meter(.16,-.16,true);
 await touch('End');
 await meter(0,0,false);
 if(model==='737-300')await b.screenshot(evidence+'/'+name+'-rotated.png');
}
async function ground(){
 await size(844,390);
 await b.waitFor('!!document.querySelector(".touch-controls #throttle")');
 const lever=await point('#throttle',.5,.05,2);
 await touch('Start',lever);
 await touch('End');
 await check('rolling','s.noseWheelDown&&s.airData.groundSpeed>1');
 const origin=await point(pad);
 await touch('Start',origin);
 for(const sign of [1,-1]){
  await touch('Move',offset(origin,sign*40,0));
  await meter(0,sign*.52,true);
  await check('steer'+sign,'s.noseWheelDown&&s.yawRate*'+sign+'>.001');
 }
 await touch('End');
 await meter(0,0,false);
}
async function axes(){
 await layout('.throttle-track input');
 const neutral=await point(pad);
 await touch('Start',neutral);
 for(const [name,dx,dy,p,r] of [
  ['fine',14,-12,-.08,.1],['right',70,0,0,1],['left',-70,0,0,-1],
  ['pull',0,65,1,0],['push',0,-65,-1,0],['diagonal',-36.5,31.5,.35,-.45]
 ]){
  await touch('Move',offset(neutral,dx,dy));
  const response=(p?'&&s.pitchRate*'+p+'>0':'')+(r?'&&s.rollRate*'+r+'>0':'');
  await check(name,`Math.abs(s.stickPitch-(${p}))<.012&&Math.abs(s.stickRoll-(${r}))<.012`+response);
  await b.waitFor(`(()=>{
   const marker=${query('.stick-meter .stick-pad-position')};
   return Math.abs(parseFloat(marker.style.top)-(50+42*${p}))<1&&Math.abs(parseFloat(marker.style.left)-(50+42*${r}))<1;
  })()`);
 }
 await touch('End');
 await center('released');
}
async function brake(){
 const stick=await point(pad,.55,.46),button=await point('.touch-controls button',.5,.5,2);
 for(const first of [button,stick]){
  await deflect(stick);
  await touch('Start',stick,button);
  await check('brake-both-'+first.id,'s.brake&&s.stickRoll>.09&&s.stickPitch<-.07');
  await touch('End',first);
  if(first===stick)await center('brake-held','s.brake');
  else await check('stick-held','!s.brake&&s.stickRoll>.09');
  await touch('End');
  await center('brake-released-'+first.id,'!s.brake');
 }
}
async function throttle(){
 const stick=await point(pad,.45,.54),track=leverSelector;
 const low=await point(track,.5,.7,2),high=await point(track,.5,.3,2);
 for(const first of [high,stick]){
  await deflect(stick,-20,0);
  await touch('Start',stick,low);
  await touch('Move',stick,high);
  const held=await check('lever-both-'+first.id,'s.stickRoll<-.09&&s.throttle>.6');
  await touch('End',first);
  if(first===stick){
   await center('lever-held');
   await touch('Move',low);
   await check('lever-moved','s.throttle<.4');
  }else await check('lever-released','s.stickRoll<-.09&&s.throttle==='+held.throttle);
  const {throttle}=await read();
  await touch('End');
  await center('lever-retained-'+first.id,'s.throttle==='+throttle);
 }
}
async function interruptions(){
 const stick=await point(pad,.55,.48);
 async function hold(name){
  await deflect(stick);
  const {throttle}=await check('hold-'+name,'s.stickRoll>.09');
  return 's.throttle==='+throttle;
 }
 const stable=await hold('cancel');
 await touch('Cancel');
 await center('cancel',stable);
 await hold('pause');
 await key('KeyP','p');
 await center('pause','!s.playing&&'+stable);
 await touch('End');
 await key('KeyP','p');
 await hold('rotate');
 await size(390,844);
 await center('portrait','s.playing&&'+stable);
 await touch('End');
 await size(844,390);
 await center('landscape','s.playing&&'+stable);
}
async function exterior(){
 await deflect(await point(pad,.55,.5));
 const {throttle}=await check('before-switch','s.stickRoll>.09');
 await key('Digit2','2');
 const stable='s.throttle==='+throttle;
 await center('switch',stable);
 await touch('End');
 await size(568,320);
 await b.waitFor('!!document.querySelector(".external-camera-input")');
 await layout('.throttle-track input');
 const camera=await point('.external-camera-input');
 assert(await b.evaluate(`document.elementFromPoint(${camera.x},${camera.y}).matches('.external-camera-input')`));
 await b.screenshot(evidence+'/exterior.png');
 const before=await read();
 await touch('Start',await point(pad));
 await touch('Move',camera);
 const moved=await check('outside','s.stickPitch<-.98&&s.stickRoll>.98');
 assert.equal(moved.view,before.view);
 assert.equal(moved.x,before.x);
 assert.equal(moved.y,before.y);
 await touch('End');
 await center('exterior-release',stable);
 await key('Digit1','1');
 await size(844,390);
}
async function ownership(){
 const stick=await point(pad,.56,.45),other=await point(pad,.2,.8,2);
 await deflect(stick);
 const {throttle}=await check('owner','s.stickRoll>.1');
 const stable='s.throttle==='+throttle;
 await touch('Start',stick,other);
 await touch('End',other);
 await touch('Move',offset(stick,-45,35));
 await check('owner-moved','s.stickRoll<-.16&&s.stickPitch>.1');
 // Ask the browser to revoke native capture on the next movement.
 await b.evaluate(`${query(pad)}.addEventListener('pointermove',e=>e.currentTarget.releasePointerCapture(e.pointerId),{once:true})`);
 await touch('Move',stick);
 await touch('Move',await point(pad,.2,.3));
 await center('lost-capture',stable);
 await meter(0,0,false);
 await touch('End');
 assert.equal(await b.evaluate('document.querySelectorAll(".stick-pad").length'),1);
}
async function device(){
 const stick=await point(pad,.55,.45);
 const stable='s.throttle==='+(await read()).throttle;
 await deflect(stick);
 await check('before-input-change','s.stickRoll>.09');
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await center('touch-disabled',stable);
 await touch('End');
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
}
async function background(){
 const stick=await point(pad,.55,.45);
 await deflect(stick);
 const {throttle}=await check('before-blur','s.stickRoll>.09');
 const stable='s.playing&&s.throttle==='+throttle;
 await b.evaluate("window.dispatchEvent(new Event('blur'))");
 await center('blur',stable);
 await touch('End');
 await b.send('Emulation.setFocusEmulationEnabled',{enabled:false});
 await deflect(stick);
 await check('before-hide','s.stickRoll>.09');
 await b.send('Page.setWebLifecycleState',{state:'frozen'});
 try{
  assert(await b.evaluate('document.hidden'));
  await center('hidden','!s.playing&&s.throttle==='+throttle);
 }finally{
  await b.send('Page.setWebLifecycleState',{state:'active'});
  await b.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 }
 await touch('End');
 await center('visible','!s.playing&&s.time==='+samples.hidden.time);
 await click('.resume-panel .menu-primary');
 await center('confirmed',stable+'&&s.time>'+samples.hidden.time);
}
async function english(){
 await click('.stage .language-switch');
 await b.waitFor('document.querySelector(".touch-controls button").textContent==="Brakes"');
 await size(568,320);
 await layout('.throttle-track input');
 await deflect(await point(pad,.58,.48));
 await check('english','s.stickRoll>.14&&s.stickPitch<-.03');
 await meter(-.11,.16,true);
 await b.screenshot(evidence+'/english.png');
 await touch('End');
 await center('english-released');
 await size(844,390);
 await click('.stage .language-switch');
}
async function replay(){
 const audio=()=>b.evaluate(`(({played,radioTime,radioDuration,radioPaused,radioClip,radioReadyState,contextState,soundscape})=>
  ({played,radioTime,radioDuration,radioPaused,radioClip,radioReadyState,contextState,audible:soundscape?.audible}))(window.__flightSim.audioStats())`);
 const first=await b.evaluate(`new Promise(resolve=>{
  const until=performance.now()+20000;
  function sample(){
   const {radioTime,played,radioClip,radioPaused,soundscape}=window.__flightSim.audioStats();
   if(radioTime>0&&!radioPaused&&played>0)return resolve({radioTime,played,radioClip,audible:soundscape.audible});
   if(performance.now()>until)return resolve(null);
   requestAnimationFrame(sample);
  }
  sample();
 })`);
 assert(first?.audible,'Opening transmission was not audible');
 console.log('voice',first);
 await size(844,390);
 await size(390,844);
 const second=await audio();
 console.log('returned',second);
 assert(second.audible);
 if(second.radioClip===first.radioClip){
  assert.equal(first.played,second.played);
  assert(second.radioTime>=first.radioTime);
 }else assert(!second.radioClip||second.played>first.played);
 samples.voice={first,second};
 await b.key('ArrowUp','ArrowUp');
 try{
  await b.waitFor('window.__flightSim.snapshot().stickPitch<-.1');
  await b.waitFor('!!window.__flightSim.snapshot().result',90000);
 }finally{await b.key('ArrowUp','ArrowUp','keyUp');}
 console.log(Date.now()-start,'result');
 await b.waitFor('window.__flightSim.audioStats().failure.playing',30000);
 const voice=()=>b.evaluate(`(({elapsed,sourceChanges,playRequests,playing,failed})=>({elapsed,sourceChanges,playRequests,playing,failed}))(window.__flightSim.audioStats().failure)`);
 const f=await voice();
 await size(844,390);
 await size(390,844);
 const next=await voice();
 console.log('failure',f,next);
 samples.failureAudio={f,next};
 assert(!next.failed&&next.elapsed>=f.elapsed);
 assert.equal(f.sourceChanges,next.sourceChanges);
 assert.equal(f.playRequests,next.playRequests);
 await b.waitFor('!!document.querySelector(".replay-pause:enabled")&&!window.__flightSim.replay().loading',60000);
 const cursor=()=>b.evaluate('window.__flightSim.replay()');
 await b.waitFor('window.__flightSim.replay().elapsed>0');
 await b.screenshot(evidence+'/report.png');
 await click('.replay-panel-toggle');
 await b.waitFor('!document.querySelector(".level-result")');
 await b.screenshot(evidence+'/replay.png');
 for(const paused of [false,true]){
  if(paused)await click('.replay-pause');
  await b.waitFor('window.__flightSim.replay().paused==='+paused);
  let prior=await cursor();
  for(const [w,h] of [[844,390],[390,844]]){
   await size(w,h);
   if(!paused)await b.waitFor('window.__flightSim.replay().elapsed>'+prior.elapsed+'||window.__flightSim.replay().cycles>'+prior.cycles);
   const current=await cursor();
   console.log(Date.now()-start,'replay',w,paused,prior.elapsed,current.elapsed,current.cycles);
   samples['replay-'+w+'-'+paused]=current;
   assert.equal(current.paused,paused);
   assert.equal(current.duration,prior.duration);
   if(paused)assert.equal(current.elapsed,prior.elapsed);
   else assert(current.elapsed>=prior.elapsed||current.cycles>prior.cycles);
   prior=current;
  }
 }
 await click('.replay-panel-toggle');
 await b.waitFor('!!document.querySelector(".level-result")');
 await click('.replay-pause');
 await b.waitFor('!window.__flightSim.replay().paused&&window.__flightSim.audioStats().soundscape.audible');
}
async function desktop(){
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await b.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,mobile:false,deviceScaleFactor:Number(process.env.PILOT_TOUCH_DPR||1)});
 await b.waitFor('!'+query('.touch-controls'));
 assert(await b.evaluate(`(()=>{
  const r=document.querySelector('.stage').getBoundingClientRect();
  return Math.abs(r.width/r.height-1585/992)<.001&&r.height>799&&!!document.querySelector('.cockpit-rig .controls');
 })()`));
 await b.screenshot(evidence+'/desktop.png');
 await key('KeyK','k');
 const panel='.cockpit-stick-panel .stick-pad';
 for(const [code,sign] of [['ArrowUp',-1],['ArrowDown',1]]){
  await b.key(code,code);
  await check(code,`s.stickPitch*${sign}>.15&&s.pitchRate*${sign}>0`);
  assert(await b.evaluate(`(parseFloat(${query(panel+' .stick-pad-position')}.style.top)-50)*${sign}>0`));
  await b.key(code,code,'keyUp');
  await center(code+'-released');
 }
 const mouse=async(type,x,y)=>b.send('Input.dispatchMouseEvent',{type,...await point(panel,x,y),button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 await mouse('mousePressed',.75,.2);
 await check('mouse-forward','s.stickPitch<-.4&&s.stickRoll>.35&&s.pitchRate<0');
 await mouse('mouseMoved',.25,.8);
 await check('mouse-back','s.stickPitch>.4&&s.stickRoll<-.35&&s.pitchRate>0');
 await mouse('mouseReleased',.25,.8);
 await center('mouse-released');
 await key('KeyH','h');
 await b.waitFor('document.querySelector(".help-panel").textContent.includes("前推压头 / 后拉抬头")');
}
try{
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await size(390,844);
 const classic=model==='737-300';
 const levelId=classic?'history-taca110':selected.includes('ground')?'takeoff':'handling';
 await click(classic?'[data-stage-id=history]':'[data-stage-id=training]');
 await b.waitFor(`!!document.querySelector('[data-level-id="${levelId}"]')`);
 const steps=await b.evaluate(`(()=>{
  const tiles=[...document.querySelectorAll('.level-tile')];
  return tiles.findIndex(t=>t.dataset.levelId==='${levelId}')-tiles.findIndex(t=>t.matches('[aria-pressed=true]'));
 })()`);
 const arrow=steps>0?'ArrowRight':'ArrowLeft';
 for(let i=0;i<Math.abs(steps);i++)await key(arrow,arrow);
 await b.waitFor(`!!document.querySelector('[data-level-id="${levelId}"][aria-pressed=true]')`);
 await click(classic?'.enter-level':'.practice');
 await b.waitFor('!!document.querySelector(".confirm-panel,.briefing-card")');
 if(await b.evaluate('!!document.querySelector(".confirm-panel")'))await click('.confirm-panel .menu-primary');
 assert(await b.evaluate("matchMedia('(pointer: coarse)').matches"));
 await b.waitFor(`window.__flightSim.snapshot().levelId==='${levelId}'`);
 const briefing=Date.now();
 let stage;
 while(!await b.evaluate('!!document.querySelector(".briefing-card .primary-button:enabled")&&!document.querySelector(".entry-cover")')){
  const info=await b.evaluate('document.querySelector(".airport-loading")?.innerText');
  if(info&&info!==stage)console.log(Date.now()-start,stage=info);
  if(Date.now()-briefing>120000)throw Error('Briefing did not finish: '+info);
  await new Promise(resolve=>setTimeout(resolve,500));
 }

 if(!selected.length||selected.includes('portrait'))await b.screenshot(evidence+'/briefing.png');
 await b.evaluate('document.querySelector(".briefing-card .primary-button:enabled").focus()');
 await key('Enter','Enter');
 await b.waitFor('window.__flightSim.snapshot().playing');
 if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');
 await check('ready','s.playing&&s.time>0');
 assert.equal(await b.evaluate('window.__flightSim.snapshot().aircraft.model'),model);
 if(!selected.includes('replay'))await key('Digit1','1');
 for(const name of selected.length?selected:Object.keys(checks).filter(name=>!['replay','rails','ground','dual','relative','relativePortrait'].includes(name))){
  if(!['portrait','replay','ground','relative','relativePortrait'].includes(name)){await size(844,390);await key('KeyK','k');}
  await checks[name]();
  console.log(Date.now()-start,'passed',name);
  await writeEvidence(evidence+'/pitch-direction.json',JSON.stringify({url,model,samples},null,2));
 }
 const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||(e.method==='Log.entryAdded'&&e.params.entry.level==='error'));
 assert.equal(errors.length,0,'Unexpected browser errors');
}catch(error){
 console.error(b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.params?.entry?.level==='error').slice(-3).map(e=>e.params.entry?.text||e.params.exceptionDetails?.text));
 console.error(await read(),await b.evaluate('[innerWidth,innerHeight,matchMedia("(pointer: coarse)").matches]'));
 await b.screenshot(evidence+'/failure.png');
 throw error;
}finally{
 await writeEvidence(evidence+'/pitch-direction.json',JSON.stringify({url,model,samples},null,2));
 await b.close();
}
