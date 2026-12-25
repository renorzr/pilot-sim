import {evidenceDirectory, retainEvidence, writeEvidence} from './qa/run.mjs';
import{chooseMapAirport}from'./airport-selection.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import{connect}from'./cdp.mjs';
import{groundTarget,departureOf,entryPoints}from'../game/src/missions/ground.js';
import{canSkipCruise}from'../game/src/missions/airline.js';
const evidence = await evidenceDirectory('check-cruise-transition', 'check-cruise-transition');
const verificationStarted=Date.now();
const url=process.argv[2]||'http://127.0.0.1:18090/',cutMode=process.argv[3]||'manual',viewMode=process.argv[4]||'exterior',existingTarget=process.argv[5]||null,redirect=['divert','return'].includes(cutMode),origin=process.argv[6]||(redirect?'pudong':'changi'),b=await connect(url,existingTarget?480:800,existingTarget?300:500,existingTarget),report={cutMode,viewMode},sleep=ms=>new Promise(r=>setTimeout(r,ms)),clamp=(n,a,z)=>Math.max(a,Math.min(z,n));
const snap=()=>b.evaluate('window.__flightSim.snapshot()'),tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
async function click(selector){await b.evaluate('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"nearest"})');await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');const p=await b.evaluate('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await sleep(150);await b.click(selector);}
let drag=false,box,lastThrottle=-1,braking=false;
async function release(){if(drag){await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:box.x+box.w/2,y:box.y+box.h/2,button:'left',buttons:0,clickCount:1});drag=false;}}
async function stick(pitch,roll){box=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()');await b.send('Input.dispatchMouseEvent',{type:drag?'mouseMoved':'mousePressed',x:box.x+(roll+1)*box.w/2,y:box.y+(pitch+1)*box.h/2,button:'left',buttons:1,clickCount:1});drag=true;}
async function throttle(value){const pct=Math.round(clamp(value,0,.18)*100);if(pct===lastThrottle)return;await release();const r=await b.evaluate('(()=>{const r=document.querySelector("#throttle").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,thumb:document.querySelector(".stage").dataset.activeView!=="cockpit"?15:document.querySelector(".stage").getBoundingClientRect().width*.0175}})()');const x=r.x+r.w/2,y=r.y+r.thumb/2+(r.h-r.thumb)*(1-pct/18);await b.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',buttons:0,clickCount:1});lastThrottle=pct;}
async function brake(on){if(on===braking)return;await b.key('Space',' ',on?'keyDown':'keyUp');braking=on;}
// Run with the real UI and the regular random event generator. Select a
// departure with a non-blocking, sustained failure before starting the flight.
async function selectEmergencyRoute(){
 if(!existingTarget){
  await click('[data-stage-id="airline"]');
  await click('[data-route-slot="origin"]');await chooseMapAirport(b,origin);
  // PVG → HGH is itself a short route. The departure alternate is SHA.
  // Use keyboard selection for closely spaced map markers.
  await click('[data-route-slot="destination"]');
  await b.evaluate(`document.querySelector('[data-city-id="hangzhou"]').focus()`);
  await tap('Enter','Enter');
 }
 // Avoid relying on keyboard focus while the mission card is loading.
 const press=selector=>b.evaluate(`document.querySelector('${selector}').click()`);
 for(let draw=0;draw<80;draw++){
  await press('.enter-flight');
  await b.waitFor('!!document.querySelector(".flight-card")');
  const {origin:from,destination,eventPlan}=await b.evaluate('window.__flightSim.snapshot().airline');
  assert.equal(from,origin);assert.equal(destination,'xiaoshan');
  if(eventPlan.events.some(e=>e.phase==='takeoff'&&['hyd','limit'].includes(e.type))&&
   eventPlan.events.every(e=>e.phase!=='takeoff'||!['ap','thrust','engine','bird','speed'].includes(e.type))){
   report.seed=eventPlan.seed;report.selectionMs=Date.now()-verificationStarted;console.log('Departure',report.seed,eventPlan.events.map(e=>e.type),draw+1);return;
  }
  await press('.level-menu-button');
  await b.waitFor('!!document.querySelector(".enter-flight")');
 }
 throw Error('No qualifying departure event drawn');
}

async function checkRedirect(){
 const selector='[data-redirect="'+cutMode+'"]',start=Date.now();
 let last='',fast=null;
 while(Date.now()-start<420000){
  const s=await snap(),a=s.airline;
  assert(!s.result,s.result?.title);
  const phase=s.ground?.takeoffCleared?a.phase:s.ground?.stage;
  const mark=phase+' '+Math.floor(s.time/20);
  if(mark!==last){last=mark;console.log('Flight',phase,Math.round(s.time),Math.round(s.y*3.28),'ft',Math.round(s.speed*1.944),'kt',s.timeScale);}
  if(s.autoPilot&&!fast&&s.y*3.28>600){
   await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:240,y:150,button:'left',buttons:0,clickCount:1});
   fast=await b.evaluate('(()=>{const r=document.querySelector(".fast-forward-button").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');
   await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...fast,button:'left',buttons:1,clickCount:1});
   await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:fast.x,y:fast.y-100,button:'left',buttons:1});
  }
  if(cutMode==='return'?canSkipCruise(s):s.airborne&&s.y*3.28>=1900&&s.speed*1.944>=168){
   if(fast)await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',...fast,button:'left',buttons:0,clickCount:1});
   break;
  }
  await sleep(180);
 }
 await b.waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
 const before=await snap();
 if(cutMode==='return'){
  assert(before.airline.profile.short&&canSkipCruise(before));
  await b.waitFor('document.querySelector(".skip-cruise")?.disabled===false');
  await b.screenshot(evidence+'/short-ready.png');
 }
 assert(!before.airline.cruiseSkipped);
 if(cutMode==='divert'){
  // Hand fly through the change. An immediate AP turn towards SHA can
  // exceed the common 20 degree roll limit until the continuous handoff.
  await b.evaluate('window.__uiCruisePilot.active=false');
  if(before.autoPilot)await tap('KeyA','a');
 }
 await click(selector);
 const changed=await snap(),a=changed.airline,target=a.destination;
 assert.equal(a.diversion.kind,cutMode);
 assert.equal(a.diversion.target,target);
 assert.equal(target,cutMode==='return'?origin:'hongqiao');
 report.redirect={elapsedMs:Date.now()-verificationStarted,time:a.diversion.time,stable:a.stableSeconds,target,old:a.diversion.original};
 console.log('Redirect',report.redirect);
 if(cutMode==='return'){
  assert(a.arrivalReached&&a.phase==='arrival'&&!canSkipCruise(changed));
  await b.waitFor('!!document.querySelector(".journey-panel")&&!document.querySelector(".skip-cruise")');
  await b.screenshot(evidence+'/return-arrival.png');
  return;
 }
 assert(a.stableSeconds<3&&!canSkipCruise(changed)&&a.profile.short);
 assert(await b.evaluate('document.querySelector(".skip-cruise")?.disabled===true'));
 await b.waitFor('document.querySelector(".skip-cruise")?.disabled===false',60000);
 const ready=await snap(),prepared=await b.evaluate('window.__flightSim.prefetch()');
 assert(canSkipCruise(ready)&&ready.time-a.diversion.time>=3&&!ready.airline.cruiseSkipped);
 assert.equal(prepared?.airportId,target);
 report.ready={elapsedMs:Date.now()-verificationStarted,time:ready.time,stable:ready.airline.stableSeconds,prepared};
 console.log('Manual skip ready',report.ready);
 await click('.skip-cruise');
 await b.waitFor('!!window.__flightSim.cruiseTransition()');
 const frozen=await snap(),remaining=frozen.airline.navigation.remaining;
 assert.equal(frozen.airportId,origin);
 await b.waitFor('window.__flightSim.cruiseTransition()?.committed',90000);
 const cut=await snap();
 assert.equal(cut.airportId,target);assert.equal(cut.airline.cruiseSkipMode,'manual');
 assert(Math.abs(cut.time-frozen.time-remaining/830000*3600)<1e-6);
 assert(cut.airline.skippedCruiseFuelKg>0);
 assert.equal(cut.airline.navigation.radial,frozen.airline.navigation.arrivalRadial);
 assert.equal(cut.systems.thrustLimit,before.systems.thrustLimit);
 assert.equal(cut.systems.hydraulicFailure,before.systems.hydraulicFailure);
 await b.waitFor('!window.__flightSim.cruiseTransition()&&window.__flightSim.snapshot().airline.phase==="arrival"',180000);
 const arrival=await snap();
 assert.equal(arrival.airportId,target);assert.equal(arrival.airline.navigation.kind,'arrival');
 assert.equal(arrival.airline.skippedCruiseFuelKg,cut.airline.skippedCruiseFuelKg);
 assert(!canSkipCruise(arrival)&&!await b.evaluate('!!document.querySelector(".skip-cruise")'));
 report.handoff={elapsedMs:Date.now()-verificationStarted,target,runway:arrival.runwayId,remaining,seconds:cut.airline.skippedCruiseSeconds,fuelKg:cut.airline.skippedCruiseFuelKg};
 console.log('Arrival',report.handoff);
 await b.screenshot(evidence+'/diversion-arrival.png');
}

