import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';

import {connect}from './cdp.mjs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

const started=performance.now();
const evidence=await evidenceDirectory('check-exterior','check-exterior');
const selected=process.argv.slice(3).filter(arg=>arg!=='--framed'),samples={};
// Headless shell keeps every tab focused. It can use a same-origin test
// host with the game at (0,0) and a focusable button just below the frame.
const framed=process.argv.includes('--framed');
const browser=await connect(process.argv[2]||'http://127.0.0.1:18083/',1280,framed?832:800);
const inFrame=expression=>`((window,document)=>(${expression}))(frames[0],frames[0].document)`;
const b=framed?{
 ...browser,
 evaluate:expression=>browser.evaluate(inFrame(expression)),
 waitFor:(expression,timeout)=>browser.waitFor(inFrame(expression),timeout),
 async click(selector){
  const target=await point(selector);
  await mouse('mousePressed',target);
  await mouse('mouseReleased',target);
 }
}:browser;
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const snapshotFields=[
 'playing','time','timeScale','levelId','phase','checkpointLabel','x','y','z','pitch','roll','yaw',
 'speed','verticalSpeed','pitchRate','rollRate','yawRate','stickPitch','stickRoll','throttle',
 'thrust','totalThrustN','thrustMode','gear','gearPosition','flaps','flapPosition','slatAngle',
 'spoilersArmed','spoilersDeployed','autoBrake','autoBrakeActive','brake','reverse','autoPilot',
 'flightDirector','autoThrust','autoThrustActive','apprArmed','locCaptured','gsCaptured','speedMode',
 'selectedHeading','selectedSpeed','selectedAltitude','landingChecklistConfirmed','goAround'
];
const snap=()=>b.evaluate(`(()=>{
 const s=window.__flightSim.snapshot();
 return {...Object.fromEntries(${JSON.stringify(snapshotFields)}.map(k=>[k,s[k]])),
  rudder:s.controls.rudder,rudderAssist:s.controls.rudderAssist,power:s.systems.fcuPowered,
  practice:s.mission?.practice,engines:s.engines.map(({n1,lever,thrustN,status})=>({n1,lever,thrustN,status}))};
})()`);
async function frozen(before,label){
 const after=await snap();
 assert.equal(before.playing,false,label);
 for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
  assert(isDeepStrictEqual(after[key],before[key]),label+' changed '+key);
 }
}
const frame=async()=>{
 const {data}=await b.send('Page.captureScreenshot',{format:'png',clip:{x:420,y:180,width:440,height:230,scale:1}});
 return createHash('sha256').update(data,'base64').digest('hex');
};
async function clean(){assert.deepEqual(await b.evaluate('document.body.innerText.split("\\n").filter(s=>/\\p{Script=Han}/u.test(s))'),[]);assert.deepEqual(await b.evaluate('window.__flightSim.missingTranslations()'),[]);}
async function checkInstruments(mode, expanded){
 const cockpit=mode==='cockpit';
 await b.waitFor(`document.querySelector('.stage').dataset.activeView==='${mode}'&&window.__flightSim.viewStats().mode==='${mode}'`);
 const state=await b.evaluate(`(async()=>{
  const visible=async selector=>{
   const el=document.querySelector(selector);
   if(!el?.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false;
   return new Promise(resolve=>{
    const observer=new IntersectionObserver(([entry])=>{
     observer.disconnect();
     resolve(entry.intersectionRatio>0);
    });
    observer.observe(el);
   });
  };
  const root='${cockpit?'.cockpit-rig':'.external-instruments'}';
  return {
   pressed:document.querySelector('.external-instruments-toggle')?.getAttribute('aria-pressed')??null,
   expanded:document.querySelector('.stage').classList.contains('instruments-expanded'),
   panel:!!document.querySelector('.external-instruments'),
   pfd:await visible(root+' .pfd'),
   fcu:await visible(root+' .fcu-panel'),
   metrics:await visible('.external-flight-data [data-external-metric="IAS"]')
  };
 })()`);
 assert.deepEqual(state,{
  pressed:cockpit?null:String(expanded),expanded:!cockpit&&expanded,panel:!cockpit&&expanded,
  pfd:cockpit||expanded,fcu:cockpit||expanded,metrics:!cockpit&&!expanded
 },mode);
}
async function checkCompactControls(){
 assert(await b.evaluate(`['.external-instruments-toggle','.external-control-deck .stick-pad','#throttle'].every(selector=>{
  const el=document.querySelector(selector);
  const r=el.getBoundingClientRect();
  const disabled=el.matches(':disabled,[aria-disabled="true"]');
  return disabled===(selector!=='.external-instruments-toggle')&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
 })`),'Compact controls must stay visible with only the instrument toggle enabled');
}
async function startFlight(language){
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);
 if(!await b.evaluate(`document.documentElement.lang.startsWith('${language}')`))await b.click('.language-switch');
 await b.click('[data-stage-id="training"]');
 const lesson='[data-level-id="ils-approach"]';
 await b.waitFor('!!document.querySelector('+JSON.stringify(lesson)+')');
 await b.evaluate('document.querySelector('+JSON.stringify(lesson)+').scrollIntoView({block:"nearest"})');
 await b.click(lesson);
 await b.click('.enter-level');
 await b.waitFor('!!document.querySelector(".flight-card .primary-button:enabled")',60000);
 await b.click('[data-view-mode="exterior"]');
 await b.click('.flight-card .primary-button');
 await b.waitFor('window.__flightSim.snapshot().time>1',60000);
 await tap('KeyP','p');
 await b.waitFor('!!document.querySelector(".pause-menu")&&!document.querySelector(".flight-card")');
 samples.paused=await snap();
 assert.equal(samples.paused.playing,false);
 assert.equal(await b.evaluate('document.querySelectorAll("[data-view-mode]").length'),2);
 console.log('Paused after',Math.round(performance.now()-started),'ms');
}
async function checkPauseMenu(){
 const before=await snap();
 for(const [key,mode] of [['Digit1','cockpit'],['Digit2','exterior']]){
  await tap(key,key.slice(-1));
  await b.waitFor('document.querySelector(".stage").dataset.activeView==='+JSON.stringify(mode));
  assert(await b.evaluate(`(()=>{
   const r=document.querySelector('.pause-menu').getBoundingClientRect();
   return Math.abs(r.left+r.right-innerWidth)<2&&Math.abs(r.top+r.bottom-innerHeight)<2
    &&!document.querySelector('.briefing-card,dialog[open]');
  })()`),'Centered non-modal pause in '+mode);
  await point('.pause-menu .menu-primary');
  await point('[data-view-mode="'+mode+'"]');
  await b.screenshot(evidence+'/pause-'+mode+'.png');
 }
 await tap('KeyK','k');
 await tap('KeyH','h');
 await b.waitFor('document.activeElement.id==="help-title"');
 for(const [code,key] of [['KeyK','k'],['KeyP','p'],['Digit1','1']])await tap(code,key);
 assert.equal(await b.evaluate('document.querySelector(".stage").dataset.activeView'),'exterior');
 await tap('Escape','Escape');
 await b.waitFor('document.activeElement.id==="pause-title"');
 await frozen(before,'pause and help');
 await b.click('.pause-menu .menu-primary');
 await nextTick();
 await tap('Escape','Escape');
 await b.waitFor('!!document.querySelector(".pause-menu")');
 await tap('KeyH','h');
 await b.waitFor('!!document.querySelector(".help-panel")');
 await tap('KeyH','h');
 await b.waitFor('!!document.querySelector(".pause-menu")');
 await tap('Escape','Escape');
 await nextTick();
 await b.click('.pause-button');
 await b.waitFor('!!document.querySelector(".pause-menu")');
 samples.paused=await snap();
 assert.equal(samples.paused.playing,false);
 console.log('Pause, view and help shortcuts passed');
}

