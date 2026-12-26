import {selectFleet} from './fleet-selection.mjs';
// Real UI flight: read-only telemetry, native keyboard/pointer controls. No
// debug flight setters, raster suppression, synthetic completion or pose writes.
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';
import {chooseMapAirport} from './airport-selection.mjs';
import {groundTarget,departureOf} from '../game/src/missions/ground.js';
import {AIRPORTS} from '../game/src/airports/registry.js';
const evidence = await evidenceDirectory('check-lateral-navigation', 'check-lateral-navigation');
const url=process.argv[2]||'http://127.0.0.1:18096/',route=process.argv[3]||'hgh-ctu',runway=process.argv[4]||'06',pilot=process.argv[5]||'ap',arrivalRunway=process.argv[6]||null;
const short=pilot==='short-approach';
const b=await connect(url,960,600,process.env.PILOT_LATERAL_TARGET||null,short ? (process.env.PILOT_LATERAL_TARGET ? null : .55) : 1),codes=Object.fromEntries(AIRPORTS.map(a=>[a.iata.toLowerCase(),a.id])),[origin,destination]=route.split('-').map(c=>codes[c]),report={url,route,runway,pilot,arrivalRunway,samples:[],switches:[],loading:[],requests:[],started:new Date().toISOString()},sleep=ms=>new Promise(r=>setTimeout(r,ms)),clamp=(v,a,z)=>Math.max(a,Math.min(z,v));
await mkdir(`${evidence}/lateral-navigation`,{recursive:true});
for(const name of ['send','evaluate','click','screenshot','waitFor']){const original=b[name];b[name]=async(...args)=>{let timer;try{return await Promise.race([original(...args),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('CDP '+name+(name==='send'?' '+args[0]:'')+' did not complete')),name==='waitFor'?(args[1]||20000)+15000:30000);})]);}finally{clearTimeout(timer);}};}