try{
 if(!redirect)assert.equal(cutMode,'manual','Cruise skips are player-requested. Use check-airline.mjs continuous for uninterrupted flight.');
 await b.send('Network.enable');if(!redirect)await b.send('Fetch.enable',{patterns:[{urlPattern:'*assets/cities/daxing/imagery-v1.json*',requestStage:'Request'}]});
 if(!existingTarget||redirect&&await b.evaluate('!!document.querySelector(".enter-flight")')){
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',90000);
 if(await b.evaluate('document.documentElement.lang!=="en"'))await click('.language-switch');
 await b.send('Emulation.setDeviceMetricsOverride',{width:800,height:500,deviceScaleFactor:.5,mobile:false});
 if(redirect)await selectEmergencyRoute();
 else{await click('[data-stage-id="airline"]');await click('[data-route-slot="origin"]');await chooseMapAirport(b,origin);await click('[data-route-slot="destination"]');await chooseMapAirport(b,'daxing');await click('.route-events input');await click('.enter-flight');}
 await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',300000);await click('[data-view-mode="'+viewMode+'"]');await b.send('Emulation.setDeviceMetricsOverride',{width:480,height:300,deviceScaleFactor:.5,mobile:false});await click('.flight-card .primary-button');
 if(redirect){
  await b.waitFor('!!document.querySelector(".skip-pushback")',90000);await click('.skip-pushback');
 }
 await b.waitFor('window.__flightSim.snapshot().ground.stage==="taxi"',180000);await tap('KeyF','f');await tap('KeyU','u');await click('.skip-taxi');await b.waitFor('window.__flightSim.snapshot().ground.stage==="holding"',60000);
 await b.send('Emulation.setDeviceMetricsOverride',{width:480,height:300,deviceScaleFactor:.5,mobile:false});
 if(!redirect&&viewMode==='exterior'){
  const p=await b.evaluate('(()=>{for(let y=60;y<260;y+=10)for(let x=20;x<450;x+=10)if(document.elementFromPoint(x,y)?.classList.contains("external-camera-input"))return{x,y};})()');assert(p);
  await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+83,y:p.y+15,button:'left',buttons:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+83,y:p.y+15,button:'left',buttons:0,clickCount:1});
 }
 }
 await b.evaluate(`(()=>{if(window.__cruiseQA)return;window.__cruiseQA={frames:[],before:null,done:false};let last=-1;function sample(){const api=window.__flightSim,q=window.__cruiseQA;if(api){const s=api.snapshot(),t=api.cruiseTransition(),v=api.viewStats();if(t&&t.elapsed-last>.1){last=t.elapsed;const c=document.querySelector('.cruise-cutscene');q.frames.push({transition:t,camera:v,airportId:s.airportId,time:s.time,previewStarted:s.airline?.previewStarted,position:[s.x,s.y,s.z],velocity:s.velocity,attitude:[s.pitch,s.yaw,s.roll],mass:s.weight,engines:s.engines.map(e=>[e.status,e.health,e.spool]),gear:s.gearPosition,flaps:s.flapPosition,playing:s.playing,rate:s.timeScale,levelId:s.levelId,ready:api.prefetch(),worlds:document.querySelectorAll('.airport-world').length,colour:c?getComputedStyle(c).backgroundColor:null,dialogue:document.querySelector('.cruise-radio')?.innerText,audio:api.audioStats()});}else if(!t){if(q.frames.length)q.done=true;else q.before={camera:v,airportId:s.airportId,position:[s.x,s.y,s.z]};}}requestAnimationFrame(sample);}requestAnimationFrame(sample);})()`);
 await b.send('Emulation.setDeviceMetricsOverride',{width:480,height:300,deviceScaleFactor:.5,mobile:false});
 if(!await b.evaluate('window.__flightSim.snapshot().playing'))await tap('KeyP','p');
 await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:240,y:150,button:'left',buttons:0,clickCount:1});
 await b.evaluate('window.addEventListener("pointerdown",e=>window.__qaMouseId=e.pointerId,{once:true,capture:true})');
 const stickPoint=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');
 await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...stickPoint,button:'left',buttons:1,clickCount:1});
 const pointerId=await b.evaluate('window.__qaMouseId');
 assert(await b.evaluate('document.querySelector(".stick-pad").hasPointerCapture('+pointerId+')'),'The real pointer must be captured by the visible virtual stick');
 await b.evaluate('('+await readFile(new URL('./cruise-ui-pilot.js',import.meta.url),'utf8')+')('+JSON.stringify(cutMode)+','+pointerId+','+JSON.stringify({departure:departureOf(origin),entryPoints:entryPoints(origin)})+')');
 console.log('Browser UI controller engaged through the virtual stick, throttle and fast-forward controls');
 if(redirect){
  await checkRedirect();
  assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
  report.passed=true;
 }else{
 let heldFast=false,fastPoint=null,eligibleAt=null,transitionSeen=false,abuse=false,releasedNetwork=false,blackAt=0,lastStage='',lastLog=-1,bellyShot=false;
 const deadline=Date.now()+900000;
 while(Date.now()<deadline){
  const s=await snap(),t=await b.evaluate('window.__flightSim.cruiseTransition()');assert(!s.result,JSON.stringify(s.result));
  const pausedRequests=b.events.filter(e=>e.method==='Fetch.requestPaused');if(pausedRequests.length&&!report.prefetch){report.prefetch={state:s,prepared:await b.evaluate('window.__flightSim.prefetch()')};assert.equal(s.airportId,origin);assert(report.prefetch.prepared?.airportId==='daxing');console.log('Destination request started before handoff',Math.round(s.time));}
  if(t){
   transitionSeen=true;
   if(!bellyShot&&!t.committed&&t.elapsed>=7.9&&t.elapsed<8.6){bellyShot=true;await b.screenshot(`${evidence}/cruise-`+cutMode+'-belly.png');}
   if(t.phase!==lastStage){lastStage=t.phase;console.log('Transition',t.phase,Math.round(t.elapsed*10)/10);}
   if(!abuse&&!t.committed){
    abuse=true;const before=await snap(),selection=await b.evaluate('window.__flightSim.viewStats().selection');
    for(const[code,key]of[['KeyP','p'],['Escape','Escape'],['KeyR','r'],['KeyH','h'],['KeyK','k'],['Digit1','1'],['Digit2','2'],['KeyG','g'],['KeyF','f'],['KeyA','a'],['KeyX','x'],['KeyW','w'],['ArrowUp','ArrowUp']])await tap(code,key);
    await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:220,y:150,deltaX:0,deltaY:-500});await b.click('.level-menu-button');
    const after=await snap();assert.equal(after.levelId,before.levelId);assert.equal(after.time,before.time);assert.deepEqual([after.x,after.y,after.z],[before.x,before.y,before.z]);assert.equal(after.gear,before.gear);assert.equal(after.autoPilot,before.autoPilot);assert.deepEqual(await b.evaluate('window.__flightSim.viewStats().selection'),selection);assert(!await b.evaluate('!!document.querySelector(".level-select")'));report.inputShield=true;
   }
   if(t.phase==='black'&&t.committed){
    blackAt||=Date.now();assert.equal(t.opacity,1);assert.equal(s.airportId,'daxing');assert.equal(s.time,s.airline.previewStarted);
    if(Date.now()-blackAt>1500&&!releasedNetwork){report.blackHold={durationMs:Date.now()-blackAt,state:s};await b.screenshot(`${evidence}/cruise-`+cutMode+'-black.png');for(const e of pausedRequests)await b.send('Fetch.continueRequest',{requestId:e.params.requestId});releasedNetwork=true;console.log('Released deliberately slow destination request');}
   }
   await sleep(80);continue;
  }
  if(transitionSeen){report.arrival=await snap();assert.equal(report.arrival.airportId,'daxing');assert.equal(report.arrival.airline.cruiseSkipMode,'manual');assert.equal(await b.evaluate('window.__flightSim.viewStats().selection.mode'),viewMode);assert.equal(await b.evaluate('window.__flightSim.viewStats().mode'),'intro');await b.screenshot(`${evidence}/cruise-`+cutMode+'-arrival.png');break;}
  if(await b.evaluate('window.__uiCruisePilot?.active')){
   if(s.autoPilot&&!heldFast){await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:240,y:150,button:'left',buttons:0,clickCount:1});fastPoint=await b.evaluate('(()=>{const r=document.querySelector(".fast-forward-button").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...fastPoint,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:fastPoint.x,y:fastPoint.y-55,button:'left',buttons:1});heldFast=true;}
   if(Math.floor(s.time/30)!==lastLog){lastLog=Math.floor(s.time/30);console.log('Flight',Math.round(s.time),Math.round((s.y-2.8)*3.28084),'ft',Math.round(s.speed*1.94384),'kt',s.ground?.stage);}
   await sleep(150);continue;
  }
  const g=s.ground,ra=(s.y-2.8)*3.28084,kt=s.speed*1.94384;
  if(g&&!g.takeoffCleared){
   if(g.stage==='lineup'){
    const d=departureOf(s),target=groundTarget(s),distance=Math.hypot(d.lineup.x-s.x,d.lineup.z-s.z),speed=s.airData.groundSpeed,desired=distance<12?0:Math.atan2(target.x-s.x,-(target.z-s.z)),error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw)),speedTarget=Math.min(6/1.94384,Math.sqrt(Math.max(0,distance-4)*.65)),demand=(.25+speed*.006+clamp((speedTarget-speed)*.65,-1,1))*s.weight*1000/Math.max(s.propulsion.availableThrustN,1);
    await throttle(demand);await brake(distance<8||speed>speedTarget+.8);await stick(0,clamp(error*1.9-s.yawRate*1.2,-.85,.85));
   }else{await release();await brake(true);}
  }else{
   await brake(false);
   if(!s.airborne){if(s.throttle<.9)await b.advanceThrust();await stick(kt>=125&&s.pitch<.2?1:0,clamp(-s.x*.035-s.velocity.x*.12-Math.atan2(Math.sin(s.yaw),Math.cos(s.yaw))*.8,-.5,.5));}
   else{
    if(s.verticalSpeed>.5&&s.gear)await tap('KeyG','g');if(ra>500&&s.throttle>.845)await tap('KeyL','l');
    if(ra>200&&!s.autoPilot){await release();await tap('KeyA','a');}else if(!s.autoPilot)await stick(clamp((s.guidance.pitch-s.pitch)*8-s.pitchRate*3,-.5,.5),clamp((s.guidance.roll-s.roll)*3-s.rollRate*2,-.4,.4));
    if(!heldFast&&s.autoPilot&&ra>1100){await release();fastPoint=await b.evaluate('(()=>{const r=document.querySelector(".fast-forward-button").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...fastPoint,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:fastPoint.x,y:fastPoint.y-70,button:'left',buttons:1});heldFast=true;}
    if(canSkipCruise(s)){eligibleAt||=Date.now();if(Date.now()-eligibleAt>1000){await release();if(heldFast)await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',...fastPoint,button:'left',buttons:0,clickCount:1});await click('.skip-cruise');}}
   }
  }
  if(Math.floor(s.time/30)!==lastLog){lastLog=Math.floor(s.time/30);console.log('Flight',Math.round(s.time),Math.round(ra),'ft',Math.round(kt),'kt');}
  await sleep(80);
 }
 assert(report.arrival&&report.prefetch&&report.blackHold&&report.inputShield,'The complete physical flight/transition must finish');
 report.trace=await b.evaluate('window.__cruiseQA');const frames=report.trace.frames,source=frames.filter(f=>!f.transition.committed),moving=source.filter(f=>f.transition.elapsed>1&&f.transition.elapsed<8.5);assert(moving.length>5);
 const first=source[0];for(const f of source){assert.equal(f.time,first.time);assert.deepEqual(f.position,first.position);assert.equal(f.rate,1);assert.equal(f.levelId,first.levelId);assert.deepEqual(f.camera.selection,first.camera.selection);}
 assert(source.some(f=>f.transition.elapsed>8&&f.transition.elapsed<9.5&&f.camera.position[1]<f.camera.target[1]-35));
 for(const f of source){
  const target=f.position.map((v,i)=>v+f.velocity[['x','y','z'][i]]*f.transition.elapsed);
  assert(Math.hypot(...target.map((v,i)=>v-f.camera.target[i]))<1e-6);
  assert(f.camera.distance>=84-1e-6&&f.camera.distance<=115+1e-6);assert.equal(f.camera.fov,42);
  assert.deepEqual(f.attitude,first.attitude);assert.equal(f.mass,first.mass);assert.deepEqual(f.engines,first.engines);assert.equal(f.gear,first.gear);assert.equal(f.flaps,first.flaps);
 }
 assert(source.find(f=>f.transition.phase==='black')?.transition.elapsed<10.1,'B must reach black within10 seconds, independently of speech or destination loading');
 for(const f of source)assert.equal(f.audio.radioPlaybackRate,1,'Transition radio must stay at normal speed');
 assert(frames.some(f=>f.dialogue?.includes('request climb')));assert(frames.some(f=>f.dialogue?.includes('Climb to flight level')));assert(frames.some(f=>f.audio.radioClip?.includes('airline-cruise-climb-0')));assert(frames.some(f=>f.audio.radioClip?.includes('airline-cruise-climb-1')));assert(frames.some(f=>f.audio.radioClip?.includes('airline-cruise-climb-2')));
 for(const f of frames.filter(f=>f.transition.committed&&f.transition.phase==='black')){assert.equal(f.transition.opacity,1);assert.equal(f.time,f.previewStarted);assert(['rgb(0, 0, 0)','rgba(0, 0, 0, 1)'].includes(f.colour));}
 if(viewMode==='exterior')assert.deepEqual(first.camera.selection,report.trace.before.camera.selection);
 assert.deepEqual(await b.evaluate('window.__flightSim.missingTranslations()'),[]);assert.deepEqual(await b.evaluate('document.body.innerText.split("\\n").filter(x=>/\\p{Script=Han}/u.test(x))'),[]);
 // Log.enable replays historical page diagnostics when resuming a UI retry.
 // Keep every error from this run, including current network failures.
 report.startedAt=verificationStarted;
 report.errors=b.events.filter(e=>{
  const timestamp=e.method==='Log.entryAdded'?e.params.entry.timestamp:e.params.timestamp;
  return(timestamp===undefined||timestamp>=verificationStarted)&&(e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');
 });assert.deepEqual(report.errors,[]);report.passed=true;console.log('Cruise transition browser passed',cutMode,viewMode,frames.length,'samples');
 }
}catch(e){report.failure=e.message;await b.screenshot(`${evidence}/cruise-`+cutMode+'-failure.png').catch(()=>{});throw e;}
finally{report.targetId=b.target.id;await writeEvidence(`${evidence}/cruise-`+cutMode+'-browser.json',JSON.stringify(report,null,2));if(report.passed)await b.close();else{console.log('Retained the test page for actual UI retry',b.target.id);await retainEvidence({type:'browser-target', id:b.target.id});b.disconnect();process.exitCode=1;}}
