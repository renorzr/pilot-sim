// Actual menu, keyboard, pointer and touch input. Snapshot APIs are read-only.
// Run against a completed static build. Rendering stays enabled throughout.
import {evidenceDirectory, previousEvidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';
import {groundPilot} from '../game/tests/ground-pilot.mjs';
import {departureOf} from '../game/src/missions/ground.js';
const url=process.argv[2]??'http://127.0.0.1:18142/',out=await evidenceDirectory('check-a330-342-ui', 'a330-342/browser', {output:process.env.PILOT_QA_OUTPUT});await mkdir(out,{recursive:true});
const previousEvidence = process.env.PILOT_QA_RESUME_RUN
  ? await previousEvidenceDirectory(process.env.PILOT_QA_RESUME_RUN, 'a330-342/browser') : null;
const resume=process.env.PILOT_QA_RESUME==='1',b=await connect('about:blank',1000,600,process.env.PILOT_QA_TARGET_ID??null),report={url,started:new Date().toISOString()},sleep=ms=>new Promise(r=>setTimeout(r,ms));
const capture=async path=>{const r=await b.send('Page.captureScreenshot',{format:'png',fromSurface:false,captureBeyondViewport:false});await writeEvidence(path,Buffer.from(r.data,'base64'));};
const snapshot=()=>b.evaluate('window.__flightSim.snapshot()');
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
const click=async selector=>{await b.evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'nearest'})`);await b.click(selector);};
async function select(selector,value){const index=await b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.focus();return [...e.options].findIndex(o=>o.value===${JSON.stringify(value)})})()`);assert(index>=0,value);await tap('Home','Home');for(let i=0;i<index;i++)await tap('ArrowDown','ArrowDown');await tap('Enter','Enter');await b.waitFor(`document.querySelector(${JSON.stringify(selector)}).value===${JSON.stringify(value)}`);}
async function menu(){if(!await b.evaluate('!!document.querySelector(".level-select")')){if(await b.evaluate('!!document.querySelector(".level-menu-button")'))await click('.level-menu-button');else{if(await b.evaluate('!!document.querySelector(".back-to-levels")'))await click('.back-to-levels');else await tap('Escape','Escape');}}await b.waitFor('!!document.querySelector(".level-select")');await click('[data-stage-id=airline]');}
async function ready(livery){await b.waitFor(`window.__flightSim.aircraftStats()?.appearance.model==='a330-342'&&window.__flightSim.aircraftStats()?.appearance.livery===${JSON.stringify(livery)}&&!!document.querySelector('.briefing-card .primary-button')&&!document.querySelector('.briefing-card .primary-button').disabled`,120000);}
let dragging=false;
async function stick(pitch,roll){const r=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()');await b.send('Input.dispatchMouseEvent',{type:dragging?'mouseMoved':'mousePressed',x:r.x+(roll+1)*r.w/2,y:r.y+(pitch+1)*r.h/2,button:'left',buttons:1,clickCount:1});dragging=true;}
async function release(){if(dragging){await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:500,y:300,button:'left',buttons:0,clickCount:1});dragging=false;}}
const clamp=v=>Math.max(-.7,Math.min(.7,v));
async function overhead(){
 await release();await click('[data-view-mode=exterior]');
 await b.waitFor('!!document.querySelector(".external-camera-input")');
 const p=await b.evaluate('(()=>{const r=document.querySelector(".external-camera-input").getBoundingClientRect();return{x:r.x+r.width*.55,y:r.y+r.height*.25}})()');
 await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:11}]});await b.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x,y:p.y+320,id:11}]});await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 report.renderingPolicy='Continuous real rendering; normal overhead exterior camera selected by touch to limit software-GPU horizon geometry.';
}

