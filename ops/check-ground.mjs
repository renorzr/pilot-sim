import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import {chooseAirportPractice,chooseMapAirport} from './airport-selection.mjs';
import assert from 'node:assert/strict';

import {connect}from './cdp.mjs';
import {groundTarget,groundRoute,DEPARTURE,departureOf}from '../game/src/missions/ground.js';
const evidence = await evidenceDirectory('check-ground', 'check-ground');
const checkKansai=process.argv.includes("--kansai");
const b=await connect(process.argv[2]||'http://127.0.0.1:18083/',800,500,null,checkKansai ? .5 : 1),samples={},sleep=ms=>new Promise(r=>setTimeout(r,ms)),clamp=(n,a,z)=>Math.max(a,Math.min(z,n));
const snap=()=>b.evaluate('window.__flightSim.snapshot()'),tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
let drag=false,box,lastThrottle=-1,braking=false;
async function release(){if(drag){await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:box.x+box.w/2,y:box.y+box.h/2,button:'left',buttons:0,clickCount:1});drag=false;}}
async function stick(pitch,roll){box??=await b.evaluate('(()=>{const r=document.querySelector(".stick-pad").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()');await b.send('Input.dispatchMouseEvent',{type:drag?'mouseMoved':'mousePressed',x:box.x+(roll+1)*box.w/2,y:box.y+(pitch+1)*box.h/2,button:'left',buttons:1,clickCount:1});drag=true;}
async function throttle(value){const pct=Math.round(clamp(value,0,.18)*100);if(pct===lastThrottle)return;await release();const r=await b.evaluate('(()=>{const r=document.querySelector("#throttle").getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,thumb:document.querySelector(".stage").getBoundingClientRect().width*.0175}})()');const x=r.x+r.w/2,y=r.y+r.thumb/2+(r.h-r.thumb)*(1-pct/18);await b.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',buttons:0,clickCount:1});lastThrottle=pct;}
async function brake(on){if(on===braking)return;await b.key('Space',' ',on?'keyDown':'keyUp');braking=on;}
async function english(){if(await b.evaluate('document.documentElement.lang!=="en"'))await b.click('.language-switch');assert.deepEqual(await b.evaluate('document.body.innerText.split("\\n").filter(s=>/\\p{Script=Han}/u.test(s))'),[]);assert.deepEqual(await b.evaluate('window.__flightSim.missingTranslations()'),[]);}
async function kansai(){
 const click=async selector=>{
  await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
  await b.click(selector);
 };
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);
 await click('[data-stage-id="airline"]');
 if(!await b.evaluate('!!document.querySelector("[data-city-id=osaka] circle:last-of-type")'))await click('.map-zoom');
 await chooseMapAirport(b,'kansai');
 await click('[data-practice-runway]');
 await tap('End','End');await tap('Enter','Enter');
 assert.equal(await b.evaluate('document.querySelector("[data-practice-runway]").value'),'24R');
 await click('[data-level-id="kansai-takeoff"]');
 await b.waitFor('document.querySelector(".flight-card .primary-button")?.disabled===false',120000);
 await click('.flight-card .primary-button');
 await b.waitFor('window.__flightSim.snapshot().ground?.stage==="taxi"',120000);
 const start=samples.handoff=await snap(),d=departureOf(start);
 assert.equal(start.airportId,'kansai@24R');assert.equal(start.ground.stand,'33');
 assert.equal(groundTarget(start).name,'R');
 const forward=s=>(s.x-start.x)*Math.sin(start.yaw)-(s.z-start.z)*Math.cos(start.yaw);
 const bounds=await b.evaluate(`[".stick-pad","#throttle",".fast-forward-button"].map(k=>document.querySelector(k).getBoundingClientRect().toJSON())`);
 const [pad,lever,fast]=bounds;
 console.log('handoff',start.x,start.z,start.yaw);
 await throttle(.18);
 await b.waitFor('window.__flightSim.snapshot().ground.distance>10',45000);
 assert(forward(samples.firstRoll=await snap())>9);
 await tap('KeyK','k');
 const retry=samples.retry=await snap();
 assert.equal(retry.ground.stage,'taxi');assert(Math.abs(forward(retry))<.1);
 assert(Math.cos(start.yaw-retry.yaw)>.999);
 // Sample rendered frames. Queue trusted inputs together so slow software
 // rendering cannot interleave several physics batches per control change.
 let inputError,lastLog=-1,pressed=false,fastHeld=false;
 function send(method,params){b.send('Input.'+method,params).catch(e=>{inputError=e;});}
 function drive(s,roll,pct,stop,boost){
  function mouse(type,x,y){
   send('dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
  }
  if(pressed)mouse('mouseReleased',pad.x+pad.width/2,pad.y+pad.height/2);
  if(fastHeld!==boost){
   const button={x:fast.x+fast.width/2,y:fast.y+fast.height/2};
   send('dispatchTouchEvent',{type:boost?'touchStart':'touchEnd',touchPoints:boost?[button]:[]});
   if(boost)send('dispatchTouchEvent',{type:'touchMove',touchPoints:[{...button,y:button.y-35}]});
   fastHeld=boost;
  }
  if(Math.round(s.throttle*100)!==pct){
   // A click on the thumb itself does not change a native range input.
   const x=lever.x+lever.width/2,y=lever.y+7+(lever.height-14)*(1-pct/18);
   for(const pos of [pct>9?lever.bottom-1:lever.top+1,y]){
    mouse('mousePressed',x,pos);mouse('mouseReleased',x,pos);
   }
  }
  mouse('mousePressed',pad.x+pad.width*(1+clamp(roll,-.97,.97))/2,pad.y+pad.height/2);
  pressed=true;
  if(braking!==stop){braking=stop;send('dispatchKeyEvent',{type:stop?'keyDown':'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});}
 }
 await b.send('Runtime.addBinding',{name:'observeTaxi'});
 await b.evaluate(`requestAnimationFrame(function observe(){
  window.observeTaxi(JSON.stringify(window.__flightSim.snapshot()));requestAnimationFrame(observe);
 })`);
 const deadline=Date.now()+1200000;
 while(Date.now()<deadline){
  if(inputError)throw inputError;
  const index=b.events.findIndex(e=>e.method==='Runtime.bindingCalled'&&e.params.name==='observeTaxi');
  if(index<0){await sleep(15);continue;}
  const s=JSON.parse(b.events.splice(index,1)[0].params.payload),g=s.ground;
  assert(!s.result,s.result?.title);assert(s.playing&&!g.skipped);
  if(!samples.restoredRoll&&g.distance>10){assert(forward(s)>9);samples.restoredRoll=s;}
  if(g.lineupComplete){samples.final=s;break;}
  if(g.stage==='holding'){samples.hold??=s;drive(s,0,0,true,false);continue;}
  const entry=g.stage==='lineup',end=entry?d.lineup:d.hold,t=groundTarget(s);
  if(entry){assert(g.entryCleared&&g.heldShort);samples.entry??=s;}
  const distance=Math.hypot(end.x-s.x,end.z-s.z),speed=s.airData.groundSpeed;
  const route=groundRoute(s);
  // Follow the pavement ahead of the closest point, even when the last
  // visible waypoint has already passed between two rendered frames.
  let nearest=Infinity,aim,indexAhead;
  for(let i=1;i<route.length;i++){
   const a=route[i-1],p=route[i],dx=p.x-a.x,dz=p.z-a.z;
   const u=clamp(((s.x-a.x)*dx+(s.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
   const x=a.x+dx*u,z=a.z+dz*u,offset=Math.hypot(s.x-x,s.z-z);
   if(offset<nearest){nearest=offset;aim={x,z};indexAhead=i;}
  }
  let left=entry?29:36;
  for(let i=indexAhead;i<route.length;i++){
   const p=route[i],length=Math.hypot(p.x-aim.x,p.z-aim.z);
   if(length>left){aim={x:aim.x+(p.x-aim.x)*left/length,z:aim.z+(p.z-aim.z)*left/length};break;}
   left-=length;aim=p;
  }
  const dx=aim.x-s.x,dz=aim.z-s.z,lateral=dx*Math.cos(s.yaw)+dz*Math.sin(s.yaw);
  const roll=Math.atan(24*lateral/Math.max(400,dx*dx+dz*dz))/.65;
  const boost=!entry&&t.distance>175&&Math.abs(roll)<.018&&speed>4&&speed<6&&nearest<3;
  const target=Math.min(entry?2.6:5,Math.sqrt(Math.max(0,distance-6)*.32));
  const pct=distance<13?0:speed<.3?18:Math.round(clamp(7.4+(target-speed)*3.5,0,18));
  drive(s,boost?0:roll,pct,distance<11||speed>target+2,boost);
  if(Math.floor(s.time/8)!==lastLog){
   lastLog=Math.floor(s.time/8);console.log(g.stage,s.time.toFixed(1),t.index,t.name,s.x.toFixed(1),s.z.toFixed(1),speed.toFixed(1),s.throttle,s.timeScale,t.crossTrack.toFixed(1),roll.toFixed(2),s.stickRoll.toFixed(2));
  }
 }
 assert(samples.restoredRoll&&samples.hold&&samples.entry&&samples.final);
 assert(samples.final.ground.manualEntryDistance>120&&Math.abs(samples.final.x)<6&&Math.cos(samples.final.yaw)>Math.cos(5*Math.PI/180));
 console.log('Kansai 24R lineup',samples.final.x,samples.final.z,samples.final.yaw,samples.final.ground.manualEntryDistance);
}
try{
 if(checkKansai)await kansai();else{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);await chooseAirportPractice(b,'daxing-takeoff');await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',60000);await b.evaluate('document.querySelector(".flight-card .primary-button").scrollIntoView({block:"nearest"})');await b.click('.flight-card .primary-button');
 await b.waitFor('window.__flightSim.snapshot().time>2');await tap('KeyP','p');samples.intro=await snap();await b.screenshot(`${evidence}/ground-intro.png`);await english();await b.screenshot(`${evidence}/ground-intro-en.png`);await b.click('.skip-intro');await tap('KeyP','p');
 await b.waitFor('window.__flightSim.snapshot().ground.stage==="taxi"',60000);await tap('KeyP','p');await english();await b.screenshot(`${evidence}/ground-taxi-en.png`);samples.taxi=await snap();assert(!samples.taxi.ground.entryCleared);await tap('KeyT','t');assert.equal((await snap()).throttle,0);
 await b.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:false});await b.screenshot(`${evidence}/ground-mobile.png`);await b.send('Emulation.setDeviceMetricsOverride',{width:480,height:300,deviceScaleFactor:1,mobile:false});box=null;
 await tap('KeyP','p');await tap('KeyF','f');await b.click('.skip-taxi');await b.waitFor('window.__flightSim.snapshot().ground.stage==="holding"',30000);samples.hold=await snap();assert(samples.hold.x<-100&&!samples.hold.ground.entryCleared&&!samples.hold.ground.takeoffCleared);await english();await b.screenshot(`${evidence}/ground-hold-en.png`);
 let lastStage='',lastLog=-1,seenRadio=false;const deadline=Date.now()+300000;
 while(Date.now()<deadline){const s=await snap();if(s.result)break;assert(s.playing);const g=s.ground;
  if(lastStage!==g.stage){lastStage=g.stage;console.log(g.stage,s.time.toFixed(1),s.x.toFixed(1),s.z.toFixed(1));samples[g.stage]=s;await english();}
  if(s.radio.active?.clip.startsWith('ground-')){samples.audio=await b.evaluate('window.__flightSim.audioStats()');seenRadio=true;}
  if(g.stage==='lineup'){
   for(const [x,id]of[[-35,'runway-edge'],[-10,'runway-center']])if(s.x>x&&!samples[id]){samples[id]=s;await b.screenshot(`${evidence}/ground-${id}.png`);}
   const target=groundTarget(s),distance=Math.hypot(DEPARTURE.lineup.x-s.x,DEPARTURE.lineup.z-s.z),speed=s.airData.groundSpeed;
   const desired=distance<12?0:Math.atan2(target.x-s.x,-(target.z-s.z)),error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw));
   const speedTarget=Math.min(6/1.94384,Math.sqrt(Math.max(0,distance-4)*.65)),demand=(.25+speed*.006+clamp((speedTarget-speed)*.65,-1,1))*s.weight*1000/Math.max(s.propulsion.availableThrustN,1);
   await throttle(demand);await brake(distance<8||speed>speedTarget+.8);await stick(0,clamp(error*1.9-s.yawRate*1.2,-.85,.85));
  }else if(!g.takeoffCleared){await release();await brake(true);}
  else{
   await brake(false);if(s.throttle<.9)await b.advanceThrust();
   if(s.airborne&&s.verticalSpeed>.5&&s.gear)await tap('KeyG','g');
   if(s.airborne)await stick(clamp((.22-s.pitch)*8-s.pitchRate*3,-.5,.5),clamp(-s.roll*5,-.4,.4));
   else await stick(s.speed*1.94384>=125&&s.pitch<.2?1:0,clamp(-s.x*.035-s.velocity.x*.12-s.yaw*.8,-.5,.5));
  }
  if(Math.floor(s.time/20)!==lastLog){lastLog=Math.floor(s.time/20);console.log('progress',Math.round(s.time),s.x.toFixed(1),s.z.toFixed(1),(s.airData.groundSpeed*1.94384).toFixed(1),'kt',Math.round(s.throttle*100)+'%');}
  await sleep(100);
 }
 samples.final=await snap();assert(samples.final.result?.levelCleared,JSON.stringify({result:samples.final.result,ground:samples.final.ground,x:samples.final.x,z:samples.final.z}));assert(samples.final.ground.manualEntryDistance>200);assert(seenRadio);await b.screenshot(`${evidence}/ground-takeoff-result.png`);await english();
 }
 samples.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(samples.errors,[]);console.log('Ground departure browser passed');
}catch(e){samples.failure={message:e.message,state:await snap().catch(()=>null)};await b.screenshot(`${evidence}/ground-failure.png`).catch(()=>{});throw e;}
finally{await release().catch(()=>{});await brake(false).catch(()=>{});await writeEvidence(`${evidence}/ground-browser.json`,JSON.stringify(samples,null,2));await b.close();}
