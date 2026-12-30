import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareKaiTakScene} from '../src/history/kai-tak/index.js';
import {beamPoint,relativePath} from '../src/history/kai-tak/path.js';
import {toggleWiper,kaiTakInstruction} from '../src/history/kai-tak/approach.js';
import {echo,localRain,rainCell,stormFor} from '../src/history/kai-tak/weather.js';
import {radarReturns} from '../src/history/kai-tak/radar.js';
import {airportOf} from '../src/airports/registry.js';
import {returnDuration,fuelPlan} from '../src/history/ci605/story.js';
import {advanceAtRate} from '../src/sim/time-acceleration.js';
import {createAirportPresentation,advanceAirportPresentation} from '../src/views/airport-presentation.js';
import {createFlight,finishCi605Return,restoreCheckpoint,advanceFlight,setDetent,toggleAP,toggleAutoThrust,toggleApproach,radioAltitude,beginGoAround} from '../src/flight.js';
import {trimAlpha} from '../src/sim/aerodynamics.js';
import {KT,RAD,wrap,clamp,NM} from '../src/sim/constants.js';
import {sampleWeather} from '../src/sim/weather.js';
import {environmentInputs} from '../src/views/environment-renderer.js';
import {audibleAlert} from '../src/audio/alerts.js';
import {afterLevelPhysics} from '../src/missions/runtime.js';
import {FlightRecording} from '../src/replay/flight-recording.js';

const frame=await prepareKaiTakScene(null,p=>readFile(new URL('../../public/'+p,import.meta.url)));
const flight=()=>createFlight(null,{...frame,operationsSeed:1993});
const close=(a,b,eps=.001)=>assert.ok(Math.abs(a-b)<eps,Math.round(a*1000)/1000+' vs '+b);
test('B-165 starts over water, true and magnetic beams intersect the lamp tangent',()=>{
 const s=flight(),{path:p,nav}=s.kaiTak,a=airportOf(s);
 assert.equal(s.aircraft.livery,'china-airlines-b165-1993');
 assert.equal(a.scenery.surfaceAt(s.x,s.z),'water');
 assert.equal(s.locCaptured,false);assert.equal(s.gsCaptured,false);
 close(a.runway.heading+p.yaw/RAD,86.5);close(a.elevationM,4.572);
 close(nav.distance,11500);close(nav.cross,-180);
 close(a.runway.navigation.glideSlopeDeg,3.1);
 for(const d of [2500,5000,12000]){
  const q=relativePath(p,beamPoint(p,d,30));
  close(q.distance,d);close(q.cross,30);
 }
 const lamp=a.scenery.lights.find(l=>l.d===2500);
 assert.ok(Math.abs(relativePath(p,lamp).cross)<.2);
 const miss=relativePath(p,beamPoint(p,2800,350));
 const k=s.kaiTak;k.nav=miss;k.visual=true;
 s.systems.visualReferences=true;assert.match(kaiTakInstruction(s),/复飞/);
 k.nav.cross=0;s.systems.visualReferences=false;assert.match(kaiTakInstruction(s),/复飞/);
 assert.ok(beginGoAround(s));assert.equal(beginGoAround(s),false);
 assert.equal(k.round,1);
});

test('repeatable bounded cells give advance echoes and a late shower across the seed range',()=>{
 for(const seed of [0,1993,123456,0xffffffff])for(let round=2;round<=100;round++){
  const storm=stormFor(seed,round,80);
  assert.deepEqual(stormFor(seed,round,80),storm);
  assert.ok(storm.z>=1050&&storm.z<=1850&&storm.delay>=128&&storm.delay<=152);
  assert.ok(storm.sink>=1.1&&storm.sink<=3&&storm.cross>=4&&storm.cross<=8);
  assert.ok(storm.loss>=2&&storm.loss<=5&&storm.peak>=.65&&storm.peak<=.97);
  const early=rainCell(storm,80),late=rainCell(storm,225);
  assert.ok(early.x-late.x>2200&&late.z>early.z);
  assert.ok(echo(late,0,1400)>.52);
 }
});

test('wet stop assessment uses the displaced 13 threshold and the full 2786 m',()=>{
 const s=flight();
 s.kaiTak.visual=true;
 s.touchdown={manual:true,visualReferences:true};
 s.landed=true;s.airborne=false;s.airData.groundSpeed=0;
 for(const [z,x,pass] of [[-2700,30.25,true],[-2787,0,false],[-2700,31,false],[6,0,false]]){
  Object.assign(s,{z,x,result:{success:true}});
  afterLevelPhysics(s,.01);
  assert.equal(s.result.levelCleared,pass);
 }
});