async function checkViews(){
 const before=samples.paused;
 await clean();
 await checkInstruments('exterior',true);
 await b.screenshot(`${evidence}/exterior-instruments.png`);
 await b.send('Emulation.setDeviceMetricsOverride',{width:640,height:400,deviceScaleFactor:1,mobile:false});
 await checkInstruments('exterior',true);
 await checkCompactControls();
 await b.click('.external-instruments-toggle');
 await checkInstruments('exterior',false);
 await b.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await b.click('[data-view-mode="cockpit"]');
 await checkInstruments('cockpit',false);
 await tap('KeyG','g');
 await b.click('.fcu-step-buttons button');
 await frozen(before,'cockpit');
 await b.click('[data-view-mode="exterior"]');
 await checkInstruments('exterior',false);
 await clean();
 await b.screenshot(`${evidence}/exterior-follow.png`);
 await b.click('.external-instruments-toggle');
 await checkInstruments('exterior',true);
 for(const [key,mode]of[['Digit1','cockpit'],['Digit2','exterior']]){
  await tap(key,key.slice(-1));
  await checkInstruments(mode,true);
  await frozen(before,'paused camera');const a=await b.evaluate('window.__flightSim.aircraftStats()');assert.equal(a.visible,mode!=='cockpit');await clean();const listener=await b.evaluate('window.__flightSim.audioStats().soundscape.listener');assert.equal(listener.exterior,mode!=='cockpit');}
 const initialFrame=await frame();
 await tap('Digit3','3');assert.equal(await b.evaluate('window.__flightSim.viewStats().mode'),'exterior');const initialView=await b.evaluate('window.__flightSim.viewStats()'),fan=await b.evaluate('window.__flightSim.aircraftStats().fanAngles');await b.send('Input.dispatchMouseEvent',{type:'mousePressed',x:790,y:280,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1030,y:310,button:'left',buttons:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:1030,y:310,button:'left',buttons:0,clickCount:1});await b.waitFor(`Math.abs(window.__flightSim.viewStats().position[0]-(${initialView.position[0]}))>5`);
 samples.orbit=await b.evaluate('window.__flightSim.viewStats()');assert(Math.abs(samples.orbit.selection.azimuth-initialView.selection.azimuth)>.5);
 assert.notEqual(await frame(),initialFrame,'orbit must redraw the visible scene before resume');
 await frozen(before,'paused camera');assert.deepEqual(await b.evaluate('window.__flightSim.aircraftStats().fanAngles'),fan);await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:790,y:280,deltaY:100,deltaX:0});await sleep(100);assert((await b.evaluate('window.__flightSim.viewStats().selection.distance'))>85);await b.screenshot(`${evidence}/exterior-orbit.png`);const pinchBefore=await b.evaluate('window.__flightSim.viewStats().selection.distance');await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:790,y:280,id:1},{x:890,y:280,id:2}]});await b.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:740,y:280,id:1},{x:940,y:280,id:2}]});await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});assert((await b.evaluate('window.__flightSim.viewStats().selection.distance'))<pinchBefore-10);await frozen(before,'paused camera');await b.send('Input.dispatchMouseEvent',{type:'mousePressed',x:790,y:280,button:'left',buttons:1,clickCount:2});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:790,y:280,button:'left',buttons:0,clickCount:2});await b.waitFor('window.__flightSim.viewStats().selection.distance===85&&window.__flightSim.viewStats().selection.azimuth===0&&window.__flightSim.viewStats().selection.elevation===.23');
 await frozen(before,'camera reset');
}

