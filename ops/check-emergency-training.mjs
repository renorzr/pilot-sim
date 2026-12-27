// One real menu-to-result flight per invocation. CDP reads telemetry and drives
// the same stick, accelerator, keyboard and cockpit buttons available in play.
import assert from 'node:assert/strict';
import {writeEvidence} from './qa/run.mjs';
import {rejectionPresets} from '../game/src/missions/rejected-takeoff.js';
import {trainingStages} from '../game/src/missions/menu-catalog.js';

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export const emergencyIds=trainingStages.find(([name])=>name==='应急处置')[1];
export async function flyEmergency(b,id,folder){
 const origin=Date.now(),elapsed=()=>Math.round((Date.now()-origin)/10)/100;
 const tap=async code=>{
  const key=code.startsWith('Key')?code.slice(3).toLowerCase():code;
  await b.key(code,key);await b.key(code,key,'keyUp');
 };
 const retract=async()=>{
  await b.key('ShiftLeft','Shift');await tap('KeyF');await b.key('ShiftLeft','Shift','keyUp');
 };
 const state=()=>b.evaluate(`(()=>{
  const s=window.__flightSim.snapshot();
  const {levelId,time,playing,timeScale,operationsSeed,mission,airborne,landed,pitch,roll,pitchRate,rollRate,
   gear,gearPosition,flaps,flapPosition,landingConfig,vapp,throttle,autoPilot,goAround,verticalSpeed,
   autoBrake,spoilersArmed,landingChecklistConfirmed,x,z,guidance,result,touchdown}=s;
  const glideHint=document.querySelector('.glide-hint');
  return {levelId,time,playing,timeScale,operationsSeed,mission,airborne,landed,pitch,roll,pitchRate,rollRate,
   gear,gearPosition,flaps,flapPosition,landingConfig,vapp,throttle,autoPilot,goAround,verticalSpeed,
   autoBrake,spoilersArmed,landingChecklistConfirmed,x,z,guidance,result,touchdown,
   locked:s.systems.thrustLocked,held:s.systems.heldCommands[0],jam:s.systems.flapsJammed,flapDamage:s.flightEnvelope?.flapJam,
   engines:s.engines.map(e=>e.status),kt:s.speed*1.94384,gs:s.airData.groundSpeed,ra:(s.y-2.8)*3.28084,
   leg:s.route?.index,visited:s.route?.visited,stage:s.checkpointLabel,
   hint:[document.querySelector('.instruction')?.textContent,glideHint?.getClientRects().length&&glideHint.innerText].filter(Boolean).join(' / ')};
 })()`);
 const data={id,trace:[],shots:[]};
 const shot=async name=>{
  const start=elapsed();await b.screenshot(folder+'/'+id+'-'+name+'.png');
  data.shots.push([name,start,elapsed()-start]);
 };
 const mouse=(type,x,y)=>b.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 const box=selector=>b.evaluate(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`);
 let dragging,area;
 async function release(){
  if(!dragging)return;
  await mouse('mouseReleased',area.x,area.y);dragging=null;
 }
 async function drag(selector,x,y){
  if(dragging!==selector){
   await release();area=await box(selector);
   await mouse('mousePressed',area.x+area.width/2,area.y+area.height/2);dragging=selector;
  }
  await mouse('mouseMoved',area.x+area.width*x,area.y+area.height*y);
 }
 const fast=async active=>{
  if(active&&dragging!=='.fast-forward-button')await drag('.fast-forward-button',.5,-15);
  if(!active&&dragging==='.fast-forward-button')await release();
 };
 const stick=(pitch,roll)=>drag('.stick-pad',.5+clamp(roll,-.85,.85)/2,.5+clamp(pitch,-.85,.85)/2);
 const reject=id==='rejected-takeoff',engine=id==='engine-out',glide=id==='dual-glide',wind=id==='windshear';
 const latest=Math.max(...rejectionPresets.map(p=>p.triggerKt));
 const progress=()=>b.evaluate(`JSON.parse(localStorage.getItem('pilot-sim.training.v1')||'{}').levels?.['${id}']`);
 try{
  const english=process.argv.includes('--en');
  if(await b.evaluate("document.documentElement.lang==='en'")!==english)await b.click('.language-switch');
  await b.click('.category-list button:nth-child(3)');
  for(let i=0;i<emergencyIds.indexOf(id);i++)await tap('ArrowRight');
  await b.waitFor(`document.querySelector('[data-level-id="${id}"]').ariaPressed==='true'`);
  await b.waitFor(`document.querySelector('.level-detail h2').textContent.startsWith('${13+emergencyIds.indexOf(id)}')`);
  data.tile=await b.evaluate("document.querySelector('.level-detail').innerText");
  for(let n=0;n<30;n++){
   await b.click('.enter-level');
   await b.waitFor('!!document.querySelector(".briefing-card .primary-button:enabled")',45000);
   const s=await state();assert.equal(s.levelId,id);
   if(!reject||s.mission.reject.triggerKt===latest){data.start=s;break;}
   await tap('Escape');await b.waitFor('!!document.querySelector(".enter-level")');
  }
  assert(data.start,'Latest preset not drawn');
  data.frames=await b.evaluate('window.__flightSim.frameStats()');
  await shot('briefing');
  console.log('Ready',id,elapsed(),data.start.operationsSeed,data.start.mission.reject?.triggerKt);
  await b.evaluate('document.querySelector(".briefing-card .primary-button").scrollIntoView({block:"nearest"})');
  await b.click('.briefing-card .primary-button');data.started=elapsed();
  await b.waitFor('window.__flightSim.snapshot().playing');
  if(reject||engine){
   await tap('KeyF');if(engine)await tap('KeyU');await b.key('KeyW','w');
  }else if(!glide){await tap('KeyI');await tap('KeyA');}
  let prior='',braking=false,spooling=reject||engine;
  while(elapsed()<850){
   const s=await state(),m=s.mission;
   const step=[s.hint,m.triggered,m.clear,m.acknowledged,s.leg,s.landed,Math.floor(s.time/10)].join();
   if(prior!==step||s.result){
    prior=step;
    const row=[elapsed(),+s.time.toFixed(2),s.timeScale,Math.round(s.ra),Math.round(s.kt),Math.round(s.z),+s.x.toFixed(1),s.leg,s.autoPilot,s.hint];
    data.trace.push(row);console.log(JSON.stringify(row));
   }
   if(s.result){data.finish=s;data.ended=elapsed();break;}
   assert(s.playing,'Unexpected pause');
   if(spooling&&s.throttle===1){await b.key('KeyW','w','keyUp');spooling=false;}
   if(m.triggered&&!data.fault){
    data.fault=s;
    await release();
    if(reject){await tap('KeyZ');await b.key('Space',' ');braking=true;}
    else if(wind){
     await b.click('.goaround-button');await tap('KeyG');await retract();
     const held=await state();
     assert(held.goAround&&held.gear===s.gear&&held.flaps===s.flaps);
    }else await tap('KeyC');
    await shot('fault');continue;
   }
   if(reject){
    await fast(m.triggered||s.kt<60);
   }else if(s.landed){
    if(!braking){await release();await tap('KeyZ');await b.key('Space',' ');braking=true;}
   }else if(engine&&s.leg<4){
    if(!s.airborne){
     await fast(s.kt<55);
     if(s.kt>=123)await stick(s.pitch<.18?.95:0,0);
    }else{
     if(s.leg===0&&s.gear&&s.verticalSpeed>.5)await tap('KeyG');
     if(s.ra>300&&s.throttle>.85)await tap('KeyL');
     if(!s.autoPilot&&m.triggered&&s.ra>260){await release();await tap('KeyA');}
     else if(!s.autoPilot)await stick((.21-s.pitch)*9-s.pitchRate*2,0);
     if(s.leg>=2&&s.flaps<2)await tap('KeyF');
     if(s.autoPilot)await fast(s.leg<3||s.gearPosition>.98);
    }
   }
   if(!glide&&!reject&&!s.goAround&&!s.landed&&(!engine||s.leg>=3)){
    if(!engine&&s.flaps<2&&s.z<14800)await tap('KeyF');
    if(!s.gear&&(engine||s.z<11000))await tap('KeyG');
    if(s.flaps<s.landingConfig&&(engine||s.z<9250)&&!s.jam)await tap('KeyF');
    if(!s.spoilersArmed)await tap('KeyB');
    if(s.autoBrake==='OFF')await tap('KeyM');
    if(s.gearPosition>.98&&Math.abs(s.flapPosition-s.landingConfig)<.05&&!s.landingChecklistConfirmed)await tap('KeyC');
    if(s.leg!==3)await fast(s.ra>350&&(!wind||s.z>6100)&&!(id==='athr-failure'&&s.ra<1150));
    if(id==='athr-failure'&&m.triggered&&s.ra>25){
     const target=s.locked?s.held:clamp(s.held+(s.vapp-s.kt)*.025,.03,.55);
     const code=target>s.throttle?'KeyW':'KeyS';
     if(Math.abs(s.throttle-target)>.025){
      await b.key(code,code==='KeyW'?'w':'s');
      await sleep(100);await b.key(code,code==='KeyW'?'w':'s','keyUp');
     }
    }
   }
   if(wind&&s.goAround){
    // Do not skip through the short clean-up window at accelerated speed.
    await fast(false);
    assert(s.flapDamage==null&&s.time<180,'Escape outside training envelope');
    if(m.clear){
     if(!data.clear)data.clear=s;
     if(s.throttle>.85)await tap('KeyL');
     if(s.gear&&s.verticalSpeed>.5)await tap('KeyG');
     if(s.flaps>1&&s.kt>=150&&Math.abs(s.flapPosition-s.flaps)<.05){
      await retract();
     }
    }
   }
   if(!s.landed&&glide){
    if(m.triggered&&s.throttle>0)await tap('KeyZ');
    if(s.z<3000&&!s.gear)await tap('KeyG');
    if(s.z<2000&&!s.flaps)await tap('KeyF');
   }
   if(!s.landed&&!reject&&(!engine||s.leg===4)&&!s.goAround&&!s.autoPilot){
    if(s.ra<20&&s.throttle>0)await tap('KeyZ');
    const pitch=s.ra<(glide?80:30)?Math.max(.10,s.guidance.pitch):s.guidance.pitch;
    // Allow for input latency on software-rendered frames during the glide.
    if(glide)await stick((pitch-s.pitch)*(s.ra<80?9:5)-s.pitchRate,(s.guidance.roll-s.roll)*2-s.rollRate*.4);
    else await stick((pitch-s.pitch)*9-s.pitchRate*2.5,(s.guidance.roll-s.roll)*7-s.rollRate*2.5);
   }
   await sleep(dragging==='.stick-pad'?25:75);
  }
  await release();if(braking)await b.key('Space',' ','keyUp');
  const s=data.finish;
  console.log('Finish',s?.result,s?.mission.reject,s?.mission.events);
  assert(s?.result?.levelCleared&&data.fault&&!s.mission.practice);
  await b.waitFor('!!document.querySelector(".level-result .restart-level")');
  data.finalFrames=await b.evaluate('window.__flightSim.frameStats()');
  await shot('result');data.record=await progress();
  assert(data.record.bestScore>=s.result.score&&data.record.stars>0);
  assert(await b.evaluate(glide?'!!document.querySelector(".back-to-levels")':'!!document.querySelector(".next-level")'));
  if(reject)assert(s.gs===0&&s.mission.reject.stop.remaining>0);
  else if(wind)assert(data.clear&&s.airborne&&!s.mission.recovery&&s.mission.stableSeconds>=5-1e-6);
  else assert(s.gs===0&&s.landed);
  if(engine){assert.deepEqual(s.visited,[0,1,2,3]);assert(s.time>=360&&s.time<=540);}
  await tap('KeyK');data.retry=await state();
  assert(data.retry.mission.practice&&data.retry.mission.triggered&&!data.retry.result);
  if(wind)assert(data.retry.mission.clear);
  assert.equal(data.retry.operationsSeed,s.operationsSeed);
  assert.deepEqual(await progress(),data.record);
  console.log('Retry',data.retry.stage,'score',data.record,'wall',elapsed(),'shots',data.shots);
 }catch(error){
  data.error=error.message;data.last=await state().catch(()=>null);
  await shot('error').catch(()=>{});throw error;
 }finally{
  data.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.params?.entry?.level==='error').slice(0,5);
  data.resources=await b.evaluate("performance.getEntriesByType('resource').map(e=>[e.name,Math.round(e.duration),e.transferSize])").catch(()=>[]);
  await writeEvidence(folder+'/'+id+'.json',JSON.stringify(data,null,2));
 }
}