// Fixture pilot only. No assignments of motion or capture state. Use the
// same yoke, brakes, TOGA, CMD and A/T commands as the live flight.
function controls(s,misses=2,delay=0){
 if(s.ci605.taxi||s.ci605.story.cut)return {};
 const {path,nav,visual,round}=s.kaiTak;
 const gs=s.airData.groundSpeed;
 if(s.landed){
  const brake=s.time-s.touchdown.time>=delay;
  if(brake&&delay)setDetent(s,'IDLE');
  return {brake,stick:{pitch:0,roll:clamp(-s.x*.014-wrap(s.yaw)*3.8-s.velocity.x*.032,-.65,.65)}};
 }
 if(visual){
  if(round<=misses&&nav.distance<650){
   trace(s,'TOGA');
   setDetent(s,'TOGA');
   assert.equal(beginGoAround(s),false);
   return {};
  }
  const d=nav.distance-gs*1.2;
  const bank=d>path.tangent&&d<path.turn?Math.atan(gs*gs/(9.81*path.radius)):0;
  const roll=clamp(bank+2.4*wrap(nav.yaw-Math.atan2(nav.cross,410)-s.airData.groundTrack),-.46,.46);
  const vs=-.054*gs+(20.89+.054*nav.distance-s.y)*.16;
  const pitch=s.y<14?.095:trimAlpha(s)+Math.atan2(vs,gs)+(vs-s.verticalSpeed)*.009;
  if(s.y<14)setDetent(s,'IDLE');
  return {stick:{pitch:10*(pitch-s.pitch)-3*s.pitchRate,roll:8*(roll-s.roll)-3*s.rollRate}};
 }
 if(s.goAround){
  if(!s.autoPilot&&Math.max(Math.abs(s.stickPitch),Math.abs(s.stickRoll))<.12)toggleAP(s);
  if(!s.autoThrust&&s.verticalSpeed>2)toggleAutoThrust(s);
 }
 return {};
}