async function checkResume(){
 await tap('KeyP','p');
 await b.key('ArrowRight','ArrowRight');
 await b.waitFor(`window.__flightSim.snapshot().roll>${samples.paused.roll+.008}`,30000);
 await b.key('ArrowRight','ArrowRight','keyUp');
 const banked=await snap();
 assert(banked.roll>samples.paused.roll+.005);
 assert(!banked.autoPilot);
 await b.waitFor('Math.abs(window.__flightSim.snapshot().stickRoll)<.01',10000);
 await tap('KeyG','g');
 await tap('KeyF','f');
 // At this airspeed A320 CONF 1 extends only slats. Select CONF 2
 // below its speed limit to also verify actual trailing edge travel.
 await b.waitFor('(()=>{const s=window.__flightSim.snapshot();return s.gearPosition>.1&&s.flaps===1&&s.slatAngle>0&&s.speed*1.944<199})()',30000);
 await tap('KeyF','f');
 await b.waitFor('window.__flightSim.snapshot().flapPosition>.1');
 const actual=await pauseFlight();
 samples.actuators=await b.evaluate('window.__flightSim.aircraftStats()');
 assert.equal(actual.flaps,2);
 assert(Math.abs(samples.actuators.gearPosition-actual.gearPosition)<.02);
 assert(Math.abs(samples.actuators.flapPosition-actual.flapPosition)<.02);
 assert(Math.abs(samples.actuators.slatAngle-actual.slatAngle*Math.PI/180)<.01);
 await clean();
 await b.screenshot(`${evidence}/exterior-configuration.png`);
 await b.send('Emulation.setDeviceMetricsOverride',{width:640,height:400,deviceScaleFactor:1,mobile:false});await clean();await b.screenshot(`${evidence}/exterior-compact.png`);const r=await b.evaluate('document.querySelector(".external-control-deck").getBoundingClientRect().toJSON()');assert(r.left>=0&&r.bottom<=400);assert(await b.evaluate('(()=>{const deck=document.querySelector(".external-control-deck").getBoundingClientRect();return [...document.querySelectorAll(".external-control-deck button")].every(el=>{const r=el.getBoundingClientRect();return r.left>=deck.left-1&&r.right<=deck.right+1})})()'));assert(await b.evaluate('document.querySelector("#throttle").getBoundingClientRect().height>30'));await tap('KeyP','p');await b.waitFor('window.__flightSim.snapshot().playing');await b.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await b.waitFor('!!document.querySelector(".orientation-dialog")&&!window.__flightSim.snapshot().playing');const portrait=await snap();assert(await b.evaluate('document.querySelector(".stage").inert'));assert.equal(portrait.stickPitch,0);assert.equal(portrait.stickRoll,0);await sleep(400);await frozen(portrait,'portrait');for(const[code,key]of[['KeyP','p'],['KeyG','g'],['KeyT','t'],['ArrowDown','ArrowDown']])await tap(code,key);await frozen(portrait,'portrait');await clean();await b.screenshot(`${evidence}/exterior-portrait.png`);await b.click('.orientation-language');assert(await b.evaluate('document.querySelector("#orientation-title").textContent.includes("横屏")'));await b.click('.orientation-language');await clean();await b.send('Emulation.setDeviceMetricsOverride',{width:640,height:400,deviceScaleFactor:1,mobile:false});await b.waitFor('!document.querySelector(".orientation-dialog")');assert(!(await snap()).playing);await frozen(portrait,'landscape');await tap('KeyP','p');await b.waitFor('window.__flightSim.snapshot().time>'+JSON.stringify(portrait.time+.1));await tap('KeyP','p');samples.stats=await b.evaluate('window.__flightSim.stats()');assert(samples.stats.calls<130);await tap('Digit1','1');
}

