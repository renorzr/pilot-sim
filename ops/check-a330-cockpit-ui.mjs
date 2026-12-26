import {selectFleet} from './fleet-selection.mjs';
// Uses real menus, keyboard/pointer input and read-only diagnostics against a
// finished static build. Deliberate dives generate real failed-flight replays;
// this checks display/identity, not successful flight performance.
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {connect} from './cdp.mjs';
const url=process.argv[2],part=process.argv[3]??'all',out=await evidenceDirectory('check-a330-cockpit-ui', 'a330-cockpit/browser', {output:process.env.PILOT_QA_OUTPUT});
if(!url)throw Error('Usage: check-a330-cockpit-ui.mjs <stable URL> [review|history|airline|all]');
await mkdir(out,{recursive:true});
const b=await connect('about:blank',1400,1000),report={url,part,started:new Date().toISOString(),phases:[]};await b.send('Network.enable',{maxTotalBufferSize:134217728,maxResourceBufferSize:16777216});await b.send('Network.setCacheDisabled',{cacheDisabled:true});
const snap=()=>b.evaluate('window.__flightSim.snapshot()');
async function phase(name){report.phases.push({name,at:new Date().toISOString()});console.log(name);await writeEvidence(`${out}/${part}-partial.json`,JSON.stringify(report,null,2));}
async function capture(name){await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');const frame=await b.send('Page.captureScreenshot',{format:'png',fromSurface:false,captureBeyondViewport:false});await writeEvidence(`${out}/${name}.png`,Buffer.from(frame.data,'base64'));}
async function click(selector){await b.evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'nearest'})`);await b.click(selector);}
async function tap(code,key){await b.key(code,key);await b.key(code,key,'keyUp');}
async function select(selector,value){const index=await b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.focus();return [...e.options].findIndex(o=>o.value===${JSON.stringify(value)})})()`);assert(index>=0,value);await tap('Home','Home');for(let i=0;i<index;i++)await tap('ArrowDown','ArrowDown');await tap('Enter','Enter');await b.waitFor(`document.querySelector(${JSON.stringify(selector)}).value===${JSON.stringify(value)}`);}
async function ready(model,livery){await b.waitFor(`window.__flightSim.aircraftStats()?.appearance.model===${JSON.stringify(model)}&&window.__flightSim.aircraftStats()?.appearance.livery===${JSON.stringify(livery)}&&window.__flightSim.aircraftStats()?.appearance.assetVersion===2&&!!document.querySelector('.briefing-card .primary-button')&&!document.querySelector('.briefing-card .primary-button').disabled`,120000);}
async function appearance(){const s=await b.evaluate('window.__flightSim.aircraftStats()');assert.equal(s.appearance.assetVersion,2);assert(s.texture.compressed);return s;}
async function menu(stage){if(!await b.evaluate('!!document.querySelector(".level-select")')){if(await b.evaluate('!!document.querySelector(".level-menu-button")'))await click('.level-menu-button');else if(await b.evaluate('!!document.querySelector(".back-to-levels")'))await click('.back-to-levels');else await tap('Escape','Escape');}await b.waitFor('!!document.querySelector(".level-select")');await click(`[data-stage-id=${stage}]`);}
async function game(){await b.send('Emulation.setDeviceMetricsOverride',{width:1000,height:600,deviceScaleFactor:.5,mobile:false});await b.send('Page.navigate',{url});await b.waitFor('!!window.__flightSim&&!!document.querySelector(".level-select")',60000);}
async function begin(){await click('.briefing-card .primary-button');await b.waitFor('window.__flightSim.snapshot().playing');if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');await b.waitFor('!document.querySelector(".briefing-card")&&!window.__flightSim.airportPresentation()?.active',60000);await exterior();}
async function exterior(){
 await click('[data-view-mode=exterior]');await b.waitFor('!!document.querySelector(".external-camera-input")');
 if(await b.evaluate('!!document.querySelector(".briefing-card")||!!window.__flightSim.airportPresentation()?.active'))return;
 // The established A330 browser runner uses this real camera gesture too:
 // an overhead view limits software-GPU horizon geometry without disabling
 // rendering, scenery, physics or any normal loading/readiness condition.
 const p=await b.evaluate('(()=>{const r=document.querySelector(".external-camera-input").getBoundingClientRect();return{x:r.x+r.width*.55,y:r.y+r.height*.25}})()');
 await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:11}]});await b.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x,y:p.y+320,id:11}]});await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const camera=await b.evaluate('window.__flightSim.viewStats().selection');
 assert(camera.elevation>.8,'Native orbit gesture must reach the overhead camera');
 (report.cameraGestures??=[]).push(camera);
 report.renderingPolicy='Real rendering throughout; normal overhead orbit selected by touch after the briefing/intro, with observed camera elevation.';
}
async function replay(name){
 if(await b.evaluate('!!document.querySelector(".failure-skip")'))await click('.failure-skip');
 const ready='(()=>{const r=window.__flightSim.replay();return r?.count&&!r.planning&&!r.loading&&r.elapsed>.3})()';await b.waitFor(ready,90000);
 const a=await appearance(),r=await b.evaluate('window.__flightSim.replay()'),recording=await b.evaluate('window.__flightSim.recording()');assert(recording.frames>20);await capture(name+'-replay');
 if(r.count>1){await click('.replay-next');await b.waitFor(ready,60000);await appearance();await click('.replay-previous');await b.waitFor(ready,60000);}
 return {appearance:a.appearance,replay:r,recording};
}
try{
 if(['all','review'].includes(part)){
  await phase('Review: old/new runtime loaders, all three paints, 2K/4K');await b.send('Page.navigate',{url:new URL('aircraft-review.html',url).href});await b.waitFor('document.body.dataset.ready==="true"',60000);report.review=[];
  for(const combination of ['af','yunji','cathay']){
   await select('#combination',combination);await b.waitFor('document.body.dataset.ready==="true"',60000);
   for(const size of ['2048','4096']){
    await select('#size',size);await b.waitFor(`document.body.dataset.ready==='true'&&window.__aircraftReview().every(v=>v?.texture.width===${size})`,60000);
    const stats=await b.evaluate('window.__aircraftReview()');assert.deepEqual(stats.map(s=>s.appearance.assetVersion),[1,2]);assert(stats.every(s=>s.texture.compressed&&s.render.calls>0));assert.deepEqual(stats[0].camera,stats[1].camera);report.review.push({combination,size,stats});
    for(const projection of ['perspective','orthographic']){await select('#projection',projection);for(const a of ['front','left','right','frontLeft','frontRight','close']){await click(`[data-angle=${a}]`);await capture(`${combination}-${size}-${projection}-${a}`);}}
   }
  }
  await select('#projection','perspective');await click('[data-angle=close]');
  const p=await b.evaluate('(()=>{const r=document.querySelector("#version-2 canvas").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});for(let i=1;i<=8;i++)await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+i*9,y:p.y+i*2,button:'left',buttons:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+72,y:p.y+16,button:'left',buttons:0,clickCount:1});for(const delta of [-180,80,100])await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',...p,deltaY:delta,deltaX:0});
  const cameras=await b.evaluate('window.__aircraftReview().map(v=>v.camera)');assert.deepEqual(cameras[0],cameras[1]);await b.evaluate('document.querySelector("#light").focus()');await tap('End','End');await capture('moving-light-close');await click('#gear');await click('#flaps');await capture('animated-systems');report.synchronizedOrbit=true;
 }
 if(['all','history'].includes(part)){
  await game();report.history=[];
  for(const mode of ['guided','challenge']){
   await phase('AF447 '+mode+': new start, exterior, real flight, failed replay, retry');await menu('history');await click('[data-level-id=history-af447]');await click('.enter-level');await b.waitFor('!!document.querySelector("[data-af447-mode]")',120000);await click(`[data-af447-mode=${mode}]`);await ready('a330-203','air-france-fgzcp-2009');
   const entry={mode,initial:(await snap()).aircraft,visual:await appearance()};await exterior();await capture('af447-'+mode+'-briefing');await click('[data-view-mode=cockpit]');await exterior();await begin();
   await b.key('ArrowUp','ArrowUp');await b.key('KeyW','w');await b.waitFor('!!window.__flightSim.snapshot().result',240000);await b.key('ArrowUp','ArrowUp','keyUp');await b.key('KeyW','w','keyUp');entry.result=(await snap()).result;entry.replay=await replay('af447-'+mode);
   await b.restartMission();await b.waitFor('!window.__flightSim.snapshot().result');entry.retry=(await snap()).aircraft;assert.equal(entry.retry.assetVersion,2);assert.equal((await snap()).af447.mode,mode);await appearance();if((await snap()).playing)await tap('KeyP','p');report.history.push(entry);
  }
 }
 if(['all','airline'].includes(part)){
  if(part!=='all')await game();await phase('Cathay A330-342: ordinary route and takeoff practice through menus');await menu('airline');await selectFleet(b,{model:'a330-342'});await selectFleet(b,{livery:'cathay-bhll-2010'});await click('[data-airport-id=daxing]');await select('[data-practice-runway]','17R');
  const routeId=await b.evaluate('document.querySelector(".enter-flight[data-route-id]").dataset.routeId');await click('.enter-flight[data-route-id]');await ready('a330-342','cathay-bhll-2010');report.route={id:routeId,aircraft:(await snap()).aircraft,visual:await appearance()};await exterior();await capture('cathay-route-exterior');await begin();await b.waitFor('window.__flightSim.snapshot().time>2',90000);report.route.recording=await b.evaluate('window.__flightSim.recording()');assert(report.route.recording.frames>20);await b.restartMission();await b.waitFor('window.__flightSim.snapshot().time<2');await appearance();
  await menu('airline');await click('[data-airport-id=daxing]');await click('[data-level-id=daxing-takeoff]');await ready('a330-342','cathay-bhll-2010');await exterior();await begin();await b.waitFor('!!document.querySelector(".skip-taxi")',90000);await click('.skip-taxi');await b.waitFor('window.__flightSim.snapshot().time>2',90000);report.takeoff={aircraft:(await snap()).aircraft,visual:await appearance(),recording:await b.evaluate('window.__flightSim.recording()')};await capture('cathay-takeoff-practice');
  await phase('Yunji A330-342: landing practice, real failed flight/replay and retry');await menu('airline');await selectFleet(b,{livery:'yunji-a330-342'});await click('[data-level-id=daxing-landing]');await ready('a330-342','yunji-a330-342');report.landing={aircraft:(await snap()).aircraft,visual:await appearance()};await exterior();await capture('yunji-landing-exterior');await begin();await b.key('ArrowUp','ArrowUp');await b.waitFor('!!window.__flightSim.snapshot().result',180000);await b.key('ArrowUp','ArrowUp','keyUp');report.landing.result=(await snap()).result;report.landing.replay=await replay('yunji-landing');await b.restartMission();await b.waitFor('!window.__flightSim.snapshot().result');report.landing.retry=(await snap()).aircraft;assert.equal(report.landing.retry.assetVersion,2);await appearance();if((await snap()).playing)await tap('KeyP','p');
 }
 report.passed=true;
}catch(error){report.error=error.stack;report.state=await snap().catch(()=>null);report.progress=await b.evaluate('({status:document.querySelector("#status")?.textContent,body:document.body.innerText.slice(-3000)})').catch(()=>null);await capture('failure-'+part).catch(()=>{});process.exitCode=1;}
finally{
 await b.key('ArrowUp','ArrowUp','keyUp').catch(()=>{});await b.key('KeyW','w','keyUp').catch(()=>{});report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown');report.responses=b.events.filter(e=>e.method==='Network.responseReceived').map(e=>({url:e.params.response.url,status:e.params.response.status,mime:e.params.response.mimeType,timing:e.params.response.timing}));report.downloads=b.events.filter(e=>e.method==='Network.loadingFinished').map(e=>({requestId:e.params.requestId,bytes:e.params.encodedDataLength}));report.failures=b.events.filter(e=>e.method==='Network.loadingFailed'&&!e.params.canceled);
 report.modelHashes=[];
 try{
  const models=new Map(b.events.filter(e=>e.method==='Network.responseReceived'&&/\/assets\/aircraft\/skyline-a330[-\w]*\.glb$/.test(e.params.response.url)).map(e=>[e.params.response.url,e.params]));
  for(const [modelUrl,event]of models){
   const file=modelUrl.match(/\/assets\/aircraft\/(skyline-a330[-\w]*\.glb)$/)[1],body=await b.send('Network.getResponseBody',{requestId:event.requestId}),bytes=Buffer.from(body.body,body.base64Encoded?'base64':'utf8'),actual=createHash('sha256').update(bytes).digest('hex'),expected=createHash('sha256').update(await readFile(new URL('../public/assets/aircraft/'+file,import.meta.url))).digest('hex');
   assert.equal(actual,expected,'Browser loaded stale/wrong model '+file);report.modelHashes.push({url:modelUrl,bytes:bytes.length,sha256:actual});
  }
 }catch(error){report.resourceError=error.stack;report.passed=false;process.exitCode=1;}
 report.aircraftRequests=report.responses.filter(r=>/skyline-a330|liveries\/(air-france|cathay|yunji-a330)/.test(r.url));if(report.errors.length||report.aircraftRequests.some(r=>![200,304].includes(r.status)||new URL(r.url).origin!==new URL(url).origin)){report.passed=false;process.exitCode=1;}report.ended=new Date().toISOString();await writeEvidence(`${out}/${part}-report.json`,JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,error:report.error,exceptions:report.errors.length,requests:report.aircraftRequests.length}));await b.close();
}