function trace(s,stage,radar){
 const {airData:a,weather:w,kaiTak:k}=s;
 const {x,y,z}=a.wind;
 const row={pass:k.round,stage,time:s.time,d:k.nav.distance,x:s.x,z:s.z,track:a.groundTrack/RAD,
  ra:radioAltitude(s),ias:s.speed*KT,vs:s.verticalSpeed,wx:x,wy:y,wz:z,rain:w.rain,vis:w.visibility,
  radar,glass:k.water,wiped:Math.min(...k.bands),mu:w.runwayFriction,
  wet:environmentInputs(w,s.time).surface.wetness};
 console.log(JSON.stringify(row,(_,v)=>typeof v==='number'?Math.round(v*100)/100:v));
}
test('continuous three-pass IGS, two actual escapes, visual flare and parking',()=>{
 const s=flight(),k=s.kaiTak,passes=[],rec=new FlightRecording();
 let previous='',peak=0,skipped=false,stopped=false;
 const calls=new Set();
 const h=s.ci605.story;
 for(let i=0;!s.result&&i<135000;i++){
  const w=s.weather,d=k.nav.distance;
  const line=s.radio.active;
  if(line?.storyRound){
   assert.equal(line.storyRound,k.round);
   assert.equal(line.storyStage,h.stage);
   calls.add(line.storyRound+line.clip);
  }
  if(h.cut){
   const token=h.cut;
   assert.equal(s.radio.active,null);assert.equal(s.radio.pending.length,0);
   assert.equal(h.fuel,token.before);
   if(k.round===2&&token.elapsed>1){
    assert.ok(finishCi605Return(s,token));assert.ok(!finishCi605Return(s,token));
    skipped=true;
   }else advanceFlight(s,{},.01);
   continue;
  }
  if(s.ci605.taxi&&!stopped){
   assert.equal(s.ci605.roll.ended,'stopped');
   assert.ok(s.z>-airportOf(s).runway.length&&s.airData.groundSpeed<.6);
   stopped=true;trace(s,'stop');
  }
  if(i%10===0)rec.observe(s);
  const r=passes[k.round-1]??={minIAS:999,maxIAS:0,minVS:0,peakRain:0,voices:new Set(),storm:w.storm};
  assert.equal(w.runwayFriction,.29);assert.equal(w.wetness,1);
  const shear=s.alerts?.items.find(v=>v.key==='windshear');
  const cue=audibleAlert(s);
  if(cue?.item.sound==='windshear'){
   assert.equal(shear.level,'warning');r.voices.add(cue.item.id);
  }
  if(!s.goAround&&s.airborne){
   if(!r.start){
    if(k.round>1){
     close((d-k.path.turn)/s.airData.groundSpeed,120,.1);
     close(s.weather.storm.start,s.time);
     assert.equal(h.returns.length,k.round-1);
     assert.equal(h.returns.at(-1).after,h.fuel);
     assert.equal(s.gates.length,0);assert.ok(s.autoThrust&&s.apprArmed&&!s.goAround);
    }
    r.start=s.time+.001;r.vis=w.visibility;r.rain=w.rain;trace(s,'inbound');}
   if(s.locCaptured&&!r.loc){r.loc=s.time;trace(s,'LOC');}
   if(s.gsCaptured&&!r.gs){r.gs=s.time;trace(s,'G/S');}
   if(shear&&!r.caution){r.caution=s.time;assert.equal(shear.level,'caution');assert.ok(!cue);trace(s,'amber');}
   if(shear?.level==='warning'&&!r.warning){r.warning=s.time;trace(s,'voice');}
   if(k.visual&&!r.handoff){
    r.handoff=s.time;trace(s,'manual');
    assert.ok(Math.abs(k.nav.cross)<10&&Math.abs(d-2877)<2);
    assert.ok(!s.autoPilot&&!s.flightDirector&&!s.locCaptured&&!s.gsCaptured);
    assert.equal(toggleAP(s),false);assert.equal(toggleApproach(s),false);
    assert.ok(s.systems.visualReferences);
   }
   if(k.visual){
    r.maxIAS=Math.max(r.maxIAS,s.speed*KT);
    if(d<1600){r.minIAS=Math.min(r.minIAS,s.speed*KT);r.minVS=Math.min(r.minVS,s.verticalSpeed);}
    if(!r.aligned&&d<1000){r.aligned=s.time;trace(s,'aligned');assert.ok(Math.abs(s.airData.groundTrack)<4*RAD);}
   }else assert.ok(s.autoPilot);
   if(i%100===0){
    const cell=rainCell(w.storm,s.time);
    peak=0;
    radarReturns(s,(d>5*NM?12:5)*NM,(x,z,v)=>{close(echo(cell,x,z),v);peak=Math.max(peak,v);});
    if(!r.preview&&peak>.5&&w.rain<.5&&d>4600){r.preview=s.time+.001;trace(s,'echo',peak);}
    if(!r.shower&&w.rain>.58){r.shower=s.time;trace(s,'shower',peak);}
    if(!r.swept&&d<2600&&k.water>.12){
     if(!k.wiper)toggleWiper(s);
     else if(Math.min(...k.bands)<k.water*.4){r.swept=s.time;trace(s,'wipe');toggleWiper(s);}
    }
    r.peakRain=Math.max(w.rain,r.peakRain);
    const sample=localRain(w.storm,s,s.time);
    close(w.rain,sample.rain,.003);close(w.visibility,sample.visibility,20);
    for(const axis of ['x','y','z'])close(s.airData.wind[axis],sampleWeather(w,s,s.time).wind[axis]);
    if(k.visual){
     const played=rec.sample(rec.current.id,s.time);
     assert.equal(played.kaiTak.round,k.round);close(played.weather.rain,w.rain);
     close(played.kaiTak.sweep,k.sweep);close(played.airData.wind.y,s.airData.wind.y);
    }
   }
  }
  if(s.landed&&!r.touch){
   r.touch=s.time;trace(s,'touchdown');
   // Branch from the same landing without interrupting the wet stop below.
   for(const delay of [0,.01]){
    const branch=structuredClone(s);
    if(delay)advanceFlight(branch,{},delay);
    setDetent(branch,'TOGA');
    const retry=restoreCheckpoint(branch);
    assert.ok(retry.goAround&&retry.touchAndGo.active);
    assert.equal(retry.kaiTak.leg,'climb');
    assert.equal(retry.ci605.roll.ended,'go-around');
    if(!delay){
     const {position,surface}=retry.runwayContact.touchdown;
     close(surface.height,airportOf(retry).scenery.heightAt(position.x,position.z));
     close(surface.normal.y,s.touchdown.normal.y);
    }
   }
  }
  if(previous&&!shear){assert.ok(!cue||cue.item.sound!=='windshear');trace(s,'clear');}
  previous=shear?.level;
  advanceFlight(s,controls(s),.01);
 }
 assert.equal(passes.length,3);assert.equal(s.approachAttempts.length,2);
 assert.ok(s.result?.levelCleared,s.result?.title);
 assert.ok(!s.radio.fired.touchdown);
 assert.ok(s.touchdown.manual&&s.touchdown.descent<3&&s.touchdown.offset<10);
 assert.ok(stopped&&skipped);assert.equal(s.phase,'parked');assert.ok(s.ci605.taxi.distance<5);
 assert.equal(rec.segments.length,3);
 close(h.returns[0].elapsed,returnDuration);
 for(const c of h.returns)close(c.before-c.after,fuelPlan.returnKg);
 for(const id of ['1ci605-alternate','2ci605-return','2ci605-short','3ci605-priority','3ci605-last','3ci605-rain','3ci605-taxi'])assert.ok(calls.has(id),id);
 trace(s,'parked');
 for(const r of passes){
  assert.ok(r.loc<r.gs&&r.gs<r.handoff&&r.handoff<r.aligned);
  assert.ok(r.preview<r.shower-15&&r.swept&&r.peakRain>.6);
  assert.ok(r.minIAS<r.maxIAS-3&&r.minVS< -3.5);
 }
 const [first,second,third]=passes;
 assert.ok(first.caution<first.handoff&&first.warning>first.handoff&&first.warning<first.aligned);
 assert.ok(first.maxIAS-first.minIAS>23&&first.minVS< -5.5);
 assert.equal(first.voices.size,1);
 for(const r of [second,third]){
  assert.ok(r.rain<.1&&r.vis>10000&&r.peakRain>.6);assert.equal(r.voices.size,0);
 }
 assert.notEqual(second.storm.z,third.storm.z);
 assert.notEqual(second.storm.cross,third.storm.cross);
 assert.equal(flight().kaiTak.round,1);
});


