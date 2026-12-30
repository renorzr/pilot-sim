import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareKaiTakScene} from '../src/history/kai-tak/index.js';
import {beamPoint,relativePath} from '../src/history/kai-tak/path.js';
import {toggleWiper,kaiTakInstruction} from '../src/history/kai-tak/approach.js';
import {echo,localRain,rainCell,stormFor} from '../src/history/kai-tak/weather.js';
import {radarReturns} from '../src/history/kai-tak/radar.js';
import {airportOf} from '../src/airports/registry.js';
import {createFlight,advanceFlight,setDetent,toggleAP,toggleAutoThrust,toggleApproach,radioAltitude,beginGoAround,restoreCheckpoint} from '../src/flight.js';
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
function controls(s){
 const {path,nav,visual,round}=s.kaiTak;
 const gs=s.airData.groundSpeed;
 if(s.landed)return {brake:true,stick:{pitch:0,roll:clamp(-s.x*.014-wrap(s.yaw)*3.8-s.velocity.x*.032,-.65,.65)}};
 if(visual){
  if(round<3&&nav.distance<650){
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
test('continuous three-pass IGS, two flown circuits, visual flare and wet stop',()=>{
 const s=flight(),k=s.kaiTak,passes=[],rec=new FlightRecording();
 let previous='',peak=0;
 for(let i=0;!s.result&&i<135000;i++){
  const w=s.weather,d=k.nav.distance;
  if(i%10===0)rec.observe(s);
  const r=passes[k.round-1]??={minIAS:999,maxIAS:0,minVS:0,peakRain:0,voices:new Set(),storm:w.storm};
  assert.equal(w.runwayFriction,.29);assert.equal(w.wetness,1);
  const shear=s.alerts?.items.find(v=>v.key==='windshear');
  const cue=audibleAlert(s);
  if(cue?.item.sound==='windshear'){
   assert.equal(shear.level,'warning');r.voices.add(cue.item.id);
  }
  if(!s.goAround&&s.airborne){
   if(!r.start){r.start=s.time+.001;r.vis=w.visibility;r.rain=w.rain;trace(s,'inbound');}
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
     const played=rec.sample(0,s.time);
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
 assert.ok(s.z>-airportOf(s).runway.length&&s.airData.groundSpeed<.6);
 trace(s,'stop');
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