const mouse=(type,point)=>b.send('Input.dispatchMouseEvent',{
 type,...point,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1
});
const touch=(type,point)=>b.send('Input.dispatchTouchEvent',{
 type,touchPoints:point?[{...point,id:1}]:[]
});
const repeat=(code,key)=>b.send('Input.dispatchKeyEvent',{type:'keyDown',code,key,autoRepeat:true});
async function point(selector,rx=.5,ry=.5){
 const position=await b.evaluate(`(()=>{
  const el=document.querySelector(${JSON.stringify(selector)});
  if(!el)return null;
  const r=el.getBoundingClientRect(),x=r.x+r.width*${rx},y=r.y+r.height*${ry};
  return el.contains(document.elementFromPoint(x,y))?{x,y}:null;
 })()`);
 assert(position,'Unreachable control: '+selector);
 return position;
}
async function pauseFlight(){
 await tap('KeyP','p');
 await b.waitFor('!!document.querySelector(".pause-menu")');
 const s=await snap();
 assert(!s.playing);
 return s;
}
async function resumeFlight(before){
 await tap('KeyP','p');
 await b.waitFor(`window.__flightSim.snapshot().time>${before.time+.1}`);
}
async function nextTick(){
 const {time}=await snap();
 await b.waitFor(`window.__flightSim.snapshot().time>${time+.1}`);
}
async function neutral(before,label){
 await nextTick();
 const s=await snap();
 assert(s.playing,label);
 for(const key of ['throttle','gear','flaps','autoBrake','spoilersArmed','selectedHeading','selectedAltitude','selectedSpeed','checkpointLabel']){
  assert.equal(s[key],before[key],label+' changed '+key);
 }
 assert.equal(s.stickPitch,0,label);
 assert.equal(s.stickRoll,0,label);
 assert.equal(s.brake,false,label);
}
const stick='.external-control-deck .stick-pad';
async function checkControls(){
 await b.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await tap('Digit2','2');
 await checkInstruments('exterior',true);
 const before=await snap();
 const heading='.fcu-selection:nth-child(2) .fcu-step-buttons button';
 const gear='.switches > button',flaps='.flap-buttons button:last-child',idle='.detent-buttons button:last-child';
 for(const letter of 'gfaidubmvczlxkqe')await tap('Key'+letter.toUpperCase(),letter);
 await tap('Space',' ');
 await tap('KeyH','h');
 await b.click('.rudder-assist-toggle');
 await tap('Escape','Escape');
 await b.waitFor('!!document.querySelector(".pause-menu")');
 await frozen(before,'keyboard');
 const grip=await point('#throttle');
 await mouse('mousePressed',grip);
 await mouse('mouseMoved',await point('#throttle',.5,.85));
 await mouse('mouseReleased',grip);
 for(const selector of [heading,gear,flaps,idle,'.fcu-power','.brake-switch','.retry-button','.stage-retry']){
  if(selector==='.stage-retry'){
   await b.click('.task-details summary');
   await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',...await point('.procedure-panel'),deltaY:300,deltaX:0});
   await b.waitFor(`(()=>{const el=document.querySelector('.stage-retry'),r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`);
  }
  await point(selector);
  assert(await b.evaluate(`document.querySelector('${selector}').matches(':disabled')`),selector);
  await b.click(selector);
 }
 for(let i=0;i<3;i++)await b.click(heading);
 await frozen(before,'mouse clicks');
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 // The touch control strip changes the stage bounds and moves the FCU.
 await b.waitFor('document.querySelector(".touch-controls").offsetHeight>0');
 const target=await point(heading);
 for(let i=0;i<3;i++){
  await touch('touchStart',target);
  await touch('touchEnd');
 }
 await touch('touchStart',await point(stick));
 await touch('touchMove',await point(stick,.85,.85));
 await touch('touchCancel');
 await frozen(before,'touch taps and drag');
 await b.key('KeyW','w');
 await b.key('ArrowDown','ArrowDown');
 await touch('touchStart',target);
 await resumeFlight(before);
 await touch('touchEnd');
 await repeat('KeyW','w');
 await repeat('ArrowDown','ArrowDown');
 await neutral(before,'held since pause');
 await b.key('KeyW','w','keyUp');
 await b.key('ArrowDown','ArrowDown','keyUp');
 await touch('touchStart',target);
 await touch('touchEnd');
 await b.waitFor(`window.__flightSim.snapshot().selectedHeading===${(before.selectedHeading+5)%360}`);
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await b.waitFor('document.querySelector(".touch-controls").offsetHeight===0');
 console.log('Paused controls and touch passed');

 // A click is generated on release. Hold it through the same pause as the keys.
 const mouseTarget=await point(heading);
 await mouse('mousePressed',mouseTarget);
 await b.key('KeyS','s');
 await b.key('ArrowLeft','ArrowLeft');
 await b.waitFor(`window.__flightSim.snapshot().throttle<${before.throttle}&&window.__flightSim.snapshot().stickRoll<0`);
 const held=await pauseFlight();
 await repeat('KeyS','s');
 await repeat('ArrowLeft','ArrowLeft');
 await frozen(held,'keyboard hold');
 await resumeFlight(held);
 await mouse('mouseReleased',mouseTarget);
 await repeat('KeyS','s');
 await repeat('ArrowLeft','ArrowLeft');
 await neutral(held,'held since flight');
 await b.key('KeyS','s','keyUp');
 await b.key('ArrowLeft','ArrowLeft','keyUp');
 await b.click(heading);
 assert.equal((await snap()).selectedHeading,(held.selectedHeading+5)%360);
 await b.key('KeyW','w');
 await b.waitFor(`window.__flightSim.snapshot().throttle>${held.throttle}`);
 await b.key('KeyW','w','keyUp');
 await b.click(idle);
 assert.equal((await snap()).throttle,0);
 samples.held=await pauseFlight();
 console.log('Cross-pause keyboard and mouse hold passed');
}

