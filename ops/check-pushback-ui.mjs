import assert from 'node:assert/strict';
import {aircraftContacts} from '../game/src/aircraft/contact-anchors.js';
import {offset} from '../game/src/traffic/routes.js';
import {connect} from './cdp.mjs';
import {chooseAirportPractice} from './airport-selection.mjs';
import {AIRPORTS} from '../game/src/airports/registry.js';

// Serial, real-input practice sessions. R retains the player's runway,
// aircraft and lighting while restarting the normal radio sequence.
for(const {id} of AIRPORTS){
 if(process.argv.length>3&&!process.argv.slice(3).includes(id))continue;
 const start=Date.now(),log=(...args)=>console.log(id,Math.round((Date.now()-start)/1000),...args);
 const b=await connect(process.argv[2],768,432,null,.75);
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
  await chooseAirportPractice(b,id+'-takeoff',{keyboard:true,night:true});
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
  // Observe the first rendered frame of each phase without changing the simulation.
  const observe=()=>b.evaluate(`new Promise(resolve=>{
   const frames={};
   function sample(){
    const sim=window.__flightSim,s=sim.snapshot(),stage=s.ground?.stage;
    if(s.playing&&s.ground){
     const t=s.time-s.ground.since;
     const key=stage==='leaving'&&t>=7?'turn':stage;
     if(!frames[key]){
      const {mode,fov,position}=sim.viewStats();
      const {playerTow,playerVehicles}=sim.stats().operations;
      frames[key]={t,mode,fov,position,playerTow,playerVehicles,x:s.x,z:s.z,yaw:s.yaw};
     }
     if(stage==='taxi')return resolve(frames);
    }
    requestAnimationFrame(sample);
   }
   requestAnimationFrame(sample);
  })`);
  let recording=observe();
  await b.click('.flight-card .primary-button');
  log('loaded');
  let reference;
  for(const skip of [false,true]){
   if(skip){
    await b.key('KeyR','r');await b.key('KeyR','r','keyUp');
    await b.waitFor(stage+'==="gate"&&!!document.querySelector(".skip-intro")');
    recording=observe();
    await b.click('.skip-intro');
   }
   await waitStage('leaving','.skip-pushback',60);
   log('push',skip);
   const since=await b.evaluate('window.__flightSim.snapshot().ground.since');
   if(skip){
    const button=await b.evaluate(`new Promise(resolve=>{
     function sample(){
      const s=window.__flightSim.snapshot(),elapsed=s.time-s.ground.since;
      if(s.ground.stage!=='leaving'||elapsed>3){
       const r=document.querySelector('.skip-pushback')?.getBoundingClientRect();
       resolve(r?{x:r.x+r.width/2,y:r.y+r.height/2,elapsed}:null);
      }else requestAnimationFrame(sample);
     }
     sample();
    })`);
    assert(button);
    log('skip at',button.elapsed);
    const {x,y}=button;
    await Promise.all(['mousePressed','mouseReleased'].map(type=>
     b.send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1})));
   }
   await waitStage('taxi','.skip-taxi',15);
   const s=await snap();
   const frames=await recording;
   log('frames',JSON.stringify(frames));
   const {gate,leaving,turn,taxi}=frames;
   if(!skip){
    assert(gate.mode==='intro'&&gate.fov===36&&gate.position[1]>=900&&!gate.playerTow);
    assert(turn.playerTow&&Math.abs(turn.playerTow.yaw-leaving.playerTow.yaw)>.01);
   }
   assert(leaving.mode==='intro'&&leaving.fov===42&&leaving.playerVehicles===1);
   const nose=offset(leaving,0,aircraftContacts(s).nose[0].z),tow=leaving.playerTow;
   assert(tow.lights&&Math.hypot(tow.x-nose.x,tow.z-nose.z)<.01);
   assert(!taxi.playerTow&&taxi.mode!=='intro');
   log('push duration',s.ground.since-since);
   assert.equal(s.ground.since-since<11,skip);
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