const snap=()=>b.evaluate('window.__flightSim.snapshot()'),tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
let taxiThrottle='';
async function taxiPower(target,current){
 const next=current<target-.015?'KeyW':current>target+.015?'KeyS':'';
 if(next===taxiThrottle)return;
 if(taxiThrottle)await b.key(taxiThrottle,taxiThrottle==='KeyW'?'w':'s','keyUp');
 taxiThrottle=next;
 if(next)await b.key(next,next==='KeyW'?'w':'s');
}
let drag=false,box,braking=false,lastThrottle=-1,fast=false;
async function click(selector){if(fast)await fastRate(1);await b.waitFor(`!!document.querySelector(${JSON.stringify(selector)})`,10000);await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await b.click(selector);}
async function select(selector,value){await click(selector);const values=await b.evaluate(`Array.from(document.querySelector(${JSON.stringify(selector)}).options,o=>o.value)`);assert(values.includes(value));await b.key('Home','Home');for(let i=0;i<values.indexOf(value);i++)await b.key('ArrowDown','ArrowDown');await tap('Enter','Enter');await b.key('Tab','Tab');assert.equal(await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).value`),value);}
async function release(){if(drag){await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:box.x+box.w/2,y:box.y+box.h/2,button:'left',buttons:0,clickCount:1});drag=false;}}
async function stick(pitch,roll){box=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()');const point={x:box.x+(roll+1)*box.w/2,y:box.y+(pitch+1)*box.h/2,button:'left',buttons:1,clickCount:1};if(drag)await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});else await Promise.all([b.send('Input.dispatchMouseEvent',{type:'mousePressed',...point}),b.send('Input.dispatchMouseEvent',{type:'mouseMoved',...point})]);drag=true;}

async function brake(on){if(on!==braking){await b.key('Space',' ',on?'keyDown':'keyUp');braking=on;}}
async function throttle(v){
 const pct=Math.round(clamp(v,0,.18)*100),current=await b.evaluate('window.__flightSim.snapshot().throttle');if(Math.abs(pct-current*100)<.6)return;await release();const r=await b.evaluate('(()=>{const r=document.querySelector("#throttle").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,thumb:document.querySelector(".stage").dataset.activeView!=="cockpit"?15:document.querySelector(".stage").getBoundingClientRect().width*.0175}})()'),x=r.x+r.w/2,y=r.y+r.thumb/2+(r.h-r.thumb)*(1-pct/18);await Promise.all([b.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1}),b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:y+.2,button:'left',buttons:1}),b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y:y+.2,button:'left',buttons:0,clickCount:1})]);
}

async function fastRate(value){
 if(fast){await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:0,y:0,button:'left',buttons:0});fast=false;}
 if(value===1)return;
 await release();const p=await b.evaluate('(()=>{const r=document.querySelector(".fast-forward-button").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});if(value>2)await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y-(value===8?210:70),button:'left',buttons:1});fast=true;
}

async function waitLoaded(){const started=Date.now();let last='';while(Date.now()-started<300000){const status=await b.evaluate('({ready:!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled,text:document.querySelector(".airport-loading")?.innerText,stats:window.__flightSim?.stats()})');if(await b.evaluate('!!document.querySelector(".skip-intro")')){await click('.skip-intro');}
  if(status.ready){report.loading.push({elapsed:Date.now()-started,ready:true,stats:status.stats});return;}if(status.text!==last){last=status.text;report.loading.push({elapsed:Date.now()-started,text:last});console.log('loading',Date.now()-started,last);}await sleep(500);}throw Error('Source loading did not reach ready; see loading and network evidence');}
try{
 if(!short)await b.send('Emulation.setDeviceMetricsOverride',{width:process.env.PILOT_LATERAL_TARGET?640:960,height:process.env.PILOT_LATERAL_TARGET?400:600,deviceScaleFactor:.5,mobile:false});
 await b.send('Network.enable');if(!process.env.PILOT_LATERAL_TARGET){console.log('waiting for flight menu');await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);
 console.log('flight menu ready');await click('[data-stage-id="airline"]');await click('[data-route-slot="origin"]');await chooseMapAirport(b,origin);await click('[data-route-slot="destination"]');await chooseMapAirport(b,destination);
 report.menu=await b.evaluate('({route:document.querySelector(".enter-flight")?.dataset.routeId,runways:Array.from(document.querySelectorAll("[data-route-runway]"),e=>e.dataset.routeRunway)})');console.log('menu',JSON.stringify(report.menu));await select(`[data-route-runway="${origin}"]`,runway);if(arrivalRunway)await select(`[data-route-runway="${destination}"]`,arrivalRunway);
 if(process.env.PILOT_LATERAL_MODEL)await selectFleet(b,{model:process.env.PILOT_LATERAL_MODEL});assert.equal(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId'),route);try{await click('.enter-flight');}catch(error){
  if(!short||error.message!=='CDP click did not complete')throw error;
  console.log('Waiting for the entered flight after the click acknowledgement timed out.');
  await b.waitFor('window.__flightSim.snapshot().levelId==='+JSON.stringify(route),45000);
 }
 await waitLoaded();report.initial=await snap();assert.equal(report.initial.runwayId,runway);if(process.env.PILOT_LATERAL_VIEW==='exterior'){await click('[data-view-mode="exterior"]');}
 await b.send('Emulation.setDeviceMetricsOverride',{width:640,height:400,deviceScaleFactor:.5,mobile:false});await click('.flight-card .primary-button');await b.waitFor('window.__flightSim.snapshot().playing',30000);if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');await fastRate(8);const introDeadline=Date.now()+30000;while(Date.now()<introDeadline){if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');const status=await snap();if(status.ground.stage==='taxi'&&!await b.evaluate('!!window.__flightSim.airportPresentation()?.active'))break;await sleep(200);}await b.waitFor('window.__flightSim.snapshot().ground.stage==="taxi"',30000);await tap('KeyF','f');await tap('KeyU','u');const skipDeadline=Date.now()+20000;while(Date.now()<skipDeadline&&(await snap()).ground.stage==='taxi'){await click('.skip-taxi');if((await snap()).timeScale!==8)await fastRate(8);await sleep(300);}await b.waitFor('window.__flightSim.snapshot().ground.stage==="holding"||window.__flightSim.snapshot().ground.stage==="lineup"',30000);}
 if(process.env.PILOT_LATERAL_VIEW==='exterior'){await fastRate(1);const p=await b.evaluate('(()=>{for(let y=70;y<180;y+=15)for(let x=180;x<420;x+=15)if(document.elementFromPoint(x,y)?.classList.contains("external-camera-input"))return{x,y};})()');if(p){await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y-150,button:'left',buttons:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y-150,button:'left',buttons:0});}report.camera=await b.evaluate('window.__flightSim.viewStats()');}
 if(process.env.PILOT_LATERAL_TARGET){
  await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:0,y:0,button:'left',buttons:0});
  report.initial=await snap();
  if(short&&report.initial.airline.approachClearance?.status==='offered'&&report.initial.checkpointLabel==='目的机场 · 连续到港'){
   await tap('KeyK','k');
   await tap('KeyP','p');
  }
 }
 console.log('native flight target',b.target.id);
 if(short&&report.initial?.airline.approachClearance?.status==='short')report.shortClearance=report.initial.airline.approachClearance;
 if(short&&report.initial?.airline.approachClearance?.status==='extended')report.extendedClearance=report.initial.airline.approachClearance;
 let lastSaved=Date.now();let key='',stable=0,lastTime=0,deviated=false,recovered=false,manualStart=null,firstCaptured=null;const deadline=Date.now()+1200000;
 while(Date.now()<deadline){
  const s=await snap();if(s.result)throw Error(JSON.stringify(s.result));const aboutToArrive=short&&s.airline.navigation.kind==='enroute'&&s.airline.navigation.distanceToAirport<=s.airline.profile.handoffRadius+5000;
  const preparingFinal=short&&!s.goAround&&!s.landingChecklistConfirmed&&(s.mode==='landing'||s.airline.approachClearance?.status==='extended');
  const desiredRate=short&&(s.airline.approachClearance?.status==='offered'||preparingFinal)?1:
   aboutToArrive?2:
   s.airborne&&s.autoPilot?8:pilot==='fd'&&s.airborne&&(s.y-2.8)*3.28084>1100?2:1;
  if(s.timeScale!==desiredRate){if(desiredRate===2&&!short){if(fast)await fastRate(1);await tap('KeyX','x');}else await fastRate(desiredRate);}
  const n=s.airline.navigation,ra=(s.y-2.8)*3.28084,g=s.ground;if(s.result)throw Error(JSON.stringify(s.result));const k=n.kind+':'+n.index+':'+n.runtime?.mode+':'+!!n.transition;
  if(k!==key){console.log('switch',Math.round(s.time),k,Math.round(n.crossTrack));report.switches.push({time:s.time,key:k,x:s.x,z:s.z,cross:n.crossTrack});key=k;}
  if(Date.now()-lastSaved>15000){lastSaved=Date.now();console.log('flight',Math.round(s.time),s.ground?.stage,Math.round(s.x),Math.round(s.z),Math.round(n.crossTrack),Math.round(s.throttle*100),s.brake,Math.round(s.airData.groundSpeed*10)/10);await writeEvidence(`${evidence}/lateral-navigation/${route}-${runway}-${pilot}-progress.json`,JSON.stringify(report));}
  report.samples.push({time:s.time,index:n.index,kind:n.kind,mode:n.runtime?.mode,x:s.x,z:s.z,y:s.y,yaw:s.yaw,track:s.airData.groundTrack,cross:n.crossTrack,trackError:n.solution?.trackError,transition:!!n.transition,guidance:s.guidance,roll:s.roll,autoPilot:s.autoPilot,flightDirector:s.flightDirector,timeScale:s.timeScale,routeDistance:s.routeProtection?.distance});
  if(short&&s.airline.phase==='arrival'&&s.airline.approachClearance?.status==='offered'){
   await click('.arrival-clearance button:first-of-type');
   const cleared=await snap();
   assert.equal(cleared.airline.approachClearance.status,'short',cleared.airline.approachClearance.reason);
   report.shortClearance=cleared.airline.approachClearance;
   console.log('short clearance',JSON.stringify(report.shortClearance));
   if(!cleared.playing)await tap('KeyP','p');
  }
  if(short&&!s.goAround&&s.mode==='landing'&&s.airline.phase==='approach'){
   if(s.mode==='landing'&&!s.apprArmed)await tap('KeyI','i');
   if(s.airline.approachClearance?.status==='short'&&s.locCaptured&&s.glideDeviation>.14){
    assert(!s.gsCaptured);report.shortDeviation={time:s.time,glide:s.glideDeviation,reason:s.ilsCapture?.reason};
    await click('.arrival-clearance button:last-of-type');
    const extended=await snap();
    assert.equal(extended.airline.approachClearance.status,'extended',extended.airline.approachClearance.reason);
    report.extendedClearance=extended.airline.approachClearance;
    console.log('extended clearance',JSON.stringify(report.extendedClearance));
    continue;
   }
  }
  const configuringExtended=short&&!s.goAround&&s.airline.approachClearance?.status==='extended';
  if(configuringExtended){
    // Advance one configuration action per observed state. Keep the
    // approach at normal time until the checklist is actually accepted.
    const speed=s.speed*1.94384;
    if(!s.spoilersArmed)await tap('KeyB','b');
    else if(s.autoBrake==='OFF')await tap('KeyM','m');
    else if(!s.gear&&speed<240)await tap('KeyG','g');
    else if(Math.abs(s.flapPosition-s.flaps)<.05&&speed<[225,198,183,175][s.flaps])await tap('KeyF','f');
    else if(s.flapPosition>3.95&&s.gearPosition>.98&&!s.landingChecklistConfirmed){
     await tap('KeyC','c');
     const confirmed=await snap();
     if(confirmed.landingChecklistConfirmed){
      report.checklist={time:confirmed.time,altitude:(confirmed.y-2.8)*3.28084};
      assert(report.checklist.altitude>1000,'Checklist was confirmed below the first stability gate');
      console.log('checklist confirmed',report.checklist);
     }
    }
    if(s.gates.length===2){
     assert(s.locCaptured&&s.gsCaptured&&s.gates.every(gate=>gate.passed));
     report.finished=s;break;
    }
  }
  if(taxiThrottle&&g?.stage!=='lineup')await taxiPower(s.throttle,s.throttle);
  if(g&&!g.takeoffCleared){
   if(g.stage==='lineup'){
    const d=departureOf(s),target=groundTarget(s),distance=Math.hypot(s.x-d.lineup.x,s.z-d.lineup.z),speed=s.airData.groundSpeed,desired=distance<12?0:Math.atan2(target.x-s.x,-(target.z-s.z)),error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw)),aligned=Math.abs(Math.atan2(Math.sin(s.yaw),Math.cos(s.yaw)))<.06&&Math.abs(s.x)<5,speedTarget=Math.max(distance<15&&!aligned?1:0,Math.min(2,Math.sqrt(Math.max(0,distance-4)*.65)));
    const power=clamp((.25+speed*.006+clamp((speedTarget-speed)*.65,-1,1))*s.weight*1000/Math.max(s.propulsion.availableThrustN,1),0,.18);
    if(short)await taxiPower(power,s.throttle);else await throttle(power);await brake(distance<8&&aligned||speed>speedTarget+.8);await stick(0,clamp(error*1.9-s.yawRate*1.2,-.85,.85));
   }else{await release();await brake(true);}
  }else if(!s.airborne){await brake(false);if(s.throttle<.9)await b.advanceThrust();await stick(s.speed*1.94384>=125?clamp((.19-s.pitch)/(.09*Math.max(1,s.time-lastTime)),0,.7):0,clamp(-s.x*.035-s.velocity.x*.12-s.yaw*.8,-.5,.5));}
  else{
   await brake(false);if(s.mode!=='landing'&&!configuringExtended&&s.gear&&s.verticalSpeed>.5)await tap('KeyG','g');if(ra>500&&s.throttle>.845)await tap('KeyL','l');if(s.mode!=='landing'&&!configuringExtended&&ra>500&&s.flaps>0&&Math.abs(s.flapPosition-s.flaps)<.05){await b.key('ShiftLeft','Shift');await tap('KeyF','f');await b.key('ShiftLeft','Shift','keyUp');}
   const fd=pilot==='fd'&&n.kind==='departure',ready=(pilot==='continuous'?n.kind==='arrival':n.kind==='departure')&&n.runtime?.mode==='NAV'&&(pilot==='continuous'||n.index===n.points.length-1)&&!n.transition&&Math.abs(n.crossTrack)<=300&&n.solution.trackError<=5*Math.PI/180;
   if(ready)firstCaptured??=s.time;
   if(pilot==='recovery'&&ready&&!deviated){if(fast)await fastRate(1);if(s.autoPilot)await tap('KeyA','a');deviated=true;manualStart=(await snap()).time;}
   if(deviated&&!recovered&&s.time-manualStart<30){await stick(clamp((s.guidance.pitch-s.pitch)/(.09*Math.max(1,s.time-lastTime))-s.pitchRate,-.5,.5),clamp((.42-s.roll)/(.36*Math.max(1,s.time-lastTime))-s.rollRate,-.35,.35));}
   else{
    if(deviated&&!recovered){recovered=true;await release();}
    if(fd){if(s.autoPilot)await tap('KeyA','a');await stick(clamp((s.guidance.pitch-s.pitch)/(.09*Math.max(1,s.time-lastTime))-s.pitchRate,-.5,.5),clamp((s.guidance.roll-s.roll)/(.36*Math.max(1,s.time-lastTime))-s.rollRate,-.4,.4));}
    else if(!s.autoPilot&&ra>200){await release();await sleep(150);await tap('KeyA','a');}
   }
   stable=ready&&(!deviated||recovered)?(n.runtime?.stableSeconds||0):0;
   if(!short&&(stable>=20&&(pilot!=='recovery'||recovered)||(pilot!=='continuous'&&n.kind==='enroute'))){
    report.finished=s;assert(n.kind==='enroute'||n.runtime.mode==='NAV');if(pilot==='fd')assert.equal(s.autoPilot,false);if(pilot==='recovery')assert.notEqual(s.atc.deviation?.type,'route');else assert(!s.atc.violations.some(v=>v.type==='route'));if(pilot==='continuous')assert.equal(s.airline.frameHandoff?.kind,'continuous');assert(!s.routeProtection.warning);if(pilot==='recovery')assert(n.events.some(e=>e.type==='reintercept'));break;
   }
  }
  lastTime=s.time;await sleep(100);
 }
 assert(report.finished,'No stable capture before bounded deadline');await release();if(fast)await fastRate(1);await b.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await b.screenshot(`${evidence}/lateral-navigation/${route}-${runway}-${pilot}.png`);
 report.resources=await b.evaluate('performance.getEntriesByType("resource").map(r=>({url:r.name,duration:r.duration,bytes:r.encodedBodySize,decoded:r.decodedBodySize,transfer:r.transferSize}))');
 report.render=await b.evaluate('window.__flightSim.stats()');report.camera=await b.evaluate('window.__flightSim.viewStats()');report.aircraft=await b.evaluate('window.__flightSim.aircraftStats()');assert(report.render.calls>0,'Actual renderer must remain active');report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown');assert.deepEqual(report.errors,[]);console.log('PASS',route,runway,pilot,Math.round(report.finished.time));
}catch(error){report.error={message:error.message,state:await snap().catch(()=>null)};await b.screenshot(`${evidence}/lateral-navigation/${route}-${runway}-${pilot}-failure.png`).catch(()=>{});throw error;}
finally{if(taxiThrottle)await b.key(taxiThrottle,taxiThrottle==='KeyW'?'w':'s','keyUp').catch(()=>{});report.requests=b.events.filter(e=>['Network.responseReceived','Network.loadingFailed'].includes(e.method)).map(e=>({method:e.method,url:e.params.response?.url,status:e.params.response?.status,mime:e.params.response?.mimeType,error:e.params.errorText}));if(fast)await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:0,y:0,button:'left',buttons:0}).catch(()=>{});await release().catch(()=>{});await brake(false).catch(()=>{});await writeEvidence(`${evidence}/lateral-navigation/${route}-${runway}-${pilot}-browser.json`,JSON.stringify(report,null,2));if(report.error&&process.env.PILOT_LATERAL_KEEP){console.log('Retained native flight target',b.target.id);b.disconnect();}else await b.close();}