async function checkDrags(){
 await tap('Digit2','2');
 await resumeFlight(await snap());
 const low=await point('#throttle',.5,.75),high=await point('#throttle',.5,.35);
 await mouse('mousePressed',low);
 await mouse('mouseMoved',high);
 const lever=await pauseFlight();
 assert(lever.throttle>.25&&lever.throttle<.9);
 await mouse('mouseMoved',low);
 await frozen(lever,'captured throttle');
 await resumeFlight(lever);
 await mouse('mouseMoved',low);
 await mouse('mouseReleased',low);
 await neutral(lever,'old throttle drag');
 await mouse('mousePressed',high);
 await mouse('mouseMoved',low);
 await mouse('mouseReleased',low);
 assert((await snap()).throttle<lever.throttle);
 await b.click('.detent-buttons button:first-child');
 console.log('Throttle drag passed');
 samples.lever=await pauseFlight();
}

async function checkStick(){
 await resumeFlight(await snap());
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 const left=await point(stick,.2),right=await point(stick,.8);
 await touch('touchStart',right);
 await b.waitFor('window.__flightSim.snapshot().stickRoll>.1');
 const dragged=await pauseFlight();
 await touch('touchMove',left);
 await frozen(dragged,'captured stick');
 await resumeFlight(dragged);
 await touch('touchMove',right);
 await neutral(dragged,'old stick drag');
 await touch('touchEnd');
 const fresh=await point(stick,.25,.55);
 await touch('touchStart',fresh);
 await touch('touchMove',await point(stick,.1,.55));
 await b.waitFor('window.__flightSim.snapshot().stickRoll<-.1');
 await touch('touchCancel');
 await b.waitFor('window.__flightSim.snapshot().stickRoll===0');
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});
 console.log('Stick drag and cancellation passed');

 samples.drags=await pauseFlight();
}

