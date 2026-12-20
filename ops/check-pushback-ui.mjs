import assert from 'node:assert/strict';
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
  await b.click('.flight-card .primary-button');
  log('loaded');
  let reference;
  for(const skip of [false,true]){
   if(skip){
    await b.key('KeyR','r');await b.key('KeyR','r','keyUp');
    await b.waitFor(stage+'==="gate"&&!!document.querySelector(".skip-intro")');
    await b.click('.skip-intro');
   }
   await b.waitFor(stage+'==="leaving"&&!!document.querySelector(".skip-pushback")',90000);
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
   await b.waitFor(stage+'==="taxi"&&!!document.querySelector(".skip-taxi")',45000);
   const s=await snap();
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
