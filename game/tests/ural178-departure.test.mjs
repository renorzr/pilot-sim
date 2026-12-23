import {groundPilot} from './ground-pilot.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createFlight,advanceFlight,restoreCheckpoint,skipPushback,skipUralDeparture,setLever} from '../src/flight.js';
import {airportOf,AIRPORTS} from '../src/airports/registry.js';
import {AIRPORT_MISSIONS,AIRLINE_ROUTES} from '../src/missions/catalog.js';
import {prepareUral178Scene} from '../src/history/ural178/index.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {commandUral,height,afterUral,checkDeparturePavement} from '../src/history/ural178/runtime.js';
import {bearingSurface,contactTelemetry} from '../src/sim/runway-contact.js';
import {departureOf,airportIntro,skipAirportIntro,skipTaxi} from '../src/missions/ground.js';
import {playerPush,playerTug} from '../src/traffic/service.js';
import {pushPose} from '../src/traffic/routes.js';
import {radioLineText} from '../src/i18n/index.js';
import {clipUrl,setRadioLanguage} from '../src/comms/radio.js';
import calls from '../src/history/ural178/departure-radio.json' with {type:'json'};

const read=p=>readFile(new URL('../../public/'+p,import.meta.url));
const frame=await prepareUral178Scene(null,read);
const create=()=>createFlight(null,frame);
const {scenery,id}=airportOf(frame);
const birds=s=>s.mission.events.filter(e=>e.type==='birds').length;
function until(s,done,input=()=>({}),seconds=65){
 for(let i=0;i<seconds*50&&!done()&&!s.result;i++)advanceFlight(s,input(s),.02);
 assert.ok(done(),[s.ground.stage,s.time,s.x,s.z,s.yaw,s.result?.title].join(' '));
}
function retry(s){
 const r=restoreCheckpoint(s);
 for(const key of ['stage','entryCleared','takeoffCleared','lineupComplete'])assert.equal(r.ground[key],s.ground[key]);
 for(const key of ['x','z','yaw','flapPosition','gearPosition'])assert.equal(r[key],s.checkpoint[key]);
 assert.equal(r.radio.pending[0]?.clip,s.checkpoint.radio.pending[0]?.clip);
 assert.equal(r.radio.active?.clip,s.checkpoint.radio.active?.clip);
 assert.ok(r.mission.practice);
 return r;
}
test('UUBW departure belongs only to the accepted historical layout',()=>{
 assert.ok(!AIRPORTS.some(a=>a.id===id));
 assert.ok(![...AIRPORT_MISSIONS,...AIRLINE_ROUTES].some(m=>m.airportId===id||m.destination===id));
 assert.equal(departureOf(id),undefined);
 for(const mode of ['takeoff','landing'])assert.throws(()=>createFlight(mode,{airportId:id}),/Historical/);
 const s=create(),d=departureOf(s);
 assert.equal(d.airportId,id);
 assert.equal(bearingSurface(120,-300,s),null);
 // A 30 m radius encloses the complete 44.5 x 35.8 m A321 at every yaw.
 const nearby=scenery.solids.filter(b=>Math.abs(b.cx)<400+b.width/2&&Math.abs(b.cz)<400+b.depth/2);
 function sweep(p){
  Object.assign(s,p);
  for(const w of contactTelemetry(s).wheels)assert.ok(w.surface,w.id+' '+s.x+' '+s.z);
  for(const b of nearby){
   const gap=Math.hypot(Math.max(0,Math.abs(s.x-b.cx)-b.width/2),Math.max(0,Math.abs(s.z-b.cz)-b.depth/2));
   assert.ok(gap>31,b.id);
  }
 }
 for(let t=0;t<playerPush(s).stop;t+=.1)sweep(pushPose(d,t));
 const route=[...d.taxiPoints,...d.entryPoints.slice(1)];
 for(let i=1;i<route.length;i++){
  const a=route[i-1],b=route[i],n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)*2);
  for(let j=0;j<=n;j++)sweep({x:a.x+(b.x-a.x)*j/n,z:a.z+(b.z-a.z)*j/n,yaw:(a.yaw??d.handoff.yaw)+((b.yaw??d.handoff.yaw)-(a.yaw??d.handoff.yaw))*j/n});
 }
});
test('U6 178 towbar and parked tractor clear the historical apron',()=>{
 const s=create();
 assert.equal(s.ground.tractor,'tmx150-v1');
 let stopped;
 const d=departureOf(s),{stop,end}=playerPush(s);
 for(let t=0;t<=end+8;t+=.1){
  s.time=t;
  if(t>=8){s.ground.stage='leaving';s.ground.since=8;Object.assign(s,pushPose(d,t-8));}
  const v=playerTug(s,false);
  assert.equal(v.lift,0);
  if(t<8)assert.equal(Math.abs(v.noseTravel),0);
  if(t>stop+8)assert.equal(v.noseTravel,stopped??v.noseTravel);
  if(t>stop+8)stopped=v.noseTravel;
  for(const b of scenery.solids){
   const gap=Math.hypot(Math.max(0,Math.abs(v.x-b.cx)-b.width/2),Math.max(0,Math.abs(v.z-b.cz)-b.depth/2));
   assert(gap>Math.hypot(v.length,v.width/2),b.id);
  }
 }
});
test('Ural ground recordings and captions use the same whole callsign in both languages',async()=>{
 for(const lang of ['zh','en'])for(const [clip,line] of Object.entries(calls[lang])){
  assert.equal(radioLineText({clip},lang),line.text);
  assert.match(line.text,lang==='en'?/Ural one seven eight/:/乌拉尔航空幺七八/);
  assert.ok(clipUrl(clip,lang).includes(line.path)&&line.duration>1);
  assert.equal(createHash('sha256').update(await read(line.path)).digest('hex'),line.sha256);
 }
});
test('skips retain the tug disconnect and independent clearance checkpoints',()=>{
 const s=retry(create());setRadioLanguage(s,'en');
 advanceFlight(s,{},.02);const first=s.radio.active;
 assert.ok(airportIntro(s)&&skipAirportIntro(s)&&!airportIntro(s));
 assert.equal(s.radio.active,first);
 until(s,()=>s.ground.stage==='leaving');
 assert.ok(skipPushback(s)&&!skipPushback(s));
 assert.ok(playerTug(s,false)&&!skipTaxi(s));
 until(s,()=>s.ground.stage==='taxi');
 const d=departureOf(s);
 assert.equal(s.x,d.handoff.x);assert.equal(s.yaw,d.handoff.yaw);
 assert.ok(s.engines.every(e=>e.status==='running')&&s.flapPosition===1);
 const taxi=retry(s);
 assert.ok(skipTaxi(taxi));
 until(taxi,()=>taxi.ground.stage==='holding');
 const held=retry(taxi);
 assert.equal(held.x,d.hold.x);assert.equal(held.airData.groundSpeed,0);
 assert.ok(!held.ground.entryCleared&&!held.ground.takeoffCleared);
 assert.equal(held.radio.pending[0].event,'lineup');
 until(held,()=>held.ground.stage==='lineup');
 assert.ok(held.ground.entryCleared&&!held.ground.takeoffCleared&&!birds(held));
 assert.equal(held.radio.history.at(-1).role,'tower');
});
test('direct departure waits for the tower and retry arms exactly one strike',()=>{
 const s=create();assert.ok(skipUralDeparture(s)&&!skipUralDeparture(s));
 assert.equal(s.z,departureOf(s).lineup.z);assert.equal(s.x,0);assert.equal(s.yaw,0);
 assert.ok(s.ground.lineupComplete&&!s.ground.takeoffCleared);
 assert.equal(s.radio.pending.length,1);assert.equal(s.radio.pending[0].event,'takeoff');
 const recording=new FlightRecording();
 recording.observe(s);
 until(s,()=>s.ground.takeoffCleared);
 recording.write(s);
 assert.equal(recording.sample(0,s.time).ground.takeoffCleared,true);
 const ready=retry(s);assert.equal(ready.airData.groundSpeed,0);
 assert.ok(ready.engines.every(e=>e.status==='running')&&ready.flapPosition===1);
 setLever(ready,.75);commandUral(ready,'rotate');
 until(ready,()=>birds(ready)>0,()=>{assert.ok(!ready.ural178.strikeAt);return {};});
 assert.ok(ready.airborne&&height(ready)>=1&&ready.runwayContact.flightEstablished);
 const strike=retry(ready);
 assert.equal(strike.engines[0].damageCause,'bird-strike');
 for(let i=0;i<100;i++)advanceFlight(strike,{},.02);
 assert.equal(birds(strike),1);assert.equal(strike.radio.active?.event,'bird');
});
test('ordinary city route still starts overhead and can skip both ground legs',()=>{
 const s=createFlight(null,{levelId:'pkx-hgh'});
 assert.ok(s.airline&&airportIntro(s));skipAirportIntro(s);
 until(s,()=>s.ground.stage==='leaving');assert.ok(skipPushback(s));
 until(s,()=>s.ground.stage==='taxi');assert.ok(skipTaxi(s));
 until(s,()=>s.ground.stage==='lineup');
 assert.ok(!s.ural178&&s.radio.history.every(l=>!l.clip.startsWith('ural178-')));
});
test('airborne state alone cannot cause a strike without a runway departure',()=>{
 for(const fault of ['clearance','lineup','contact','runway','height','offset']){
  const s=create();skipUralDeparture(s);
  s.time=320;s.airborne=true;s.ground.takeoffCleared=true;
  s.runwayContact.flightEstablished=true;s.y+=4;
  if(fault==='clearance')s.ground.takeoffCleared=false;
  if(fault==='lineup')s.ground.lineupComplete=false;
  if(fault==='contact')s.runwayContact.flightEstablished=false;
  if(fault==='runway')s.runwayId='30';
  if(fault==='height')s.y-=4;
  if(fault==='offset')s.x=40;
  afterUral(s,()=>assert.fail(fault));
  assert.equal(birds(s),0);
 }
});