async function checkBlur(){
 await tap('Digit2','2');
 await resumeFlight(await snap());
 // Require the browser to actually move focus away from the game.
 await b.send('Emulation.setFocusEmulationEnabled',{enabled:false});
 await b.key('ArrowDown','ArrowDown');
 await b.waitFor('window.__flightSim.snapshot().stickPitch>0');
 if(framed){
  await browser.click('button');
  await b.waitFor('!document.hasFocus()&&window.__flightSim.snapshot().stickPitch===0');
  await b.click('#throttle');
 }else{
  const tab=await b.send('Target.createTarget',{url:'about:blank'});
  try{
   await b.waitFor('!document.hasFocus()&&window.__flightSim.snapshot().stickPitch===0');
  }finally{
   await b.send('Target.closeTarget',{targetId:tab.targetId});
   await b.send('Page.bringToFront');
  }
 }
 await b.waitFor('document.hasFocus()');
 await repeat('ArrowDown','ArrowDown');
 await nextTick();
 assert.equal((await snap()).stickPitch,0);
 await b.key('ArrowDown','ArrowDown','keyUp');
 await b.click('.pause-button');
 await b.waitFor('!!document.querySelector(".pause-menu")');
 samples.afterInputs=await snap();
 await b.screenshot(`${evidence}/exterior-inputs.png`);
}

try{
 const checks={
  '--menu-only':checkPauseMenu,'--views-only':checkViews,'--resume-only':checkResume,'--controls-only':checkControls,
  '--drags-only':checkDrags,'--stick-only':checkStick,'--blur-only':checkBlur
 };
 for(const name of selected)assert(Object.hasOwn(checks,name),name);
 await startFlight(framed||selected.includes('--controls-only')?'zh':'en');
 for(const name of selected.length?selected:Object.keys(checks))await checks[name]();
 const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');
 assert.equal(errors.length,0,errors.slice(0,3).map(e=>e.params.entry?.text||e.params.exceptionDetails?.text).join(', '));
 console.log('Passed in',Math.round(performance.now()-started),'ms');
}catch(e){
 samples.failure={message:e.message,state:await snap().catch(()=>null),events:b.events.slice(-8)};
 await b.screenshot(`${evidence}/exterior-failure.png`).catch(()=>{});
 throw e;
}finally{
 await writeEvidence(`${evidence}/exterior-browser.json`,JSON.stringify(samples,null,2));
 await b.close();
}