test('first approach at 1x, delayed correction, no success before parking',()=>{
 const s=flight(),p=createAirportPresentation(s);
 let elapsed=0;
 while(p.active){advanceAirportPresentation(p,.1,true);elapsed+=.1;}
 assert.equal(s.time,0);
 let taxi=false;
 for(let i=0;i<90000&&!s.result;i++){
  if(s.ci605.taxi&&!taxi){
   taxi=true;
   assert.equal(s.ci605.roll.ended,'stopped');
   assert.ok(!s.result);
  }
  advanceAtRate(s,controls(s,0,9),.01,1);
  elapsed+=.01;
 }
 assert.ok(s.result?.levelCleared&&taxi,s.result?.title);
 assert.equal(s.phase,'parked');assert.ok(s.ci605.taxi.distance<5);
 assert.equal(s.kaiTak.round,1);
 const point=id=>s.ci605.timeline.find(e=>e.action===id);
 close(point('lever-advance').seconds,3,.02);
 close(point('call-start').seconds,7,.02);
 assert.ok(point('idle').seconds>=9&&point('pedals').seconds>=9);
 assert.ok(elapsed>=420&&elapsed<=900);
 console.log('CI605 1x seconds',elapsed.toFixed(2),'stand',s.ci605.taxi.stand,'error m',s.ci605.taxi.distance.toFixed(2));
});

test('low fuel still accepts TOGA, debrief after escape, whole flight retry resets the cast queue and budget',()=>{
 const s=flight(),h=s.ci605.story;
 let minimum=false;
 for(let i=0;!s.result&&i<70000;i++){
  if(s.radio.active?.clip==='ci605-minimum')minimum=true;
  advanceFlight(s,controls(s,3),.01);
 }
 assert.equal(s.result?.reason,'ci605-fuel',s.result?.title);
 assert.ok(minimum&&s.goAround&&s.positiveClimbCalled&&h.stable>=4);
 assert.equal(h.returns.length,2);assert.equal(s.kaiTak.round,3);
 assert.ok(!h.cut&&h.fuel>0&&h.fuel<fuelPlan.approachKg+fuelPlan.returnKg);
 assert.equal(s.radio.active,null);assert.equal(s.radio.pending.length,0);
 console.log('CI605 fuel end',s.time.toFixed(2),h.fuel.toFixed(1));
 const retry=flight();
 assert.equal(retry.ci605.story.fuel,fuelPlan.initial);
 assert.equal(retry.kaiTak.round,1);assert.equal(retry.weather.storm.round,1);
 assert.ok(!retry.result&&!retry.goAround&&!retry.ci605.roll&&!retry.ci605.taxi);
 assert.equal(retry.ci605.timeline.length,0);assert.equal(retry.ci605.story.returns.length,0);
 assert.equal(retry.radio.active,null);assert.equal(retry.radio.pending.length,0);
 for(let i=0;i<150;i++)advanceFlight(retry,{},.01);
 assert.equal(retry.radio.active.clip,'ci605-tower');
 assert.equal(retry.radio.active.storyRound,1);
 const checkpoint=restoreCheckpoint(s);
 assert.ok(!checkpoint.result&&!checkpoint.ci605.story.cut);
 assert.equal(checkpoint.kaiTak.round,3);
});
