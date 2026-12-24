import {readFile} from 'node:fs/promises';
import {entryPoints} from '../game/src/missions/ground.js';
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import {chooseAirportPractice,chooseMapAirport} from './airport-selection.mjs';
import assert from 'node:assert/strict';

import {connect}from './cdp.mjs';
import {createViewState}from '../game/src/views/view-state.js';
import {groundTarget,departureOf}from '../game/src/missions/ground.js';
import {AIRPORTS}from '../game/src/airports/registry.js';
import {getLevel}from '../game/src/missions/catalog.js';
import {canSkipCruise}from '../game/src/missions/airline.js';
const evidence = await evidenceDirectory('check-airline', 'check-airline');
const url=process.argv[2]||'http://127.0.0.1:18084/',mode=process.argv[3]||'smoke',requestedView=createViewState(process.argv[5]||'cockpit').mode,routeId=process.argv[4]||'pkx-hgh',destination=getLevel(routeId)?.destination||getLevel(routeId)?.airportId||'xiaoshan',b=await connect(url,mode==='smoke'?1280:mode==='resume'?400:800,mode==='smoke'?800:mode==='resume'?300:500,process.argv[6]||null),samples={},sleep=ms=>new Promise(r=>setTimeout(r,ms)),clamp=(n,a,z)=>Math.max(a,Math.min(z,n));
const nightTransfer=process.env.PILOT_SHANGHAI_NIGHT==='1';
if(nightTransfer){
 assert(['sha-pvg','pvg-sha'].includes(routeId));
 assert.notEqual(process.env.PILOT_QA_NO_RASTER,'1');
}
const continuing=mode==='continuous'&&!!process.argv[6];
async function flightRaster(suppressed){
 if(process.env.PILOT_QA_NO_RASTER!=='1')return;
 samples.rasterSuppressedDuringFlight=true;
 await b.evaluate(`(()=>{if(!window.__airlineRaster){const p=WebGL2RenderingContext.prototype,state=window.__airlineRaster={suppressed:false,methods:{}};for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){state.methods[k]=p[k];p[k]=function(...args){if(!state.suppressed)return state.methods[k].apply(this,args);};}}window.__airlineRaster.suppressed=${!!suppressed};})()`);
}

