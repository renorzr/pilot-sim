import {writeFile} from 'node:fs/promises';
import {batchOutput,projectRoot} from './qa/run.mjs';
import assert from 'node:assert/strict';
import {aircraftContacts} from '../game/src/aircraft/contact-anchors.js';
import {playerPush} from '../game/src/traffic/service.js';
import {offset} from '../game/src/traffic/routes.js';
import {connect} from './cdp.mjs';
import {chooseAirportPractice} from './airport-selection.mjs';
import {AIRPORTS} from '../game/src/airports/registry.js';

// Serial, real-input practice sessions. Restart retains the player's runway,
// aircraft and lighting while restarting the normal radio sequence.
const crew=process.argv.includes('--crew');
const viewsOnly=process.argv.includes('--views-only');
// With the QA batch runner, pass one airport and --escort=normal or
// --escort=skip to record a handoff and a short keyboard-driven taxi.
const escort=process.argv.find(arg=>arg.startsWith('--escort='))?.slice('--escort='.length);
const airports=process.argv.slice(3).filter(arg=>arg!=='--crew'&&arg!=='--views-only'&&!arg.startsWith('--escort='));
if(crew)assert(!escort&&!viewsOnly&&airports.length&&airports.every(id=>AIRPORTS.some(a=>a.id===id)));
if(escort!==undefined)assert(!viewsOnly&&['normal','skip'].includes(escort)&&airports.length===1&&AIRPORTS.some(a=>a.id===airports[0]));
if(viewsOnly)assert(airports.length&&airports.every(id=>AIRPORTS.some(a=>a.id===id)),'Specify the airport for the view check');
for(const {id} of AIRPORTS){
 if(airports.length&&!airports.includes(id))continue;
 const start=Date.now(),log=(...args)=>console.log(id,Math.round((Date.now()-start)/1000),...args);
 const b=await connect(process.argv[2],768,432,null,crew?.625:viewsOnly?.4:.75);
 const snap=()=>b.evaluate('window.__flightSim.snapshot()');
 const stage='window.__flightSim.snapshot().ground?.stage';
 // Slow software frames can take seconds. Bound each phase in simulation
 // time and fail separately when the clock actually stops advancing.
 async function waitStage(expected,selector,limit){
  let previous,changed=Date.now(),lastLog=0;
  for(;;){
   const status=await b.evaluate(`(()=>{
    const s=window.__flightSim.snapshot(),g=s.ground;
    return {stage:g.stage,time:s.time,elapsed:s.time-g.since,playing:s.playing,
     radio:s.radio.history.at(-1)?.role,ready:!!document.querySelector('${selector}')};
   })()`);
   if(status.stage===expected&&status.ready)return;
   if(status.time!==previous){previous=status.time;changed=Date.now();}
   if(Date.now()-lastLog>15000){log('waiting for '+expected,status);lastLog=Date.now();}
   if(Date.now()-changed>45000||status.elapsed>limit||
     (expected==='leaving'&&status.stage==='taxi'))throw Error('Waiting for '+expected+' '+JSON.stringify(status));
   await new Promise(r=>setTimeout(r,200));
  }
 }
 try{
  await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);
  await chooseAirportPractice(b,id+'-takeoff',{keyboard:true,night:!crew,...(escort&&id==='kansai'?{runway:'24R',model:'737-300'}:id==='lax'?{runway:'6R',model:'a380'}:{model:'a320'})});
  let progress,changed=Date.now();
  for(;;){
   const status=await b.evaluate(`document.querySelector(".flight-card .primary-button:enabled")?"ready":
    document.querySelector(".flight-card")?.innerText.slice(0,110)`);
   if(status==='ready')break;
   if(status!==progress){progress=status;changed=Date.now();log('loading',status?.replaceAll('\n',' '));}
   if(Date.now()-changed>120000)throw Error('Airport loading stalled');
   await new Promise(r=>setTimeout(r,2000));
  }
  await b.evaluate('document.querySelector(".flight-card .primary-button").scrollIntoView({block:"nearest"})');
  const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
  async function rotate(hold=false){
   const point=await b.evaluate(`(()=>{
    for(let y=115;y<310;y+=40)for(let x=200;x<560;x+=40)
     if(document.elementFromPoint(x,y)?.matches('.external-camera-input'))return {x,y};
   })()`);
   assert(point,'no exterior input');
   const mouse=(type,dx)=>b.send('Input.dispatchMouseEvent',{type,x:point.x+dx,y:point.y,
    button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
   await mouse('mousePressed',0);
   await mouse('mouseMoved',40);
   if(hold)return async()=>{
    await mouse('mouseMoved',60);
    await mouse('mouseReleased',60);
   };
   await mouse('mouseReleased',40);
   await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:40});
  }
  const initial=await snap();
  if(id==='lax')assert(initial.airportId==='lax@6R'&&initial.aircraft.model==='a380');
  const {stop,detach,end}=playerPush(initial);
  log('loaded',initial.airportId,initial.aircraft.model,{stop,end});
  if(crew){
   for(const skip of [false,true]){
    if(skip){
     await b.restartMission();
     await b.waitFor(stage+'==="gate"&&!!document.querySelector(".skip-intro:enabled")',60000);
    }
    const name=id+(skip?'-skip':'-normal');
    const frames=b.evaluate(`new Promise(resolve=>{
     const list=[];
     function sample(){
      const sim=window.__flightSim,s=sim.snapshot();
      if(s.playing&&s.ground){
       const {playerCrew,playerVehicles,playerTow}=sim.stats().operations;
       list.push({time:s.time,mode:sim.viewStats().mode,stage:s.ground.stage,skipped:s.ground.introSkipped,
        playerCrew,playerVehicles,playerTow});
       if(s.ground.stage==='leaving'||s.result)return resolve(list);
      }
      requestAnimationFrame(sample);
     }
     requestAnimationFrame(sample);
    })`);
    let index=b.events.length,count=0;
    await b.send('Page.startScreencast',{format:'jpeg',quality:90});
    // A software-rendered frame can occupy the page thread for seconds.
    // Acknowledge compositor frames independently of snapshot responses.
    let writes=Promise.resolve();
    function collect(){
     while(index<b.events.length){
      const e=b.events[index++];
      if(e.method!=='Page.screencastFrame')continue;
      const {data,sessionId}=e.params;
      delete e.params.data;
      const file=name+'-'+(++count)+'.jpg';
      const ack=b.send('Page.screencastFrameAck',{sessionId});
      writes=writes.then(async()=>{
       await ack;
       await writeFile(await batchOutput(projectRoot,file),Buffer.from(data,'base64'));
      });
     }
    }
    const timer=setInterval(collect,50);
    let list;
    try{
     await b.click(skip?'.skip-intro':'.flight-card .primary-button');
     await waitStage('leaving','.skip-pushback',90);
     list=await frames;
    }finally{
     clearInterval(timer);
     collect();
     await writes;
     await b.send('Page.stopScreencast');
    }
    await writeFile(await batchOutput(projectRoot,name+'.json'),JSON.stringify(list));
    const gate=list.filter(f=>f.stage==='gate'&&f.mode==='exterior');
    const s=await snap();
    log(name,'screens',count,'frames',list.length,'exterior',gate.length,'push',s.ground.since,
     'heap MB',Math.round((await b.send('Runtime.getHeapUsage')).usedSize/1e6));
    assert(gate.length&&count&&gate.some(f=>f.playerVehicles>=f.playerCrew.length));
    assert.equal(list.at(-1).skipped,skip);
    const first=gate[0].playerCrew;
    assert(first.length>=2&&first.length<=3);
    assert(gate.some(f=>f.playerCrew.some(v=>v.state==='standby')&&f.playerCrew.some(v=>v.state!=='standby'))||
     gate.some(f=>f.time>=7.5&&f.playerCrew.every(v=>v.state==='standby')));
    for(let i=1;i<gate.length;i++){
     const prev=gate[i-1],next=gate[i];
     for(const [j,v] of next.playerCrew.entries()){
      const old=prev.playerCrew[j];
      assert.equal(v.id,old.id);
      assert(Math.hypot(v.x-old.x,v.z-old.z)<6.5*(next.time-prev.time)+.01);
     }
    }
    assert(!s.result&&s.ground.since>=8);
    assert(list.at(-1).playerCrew.every(v=>v.state==='standby'));
    assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
   }
   continue;
  }
  if(escort){
   assert.equal(initial.timeOfDay,'night');
   if(id==='kansai'){
    assert.equal(initial.airportId,'kansai@24R');
    assert.equal(initial.aircraft.model,'737-300');
    assert.equal(initial.ground.stand,'33');
   }
   const skip=escort==='skip',prefix=id+'-'+escort;
   const recording=b.evaluate(`new Promise(resolve=>{
    const frames=[];
    function sample(){
     const sim=window.__flightSim,s=sim.snapshot(),g=s.ground,v=s.traffic?.guide;
     if(s.playing&&g){
      frames.push({time:s.time,stage:g.stage,mode:sim.viewStats().mode,skip:g.pushSkipped,
       distance:g.distance,id:v?.id,d:v?.d,x:v?.x,z:v?.z,state:v?.state,coverage:v?.coverage});
      if(g.distance>8||s.result)return resolve(frames);
     }
     requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
   })`);
   await b.click('.flight-card .primary-button');
   await waitStage('leaving','.skip-pushback',90);
   if(skip)await b.click('.skip-pushback');
   else await tap('KeyX','x');
   await waitStage('taxi','.skip-taxi',end+3);
   const handoff=await snap(),van=handoff.traffic.guide;
   log('handoff',handoff.operationsSeed,handoff.ground.stand,van?.d,handoff.ground.distance);
   assert(van&&van.state==='hold'&&van.d>=40&&van.d<=(id==='jfk'?67.01:60.01));
   assert(handoff.ground.distance<.1&&handoff.ground.standReleased&&handoff.radio.fired.taxi);
   assert.equal(await b.evaluate('window.__flightSim.viewStats().mode'),'cockpit');
   await b.screenshot(prefix+'-hold.png');
   await b.key('KeyW','w');
   try{
    await b.waitFor('window.__flightSim.snapshot().throttle>=.17',30000);
   }finally{await b.key('KeyW','w','keyUp');}
   // Readback may lag by many seconds under software rendering. Keep
   // observing the live aircraft and brake as soon as we have the lead.
   const starting=b.screenshot(prefix+'-start.png');
   await b.waitFor('window.__flightSim.snapshot().ground.distance>8||!!window.__flightSim.snapshot().result',60000);
   const frames=await recording,s=await snap(),first=frames.findIndex(f=>f.id);
   const last=frames.at(-1);
   log('escort frames',frames.length,frames[first],last);
   const leading=b.screenshot(prefix+'-lead.png');
   await tap('KeyZ','z');
   await b.key('Space',' ');
   try{await Promise.all([starting,leading]);}
   finally{await b.key('Space',' ','keyUp');}
   assert(first>=0&&frames[first].stage!=='taxi');
   assert.equal(frames.some(f=>f.skip),skip);
   for(const [i,f] of frames.entries()){
    if(i<first)continue;
    const prev=frames[i-1];
    assert.equal(f.id,van.id);
    if(i>first)assert(Math.hypot(f.x-prev.x,f.z-prev.z)<=(f.time-prev.time)*50/3.6+1e-5);
    if(f.stage==='taxi')assert(f.mode==='cockpit'&&f.coverage===1&&f.d-f.distance>25);
   }
   assert(!s.result&&last.state==='lead'&&last.d>van.d);
   assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
   continue;
  }
  if(viewsOnly){
   await tap('Digit2','2');
   await b.waitFor('window.__flightSim.viewStats().selection.mode==="exterior"');
  }
  let reference;
  for(const skip of [false,true]){
   if(skip){
    await b.restartMission();
    await b.waitFor(stage+'==="gate"&&!!document.querySelector(".skip-intro")');
   }
   // Capture the visible flight and submissions on every animation frame.
   const recording=b.evaluate(`new Promise(resolve=>{
    const frames=[];
    function sample(){
     const sim=window.__flightSim,s=sim.snapshot(),stage=s.ground?.stage;
     if(s.playing&&s.ground){
      const {mode,fov,position,displayed,selection}=sim.viewStats();
      const {playerTow,playerVehicles}=sim.stats().operations;
      frames.push({stage,t:s.time-s.ground.since,mode,selected:selection.mode,fov,position,displayed,playerTow,playerVehicles,
       x:s.x,z:s.z,yaw:s.yaw,rate:s.timeScale,skip:s.ground.pushSkipped});
      if(stage==='taxi'||s.result)return resolve(frames);
     }
     requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
   })`);
   if(skip)await b.click('.skip-intro');
   else await b.click('.flight-card .primary-button');
   await b.waitFor('!!document.querySelector(".external-camera-input")',60000);
   await rotate();
   await waitStage('leaving','.skip-pushback',60);
   const since=await b.evaluate('window.__flightSim.snapshot().ground.since');
   log('push',skip,since);
   if(skip){
    await b.waitFor('(()=>{const s=window.__flightSim.snapshot();return s.time-s.ground.since>=2})()',45000);
    const seek=b.evaluate(`new Promise(resolve=>document.addEventListener('click',()=>{
     const s=window.__flightSim.snapshot();
     resolve(s.time-s.ground.since);
    },{once:true}))`);
    await b.click('.skip-pushback');
    assert(Math.abs(await seek-(stop-1))<.001);
   }else if(viewsOnly){
    // Pilot selection during pushback must not override the automatic handoff.
    await tap('Digit2','2');
    await b.waitFor('window.__flightSim.viewStats().selection.mode==="exterior"');
   }else{
    await rotate();
    await tap('KeyX','x');
    await b.waitFor('window.__flightSim.snapshot().timeScale===2');
   }
   const finishDrag=await rotate(true);
   await waitStage('taxi','.skip-taxi',end+2);
   const s=await snap(),frames=await recording;
   const leaving=frames.filter(f=>f.stage==='leaving'),taxi=frames.at(-1);
   await finishDrag();
   assert(await b.evaluate(`document.querySelector('.stage').dataset.activeView==='cockpit'&&
    !!document.querySelector('.cockpit-rig')&&!document.querySelector('.external-camera-input')`));
   assert.equal(await b.evaluate('window.__flightSim.snapshot().stickRoll'),0);
   const apron=frames.find(f=>f.stage==='gate'&&f.mode==='exterior');
   const moving=leaving.filter(f=>f.t>detach);
   log('frames',frames.length,JSON.stringify([frames[0],apron,leaving[0],leaving.find(f=>f.t>stop*.8),moving[0],moving.at(-1),taxi]));
   if(viewsOnly){
    assert.equal(frames[0].selected,'cockpit');
    assert(apron&&leaving.length>0&&leaving.every(f=>f.mode==='exterior'));
    assert(leaving.some(f=>f.selected==='exterior'));
    assert.equal(taxi.stage,'taxi');
    assert.equal(taxi.mode,'cockpit');
    assert.equal(taxi.displayed.mode,'cockpit');
    assert.equal(await b.evaluate('window.__flightSim.viewStats().selection.mode'),'cockpit');
    assert(!s.result);
    log('Gate, pushback and taxi cameras passed',leaving.length,'pushback frames');
    assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
    break;
   }
   if(!skip){
    assert(frames[0].mode==='intro'&&frames[0].position[1]>=900);
    assert(leaving.some(f=>f.rate===1)&&leaving.some(f=>f.rate===2&&f.t>stop*.75));
    assert(leaving.some(f=>Math.abs(f.playerTow.yaw-apron.playerTow.yaw)>.05));
   }else{
    const jumped=leaving.find(f=>f.skip);
    assert(jumped&&jumped.t>=stop-1-.001&&jumped.t<=stop+1.01);
   }
   assert(apron&&leaving.some(f=>f.displayed.azimuth<1.7&&f.displayed.distance>63));
   assert(leaving.every(f=>f.mode==='exterior'&&f.playerTow.id==='player/tow'));
   const nose=offset(leaving[0],0,aircraftContacts(s).nose[0].z);
   assert(Math.hypot(leaving[0].playerTow.x-nose.x,leaving[0].playerTow.z-nose.z)<.01);
   assert(moving.length>1&&moving.every(f=>f.playerTow.state==='reverse'));
   assert(new Set(leaving.map(f=>f.playerTow.beacon)).size===2);
   assert(leaving.every(f=>f.playerTow.lights===(s.timeOfDay==='night')));
   assert(frames.some(f=>f.stage==='gate'&&f.playerTow.state==='enter'));
   assert.equal(taxi.displayed.mode,'cockpit');
   assert.equal(taxi.displayed.azimuth,0);
   assert(taxi.playerTow.state==='standby'&&taxi.mode==='cockpit'&&s.timeScale===1);
   const duration=s.ground.since-since;
   log('push duration',duration);
   if(skip)assert(duration<end&&duration>=end-stop+1);
   else assert(Math.abs(duration-end)<.03);
   assert(!s.result&&s.ground.standReleased&&!s.ground.skipped&&!s.ground.entryCleared);
   assert(s.radio.fired.preparation&&s.radio.fired.taxi);
   assert(s.airData.groundSpeed<.1);
   const fields=[s.airportId,s.aircraft.model,s.ground.stand,s.phase,s.checkpointLabel];
   if(skip){
    assert.deepEqual(fields,reference.fields);
    assert(Math.hypot(s.x-reference.x,s.z-reference.z)<.2&&Math.cos(s.yaw-reference.yaw)>.9999);
   }else reference={fields,x:s.x,z:s.z,yaw:s.yaw};
   log('handoff',s.timeOfDay,fields,s.x,s.z,s.yaw);
  }
  if(viewsOnly)continue;
  await b.click('.skip-taxi');
  await b.waitFor('window.__flightSim.snapshot().ground.heldShort');
  assert.equal(b.events.filter(e=>e.method==='Runtime.exceptionThrown').length,0);
  log('passed');
 }catch(e){
  log(await b.evaluate('document.body.innerText.slice(-350)').catch(()=>null));
  log(b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.params?.entry?.level==='error').slice(-3).map(e=>JSON.stringify(e).slice(0,400)));
  throw e;
 }finally{await b.close();}
}