try{
 await b.send('Network.enable');await b.send('Emulation.setDeviceMetricsOverride',{width:1000,height:600,deviceScaleFactor:.5,mobile:false});
 if(!resume){
 await b.send('Page.navigate',{url:new URL('aircraft-review.html',url).href});await b.waitFor('document.body.dataset.ready==="true"',60000);
 await select('#combination','cathay');await b.waitFor('document.body.dataset.ready==="true"',60000);report.review2k=await b.evaluate('window.__aircraftReview()');assert(report.review2k.every(v=>v.texture.width===2048&&v.texture.compressed));
 for(const angle of['left','right','front','aft','gear']){await click(`[data-angle=${angle}]`);await capture(`${out}/review-${angle}.png`);}
 await select('#size','4096');await b.waitFor('document.body.dataset.ready==="true"&&window.__aircraftReview().every(v=>v.texture.width===4096)',60000);report.review4k=await b.evaluate('window.__aircraftReview()');await capture(out+'/review-4k.png');
 await b.send('Page.navigate',{url});await b.waitFor('!!window.__flightSim&&!!document.querySelector(".level-select")',60000);await menu();await select('[data-airline-aircraft]','a330-342');assert.deepEqual(await b.evaluate('[...document.querySelector("[data-airline-livery]").options].map(o=>o.value)'),['yunji-a330-342','cathay-bhll-2010']);
 await select('[data-airline-livery]','cathay-bhll-2010');await b.send('Page.reload',{ignoreCache:false});await b.waitFor('!!window.__flightSim&&!!document.querySelector(".level-select")',60000);await menu();assert.equal(await b.evaluate('document.querySelector("[data-airline-aircraft]").value'),'a330-342');assert.equal(await b.evaluate('document.querySelector("[data-airline-livery]").value'),'cathay-bhll-2010');
 await click('[data-airport-id=daxing]');await select('[data-practice-runway]','17R');await capture(out+'/menu-mobile-source.png');if(process.env.PILOT_QA_MENU_ONLY==='1'){const routeId=await b.evaluate('document.querySelector(".enter-flight[data-route-id]").dataset.routeId');await click('.enter-flight[data-route-id]');await ready('cathay-bhll-2010');report.routeBriefing=await snapshot();assert.equal(report.routeBriefing.levelId,routeId);assert.equal(report.routeBriefing.aircraft.model,'a330-342');assert.equal(report.routeBriefing.weight,173);await menu();await click('[data-airport-id=daxing]');}await click('[data-level-id=daxing-takeoff]');await ready('cathay-bhll-2010');report.selected=await snapshot();assert.equal(report.selected.runwayId,'17R');assert.equal(report.selected.weight,173);report.visual=await b.evaluate('window.__flightSim.aircraftStats()');
 await click('[data-view-mode=exterior]');console.log('Selected Cathay exterior');if(process.env.PILOT_QA_MENU_ONLY==='1')await capture(out+'/cathay-exterior.png');await click('[data-view-mode=cockpit]');console.log('Cockpit ready');if(process.env.PILOT_QA_MENU_ONLY==='1')await capture(out+'/cockpit.png');
 }else{report.resumed=true;await b.key('Space',' ','keyUp');await b.key('ArrowDown','ArrowDown','keyUp');report.resourceEvidence=previousEvidence && previousEvidence+'/report.json';report.selected=await snapshot();assert.equal(report.selected.aircraft.model,'a330-342');await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:500,y:300,button:'left',buttons:0,clickCount:1});}
 if(process.env.PILOT_QA_MENU_ONLY!=='1'){
  if(!resume){console.log('Starting takeoff');await click('.briefing-card .primary-button');await b.waitFor('!!document.querySelector(".skip-intro")',30000);await click('.skip-intro');await b.waitFor('!!document.querySelector(".skip-taxi")',60000);await overhead();await tap('KeyF','f');await click('.skip-taxi');}
  let brake=false;const deadline=Date.now()+900000;
  while(Date.now()<deadline){const s=await snapshot();if(s.result){report.takeoff=s;break;}if(Math.floor(s.time/30)!==report.lastTakeoffLog){report.lastTakeoffLog=Math.floor(s.time/30);console.log(JSON.stringify({phase:'takeoff',time:s.time,stage:s.ground?.stage,kt:s.speed*1.94384,airborne:s.airborne}));}
   if(s.ground&&!s.ground.takeoffCleared){const input=groundPilot(s,{skip:false});if(s.ground.stage==='lineup'){const end=departureOf(s).lineup,near=Math.hypot(s.x-end.x,s.z-end.z)<14&&Math.abs(s.x)<5.5;if(near){if(Math.abs(s.yaw)>.055){input.brake=s.airData.groundSpeed>1.3;input.stick={pitch:0,roll:clamp(-s.yaw*1.2-s.yawRate*1.8)};s.throttle=.11;}else{input.brake=true;input.stick={pitch:0,roll:0};s.throttle=0;}}}
    if(input&&Math.abs(s.throttle-(await snapshot()).throttle)>.012){await release();const r=await b.evaluate('(()=>{const e=document.querySelector("#throttle"),r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y,h:r.height,max:+e.max}})()'),point={x:r.x,y:r.y+6+(r.h-12)*(1-s.throttle*100/r.max)};await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',buttons:0,clickCount:1});}
    if(input?.stick)await stick(input.stick.pitch,input.stick.roll);if(!!input?.brake!==brake){await b.key('Space',' ',input?.brake?'keyDown':'keyUp');brake=!!input?.brake;}
   }else{if(brake){await b.key('Space',' ','keyUp');brake=false;}if(s.throttle<.95)await b.advanceThrust();
    if(!s.airborne){await release();if(s.speed*1.94384>=140&&s.pitch<.175)await b.key('ArrowDown','ArrowDown');else await b.key('ArrowDown','ArrowDown','keyUp');}
    else{await b.key('ArrowDown','ArrowDown','keyUp');if(s.gear&&s.verticalSpeed>.5)await tap('KeyG','g');await stick(clamp((.21-s.pitch)*8-s.pitchRate*3),clamp(-s.roll*8-s.rollRate*3));}
   }await sleep(90);
  }
  await release();await b.key('ArrowDown','ArrowDown','keyUp');await b.key('Space',' ','keyUp');assert(report.takeoff?.result?.levelCleared,JSON.stringify(report.takeoff?.result));await capture(out+'/takeoff-result.png');
 }
 await menu();await select('[data-airline-aircraft]','a319');if(process.env.PILOT_QA_MENU_ONLY==='1')await select('[data-airline-livery]','sichuan-b6419-2018');assert(!await b.evaluate('[...document.querySelector("[data-airline-livery]").options].some(o=>o.value==="cathay-bhll-2010")'));if(process.env.PILOT_QA_MENU_ONLY==='1'){await click('[data-level-id=daxing-takeoff]');await b.waitFor('window.__flightSim.aircraftStats()?.appearance.model==="a319"&&window.__flightSim.aircraftStats()?.appearance.livery==="sichuan-b6419-2018"&&!!document.querySelector(".briefing-card .primary-button")&&!document.querySelector(".briefing-card .primary-button").disabled',120000);report.a319Regression=await snapshot();assert.equal(report.a319Regression.aircraft.liveryVersion,1);await menu();}await select('[data-airline-aircraft]','a330-342');assert.equal(await b.evaluate('document.querySelector("[data-airline-livery]").value'),'cathay-bhll-2010');await select('[data-airline-livery]','yunji-a330-342');await click('[data-level-id=daxing-landing]');await ready('yunji-a330-342');report.landingStart=await snapshot();
 await b.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:.5,mobile:true});await capture(out+'/mobile-landscape.png');const touchPoint=await b.evaluate('(()=>{const r=document.querySelector("[data-view-mode=exterior]").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...touchPoint,id:1}]});await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await b.waitFor('document.querySelector("[data-active-view=exterior]")!==null');await click('[data-view-mode=cockpit]');report.touchViewControl=true;await b.send('Emulation.setDeviceMetricsOverride',{width:1000,height:600,deviceScaleFactor:.5,mobile:false});
 if(process.env.PILOT_QA_MENU_ONLY!=='1'){
  await click('.briefing-card .primary-button');if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');
  await b.waitFor('window.__flightSim.snapshot().time>1&&!window.__flightSim.airportPresentation()?.active',60000);await overhead();await tap('KeyI','i');await tap('KeyA','a');await tap('KeyB','b');await tap('KeyM','m');await tap('KeyM','m');let checked=false,accelerated=false,reversed=false;const end=Date.now()+600000;
  while(Date.now()<end){const s=await snapshot();if(s.result){report.landing=s;break;}const ra=(s.y-4.6)*3.28084,kt=s.speed*1.94384;
   if(!s.landed){if(!accelerated&&ra>1200){await tap('KeyX','x');accelerated=true;}
    if(s.flaps<1&&s.z<18000&&kt<228)await tap('KeyF','f');if(s.flaps<2&&s.z<14800&&kt<198)await tap('KeyF','f');if(!s.gear&&s.z<11000)await tap('KeyG','g');if(s.flaps<3&&s.z<9250&&kt<183)await tap('KeyF','f');if(s.flaps<4&&s.z<7400&&kt<175)await tap('KeyF','f');
    if(!checked&&s.gearPosition>.98&&Math.abs(s.flapPosition-4)<.05){await tap('KeyC','c');checked=true;}
    if(!s.autoPilot){const pitch=ra<30?Math.max(s.guidance.pitch,.1):s.guidance.pitch;await stick(clamp((pitch-s.pitch)*10-s.pitchRate*3),clamp((s.guidance.roll-s.roll)*8-s.rollRate*3));}if(ra<20&&s.throttle>0)await tap('KeyZ','z');
   }else{await release();await b.key('Space',' ');if(!reversed){await tap('KeyV','v');reversed=true;}}
   await sleep(90);
  }
  await release();await b.key('Space',' ','keyUp');assert(report.landing?.result?.levelCleared,JSON.stringify(report.landing?.result));assert(report.landing.gates.every(g=>g.passed));await capture(out+'/landing-result.png');
 }
 if(process.env.PILOT_QA_MENU_ONLY==='1'){if(await b.evaluate('document.documentElement.lang!=="en"'))await click('.language-switch');await b.waitFor('document.documentElement.lang==="en"');await b.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:.5,mobile:true});await capture(out+'/english-landscape.png');report.englishLandscape=true;}
 report.requests=b.events.filter(e=>e.method==='Network.responseReceived'&&/skyline-a330|liveries\/(yunji-a330|cathay)/.test(e.params.response.url)).map(e=>({url:e.params.response.url,status:e.params.response.status,mimeType:e.params.response.mimeType}));if(!resume)assert(report.requests.length>=6);assert(report.requests.every(r=>r.status===200||r.status===304));assert(report.requests.every(r=>new URL(r.url).origin===new URL(url).origin));report.passed=true;
}catch(e){report.error=e.stack;report.state=await snapshot().catch(()=>null);await capture(out+'/failure.png').catch(()=>{});process.exitCode=1;}
finally{await release().catch(()=>{});await b.key('Space',' ','keyUp').catch(()=>{});report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown');if(report.errors.length){report.passed=false;process.exitCode=1;}await writeEvidence(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,error:report.error,errors:report.errors.length}));await b.close();}