const snap=()=>b.evaluate(nightTransfer?`(()=>{
 const s=window.__flightSim.snapshot();
 return {airportId:s.airportId,levelId:s.levelId,timeOfDay:s.timeOfDay,time:s.time,playing:s.playing,
  timeScale:s.timeScale,speed:s.speed,y:s.y,z:s.z,autoPilot:s.autoPilot,flaps:s.flaps,gear:s.gear,
  result:s.result?.title,airline:{phase:s.airline.phase,arrivalMode:s.airline.arrivalMode,
   arrivalReached:s.airline.arrivalReached,cruiseSkipMode:s.airline.cruiseSkipMode},
  ground:s.ground&&{stage:s.ground.stage,entryCleared:s.ground.entryCleared,takeoffCleared:s.ground.takeoffCleared}};
})()`:'window.__flightSim.snapshot()'),tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
async function noChinese(){assert.deepEqual(await b.evaluate('document.body.innerText.split("\\n").filter(s=>/\\p{Script=Han}/u.test(s))'),[]);assert.deepEqual(await b.evaluate('window.__flightSim.missingTranslations()'),[]);}
async function scroll(selector){await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);}
async function openAirline(){if(!await b.evaluate('!!document.querySelector(".level-select")'))await b.click('.level-menu-button');await b.click('[data-stage-id="airline"]');}
async function practice(id){await openAirline();await chooseAirportPractice(b,id);await ready();}
async function ready(){await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',600000);}
async function lookDown(){
 const p=await b.evaluate('(()=>{for(let y=65;y<innerHeight-50;y+=20)for(let x=30;x<innerWidth-30;x+=20)if(document.elementFromPoint(x,y)?.classList.contains("external-camera-input"))return{x,y};})()');assert(p,'An unobstructed exterior camera gesture area is required');
 await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y+220,button:'left',buttons:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y+220,button:'left',buttons:0,clickCount:1});
}
let drag=false,box,lastThrottle=-1,braking=false;
async function release(){if(drag){await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:box.x+box.w/2,y:box.y+box.h/2,button:'left',buttons:0,clickCount:1});drag=false;}}
async function stick(pitch,roll){box=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()');await b.send('Input.dispatchMouseEvent',{type:drag?'mouseMoved':'mousePressed',x:box.x+(roll+1)*box.w/2,y:box.y+(pitch+1)*box.h/2,button:'left',buttons:1,clickCount:1});drag=true;}
async function throttle(value){const pct=Math.round(clamp(value,0,.18)*100);if(pct===lastThrottle)return;await release();const r=await b.evaluate('(()=>{const r=document.querySelector("#throttle").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,thumb:document.querySelector(".stage").dataset.activeView!=="cockpit"?15:document.querySelector(".stage").getBoundingClientRect().width*.0175}})()');const x=r.x+r.w/2,y=r.y+r.thumb/2+(r.h-r.thumb)*(1-pct/18);await b.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',buttons:0,clickCount:1});lastThrottle=pct;}
async function brake(on){if(on===braking)return;await b.key('Space',' ',on?'keyDown':'keyUp');braking=on;}
try{
 if(mode!=='resume'&&!continuing)await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);if(mode!=='district'&&await b.evaluate('document.documentElement.lang!=="en"'))await b.click('.language-switch');if(mode!=='resume'&&!continuing)await openAirline();await flightRaster(true);if(mode!=='district')await noChinese();
 if(mode==='district'){
  assert(['sha-pvg','pvg-sha'].includes(routeId));
  assert.notEqual(process.env.PILOT_QA_NO_RASTER,'1');
  await chooseMapAirport(b,destination);
  const selector='[data-lighting=practice]:last-child';
  await scroll(selector);
  await b.click(selector);
  const mission='[data-level-id='+destination+'-landing]';
  await scroll(mission);
  await b.click(mission);
  await ready();
  await b.click('[data-view-mode="exterior"]');
  await scroll('.flight-card .primary-button');
  await b.click('.flight-card .primary-button');
  if(await b.evaluate('!!document.querySelector(".skip-intro")'))await b.click('.skip-intro');
  await b.waitFor('!document.querySelector(".airport-intro")&&window.__flightSim.snapshot().time>0',90000);
  await tap('KeyA','a');
  await tap('KeyI','i');
  const airport=AIRPORTS.find(a=>a.id===destination);
  await b.send('Page.startScreencast',{format:'jpeg',quality:94,everyNthFrame:1});
  let index=0,frames=0;
  const saveFrames=()=>{
   const jobs=[];
   while(index<b.events.length){
    const event=b.events[index++];
    if(event.method!=='Page.screencastFrame')continue;
    const {data,sessionId}=event.params;
    jobs.push(b.send('Page.screencastFrameAck',{sessionId}));
    jobs.push(writeEvidence(evidence+'/'+destination+'-'+(frames++)+'.jpg',Buffer.from(data,'base64')));
   }
   return Promise.all(jobs);
  };
  const pending=[];
  const timer=setInterval(()=>pending.push(saveFrames()),100);
  try{
   samples.approach=await b.evaluate(`(async()=>{
    const rows=[];
    for(let i=0;i<24;i++){
     await new Promise(requestAnimationFrame);
     const {x,y,z,time,yaw,weather,playing,result,airportId,timeOfDay}=__flightSim.snapshot();
     const camera=__flightSim.viewStats(),roads=__flightSim.stats().city.roadTraffic.regional;
     rows.push({x,y,z,time,yaw,visibility:weather.visibility,playing,result:!!result,airportId,timeOfDay,
      camera,lights:roads.lights,tiles:roads.loadedTileIds});
    }
    return rows;
   })()`);
  }finally{
   clearInterval(timer);
   await b.send('Page.stopScreencast');
   await Promise.all([...pending,saveFrames()]);
  }
  samples.frames=frames;
  for(const row of samples.approach){
   assert.equal(row.timeOfDay,'night');
   assert(row.playing&&!row.result&&row.airportId===destination);
   Object.assign(row,airport.unproject(row.x,row.z));
  }
  console.log(destination,frames,samples.approach.at(-1));
  assert(frames>1);
  assert(samples.approach.at(-1).z<samples.approach[0].z-100);
 }else if(mode==='smoke'){
  if(!await b.evaluate('!!document.querySelector("[data-airport-id=daxing]")&&!!document.querySelector("[data-airport-id=xiaoshan]")'))await b.click('.map-zoom');
  await b.click('[data-route-slot=origin]');await b.click('[data-airport-id=daxing] circle:last-of-type');await b.click('[data-route-slot=destination]');await b.click('[data-airport-id=xiaoshan] circle:last-of-type');
  assert.equal(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId'),'pkx-hgh');await b.click('[data-airport-id="xiaoshan"] circle:last-of-type');assert.equal(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId'),'hgh-pkx');await b.click('.swap-airports');assert.equal(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId'),'pkx-hgh');
  await b.click('.map-zoom');assert(await b.evaluate('document.querySelector(".world-route-map").viewBox.baseVal.width>100'));await b.screenshot(`${evidence}/airline-world-map.png`);await b.click('.map-zoom');await b.screenshot(`${evidence}/airline-map-prod.png`);
  assert(await b.evaluate('(()=>{const a=document.querySelector(".enter-flight").getBoundingClientRect(),p=document.querySelector(".airline-select").getBoundingClientRect();return a.bottom<=p.bottom+1})()'));
  assert(await b.evaluate('document.querySelector(".route-events input").checked'));
  await b.click('.enter-flight');await ready();samples.routeBriefing=await snap();assert.equal(samples.routeBriefing.levelId,'pkx-hgh');await noChinese();await b.screenshot(`${evidence}/airline-briefing.png`);
  await practice('xiaoshan-takeoff');await noChinese();assert.equal((await snap()).ground.stand,'251');await scroll('.flight-card .primary-button');await b.click('.flight-card .primary-button');await b.waitFor('window.__flightSim.snapshot().time>1');await b.screenshot(`${evidence}/xiaoshan-intro-prod.png`);samples.xiaoshan=await snap();samples.audio=await b.evaluate('window.__flightSim.audioStats()');assert(samples.audio.language==='en'&&samples.audio.radioClip?.startsWith('xiaoshan-preparation-'));assert(samples.audio.radioEffect&&!samples.audio.blocked);assert((await b.evaluate('window.__flightSim.stats()')).calls<130);await tap('KeyP','p');const paused=(await snap()).time;await sleep(400);assert.equal((await snap()).time,paused);
  await practice('xiaoshan-landing');const initial=await snap();assert(!initial.gear&&initial.flapPosition===0&&initial.x!==0&&!initial.autoPilot&&!initial.apprArmed);await noChinese();await b.screenshot(`${evidence}/xiaoshan-approach-briefing.png`);
  await openAirline();assert.equal(await b.evaluate('document.querySelectorAll("[data-city-id]").length'),new Set(AIRPORTS.map(a=>a.cityId||a.id)).size);assert.equal(await b.evaluate('document.querySelectorAll("[data-level-id]").length'),2);await noChinese();await b.click('[data-stage-id="history"]');assert(await b.evaluate('!!document.querySelector("[data-level-id=history-us1549]")&&!document.querySelector(".enter-flight")'));await noChinese();await b.click('[data-stage-id="training"]');assert.equal(await b.evaluate('document.querySelectorAll("[data-level-id]").length'),16);
  await b.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:false});await openAirline();await flightRaster(true);await noChinese();await b.screenshot(`${evidence}/airline-map-mobile.png`);await scroll('.enter-flight');await b.screenshot(`${evidence}/airline-map-mobile-start.png`);assert(await b.evaluate('(()=>{const r=document.querySelector(".enter-flight").getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()'));await b.click('.language-switch');await b.screenshot(`${evidence}/airline-map-mobile-zh.png`);
 }else{
  if(mode==='landing'){await b.send('Emulation.setDeviceMetricsOverride',{width:800,height:500,deviceScaleFactor:.5,mobile:false});await practice(routeId);samples.initial=await snap();await b.click('[data-view-mode="'+requestedView+'"]');await b.send('Emulation.setDeviceMetricsOverride',{width:400,height:300,deviceScaleFactor:.5,mobile:false});await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await scroll('.flight-card .primary-button');await b.click('.flight-card .primary-button');await b.waitFor('window.__flightSim.snapshot().playing');await flightRaster(true);box=null;}else if(continuing){await b.send('Emulation.setDeviceMetricsOverride',{width:480,height:300,deviceScaleFactor:.5,mobile:false});samples.initial=await snap();assert.equal(samples.initial.levelId,routeId);assert(!samples.initial.result);assert(!samples.initial.airline.cruiseSkipped);if(!samples.initial.playing)await tap('KeyP','p');box=null;}else if(mode!=='resume'){
  if(mode==='continuous')await b.send('Emulation.setDeviceMetricsOverride',{width:800,height:500,deviceScaleFactor:.5,mobile:false});
  if(routeId){const codes=Object.fromEntries(AIRPORTS.map(ap=>[ap.iata.toLowerCase(),ap.id])),[o,d]=routeId.split('-');await b.click('[data-route-slot=origin]');await chooseMapAirport(b,codes[o]);await b.click('[data-route-slot=destination]');await chooseMapAirport(b,codes[d]);}
  await scroll('.route-events input');await b.click('.route-events input');
  assert(!await b.evaluate('document.querySelector(".route-events input").checked'));
  if(nightTransfer){
   const night='[data-lighting=route]:last-child';
   await b.click(night);
   await b.waitFor('document.querySelector("[data-lighting=route]:last-child")?.ariaPressed==="true"');
  }
  await scroll('.enter-flight');await b.click('.enter-flight');await ready();samples.initial=await snap();if(requestedView!=='cockpit')await b.click('[data-view-mode="'+requestedView+'"]');if(mode==='continuous'&&requestedView==='exterior')await lookDown();await scroll('.flight-card .primary-button');await b.send('Emulation.setDeviceMetricsOverride',{width:480,height:300,deviceScaleFactor:mode==='continuous'?.5:1,mobile:false});await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await scroll('.flight-card .primary-button');await b.click('.flight-card .primary-button');await flightRaster(true);await b.waitFor('window.__flightSim.snapshot().ground.stage==="taxi"',180000);await tap('KeyF','f');await tap('KeyU','u');await b.click('.skip-taxi');await b.waitFor('window.__flightSim.snapshot().ground.stage==="holding"',30000);samples.hold=await snap();assert(!samples.hold.ground.entryCleared);
  await b.send('Emulation.setDeviceMetricsOverride',{width:480,height:300,deviceScaleFactor:mode==='continuous'?.5:1,mobile:false});box=null;}else{samples.initial=await snap();assert.equal(samples.initial.airline.origin,getLevel(routeId).origin);assert.equal(samples.initial.airportId,destination);assert(samples.initial.airline.departureEvidence&&samples.initial.airline.cruiseSkipped);samples.destinationAudio=await b.evaluate('window.__flightSim.audioStats()');assert(samples.destinationAudio.radioClip?.startsWith(destination+'-'));}
  if(nightTransfer){
   const id=samples.initial.airportId;
   await b.evaluate('window.addEventListener("pointerdown",e=>window.__qaMouseId=e.pointerId,{once:true,capture:true})');
   const point=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');
   await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',buttons:1,clickCount:1});
   const pointerId=await b.evaluate('window.__qaMouseId');
   assert(await b.evaluate('document.querySelector(".stick-pad").hasPointerCapture('+pointerId+')'));
   const pilot=await readFile(new URL('./cruise-ui-pilot.js',import.meta.url),'utf8');
   await b.evaluate('('+pilot+')('+JSON.stringify(mode)+','+pointerId+','+JSON.stringify({departure:departureOf(id),entryPoints:entryPoints(id),night:true})+')');
  }
  let lastStage='',lastLog=-1,arrivalSeen=mode==='resume',radioSeen=mode==='resume',cruiseClicked=mode==='resume',finalShot=false,heldFast=false;const deadline=Date.now()+1800000;
  while(Date.now()<deadline){await b.waitFor('!!window.__flightSim');const s=await snap();if(s.result)break;
   if(nightTransfer){
    assert.equal(s.timeOfDay,'night');
    if(s.airportId===destination&&!await b.evaluate('window.__flightSim.cruiseTransition()')&&
      (mode==='continuous'?s.airline.arrivalReached:s.airline.cruiseSkipMode==='manual')){
     samples.nightHandoff=s;
     assert.equal(await b.evaluate('document.querySelector(".stage").dataset.timeOfDay'),'night');
     assert.equal(s.airline.arrivalMode,mode==='continuous'?'continuous':'skipped');
     await b.screenshot(`${evidence}/night-handoff.png`);
     break;
    }
    if(!heldFast&&s.autoPilot&&!s.gear&&!s.flaps&&s.y>230){
     await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:240,y:150,button:'left',buttons:0,clickCount:1});
     const point=await b.evaluate('(()=>{const r=document.querySelector(".fast-forward-button").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');
     await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',buttons:1,clickCount:1});
     await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y-115,button:'left',buttons:1});
     heldFast=true;
    }
    if(Math.floor(s.time/15)!==lastLog){
     lastLog=Math.floor(s.time/15);console.log(JSON.stringify(s));
    }
    await sleep(250);
    continue;
   }
   assert(s.playing);const phase=s.airline?.phase||'approach',g=s.ground,ra=(s.y-2.8)*3.28084,kt=s.speed*1.94384,stage=g&&!g.takeoffCleared?g.stage:phase;
   if(stage!==lastStage){lastStage=stage;lastThrottle=-1;console.log(stage,Math.round(s.time),Math.round(ra),'ft',s.airportId);samples[stage]=s;if(requestedView!=='cockpit'){await b.waitFor('!!window.__flightSim.aircraftStats()&&window.__flightSim.viewStats().selection.mode==='+JSON.stringify(requestedView),180000);samples[stage+'Visual']=await b.evaluate('({camera:window.__flightSim.viewStats(),aircraft:window.__flightSim.aircraftStats()})');assert.equal(samples[stage+'Visual'].camera.selection.mode,requestedView);assert(samples[stage+'Visual'].aircraft.visible);}await noChinese();}
   if(s.airportId===destination&&s.radio.active?.clip.startsWith(destination+'-')){radioSeen=true;samples.destinationAudio=await b.evaluate('window.__flightSim.audioStats()');}
   if(g&&!g.takeoffCleared){
    if(g.arrival){
     if(g.stage==='taxi-in'){await release();await brake(false);await scroll('.skip-arrival-taxi');await b.click('.skip-arrival-taxi');samples.taxiSkip=await snap();}
     else if(g.stage==='runway-exit'){const target=groundTarget(s),distance=Math.hypot(s.x-g.stop.x,s.z-g.stop.z),speed=s.airData.groundSpeed,desired=Math.atan2(target.x-s.x,-(target.z-s.z)),error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw)),exitAhead=g.routeIndex===1&&Math.abs(s.z-g.points[1].z)>120,speedTarget=(exitAhead?14:6)/1.94384,demand=(.25+speed*.006+clamp((speedTarget-speed)*.65,-1,1))*s.weight*1000/Math.max(s.propulsion.availableThrustN,1);await throttle(demand);await brake(speed>speedTarget+.8);await stick(0,clamp(error*1.9-s.yawRate*1.2,-.85,.85));}
     else{await release();await brake(true);}
    }else if(g.stage==='lineup'){
     const d=departureOf(s),target=groundTarget(s),distance=Math.hypot(d.lineup.x-s.x,d.lineup.z-s.z),speed=s.airData.groundSpeed,desired=distance<12?0:Math.atan2(target.x-s.x,-(target.z-s.z)),error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw)),speedTarget=Math.min(6/1.94384,Math.sqrt(Math.max(0,distance-4)*.65)),demand=(.25+speed*.006+clamp((speedTarget-speed)*.65,-1,1))*s.weight*1000/Math.max(s.propulsion.availableThrustN,1);
     await throttle(demand);await brake(distance<8||speed>speedTarget+.8);await stick(0,clamp(error*1.9-s.yawRate*1.2,-.85,.85));
    }else{await release();await brake(true);}
   }else if(['departure','climb','cruise-ready'].includes(phase)){
    await brake(false);if(!s.airborne){if(s.throttle<.9)await b.advanceThrust();await stick(kt>=125&&s.pitch<.2?1:0,clamp(-s.x*.035-s.velocity.x*.12-Math.atan2(Math.sin(s.yaw),Math.cos(s.yaw))*.8,-.5,.5));}
    else{
     if(s.verticalSpeed>.5&&s.gear)await tap('KeyG','g');if(ra>500&&s.throttle>.845)await tap('KeyL','l');if(mode==='continuous'&&ra>500&&s.flaps>0&&Math.abs(s.flapPosition-s.flaps)<.05){await b.key('ShiftLeft','Shift');await tap('KeyF','f');await b.key('ShiftLeft','Shift','keyUp');}
     if(mode==='route-deviation'&&s.airline.navigation.index===1){if(s.autoPilot){await release();await tap('KeyA','a');}await stick(clamp((s.guidance.pitch-s.pitch)*8-s.pitchRate*3,-.5,.5),clamp(-s.roll*5-s.rollRate*2,-.5,.5));}
     else if(ra>200&&!s.autoPilot){await release();await tap('KeyA','a');}else if(!s.autoPilot)await stick(clamp((s.guidance.pitch-s.pitch)*8-s.pitchRate*3,-.5,.5),clamp((s.guidance.roll-s.roll)*3-s.rollRate*2,-.4,.4));
     if(ra>1100&&s.timeScale===1)await tap('KeyX','x');
     if(mode==='continuous'&&!heldFast&&s.autoPilot&&ra>200){
      await release();const r=await b.evaluate('(()=>{const r=document.querySelector(".fast-forward-button").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');
      await b.send('Input.dispatchMouseEvent',{type:'mousePressed',...r,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.x,y:r.y-70,button:'left',buttons:1});heldFast=true;samples.heldFast=await snap();assert.equal(samples.heldFast.timeScale,4);
     }
     if(!['route-deviation','continuous'].includes(mode)&&canSkipCruise(s)&&!cruiseClicked){await release();await scroll('.skip-cruise');await b.click('.skip-cruise');cruiseClicked=true;box=null;}
    }
   }else if(phase==='arrival-preview'){
    await release();await brake(false);assert.equal(s.airportId,destination);assert(!s.gear&&s.flapPosition===0&&!s.autoPilot&&!s.apprArmed);if(!arrivalSeen&&s.time-s.airline.previewStarted>1){arrivalSeen=true;await b.screenshot(`${evidence}/airline-destination-intro.png`);samples.arrivalAudio=await b.evaluate('window.__flightSim.audioStats()');assert(samples.arrivalAudio.radioEffect&&!samples.arrivalAudio.blocked);}
   }else if(['enroute','enroute-descent','arrival'].includes(phase)){
    await release();await brake(false);if(!s.autoPilot)await tap('KeyA','a');if(ra>1100&&s.timeScale===1)await tap('KeyX','x');
   }else if(phase==='approach'){
    if(!s.apprArmed)await tap('KeyI','i');if(!s.spoilersArmed)await tap('KeyB','b');if(s.autoBrake!=='MED'){await tap('KeyM','m');}
    if(ra>400&&!s.autoPilot){await release();await tap('KeyA','a');}if(ra>1100&&s.timeScale===1)await tap('KeyX','x');
    if(s.flaps===0&&s.z<19500&&kt<228)await tap('KeyF','f');if(s.flaps===1&&s.z<14800&&kt<198)await tap('KeyF','f');if(!s.gear&&s.z<11000)await tap('KeyG','g');if(s.flaps<3&&s.z<9250&&kt<184)await tap('KeyF','f');if(s.flaps<s.landingConfig&&s.z<7400&&kt<176)await tap('KeyF','f');if(s.gearPosition>.98&&Math.abs(s.flapPosition-s.landingConfig)<.05&&!s.landingChecklistConfirmed)await tap('KeyC','c');
    if(s.landed){await brake(true);await stick(0,clamp(-s.x*.03-s.velocity.x*.12-Math.atan2(Math.sin(s.yaw),Math.cos(s.yaw))*.5,-.4,.4));}
    else if(!s.autoPilot&&ra<=400){const pitch=ra<30?Math.max(.10,s.guidance.pitch):s.guidance.pitch;await stick(clamp((pitch-s.pitch)*8-s.pitchRate*3,-.6,.6),clamp((s.guidance.roll-s.roll)*2-s.rollRate*1.5,-.2,.2));}
    if(ra<20&&s.throttle!==0)await tap('KeyZ','z');
    if(!finalShot&&s.z<3200){finalShot=true;await b.screenshot(`${evidence}/airline-${destination}-final.png`);}
   }
   if(mode==='route-deviation'&&s.routeProtection?.warning&&!samples.routeWarning){samples.routeWarning=s;await noChinese();await b.screenshot(`${evidence}/route-protection-warning.png`);}
   if(mode==='route-deviation'&&s.routeProtection?.remaining!==null&&s.routeProtection?.remaining!==undefined&&!samples.routeCountdown){samples.routeCountdown=s;await noChinese();await b.screenshot(`${evidence}/route-protection-countdown.png`);}
   if(Math.floor(s.time/30)!==lastLog){lastLog=Math.floor(s.time/30);console.log('progress',Math.round(s.time),Math.round(ra),'ft',Math.round(kt),'kt',Math.round(s.z),'m');}
   if(mode==='continuous'&&s.airline.arrivalReached&&!samples.continuousHandoff){
    samples.continuousHandoff=s;assert.equal(s.airline.arrivalMode,'continuous');assert(!s.airline.cruiseSkipped);assert.equal(await b.evaluate('window.__flightSim.cruiseTransition()'),null);
    if(heldFast){await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:0,y:0,button:'left',buttons:0,clickCount:1});heldFast=false;}
   }
   await sleep(80);
  }
  samples.finished=await snap();await flightRaster(false);if(nightTransfer){assert(samples.nightHandoff,JSON.stringify(samples.finished.result));}else if(mode==='continuous'){assert(samples.finished.result?.levelCleared,JSON.stringify(samples.finished.result));assert.equal(samples.finished.airportId,destination);assert(samples.continuousHandoff);assert.equal(samples.finished.airline.arrivalMode,'continuous');assert(!samples.finished.airline.cruiseSkipped);assert(samples.finished.gates.every(g=>g.passed&&!g.preset));assert(!samples.finished.terrain.events.some(e=>e.level>0));await noChinese();await b.screenshot(`${evidence}/native-result.png`);}else if(mode==='route-deviation'){assert.equal(samples.finished.result?.success,false);assert.equal(samples.finished.result?.title,'持续偏离航路');assert(!samples.finished.result?.levelCleared);assert(samples.routeWarning&&samples.routeCountdown);const frozen={x:samples.finished.x,y:samples.finished.y,z:samples.finished.z,time:samples.finished.time};await sleep(500);const after=await snap();assert.deepEqual({x:after.x,y:after.y,z:after.z,time:after.time},frozen);await noChinese();await b.screenshot(`${evidence}/route-protection-result.png`);}else{assert(samples.finished.result?.levelCleared,JSON.stringify({result:samples.finished.result,airline:samples.finished.airline}));if(mode!=='landing')assert(cruiseClicked&&arrivalSeen&&radioSeen);else assert(radioSeen);assert.equal(samples.finished.airportId,destination);assert(samples.finished.landed&&samples.finished.gates.every(g=>g.passed&&!g.preset));assert(!samples.finished.terrain.events.some(e=>e.level>0));assert(samples.destinationAudio.radioEffect&&samples.destinationAudio.contextState==='running');await noChinese();await b.screenshot(`${evidence}/airline-result.png`);}
 }
 samples.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(samples.errors,[]);console.log('Airline',mode,'passed');
}catch(e){await flightRaster(false).catch(()=>{});samples.failure={message:e.message,state:await snap().catch(()=>null),events:b.events};await b.screenshot(`${evidence}/airline-${mode}-failure.png`).catch(()=>{});throw e;}
finally{await release().catch(()=>{});await brake(false).catch(()=>{});await writeEvidence(`${evidence}/airline-${mode}-browser.json`,JSON.stringify(samples,null,2));await b.close();}
