import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';

const url=process.argv[2]||'http://127.0.0.1:18083/';
const checks={axes,brake,throttle,interruptions,exterior,ownership,device,background,english,desktop};
const selected=process.argv.slice(3);
for(const name of selected)assert(Object.hasOwn(checks,name),name);
const evidence=await evidenceDirectory('check-pitch','check-pitch');
const start=Date.now(),b=await connect(url,844,390),samples={};
const pad='.touch-controls .stick-pad';
const query=selector=>'document.querySelector('+JSON.stringify(selector)+')';
const touch=(type,...touchPoints)=>b.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints});
const point=(selector,x=.5,y=.5,id=1)=>b.evaluate(`(()=>{
 const r=${query(selector)}.getBoundingClientRect();
 return {x:r.left+r.width*${x},y:r.top+r.height*${y},id:${id}};
})()`);
const key=async(code,value)=>{await b.key(code,value);await b.key(code,value,'keyUp');};
const size=(width,height)=>b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true,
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
 await b.click(selector);
}
async function layout(selector){
 for(const target of [pad,'.touch-controls button',selector]){
  assert(await b.evaluate(`(()=>{
   const el=${query(target)},r=el.getBoundingClientRect();
   return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth
    &&el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
  })()`),'Unreachable '+target);
 }
 assert(await b.evaluate(`${query('.stage')}.getBoundingClientRect().bottom<=${query(pad)}.getBoundingClientRect().top`));
}
async function axes(){
 await layout('.throttle-track input');
 const neutral=await point(pad);
 await touch('Start',neutral);
 for(const [name,p,r] of [['fine',-.08,.1],['right',0,1],['left',0,-1],['pull',1,0],['push',-1,0],['diagonal',.35,-.45]]){
  await touch('Move',await point(pad,.5+r*(Math.abs(r)===1?.75:.5),.5+p*.5));
  const response=(p?'&&s.pitchRate*'+p+'>0':'')+(r?'&&s.rollRate*'+r+'>0':'');
  await check(name,`Math.abs(s.stickPitch-(${p}))<.012&&Math.abs(s.stickRoll-(${r}))<.012`+response);
  await b.waitFor(`(()=>{
   const marker=${query(pad+' .stick-pad-position')};
   return Math.abs(parseFloat(marker.style.top)-(50+42*${p}))<1&&Math.abs(parseFloat(marker.style.left)-(50+42*${r}))<1;
  })()`);
 }
 await touch('End');
 await center('released');
}
async function brake(){
 const stick=await point(pad,.55,.46),button=await point('.touch-controls button',.5,.5,2);
 for(const first of [button,stick]){
  await touch('Start',stick);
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
 const stick=await point(pad,.45,.54),track='.throttle-track input';
 const low=await point(track,.5,.7,2),high=await point(track,.5,.3,2);
 for(const first of [high,stick]){
  await touch('Start',stick);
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
  await touch('Start',stick);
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
 await center('portrait','!s.playing&&'+stable);
 await touch('End');
 await size(844,390);
 await key('KeyP','p');
 await center('landscape','s.playing&&'+stable);
}
async function exterior(){
 await touch('Start',await point(pad,.55,.5));
 const {throttle}=await check('before-switch','s.stickRoll>.09');
 await key('Digit2','2');
 const stable='s.throttle==='+throttle;
 await center('switch',stable);
 await touch('End');
 await size(568,320);
 await b.waitFor('!!document.querySelector(".external-camera-input")');
 await layout('.external-control-deck .throttle-track input');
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
 await touch('Start',stick);
 const {throttle}=await check('owner','s.stickRoll>.1');
 const stable='s.throttle==='+throttle;
 await touch('Start',stick,other);
 await touch('End',other);
 await touch('Move',await point(pad,.41,.56));
 await check('owner-moved','s.stickRoll<-.16&&s.stickPitch>.1');
 // Ask the browser to revoke native capture on the next movement.
 await b.evaluate(`${query(pad)}.addEventListener('pointermove',e=>e.currentTarget.releasePointerCapture(e.pointerId),{once:true})`);
 await touch('Move',stick);
 await touch('Move',await point(pad,.2,.3));
 await center('lost-capture',stable);
 await touch('End');
 const panel='.cockpit-stick-panel .stick-pad';
 await touch('Start',await point(panel,.5,.2));
 await check('panel-touch-forward','s.stickPitch<-.3&&s.pitchRate<0');
 await touch('Move',await point(panel,.5,.8));
 await check('panel-touch-back','s.stickPitch>.3&&s.pitchRate>0');
 await touch('End');
 await center('panel-released',stable);
}
async function device(){
 const stick=await point(pad,.55,.45);
 const stable='s.throttle==='+(await read()).throttle;
 await touch('Start',stick);
 await check('before-input-change','s.stickRoll>.09');
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await center('touch-disabled',stable);
 await touch('End');
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
}
async function background(){
 const stick=await point(pad,.55,.45);
 await touch('Start',stick);
 const {throttle}=await check('before-blur','s.stickRoll>.09');
 const stable='s.playing&&s.throttle==='+throttle;
 await b.evaluate("window.dispatchEvent(new Event('blur'))");
 await center('blur',stable);
 await touch('End');
 await b.send('Emulation.setFocusEmulationEnabled',{enabled:false});
 await touch('Start',stick);
 await check('before-hide','s.stickRoll>.09');
 await b.send('Page.setWebLifecycleState',{state:'frozen'});
 try{
  assert(await b.evaluate('document.hidden'));
  await center('hidden',stable);
 }finally{
  await b.send('Page.setWebLifecycleState',{state:'active'});
  await b.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 }
 await touch('End');
 await center('visible',stable);
}
async function english(){
 await click('.stage .language-switch');
 await b.waitFor('document.querySelector(".touch-controls button").textContent==="Brakes"');
 await size(568,320);
 await layout('.throttle-track input');
 await touch('Start',await point(pad,.58,.48));
 await check('english','s.stickRoll>.14&&s.stickPitch<-.03');
 await b.screenshot(evidence+'/english.png');
 await touch('End');
 await center('english-released');
 await size(844,390);
 await click('.stage .language-switch');
}
async function desktop(){
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await b.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,mobile:false,deviceScaleFactor:1});
 assert(await b.evaluate(query('.touch-controls')+'.offsetHeight===0'));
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
 await size(844,390);
 await click('[data-stage-id=training]');
 await click('[data-level-id=handling]');
 await click('.practice');
 await click('.confirm-panel .menu-primary');
 await click('.briefing-card .primary-button:enabled');
 await check('ready','s.playing&&s.time>0');
 for(const name of selected.length?selected:Object.keys(checks)){
  await key('KeyK','k');
  await checks[name]();
 }
 const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||(e.method==='Log.entryAdded'&&e.params.entry.level==='error'));
 assert.equal(errors.length,0,'Unexpected browser errors');
}catch(error){
 console.error(await read(),await b.evaluate('[innerWidth,innerHeight,matchMedia("(pointer: coarse)").matches]'));
 await b.screenshot(evidence+'/failure.png');
 throw error;
}finally{
 await writeEvidence(evidence+'/pitch-direction.json',JSON.stringify({url,samples},null,2));
 await b.close();
}