for(const push of [false,true])for(const taxi of [false,true]){
 test(`Ural departure via push skip=${push}, taxi skip=${taxi} can stop beyond the lineup marker`,()=>{
  const s=create();
  until(s,()=>s.ground.stage==='leaving');
  if(push)assert.ok(skipPushback(s));
  assert.equal(!!s.ground.pushSkipped,push);
  until(s,()=>s.ground.stage==='taxi');
  assert.ok(s.ground.standReleased&&!s.ground.pushSkipped);
  if(taxi)assert.ok(skipTaxi(s));
  until(s,()=>s.ground.stage==='holding',groundPilot,100);
  assert.equal(s.ground.skipped,taxi);
  assert.ok(!s.ground.entryCleared&&!s.ground.takeoffCleared);
  until(s,()=>s.ground.stage==='lineup',groundPilot);
  assert.ok(s.ground.entryCleared&&!s.ground.lineupComplete);
  until(s,()=>s.z<-310,groundPilot,120);
  until(s,()=>s.z<-400,()=>{
   setLever(s,s.airData.groundSpeed<4?.12:0);
   return {};
  });
  assert.ok(!s.ground.takeoffCleared&&!birds(s));
  setLever(s,0);
  until(s,()=>s.ground.lineupComplete,()=>({brake:true}));
  const lined=retry(s);
  assert.ok(!lined.ground.takeoffCleared&&lined.z<-400);
  until(lined,()=>lined.ground.takeoffCleared,()=>({brake:true}));
  const ready=retry(lined);
  assert.ok(ready.ground.entryCleared&&ready.ground.lineupComplete&&ready.ground.takeoffCleared);
  assert.ok(ready.engines.every(e=>e.status==='running')&&ready.gearPosition===1&&ready.flapPosition===1);
  assert.ok(ready.radio.history.some(l=>l.clip==='ural178-takeoff-0')&&!birds(ready));
 });
}

