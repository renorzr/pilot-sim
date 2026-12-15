#!/usr/bin/env node
import {evidenceDirectory, previousEvidenceDirectory} from './qa/run.mjs';
const resumeRun = process.env.PILOT_QA_RESUME_RUN;
const output = await evidenceDirectory('check-hongkong-flight-ui', 'hongkong', {resume: resumeRun});
// Read-only frame observations drive trusted CDP keyboard/pointer input.
// Input acknowledgements can wait behind software GPU frames. Queue events in
// wire order instead of holding a stale control while waiting for each ACK.
import assert from 'node:assert/strict';import {writeFile,readFile} from 'node:fs/promises';
import {connect} from './cdp.mjs';import {chooseAirportPractice,chooseMapAirport} from './airport-selection.mjs';
import {pilotInput} from '../game/tests/pilot.mjs';import {groundPilot} from '../game/tests/ground-pilot.mjs';import {groundRoute} from '../game/src/missions/ground.js';
const taxiBend=process.argv[4]==='--taxi-bend';
const taxiSample=taxiBend||process.argv[4]==='--taxi-sample';
const resumeTarget=taxiSample?null:process.argv[4]||null;
// Explicit bounded visual checks. The default still requires a cleared flight.
const segment=taxiSample?'taxi':process.env.PILOT_HK_SEGMENT;
if(segment)assert(['taxi','departure','approach'].includes(segment));
const previousOutput = resumeTarget ? await previousEvidenceDirectory(resumeRun, 'hongkong') : null;
const levelId=process.argv[3]||'hongkong-landing';
assert(['hongkong-landing','hongkong-takeoff'].includes(levelId),'Choose hongkong-landing or hongkong-takeoff');
const url=process.argv[2]||'http://127.0.0.1:18941/',b=await connect(url,844,520,resumeTarget),report={url,levelId,driverVersion:'lineup-capture-v11',controlPath:'Trusted CDP keyboard and pointer input; read-only frame snapshots; AP1 through the actual keyboard for approach, manual below 200 ft; real rendering at 844 x 520, DPR 0.5; performance acceptance separately uses 1280 x 800, DPR 1',samples:[]},held=new Set(),pending=new Set();
const pause=ms=>new Promise(r=>setTimeout(r,ms));let inputError=null,pointerDown=false,fastDown=false,lastLog=0,previousStage='',pad,fast,leverBounds,lastLever=-1,lastLeverMax=-1;
function send(method,params){const issued=performance.now(),p=b.send(method,params);pending.add(p);p.then(()=>{if(method.startsWith('Input.')){const seconds=(performance.now()-issued)/1000,m=report.inputLatency??={count:0,totalSeconds:0,maxSeconds:0,over250ms:0};m.count++;m.totalSeconds+=seconds;m.maxSeconds=Math.max(m.maxSeconds,seconds);if(seconds>.25)m.over250ms++;}},()=>{});p.catch(e=>{inputError=e;}).finally(()=>pending.delete(p));}
function key(code,down){if(down===held.has(code))return;if(down)held.add(code);else held.delete(code);send('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code,key:code==='Space'?' ':code.slice(-1).toLowerCase()});}
const actionPending=new Set();function tapQueued(code){if(actionPending.has(code))return;actionPending.add(code);key(code,true);key(code,false);Promise.allSettled([...pending]).then(()=>actionPending.delete(code));}
async function tap(code,keyName){await b.key(code,keyName);await b.key(code,keyName,'keyUp');}
function straightAhead(s){if(s.ground?.stage!=='taxi')return false;const ps=groundRoute(s),index=s.ground.routeIndex;let distance=0,heading=null;for(let i=Math.max(1,index);i<ps.length&&distance<200;i++){const a=ps[i-1],z=ps[i],length=Math.hypot(z.x-a.x,z.z-a.z);if(length<2)continue;const h=Math.atan2(z.x-a.x,-(z.z-a.z));if(heading===null)heading=h;if(Math.abs(Math.atan2(Math.sin(h-heading),Math.cos(h-heading)))>.05)return false;distance+=length;}return distance>=200&&Math.abs(Math.atan2(Math.sin(heading-s.yaw),Math.cos(heading-s.yaw)))<.025;}
async function click(selector){await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await b.click(selector);}
// Native range input: focus its idle end, then use unhandled Home/End/
// PageUp keys. Flight arrow keys are owned by the global stick handler.
// The B7 arc has sub-metre source segments. Aim along the polyline
// across several segments so a slow rendered frame can't hide the turn.
function bendControls(s,input,copy){
 const route=groundRoute(s);
 let nearest=Infinity,start,index;
 for(let i=1;i<route.length;i++){
  const a=route[i-1],b=route[i],dx=b.x-a.x,dz=b.z-a.z;
  const t=Math.min(1,Math.max(0,((s.x-a.x)*dx+(s.z-a.z)*dz)/(dx*dx+dz*dz||1)));
  const p={x:a.x+t*dx,z:a.z+t*dz},distance=Math.hypot(p.x-s.x,p.z-s.z);
  if(distance<nearest){nearest=distance;start=p;index=i;}
 }
 report.maxDeviationM=Math.max(report.maxDeviationM||0,nearest);
 assert(nearest<12,'B7 lateral deviation '+nearest);
 let remaining=29;
 for(let i=index;i<route.length;i++){
  const next=route[i],dx=next.x-start.x,dz=next.z-start.z,len=Math.hypot(dx,dz);
  if(len>=remaining){
   const x=start.x+dx*remaining/len-s.x,z=start.z+dz*remaining/len-s.z;
   const lateral=x*Math.cos(s.yaw)+z*Math.sin(s.yaw);
   // Pure pursuit with the simulator's 12 m wheelbase and 0.65 rad tiller.
   input.stick={pitch:0,roll:Math.atan(24*lateral/(x*x+z*z))/.65};
   break;
  }
  remaining-=len;start=next;
 }
 const speed=s.airData.groundSpeed;
 copy.throttle=speed<2?.18:speed>5?.06:.08;
 input.brake=speed>7;
}

async function lever(value,max,observed){
 const pageStep=Math.max(1,Math.round(max/10)),percent=value<.025?0:max===18?Math.min(18,Math.round(value*100/pageStep)*pageStep):20;
 if(percent===lastLever&&max===lastLeverMax&&Math.abs(observed-percent/100)<.012)return;
 if(pointerDown){send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});pointerDown=fastDown=false;await Promise.allSettled([...pending]);}
 const controls=await b.evaluate('Object.fromEntries([...["#throttle",".external-control-deck .stick-pad",".fast-forward-button"]].map(k=>[k,document.querySelector(k)?.getBoundingClientRect().toJSON()??null]))');
 if(!controls['#throttle']||!controls['.external-control-deck .stick-pad']||!controls['.fast-forward-button']){const current=await b.evaluate('window.__flightSim.snapshot()');throw Error('Flight controls unavailable: '+JSON.stringify({result:current.result,ground:current.ground}));}
 leverBounds=controls['#throttle'];pad=controls['.external-control-deck .stick-pad'];fast=controls['.fast-forward-button'];
 lastLever=percent;lastLeverMax=max;
 const x=leverBounds.x+leverBounds.width/2,y=leverBounds.y+leverBounds.height-1;
 send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
 send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
 const codes=percent===0?['Home']:percent>=max?['End']:['Home',...Array(Math.round(percent/pageStep)).fill('PageUp')];
 for(const code of codes)for(const type of ['keyDown','keyUp'])send('Input.dispatchKeyEvent',{type,code,key:code,windowsVirtualKeyCode:{Home:36,End:35,PageUp:33}[code]});
 await Promise.allSettled([...pending]);
}
function touch(s,pitch,roll,wantFast){
 pitch=Math.max(-.98,Math.min(.98,pitch));roll=Math.max(-.98,Math.min(.98,roll));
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
 if(resumeTarget){const previous=JSON.parse(await readFile(`${previousOutput}/${levelId}-browser-flight.json`,'utf8'));report.samples=previous.samples;report.runtimeModules=previous.runtimeModules;report.stageRetries=previous.stageRetries||[];report.inputLatency=previous.inputLatency;report.resumedFrom=resumeTarget;report.driverVersion='lineup-capture-v11';const state=await b.evaluate('window.__flightSim.snapshot()');assert.equal(state.levelId,levelId);assert(!state.result);if(state.playing)await tap('KeyP','p');}
 else{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);if(await b.evaluate('document.documentElement.lang!=="en"'))await click('.language-switch');
  await click('[data-stage-id="airline"]');
  if(!await b.evaluate('!!document.querySelector("[data-city-id=hong-kong] circle:last-of-type")'))await click('.map-zoom');
  await chooseMapAirport(b,'hongkong');await click('[data-practice-runway]');
  await tap('Home','Home');await tap('ArrowDown','ArrowDown');await tap('ArrowDown','ArrowDown');await tap('Enter','Enter');
  assert.equal(await b.evaluate('document.querySelector("[data-practice-runway]").value'),'07R');report.selectedRunway='07R';
  await click(`[data-level-id="${levelId}"]`);
 report.runtimeModules=await b.evaluate('[...document.scripts].filter(s=>s.type==="module").map(s=>s.src)');
 await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',60000);await click('[data-view-mode="exterior"]');await click('.flight-card .primary-button');await b.waitFor('!!document.querySelector(".skip-intro")||window.__flightSim.snapshot().time>.1',15000);
 await tap('KeyP','p');if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');if(await b.evaluate('window.__flightSim.snapshot().playing'))await tap('KeyP','p');
 }
 if(resumeTarget)await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}).catch(error=>{if(!error.message.includes('Must send a TouchStart'))throw error;});
 pad=await b.evaluate('document.querySelector(".external-control-deck .stick-pad").getBoundingClientRect().toJSON()');fast=await b.evaluate('document.querySelector(".fast-forward-button").getBoundingClientRect().toJSON()');
 leverBounds=await b.evaluate('document.querySelector("#throttle").getBoundingClientRect().toJSON()');
 await b.evaluate('window.hongkongQAObserving=false');await b.evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))');
 for(const code of ['KeyW','KeyS','Space'])send('Input.dispatchKeyEvent',{type:'keyUp',code,key:code==='Space'?' ':code.slice(-1).toLowerCase()});
 await b.send('Runtime.addBinding',{name:'hongkongQAObserve'});
 await b.evaluate(`(()=>{let last=-100;window.hongkongQAObserving=true;function observe(now){if(!window.hongkongQAObserving)return;if(now-last>=40){last=now;window.hongkongQAObserve(JSON.stringify(window.__flightSim.snapshot()));}requestAnimationFrame(observe);}requestAnimationFrame(observe);})()`);
 key('KeyP',true);key('KeyP',false);const started=Date.now()-(report.samples.at(-1)?.wallSeconds||0)*1000;
 const attemptStarted=Date.now();
 while(Date.now()-attemptStarted<30*60*1000){
  if(inputError)throw inputError;
  // Drain observations; keep normal diagnostics/network events for the report.
  const observations=[];for(let i=b.events.length-1;i>=0;i--)if(b.events[i].method==='Runtime.bindingCalled'&&b.events[i].params.name==='hongkongQAObserve')observations.unshift(b.events.splice(i,1)[0]);
  if(!observations.length){await pause(15);continue;}
  const s=JSON.parse(observations.at(-1).params.payload);if(s.result){report.final=s;break;}if(!s.playing)continue;
  if(segment){
   if(segment==='departure'&&s.ground?.stage==='taxi'&&!report.taxiCut){
    if(pointerDown){await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});pointerDown=fastDown=false;}
    await click('.skip-taxi');report.taxiCut=true;continue;
   }
   if(segment==='taxi'&&s.ground?.stage==='taxi')report.taxiStart??={x:s.x,z:s.z,yaw:s.yaw};
   const moved=report.taxiStart&&Math.hypot(s.x-report.taxiStart.x,s.z-report.taxiStart.z);
   // 07R from N24 reaches the first B7 bend about 350 m after handoff.
   const turn=report.taxiStart&&Math.acos(Math.cos(s.yaw-report.taxiStart.yaw));
   const taxiDone=taxiBend?moved>410&&turn>.6&&turn<1.05:moved>25;
   if(segment==='taxi'&&taxiDone||segment==='approach'&&s.airborne&&s.time>2||segment==='departure'&&s.airborne&&s.y>60){
    report.segment={segment,moved,turn};report.final=s;await tap('KeyP','p');break;
   }
  }
  const copy=structuredClone(s),input=groundPilot(copy,{skip:false})??pilotInput(copy,{skip:false}),ground=s.ground&&!s.ground.takeoffCleared&&!s.airborne;
  // Slow software rendering needs a longer sight line on the actual straight
  // source segment. Keep the normal short-curve pilot for junctions and holds.
  if(ground&&s.ground.stage==='taxi'){
   const points=groundRoute(s),i=s.ground.routeIndex,a=points[i-1],z=points[i];
   if(a&&z&&Math.hypot(z.x-a.x,z.z-a.z)>200&&Math.hypot(z.x-s.x,z.z-s.z)>120){
    const heading=Math.atan2(z.x-a.x,-(z.z-a.z)),cross=(s.x-a.x)*Math.cos(heading)+(s.z-a.z)*Math.sin(heading),desired=heading-Math.max(-.12,Math.min(.12,cross/40)),error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw));
    const headingError=Math.atan2(Math.sin(heading-s.yaw),Math.cos(heading-s.yaw));
    if(Math.abs(headingError)<.25&&Math.abs(cross)<15)input.stick={pitch:0,roll:Math.max(-.25,Math.min(.25,error*.7-s.yawRate*.8))};
   }
  }
  // Tight source-graph junctions need the available tiller range. Keep
  // touch just inside the pad edge and retain the low-speed brake limiter.
  if(ground&&['taxi','lineup','runway-exit','taxi-in'].includes(s.ground.stage)&&Math.abs(input.stick?.roll||0)>.6)input.stick={pitch:0,roll:Math.sign(input.stick.roll)*.98};
  let alignment=false;
  if(!s.airborne&&!s.landed&&s.ground?.takeoffCleared&&!report.preciseDepartureAligned){
   alignment=true;const yaw=Math.atan2(Math.sin(s.yaw),Math.cos(s.yaw)),speed=s.airData.groundSpeed,aim=Math.abs(s.x)>3?Math.max(-.04,Math.min(.04,-s.x*.01)):0;
   const aligned=Math.abs(s.x)<3&&Math.abs(yaw)<.008&&Math.abs(s.yawRate)<.003;
   input.stick={pitch:0,roll:Math.max(-1,Math.min(1,(aim-yaw)*12-s.yawRate*4))};
   input.brake=aligned||speed>1.8;
   copy.throttle=aligned?0:Math.max(0,Math.min(.14,(.25+speed*.006+Math.max(-.15,Math.min(.15,(.85-speed)*.45)))*s.weight*1000/Math.max(s.propulsion.availableThrustN,1)));
   if(aligned&&speed<.5){report.preciseDepartureAligned=true;report.preciseDeparturePose={time:s.time,x:s.x,z:s.z,yaw:s.yaw,speed};}
  }

  if(copy.gear!==s.gear)tapQueued('KeyG');if(copy.flaps>s.flaps)tapQueued('KeyF');if(copy.spoilersArmed!==s.spoilersArmed)tapQueued('KeyB');if(copy.autoBrake!==s.autoBrake)tapQueued('KeyM');if(copy.landingChecklistConfirmed&&!s.landingChecklistConfirmed)tapQueued('KeyC');if(copy.apprArmed&&!s.apprArmed)tapQueued('KeyI');
  if(!ground&&!alignment&&copy.throttle>.98&&s.throttle<.98)tapQueued('KeyT');else if(!ground&&!alignment&&copy.throttle<.005&&s.throttle>.01)tapQueued('KeyZ');
  if(ground&&['taxi','lineup'].includes(s.ground.stage)&&Math.abs(input.stick?.roll||input.steer||0)>.45){input.brake=s.airData.groundSpeed>2;copy.throttle=.18;}
  // Steering needs wheel travel. Do not hold the brakes at the final
  // lineup point while a small heading error still needs correcting.
  if(ground&&s.ground.stage==='lineup'){
   const end=groundRoute(s).at(-1),yaw=Math.atan2(Math.sin(s.yaw),Math.cos(s.yaw));
   const distance=Math.hypot(end.x-s.x,end.z-s.z),last=s.ground.entryIndex===groundRoute(s).length-1;
   if(last&&distance<60&&Math.abs(s.x)<12&&Math.abs(yaw)<.5){
    const capture=distance<22&&Math.abs(s.x)<5&&Math.abs(yaw)<3*Math.PI/180;
    input.stick={pitch:0,roll:Math.max(-.98,Math.min(.98,-s.x*.06-yaw*2.2-s.yawRate*1.5))};
    input.brake=capture||s.airData.groundSpeed>1.2;copy.throttle=capture?0:.18;
   }else if(distance<24&&Math.abs(yaw)>3*Math.PI/180){input.brake=s.airData.groundSpeed>1.2;copy.throttle=.18;}
  }
  if(taxiBend&&ground&&s.ground.stage==='taxi')bendControls(s,input,copy);
  key('KeyW',false);key('KeyS',false);if(ground||alignment){await lever(copy.throttle,ground?18:100,s.throttle);
  }else{lastLever=-1;lastLeverMax=-1;}key('Space',!!input.brake);
  const height=(s.y-2.8)*3.28084,stage=s.ground?.stage||s.phase;let pitch=input.stick?.pitch??(input.pitch||0),roll=input.stick?.roll??(input.steer||0);if(s.mode==='landing'&&!s.landed){if(height>250&&!s.autoPilot)tapQueued('KeyA');if(height>250||s.autoPilot){pitch=roll=0;}else{const desired=height<30?Math.max(.10,s.guidance.pitch):s.guidance.pitch;pitch=Math.max(-.4,Math.min(.4,(desired-s.pitch)*3-s.pitchRate*2));roll=Math.max(-.35,Math.min(.35,(s.guidance.roll-s.roll)*2-s.rollRate*2));}}
  if(s.mode==='takeoff'&&!ground&&!alignment&&!s.airborne){const yaw=Math.atan2(Math.sin(s.yaw),Math.cos(s.yaw));pitch=s.speed*1.94384>=130?Math.max(-.3,Math.min(.8,(.18-s.pitch)*6-s.pitchRate*3)):0;roll=Math.max(-.14,Math.min(.14,-s.x*.01-s.velocity.x*.05-yaw*1.8-s.yawRate*2));}
  // Preparation/frozen ground states clear actual pointer capture in the app.
  if((stage!==previousStage||ground&&Math.abs(roll)>.3&&Math.abs(s.stickRoll)<.001)&&pointerDown){send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});pointerDown=fastDown=false;}
  touch(s,pitch,roll,ground?false:s.airborne&&height>1100&&Math.abs(s.roll)<.1&&Math.abs(roll)<.08&&Math.abs(pitch)<.1);
  if(stage!==previousStage||Date.now()-lastLog>1000){const sample={wallSeconds:(Date.now()-started)/1000,time:s.time,x:s.x,y:s.y,z:s.z,yaw:s.yaw,pitch:s.pitch,roll:s.roll,speed:s.airData.groundSpeed,stage,flaps:s.flaps,gear:s.gear,throttle:s.throttle,control:{pitch,roll,wantFast:fastDown,actualRoll:s.stickRoll,actualSteering:s.ground?.steering},rate:s.timeScale,gates:s.gates,pendingInputAcks:pending.size};report.samples.push(sample);console.log(JSON.stringify(sample));previousStage=stage;lastLog=Date.now();await writeFile(`${output}/${levelId}-browser-flight.json`,JSON.stringify(report,null,2));}
 }
 await b.evaluate('window.hongkongQAObserving=false');send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});for(const code of [...held])key(code,false);await Promise.allSettled([...pending]);
 if(segment){
  assert(report.segment&&!report.final.impact&&!report.final.result,JSON.stringify(report.samples.at(-1)));
  if(segment==='taxi'){
   report.taxiMetres=report.segment.moved;
   if(taxiBend){
    assert.equal(report.final.ground.stand,'N24');
    assert(report.taxiMetres>410&&report.segment.turn>.6&&report.final.ground.stage==='taxi');
   }
   assert(report.taxiMetres>=25&&!report.final.ground.skipped);
   assert.equal(report.final.airportLayout.layoutId,'vhhh/modern-v3');
  }
  await b.screenshot(`${output}/${segment}-external.png`);
  console.log('External segment passed',report.segment);
 }else{
 assert(report.final?.result?.levelCleared,JSON.stringify({result:report.final?.result,impact:report.final?.impact,last:report.samples.at(-1)}));assert(!report.final.impact);
 if(report.final.mode==='landing'){assert(report.final.landed&&report.final.touchdown);assert(report.final.gates.length===2&&report.final.gates.every(g=>g.passed&&!g.preset));}else{assert(report.final.ground?.heldShort&&report.final.ground.lineupComplete&&report.final.ground.takeoffCleared);assert(!report.final.ground.skipped);}
 }
 report.stats=await b.evaluate('window.__flightSim.stats()');report.audio=await b.evaluate('window.__flightSim.audioStats()');await b.screenshot(`${output}/${levelId}-browser-result.png`);
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(report.errors,[]);console.log(taxiSample?'Browser taxi sample passed:':'Browser physical flight passed:',levelId);
}catch(error){report.failure=error.message;report.current=await b.evaluate('window.__flightSim?.snapshot()').catch(()=>null);await b.screenshot(`${output}/${levelId}-browser-failure.png`).catch(()=>{});throw error;}
finally{await writeFile(`${output}/${levelId}-browser-flight.json`,JSON.stringify(report,null,2));await b.close();}
