#!/usr/bin/env node
// Read-only frame observations drive trusted CDP keyboard/pointer input.
// Input acknowledgements can wait behind software GPU frames. Queue events in
// wire order instead of holding a stale control while waiting for each ACK.
import assert from 'node:assert/strict';import {writeFile,readFile} from 'node:fs/promises';
import {connect} from './cdp.mjs';import {chooseAirportPractice} from './airport-selection.mjs';
import {pilotInput} from '../game/tests/pilot.mjs';import {groundPilot} from '../game/tests/ground-pilot.mjs';import {groundRoute} from '../game/src/missions/ground.js';
const resumeTarget=process.argv[4]||null;
const url=process.argv[2]||'http://127.0.0.1:18941/',levelId=process.argv[3]||'hongkong-landing',b=await connect(url,844,520,resumeTarget),report={url,levelId,controlPath:'Trusted CDP keyboard and pointer input; read-only frame snapshots; AP1 through the actual keyboard for approach, manual below 200 ft; real rendering at 844 x 520, DPR 0.5; performance acceptance separately uses 1280 x 800, DPR 1',samples:[]},held=new Set(),pending=new Set();
const pause=ms=>new Promise(r=>setTimeout(r,ms));let inputError=null,pointerDown=false,fastDown=false,lastLog=0,previousStage='',pad,fast;
function send(method,params){const p=b.send(method,params);pending.add(p);p.catch(e=>{inputError=e;}).finally(()=>pending.delete(p));}
function key(code,down){if(down===held.has(code))return;if(down)held.add(code);else held.delete(code);send('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code,key:code==='Space'?' ':code.slice(-1).toLowerCase()});}
const actionPending=new Set();function tapQueued(code){if(actionPending.has(code))return;actionPending.add(code);key(code,true);key(code,false);Promise.allSettled([...pending]).then(()=>actionPending.delete(code));}
async function tap(code,keyName){await b.key(code,keyName);await b.key(code,keyName,'keyUp');}
function straightAhead(s){if(s.ground?.stage!=='taxi')return false;const ps=groundRoute(s),index=s.ground.routeIndex;let distance=0,heading=null;for(let i=Math.max(1,index);i<ps.length&&distance<200;i++){const a=ps[i-1],z=ps[i],length=Math.hypot(z.x-a.x,z.z-a.z);if(length<2)continue;const h=Math.atan2(z.x-a.x,-(z.z-a.z));if(heading===null)heading=h;if(Math.abs(Math.atan2(Math.sin(h-heading),Math.cos(h-heading)))>.05)return false;distance+=length;}return distance>=200&&Math.abs(Math.atan2(Math.sin(heading-s.yaw),Math.cos(heading-s.yaw)))<.025;}
async function click(selector){await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await b.click(selector);}
function touch(s,pitch,roll,wantFast){
 const stick={id:7,x:pad.x+pad.width*(1+roll)/2,y:pad.y+pad.height*(1+pitch)/2,radiusX:1,radiusY:1,force:.5},points=[stick];
 // A second real touch holds the existing acceleration control. No clock writes.
 if(wantFast)points.push({id:8,x:fast.x+fast.width/2,y:fast.y+fast.height/2-55,radiusX:1,radiusY:1,force:.5});
 if(!pointerDown){send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[stick]});pointerDown=true;}
 if(wantFast&&!fastDown){send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[stick,{id:8,x:fast.x+fast.width/2,y:fast.y+fast.height/2,radiusX:1,radiusY:1,force:.5}]});}
 if(!wantFast&&fastDown){send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[stick]});}
 send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points});fastDown=wantFast;
}
try{
 await b.send('Emulation.setDeviceMetricsOverride',{width:844,height:520,deviceScaleFactor:.5,mobile:false});await b.send('Network.enable');await b.send('Network.setBlockedURLs',{urls:['https://*']});await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 if(resumeTarget){const previous=JSON.parse(await readFile(`qa/hongkong/${levelId}-browser-flight.json`,'utf8'));report.samples=previous.samples;report.resumedFrom=resumeTarget;const state=await b.evaluate('window.__flightSim.snapshot()');assert.equal(state.levelId,levelId);assert(!state.result);if(state.playing)await tap('KeyP','p');}
 else{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);if(await b.evaluate('document.documentElement.lang!=="en"'))await click('.language-switch');
 if(levelId.startsWith('hongkong-2010')){await click('[data-stage-id="history"]');await click(`[data-level-id="${levelId}"]`);await click('.enter-level');}else await chooseAirportPractice(b,levelId);
 await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',60000);await click('[data-view-mode="exterior"]');await click('.flight-card .primary-button');await b.waitFor('!!document.querySelector(".skip-intro")||window.__flightSim.snapshot().time>.1',15000);
 await tap('KeyP','p');if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');if(await b.evaluate('window.__flightSim.snapshot().playing'))await tap('KeyP','p');
 }
 if(resumeTarget)await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}).catch(error=>{if(!error.message.includes('Must send a TouchStart'))throw error;});
 pad=await b.evaluate('document.querySelector(".external-control-deck .stick-pad").getBoundingClientRect().toJSON()');fast=await b.evaluate('document.querySelector(".fast-forward-button").getBoundingClientRect().toJSON()');
 await b.send('Runtime.addBinding',{name:'hongkongQAObserve'});
 await b.evaluate(`(()=>{let last=-100;window.hongkongQAObserving=true;function observe(now){if(!window.hongkongQAObserving)return;if(now-last>=40){last=now;window.hongkongQAObserve(JSON.stringify(window.__flightSim.snapshot()));}requestAnimationFrame(observe);}requestAnimationFrame(observe);})()`);
 key('KeyP',true);key('KeyP',false);const started=Date.now()-(report.samples.at(-1)?.wallSeconds||0)*1000;
 while(Date.now()-started<18*60*1000){
  if(inputError)throw inputError;
  // Drain observations; keep normal diagnostics/network events for the report.
  const observations=[];for(let i=b.events.length-1;i>=0;i--)if(b.events[i].method==='Runtime.bindingCalled'&&b.events[i].params.name==='hongkongQAObserve')observations.unshift(b.events.splice(i,1)[0]);
  if(!observations.length){await pause(15);continue;}
  const s=JSON.parse(observations.at(-1).params.payload);if(s.result){report.final=s;break;}if(!s.playing)continue;
  const copy=structuredClone(s),input=groundPilot(copy,{skip:false})??pilotInput(copy,{skip:false}),ground=s.ground&&!s.ground.takeoffCleared&&!s.airborne;
  if(copy.gear!==s.gear)tapQueued('KeyG');if(copy.flaps>s.flaps)tapQueued('KeyF');if(copy.spoilersArmed!==s.spoilersArmed)tapQueued('KeyB');if(copy.autoBrake!==s.autoBrake)tapQueued('KeyM');if(copy.landingChecklistConfirmed&&!s.landingChecklistConfirmed)tapQueued('KeyC');if(copy.apprArmed&&!s.apprArmed)tapQueued('KeyI');
  if(!ground&&copy.throttle>.98&&s.throttle<.98)tapQueued('KeyT');else if(!ground&&copy.throttle<.005&&s.throttle>.01)tapQueued('KeyZ');
  if(ground&&['taxi','lineup'].includes(s.ground.stage)&&Math.abs(input.stick?.roll||input.steer||0)>.45){input.brake=s.airData.groundSpeed>2;copy.throttle=s.airData.groundSpeed<1.8?.18:0;}
  // Steering needs wheel travel. Do not hold the brakes at the final
  // lineup point while a small heading error still needs correcting.
  if(ground&&s.ground.stage==='lineup'){
   const end=groundRoute(s).at(-1),yaw=Math.atan2(Math.sin(s.yaw),Math.cos(s.yaw));
   if(Math.hypot(end.x-s.x,end.z-s.z)<24&&Math.abs(yaw)>3*Math.PI/180){
    input.brake=s.airData.groundSpeed>1.2;copy.throttle=s.airData.groundSpeed<.8?.1:0;
   }
  }
  key('KeyW',!!ground&&copy.throttle-s.throttle>.004);key('KeyS',!!ground&&copy.throttle-s.throttle<-.004);key('Space',!!input.brake);
  const height=(s.y-2.8)*3.28084,stage=s.ground?.stage||s.phase;let pitch=input.stick?.pitch??(input.pitch||0),roll=input.stick?.roll??(input.steer||0);if(s.mode==='landing'&&!s.landed){if(height>250&&!s.autoPilot)tapQueued('KeyA');if(height>250||s.autoPilot){pitch=roll=0;}else{const desired=height<30?Math.max(.10,s.guidance.pitch):s.guidance.pitch;pitch=Math.max(-.4,Math.min(.4,(desired-s.pitch)*3-s.pitchRate*2));roll=Math.max(-.35,Math.min(.35,(s.guidance.roll-s.roll)*2-s.rollRate*2));}}
  // Preparation/frozen ground states clear actual pointer capture in the app.
  if((stage!==previousStage||ground&&Math.abs(roll)>.3&&Math.abs(s.stickRoll)<.001)&&pointerDown){send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});pointerDown=fastDown=false;}
  touch(s,pitch,roll,ground?straightAhead(s)&&Math.abs(roll)<.03:s.airborne&&height>1100&&Math.abs(s.roll)<.1&&Math.abs(roll)<.08&&Math.abs(pitch)<.1);
  if(stage!==previousStage||Date.now()-lastLog>1000){const sample={wallSeconds:(Date.now()-started)/1000,time:s.time,x:s.x,y:s.y,z:s.z,yaw:s.yaw,pitch:s.pitch,roll:s.roll,speed:s.airData.groundSpeed,stage,flaps:s.flaps,gear:s.gear,throttle:s.throttle,control:{pitch,roll,wantFast:fastDown,actualRoll:s.stickRoll,actualSteering:s.ground?.steering},rate:s.timeScale,gates:s.gates,pendingInputAcks:pending.size};report.samples.push(sample);console.log(JSON.stringify(sample));previousStage=stage;lastLog=Date.now();await writeFile(`qa/hongkong/${levelId}-browser-flight.json`,JSON.stringify(report,null,2));}
 }
 await b.evaluate('window.hongkongQAObserving=false');send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});for(const code of [...held])key(code,false);await Promise.allSettled([...pending]);
 assert(report.final?.result?.levelCleared,JSON.stringify({result:report.final?.result,impact:report.final?.impact,last:report.samples.at(-1)}));assert(!report.final.impact);
 if(report.final.mode==='landing'){assert(report.final.landed&&report.final.touchdown);assert(report.final.gates.length===2&&report.final.gates.every(g=>g.passed&&!g.preset));}else{assert(report.final.ground?.heldShort&&report.final.ground.lineupComplete&&report.final.ground.takeoffCleared);assert(!report.final.ground.skipped);}
 report.stats=await b.evaluate('window.__flightSim.stats()');report.audio=await b.evaluate('window.__flightSim.audioStats()');await b.screenshot(`qa/hongkong/${levelId}-browser-result.png`);
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(report.errors,[]);console.log('Browser physical flight passed:',levelId);
}catch(error){report.failure=error.message;report.current=await b.evaluate('window.__flightSim?.snapshot()').catch(()=>null);await b.screenshot(`qa/hongkong/${levelId}-browser-failure.png`).catch(()=>{});throw error;}
finally{await writeFile(`qa/hongkong/${levelId}-browser-flight.json`,JSON.stringify(report,null,2));await b.close();}