test('a transient surface gap is not a departure failure, but sustained loss and unauthorized flight are',()=>{
 const s=create();
 skipUralDeparture(s);
 const wheel=s.runwayContact.wheels[0],surface=wheel.surface;
 wheel.surface=null;
 checkDeparturePavement(s,.02);
 wheel.surface=surface;
 checkDeparturePavement(s,.02);
 assert.ok(!s.result&&s.ground.pavementGap===0);
 wheel.surface=null;
 for(let i=0;i<5;i++)checkDeparturePavement(s,.02);
 assert.equal(s.result.title,'滑出铺面');
 const airborne=create();
 skipUralDeparture(airborne);
 airborne.airborne=true;
 checkDeparturePavement(airborne,.02);
 assert.equal(airborne.result.title,'未经许可起飞');
 assert.equal(birds(airborne),0);
});

test('waiting after clearance does not start the forced landing clock or mask actual runway exits',()=>{
 const s=create();
 skipUralDeparture(s);
 until(s,()=>s.ground.takeoffCleared);
 s.time+=310;
 advanceFlight(s,{brake:true},.02);
 assert.ok(!s.result&&!s.airborne&&!birds(s));
 const r=airportOf(s).runway;
 for(const [x,z,title] of [[r.width/2+1,-410,'滑出跑道'],[0,-r.length-1,'冲出跑道']]){
  const exit=retry(s);
  Object.assign(exit,{x,z,y:exit.y+scenery.heightAt(x,z)-scenery.heightAt(exit.x,exit.z)});
  advanceFlight(exit,{},.02);
  assert.equal(exit.result?.outcome,'departure');
  assert.equal(exit.result.title,title);
  assert.ok(!exit.offField?.touchdown&&!birds(exit));
 }
});

test('Ural preserves the ground controller failure instead of scoring a forced landing',()=>{
 const s=create();
 until(s,()=>s.ground.stage==='leaving');
 assert.ok(skipPushback(s));
 until(s,()=>s.ground.stage==='taxi');
 assert.ok(skipTaxi(s));
 until(s,()=>s.ground.stage==='holding');
 // Put the nose inside the protected strip before entry clearance.
 s.x=departureOf(s).hold.x-20;
 until(s,()=>!!s.result,()=>({brake:true}),1);
 assert.equal(s.result.outcome,'departure');
 assert.equal(s.result.title,'未经许可进入跑道');
 assert.ok(!s.ground.entryCleared&&!s.airborne&&!birds(s));
});
