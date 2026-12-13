import {evidenceDirectory} from './qa/run.mjs';
// Production application smoke check; only actual menu and keyboard input.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connect} from './cdp.mjs';
const url=process.argv[2]||'http://127.0.0.1:18128/',out=await evidenceDirectory('runway-contact-app','runway-contact/application');const b=await connect('about:blank',1000,600),report={url,rendering:true,logs:[],captureTimings:[]},sleep=ms=>new Promise(r=>setTimeout(r,ms)),snap=()=>b.evaluate('window.__flightSim.snapshot()'),tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
let liftoffCapture=null;
try{
 await b.send('Emulation.setDeviceMetricsOverride',{width:1000,height:600,deviceScaleFactor:.35,mobile:false});await b.send('Network.enable');await b.send('Page.navigate',{url});
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".level-select")',60000);await b.click('[data-stage-id=training]');await b.click('[data-level-id=takeoff]');await b.click('.enter-level');
 await b.waitFor('document.querySelector(".briefing-card .primary-button")&&!document.querySelector(".briefing-card .primary-button").disabled',60000);await b.click('.briefing-card .primary-button');await tap('Digit2','2');await tap('KeyT','t');
 let rotated=false,released=false,nose=false,liftoff=false,gearUp=false,lowering=false;const logs=report.logs;let previous=null;const deadline=Date.now()+220000;
 while(Date.now()<deadline){const s=await snap();logs.push({time:s.time,y:s.y,vy:s.velocity.y,pitch:s.pitch,pitchRate:s.pitchRate,stickPitch:s.stickPitch,released,airborne:s.airborne,noseWheelDown:s.noseWheelDown,contact:s.runwayContact});if(s.result){assert.equal(s.result.success,true,JSON.stringify(s.result));report.final=s;break;}
  if(!s.noseWheelDown&&s.runwayContact.supported)nose=true;
  if(!rotated&&s.speed*1.94384>=125){await b.key('ArrowDown','ArrowDown');rotated=true;}
  if(rotated&&!released&&(s.pitch>=.12||s.airborne)){await b.key('ArrowDown','ArrowDown','keyUp');released=true;}
  if(s.airborne&&!liftoff){liftoff=true;const started=Date.now();liftoffCapture=b.screenshot(out+'/liftoff.png').then(()=>report.captureTimings.push({name:'liftoff',elapsedMs:Date.now()-started,inputReleased:released}));liftoffCapture.catch(()=>{});}
  if(s.airborne&&s.verticalSpeed>.5&&!gearUp){await tap('KeyG','g');gearUp=true;}
  if(s.airborne&&s.speed*1.94384>185&&s.throttle>.35&&!lowering){await b.key('KeyS','s');lowering=true;}
  if(lowering&&(s.throttle<=.35||s.speed*1.94384<175)){await b.key('KeyS','s','keyUp');lowering=false;}
  assert(s.runwayContact.wheels.every(w=>w.gap===null||w.gap>=-.01));assert.equal(s.runwayContact.events.length,0);previous=s;await sleep(80);
 }
 if(liftoffCapture)await liftoffCapture;assert(report.final&&nose&&liftoff,JSON.stringify(previous));assert.equal(report.final.aircraft.model,'a320');await b.screenshot(out+'/takeoff.png');report.logs=logs;report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Network.loadingFailed');assert.equal(report.errors.length,0,JSON.stringify(report.errors));report.requests=b.events.filter(e=>e.method==='Network.responseReceived').map(e=>({url:e.params.response.url,status:e.params.response.status,fromDiskCache:e.params.response.fromDiskCache}));report.localAssetsOnly=report.requests.every(r=>r.url.startsWith(new URL(url).origin)||r.url.startsWith('blob:')||r.url.startsWith('data:'));report.modelRequests=report.requests.filter(r=>/\.(glb|ktx2|wasm)(?:\?|$)/.test(r.url));assert(report.modelRequests.length>=3,'Actual model, paint and decoder requests must be observed');assert(report.modelRequests.every(r=>r.url.startsWith(new URL(url).origin)),'Model/paint/decoder must come from this static build');report.resourceOrigins=Object.fromEntries([...new Set(report.requests.map(r=>new URL(r.url).origin))].map(origin=>[origin,report.requests.filter(r=>new URL(r.url).origin===origin).length]));report.passed=true;
}catch(error){report.error=error.stack;report.failed=await snap().catch(()=>null);await b.screenshot(out+'/failure.png').catch(()=>{});process.exitCode=1;}finally{await b.key('KeyS','s','keyUp').catch(()=>{});report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Network.loadingFailed');await b.key('ArrowDown','ArrowDown','keyUp').catch(()=>{});await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,error:report.error}));await b.close();}
