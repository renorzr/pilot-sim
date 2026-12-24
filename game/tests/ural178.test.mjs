import {groundPilot} from './ground-pilot.mjs';
import {skipTaxi} from '../src/missions/ground.js';
import {trimAlpha} from '../src/sim/aerodynamics.js';
import {clamp, RAD} from '../src/sim/constants.js';
import {damageAt} from './helpers/ural-trail.mjs';
import {FlightCameraRig} from '../src/views/camera-rig.js';
import {createHistoricalRescue,advanceHistoricalPresentation} from '../src/history/presentation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {prepareUral178Scene} from '../src/history/ural178/index.js';
import {birdAt,returnEnvelope} from '../src/history/ural178/encounter.js';
import {height,afterUral} from '../src/history/ural178/runtime.js';
import {stepFlaps,skipPushback,skipUralDeparture,createFlight,restoreCheckpoint,advanceFlight,toggleGear,setLever,KT} from '../src/flight.js';
import {airportOf} from '../src/airports/registry.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {createReplay,replayFrame} from '../src/replay/highlights.js';
import {recordHistoricalResult,normalizeHistoricalProgress} from '../src/history/progress.js';
import {clipUrl} from '../src/comms/radio.js';
import {radioLineText} from '../src/i18n/index.js';

const frame=await prepareUral178Scene(null,p=>readFile(new URL('../../public/'+p,import.meta.url)));
// Test pilot only. Use the same lever, gear and two-axis stick as the cockpit.
// No changes to the aircraft, event state, contact or result.
function flightInput(s,river=false){
 const u=s.ural178,h=height(s),v=s.airData.groundSpeed;
 if(!u.strikeAt)return s.speed*KT<166?{}:{stick:{pitch:clamp((12*RAD-s.pitch)*21,-1,1),roll:0}};
 if(s.water||s.landed)return {};
 const turning=s.time-u.strikeAt>5;
 if(turning){
  setLever(s,-s.z>=(river?5700:8450)?0:1);
  if(s.gear&&(river||h<37&&s.verticalSpeed<0))toggleGear(s);
 }
 let heading=Math.atan2((turning?-800:0)-s.x,Math.max(800,10100+s.z));
 let vs=turning?-clamp(h*v/Math.max(250,9370+s.z),1.5,6):clamp((90-h)*.22,0,7);
 const east=river&&turning;
 if(east){
  const centre=2010+(-s.z-5900)*.15;
  heading=s.x>1510?clamp(.15+(centre-s.x)/500,-.35,.6):Math.atan2(2010-s.x,Math.max(450,5500+s.z));
  vs=s.z> -4000?clamp((55-h)*.2,-3,4):-clamp((h-1)*v/Math.max(300,6570+s.z),1.1,9);
 }
 const limit=east?.72:.19;
 const bank=east&&s.z< -6200?0:clamp((heading-s.airData.groundTrack)*(east?3.6:1.6),-limit,limit);
 const pitch=trimAlpha(s)+Math.atan2(vs,s.speed)+.005*(vs-s.verticalSpeed);
 return {stick:{pitch:clamp((pitch-s.pitch)*21,-1,1),roll:clamp((bank-s.roll)*4,-1,1)}};
}
function runwayStart(mode='guided'){
 const s=createFlight(null,{...frame,ural178:{mode}});
 assert.ok(stepFlaps(s));
 assert.ok(skipUralDeparture(s));
 for(let i=0;i<600&&!s.ground.takeoffCleared;i++)advanceFlight(s,{},.01);
 assert.equal(s.ground.stage,'ready');
 return s;
}
test('history only, slope, banks, crop mask and reversible slide',()=>{
 const airport=airportOf(frame),{scenery}=airport,{strip}=scenery.landing;
 for(const station of [2400,8440,8580,9644.3,9647.3,9830]){
  const z=-station,probe=strip.sample(-700,z);
  assert.equal(probe.height,scenery.heightAt(-700,z));
  assert.equal(probe.id,scenery.surfaceAt(-700,z));
 }
 assert.ok(strip.sweep({x:-650,y:-17,z:-9641},{x:-650,y:-17,z:-9652}));
 const scene=new T.Scene(),world=scenery.buildWorld({scene,airport}),mesh=scene.getObjectByName('flattened maize');
 const draw=track=>world.updateEvent({ural178:{track},landed:true});
 const a={x:-710,z:-9200};draw([a]);const n=mesh.count;
 draw([a,{x:-711,z:-9203}]);assert.ok(mesh.count>n&&n>100);
 draw([]);assert.equal(mesh.count,0);draw([a]);assert.equal(mesh.count,n);
 scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});
});
test('RWY 12 through strike, belly slide, evacuation and recorded outcome',()=>{
 const s=runwayStart(),u=s.ural178,rec=new FlightRecording();
 assert.equal(s.aircraft.livery,'ural-vq-boz-2019');
 assert.equal(s.runwayId,'12');assert.equal(s.weight,82.167);
 const checkpoints=new Map();
 setLever(s,.75);
 for(let i=0;i<19000&&!s.result;i++){
  if(!checkpoints.has(u.stage)&&['takeoff','strike','final'].includes(u.stage)){
   const retry=restoreCheckpoint(s);checkpoints.set(u.stage,retry);
   assert.equal(retry.ural178.stage,u.stage);assert.ok(retry.mission.practice);
   assert.equal(retry.airportLayout.layoutId,'uubw/2019-v4');
   assert.equal(retry.aircraft.model,'a321-211');
  }
  advanceFlight(s,flightInput(s),.01);rec.observe(s);
 }
 assert.equal(s.radio.history.filter(line=>line.event==='left').length,1);
 assert.ok(s.radio.history.some(line=>line.event==='brace'));
 console.log('maize',s.result?.score,s.offField?.strip,s.time);
 assert.equal(s.offField.heat.peak,0);assert.ok(s.offField.heat.zones.left.wear>0);
 assert.equal(s.result?.outcome,'evacuated',u.stage);
 assert.equal(u.track[0].time,s.offField.touchdown.time);
 assert.equal(u.track.at(-1).time,u.stopAt);
 assert.ok(u.track.some(p=>p.break));
 assert.ok(u.track.some(p=>p.hits.some(h=>h.key==="right")));
 assert.ok(u.track.every(p=>Number.isFinite(p.speed)&&Number.isFinite(p.time)&&p.hits.length));
 const airport=airportOf(frame),scene=new T.Scene(),world=airport.scenery.buildWorld({scene,airport});
 const draw=time=>{
  world.updateEvent(rec.sample(0,time));
  return ['flattened maize','belly furrows','earth spray'].map(name=>{
   const m=scene.getObjectByName(name);
   return [m.count,m.instanceMatrix.array[12]];
  });
 };
 const t=s.offField.touchdown.time+2,first=draw(t);
 assert.ok(first.every(([n])=>n>0));assert.deepEqual(draw(t),first);
 const flock=scene.getObjectByName('U6 flock');
 for(const dt of [-1,0,.5,-1]){
  const time=u.strikeAt+dt;
  draw(time);
  const p=birdAt(u.flock,u.encounter.bird,time);
  assert.ok(flock.visible&&flock.children[u.encounter.bird].position.distanceTo(new T.Vector3(p.x,p.y,p.z))<.001);
 }
 const stopped=draw(u.stopAt);
 const pRescue=createHistoricalRescue(s);
 assert.equal(s.time,u.stopAt);
 assert.equal(pRescue.visual.x,s.x);assert.equal(pRescue.visual.yaw,s.yaw);
 for(let i=0;i<40;i++){
  advanceHistoricalPresentation(pRescue,.5);
  world.updateEvent(pRescue.visual);
  assert.equal(scene.getObjectByName('flattened maize').count,stopped[0][0]);
  assert.equal(scene.getObjectByName('belly furrows').count,stopped[1][0]);
 }
 assert.equal(scene.getObjectByName('earth spray').count,0);
 const result=s.result;
 advanceFlight(s,{},.01);rec.observe(s);
 assert.ok(result===s.result);assert.equal(s.time,u.stopAt);
 assert.deepEqual(draw(u.stopAt+1),stopped);
 assert.ok(draw(t-3).every(([n])=>n===0));
 assert.deepEqual(draw(t),first);
 scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});
 assert.equal(u.evacuated,undefined);assert.equal(s.result.alternate,false);
 assert.equal(s.offField.strip,'corn');assert.equal(s.gearPosition,0);
 assert.ok(s.offField.speed<.25&&u.track.length>80);
 assert.equal(checkpoints.size,3);
 const strike=checkpoints.get('strike');
 assert.ok(strike.engines[0].health<.05&&strike.engines[1].health>.7);
 assert.equal(strike.radio.pending[0].event,'bird');
 assert.equal(rec.events.filter(e=>e.type==='strike').length,1);
 assert.equal(s.mission.events.filter(e=>e.type==='birds').length,1);
 const impact=rec.sample(0,u.strikeAt),before=rec.sample(0,u.strikeAt-.001);
 assert.equal(before.engines[0].health,1);
 assert.equal(impact.mission.triggerTime,u.strikeAt);
 assert.equal(impact.mission.events.filter(e=>e.type==='birds').length,1);
 assert.ok(impact.engines[0].health<.05&&impact.totalThrustN<strike.totalThrustN+1);
 advanceFlight(strike,{},.01);
 assert.equal(strike.radio.active.event,'bird');
 const until=strike.radio.active.until;
 while(strike.time<=until&&!strike.result)advanceFlight(strike,{},.01);
 assert.equal(strike.mission.events.filter(e=>e.type==='birds').length,1);
 assert.equal(strike.radio.history.filter(e=>e.event==='bird').length,1);
 assert.equal(rec.events.filter(e=>e.type==='complete').length,1);
 const replay=createReplay(rec),sample=time=>rec.sample(0,time);
 const td=s.offField.touchdown,clip=replay.clips.at(-1);
 assert.deepEqual(replay.clips.flatMap(c=>c.markers.map(m=>m.type)),['takeoff','strike','touchdown','parked']);
 assert.ok(replay.clips[0].start>rec.segments[0].start);
 assert.ok(replay.clips[0].end<clip.start&&clip.start<td.time-2);
 assert.equal(clip.end,s.time);
 assert.ok(clip.duration>=u.stopAt-clip.start+6);
 replay.index=clip.id;
 const camera=new T.PerspectiveCamera(45,16/9,.7,30000);
 const rig=new FlightCameraRig(camera,{heightAt:airport.scenery.heightAt});
 function view(time){
  const {state,shot}=replayFrame({...replay,elapsed:time-clip.start});
  rig.update(state,{mode:'exterior'},0,{replay:shot});
  camera.updateMatrixWorld();
  return rig.stats();
 }
 assert.equal(view(td.time-2).replayShot.template,'air-follow');
 assert.equal(view(td.time-.5).replayShot.phase,'maize-contact');
 const contact=view(td.time);
 assert.equal(contact.replayShot.part,td.part);
 const point=new T.Vector3(td.point.x,td.point.y,td.point.z);
 assert.ok(camera.position.distanceTo(point)<30);
 assert.ok(Math.abs(point.clone().project(camera).x)<.1);
 for(const [i,p] of u.track.entries()){
  if(p.break){
   const middle=(u.track[i-1].time+p.time)/2;
   assert.equal(sample(middle).ural178.track.length,i);
   assert.equal(view(middle).replayShot.phase,'maize-contact');
  }
  const stats=view(p.time);
  assert.ok(!stats.replayShot.fallback);
  assert.ok(camera.position.y>airport.scenery.heightAt(camera.position.x,camera.position.z)+3);
 }
 assert.equal(view(u.stopAt+4).replayShot.phase,'maize-overview');
 for(const p of u.track)for(const h of p.hits){
  const projected=new T.Vector3(h.x,airport.scenery.heightAt(h.x,h.z),h.z).project(camera);
  assert.ok(Math.abs(projected.x)<.92&&Math.abs(projected.y)<.8&&projected.z<1);
 }
 assert.deepEqual(view(td.time).position,contact.position);
 assert.equal(sample(u.stopAt-.1).result,null);
 assert.equal(sample(u.stopAt).ural178.track.length,u.track.length);
 assert.equal(sample(s.time).result.score,s.result.score);
 assert.equal(sample(u.strikeAt-.1).engines[0].health,1);
 assert.equal(sample(u.strikeAt+1).radio.active.event,'bird');
 assert.equal(sample(s.offField.touchdown.time-.2).ural178.track.length,0);
 assert.ok(sample(s.offField.touchdown.time+1).ural178.track.length>0);
 assert.equal(sample(u.stopAt).ural178.stage,'complete');
 replay.loading=false;replay.paused=true;
 replay.elapsed=clip.recordedDuration;replay.fade=1;
 const end=replayFrame(replay);
 assert.equal(end.opacity,0);assert.equal(end.state.time,s.time);
 assert.equal(end.state.x,s.x);assert.equal(end.state.z,s.z);
 for(const line of s.radio.history){
  for(const lang of ['zh','en'])assert.ok(clipUrl(line.clip,lang)&&radioLineText(line,lang));
  assert.notEqual(radioLineText(line,'zh'),radioLineText(line,'en'));
 }
 const p=recordHistoricalResult(normalizeHistoricalProgress(null),s);
 assert.equal(normalizeHistoricalProgress(p).records['history-ural178:guided:1'].bestScore,s.result.score);
 const bad=checkpoints.get('final'),failure=new FlightRecording();
 for(let i=0;!bad.result&&i<1200;i++){advanceFlight(bad,{pitch:-1},.01);failure.observe(bad);}
 assert.equal(bad.result?.outcome,'hard');assert.equal(bad.result.scores.safety,0);
 assert.equal(failure.sample(0,bad.time).result.success,false);
 const failureClip=createReplay(failure).clips.at(-1);
 assert.equal(failureClip.end,bad.time);
 assert.equal(failureClip.markers.at(-1).type,'failure');
 assert.equal(createHistoricalRescue(bad),null);
 toggleGear(strike);advanceFlight(strike,{},.01);assert.ok(strike.ural178.alternate);
});

test('highlight selection across a retry follows the retained attempt and discards future damage',()=>{
 const s=createFlight(null,{...frame,ural178:{mode:'challenge'}}),rec=new FlightRecording();
 rec.observe(s);
 s.time=8;rec.write(s);rec.event('takeoff',s);
 s.time=10;s.ural178.strikeAt=10;rec.write(s);rec.event('strike',s);
 s.time=12;s.ural178.alternate=true;rec.write(s);rec.event('ignition',s);rec.event('failure',s);
 const retry=restoreCheckpoint(s);retry.time=10;retry.ural178.strikeAt=10;
 rec.retry(retry);
 retry.time=20;retry.ural178.stage='strike';rec.write(retry);
 const replay=createReplay(rec);
 assert.equal(replay.clips.length,2);
 assert.deepEqual(replay.clips.flatMap(c=>c.markers.map(m=>m.type)),['takeoff','strike']);
 assert.equal(replay.clips[0].end,10);assert.equal(replay.clips[1].start,10);
 for(const [time,index] of [[19,1],[8,0],[10,1],[20,1]]){
  const seg=rec.replaySegments().findLast(c=>c.start<=time&&time<=c.end);
  assert.equal(seg.id,index);
  const state=rec.sample(seg.id,time);
  assert.equal(state.time,time);
  assert.equal(state.ural178.alternate,false);assert.equal(state.ural178.mode,'challenge');
 }
});

test('Moskva route from runway 12 records entry, deceleration, flotation and independent credit',()=>{
 const s=runwayStart('challenge'),u=s.ural178,rec=new FlightRecording();
 const {scenery}=airportOf(frame);
 setLever(s,.75);rec.observe(s);
 for(let i=0;i<16000&&!s.result;i++){
  advanceFlight(s,flightInput(s,true),.01);rec.observe(s);
 }
 console.log('river',s.result?.score,s.water?.phase,s.time);
 assert.ok(!s.radio.history.some(line=>line.event==='left'));
 assert.ok(s.radio.history.some(line=>line.event==='brace'));
 assert.equal(s.result?.outcome,'river-afloat');
 assert.ok(s.result.alternate&&s.result.levelCleared&&s.result.physicalSuccess);
 assert.ok(s.water.damage>0&&s.water.damage<1&&s.water.stableSeconds>=3);
 assert.ok(!s.offField.touchdown&&!u.track.length&&u.strikeAt>0);
 const riverReplay=createReplay(rec);
 assert.deepEqual(riverReplay.clips.flatMap(c=>c.markers.map(m=>m.type)),['takeoff','strike','water-contact','afloat']);
 assert.ok(riverReplay.clips.every((c,i,a)=>!c.slide&&(!i||a[i-1].end<c.start)));
 const entry=riverReplay.clips.find(c=>c.type==='water-contact');
 assert.ok(entry.start<s.water.firstImpact.time&&entry.end>s.water.firstImpact.time);
 assert.equal(riverReplay.clips.at(-1).end,s.time);
 riverReplay.index=entry.id;riverReplay.elapsed=entry.eventOffset;
 assert.equal(replayFrame(riverReplay).shot.template,'air-follow');
 const {point,time,waterSpeed}=s.water.firstImpact;
 assert.ok(scenery.riverAt(point.x,point.z));
 assert.ok(Math.abs(point.y-scenery.heightAt(point.x,point.z)-.015)<.001);
 assert.ok(s.water.waterSpeed<3&&waterSpeed>60);
 const key='history-ural178:guided:1',old={version:1,records:{[key]:{mode:'guided',revision:1,bestScore:78}}};
 const progress=normalizeHistoricalProgress(recordHistoricalResult(old,s));
 assert.equal(progress.records[key].bestScore,78);
 assert.equal(progress.records['history-ural178:river:challenge:1'].bestScore,s.result.score);
 assert.equal(recordHistoricalResult(progress,s),progress);
 assert.equal(recordHistoricalResult(old,{...s,mission:{practice:true}}),old);
 for(const type of ['water-contact','afloat','complete'])assert.equal(rec.events.filter(e=>e.type===type).length,1);
 const sample=t=>rec.sample(0,t);
 for(const t of [s.time,time-.1,time+1,s.time,time-.2]){
  const r=sample(t);
  assert.equal(!!r.water,t>=time);
  assert.equal(r.result?.outcome,t===s.time?'river-afloat':undefined);
  if(r.water){
   assert.equal(r.water.firstImpact.time,time);
   assert.ok(r.water.level<0&&r.water.waterSpeed<waterSpeed);
   assert.equal(r.water.damage,s.water.damage);
  }
 }
 const scene=new T.Scene(),world=scenery.buildWorld({scene,airport:airportOf(frame)});
 function draw(t){
  world.updateEvent(sample(t),null,null,false,sample);
  return ['ditching-world-foam','ditching-side-spray'].map(name=>scene.getObjectByName(name).count);
 }
 const wet=draw(time+.6);
 assert.ok(wet.every(n=>n>0));
 const resting=draw(s.time);
 assert.ok(resting[0]>0&&resting[1]===0);
 const rescue=createHistoricalRescue(s);
 for(let i=0;i<18;i++)advanceHistoricalPresentation(rescue,.5);
 world.updateEvent(rescue.visual);
 assert.equal(scene.getObjectByName("ditching-world-foam").count,0);
 assert.deepEqual(draw(time-8),[0,0]);
 assert.deepEqual(draw(time+.6),wet);
 world.updateEvent.dispose();assert(!scene.getObjectByName("ditching-world-foam"));
 scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});
 const retry=restoreCheckpoint(s);
 assert.ok(!retry.water&&!retry.result&&!retry.ural178.track.length);
 assert.equal(retry.ural178.choice,undefined);
 assert.equal(retry.ural178.stage,'final');
 for(let i=0;i<6000&&!retry.result;i++){
  advanceFlight(retry,flightInput(retry,true),.01);
 }
 assert.equal(retry.result?.outcome,'river-afloat');
});

test('Moskva sweep splits a bank crossing and excludes drainage, hard entry and land excursions',async()=>{
 const {integrateOffField}=await import('../src/history/off-field-landing.js');
 const {scenery}=airportOf(frame),layout=scenery.landing;
 const z=-6700,level=scenery.heightAt(2140,z),force={x:0,y:0,z:0};
 function approach(x,sink=2){
  const s=runwayStart();
  s.ural178.strikeAt=1;
  return Object.assign(s,{x,z,y:level+3.2,time:100,airborne:true,gear:false,gearPosition:0,
   yaw:0,roll:0,pitch:.15,velocity:{x:0,y:-sink,z:-70}});
 }
 const ditch=approach(-732);
 ditch.z=-9647.3;ditch.y=-20;
 assert.ok(scenery.waterAt(ditch.x,ditch.z)&&!scenery.riverAt(ditch.x,ditch.z));
 assert.equal(layout.sweepWater(ditch,ditch),null);
 const a={x:1900,z,y:level-1},b={x:2400,z,y:level-1};
 const left=a.x+500*layout.riverCrossing(a,b);
 assert.ok(left>2000&&left<2100);
 const edge={...a,x:left-.1},inside={...a,x:left+.1};
 assert.equal(layout.strip.sweep(edge,inside).fraction,0);
 assert.ok(Math.abs(layout.strip.sweep(inside,edge).fraction-.5)<.001);
 const crash=approach(2140,18);
 advanceFlight(crash,{},.02);
 assert.equal(crash.result?.outcome,'water-impact');
 assert.ok(crash.water.fatal&&!crash.result.levelCleared);
 const land=approach(left-.1);
 land.y=level+3.6;land.velocity.x=70;
 land.offField={touchdown:{roll:0,normalSpeed:-1},damage:0,strip:'land'};
 integrateOffField(land,force,.004,layout);
 assert.equal(land.offField.outcome,'excursion');assert.ok(!land.water);
 const bank=approach(left+10);
 bank.y=level+3.14;
 integrateOffField(bank,force,.004,layout);
 assert.ok(bank.water&&!bank.water.fatal);
 const rec=new FlightRecording();
 rec.observe(bank);
 bank.velocity.x=-50;
 for(let i=0;i<100&&!bank.result;i++){advanceFlight(bank,{},.01);rec.observe(bank);}
 assert.equal(bank.result?.outcome,'bank');
 assert.equal(createHistoricalRescue(bank),null);
 assert.equal(rec.sample(0,bank.time).water.fatal,'bank');
 assert.equal(rec.sample(0,100).water.fatal,null);
 assert.equal(rec.sample(0,bank.time).impact.type,'bank');
});

test('one U6 substep with main wheels on opposite sides of the west bank chooses the low side',async()=>{
 const {integrateOffField}=await import('../src/history/off-field-landing.js');
 const {heightAt,landing}=airportOf(frame).scenery,z=-6700;
 const x=1900+500*landing.riverCrossing({x:1900,z},{x:2400,z});
 for(const roll of [-.02,.02]){
  const s=createFlight(null,frame);
  Object.assign(s,{airborne:true,x,z,y:heightAt(x,z)+2.92,yaw:0,pitch:0,roll,velocity:{x:0,y:-40,z:-70}});
  integrateOffField(s,{x:0,y:0,z:0},.004,landing);
  if(roll<0){
   assert.ok(!s.water&&s.offField.touchdown);
   const p=s.offField.touchdown.point;
   assert.ok(!landing.river(p.x,p.z));
  }else{
   assert.ok(s.water&&!s.offField.touchdown);
   const p=s.water.firstImpact.point;
   assert.ok(landing.river(p.x,p.z));
  }
 }
});

test('loaded parts leave independent soil tracks across tile reload, seek and retry',()=>{
 const airport=airportOf(frame),scene=new T.Scene(),camera=new T.PerspectiveCamera();
 const world=airport.scenery.buildWorld({scene,airport}),s=createFlight(null,frame);
 const {recordContact}=airport.scenery.landing,rec=new FlightRecording();
 rec.observe(s);
 const {track}=s.ural178;
 s.offField={};
 const row=(id,x,z,localX,gear)=>({id,point:{x,z},fraction:0,impulse:2,localX,group:gear?{g:{id:gear}}:null});
 const body=z=>row('belly-5',-720,z);
 const left=z=>row('engine-50',-714,z,-5);
 const wheel=z=>row('MainGear_L-0',-726,z,0,'MainGear_L');
 function step(t,z,rows){
  Object.assign(s,{x:-720,z,yaw:Math.PI,time:t});
  recordContact(s,rows,t,.003,10);
 }
 step(.01,-9200,[body(-9200),left(-9200)]);
 step(.012,-9200.1,[body(-9200.1)]);
 step(.015,-9200.2,[body(-9200.2),wheel(-9200.2)]);
 step(.02,-9210,[body(-9210),wheel(-9210),left(-9210)]);
 step(.03,-9211,[]);
 assert.equal(s.offField.contacts.length,0);
 step(.04,-9225,[body(-9225)]);
 assert.equal(track.at(-1).break,true);
 assert.equal(track[0].hits[1].key,'left');
 assert.equal(track[2].hits[1].key,'wheel:MainGear_L');
 s.time=.05;rec.write(s);
 assert.equal(rec.sample(0,.014).ural178.track.length,2);
 assert.equal(rec.sample(0,.009).ural178.track.length,0);
 const draw=(state,h=5)=>{
  camera.position.set(-720,airport.scenery.heightAt(-720,-9200)+h,-9200);
  world.updateEvent(state,camera);
 };
 draw(rec.sample(0,.05));
 const shader={uniforms:{},vertexShader:'',fragmentShader:''};
 scene.getObjectByName('standing maize').material.onBeforeCompile(shader);
 const mud=(x,z)=>damageAt(shader.uniforms,x,-z);
 assert.ok(mud(-714,-9200)>0);
 assert.equal(mud(-714,-9205),0); // engine unloaded while body remained supported
 assert.equal(mud(-720,-9217),0); // whole aircraft airborne
 for(let j=9201;j<9210;j++){
  assert.ok(mud(-720,-j)>0);
  assert.ok(mud(-726,-j)>0);
 }
 const tiles=()=>scene.getObjectsByProperty('name','standing maize').filter(m=>m.visible&&m.count);
 const roots=()=>tiles().map(m=>m.instanceMatrix.array[12]).sort();
 const initial=roots();
 assert.ok(initial.length>0);
 assert.equal(new Set(tiles().map(m=>m.geometry)).size,2);
 draw(s,350);assert.equal(tiles().length,0);assert.ok(scene.getObjectsByProperty('name','row bundles').some(m=>m.visible));assert.ok(mud(-720,-9225)>0);
 draw(rec.sample(0,.014));assert.equal(mud(-720,-9225),0);
 assert.deepEqual(roots(),initial);
 draw(rec.sample(0,.05));assert.ok(mud(-720,-9225)>0);
 const retry=restoreCheckpoint(s);rec.retry(retry);draw(retry);
 assert.equal(mud(-720,-9200),0);
 assert.equal(mud(-726,-9204),0);
 scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});
});

test('maize shot uses the retained first wheel load and recovers after a blocked frame',()=>{
 const s=createFlight(null,frame),rec=new FlightRecording();
 rec.observe(s);
 s.time=5;rec.write(s);
 const retry=structuredClone(s);
 const point={x:-724,y:-17.2,z:-9200};
 Object.assign(s,{time:10,x:-720,z:-9200,y:-14,yaw:0});
 s.offField={strip:'corn',touchdown:{time:9,part:'MainGear_L-0',point}};
 s.ural178.track=[{x:s.x,z:s.z,time:9,yaw:0,hits:[{key:'wheel:MainGear_L',...point}]}];
 rec.write(s);
 const replay=createReplay(rec);
 replay.elapsed=10-replay.clips[0].start;
 const {state,shot}=replayFrame(replay);
 assert.equal(shot.template,'maize-slide');
 assert.equal(shot.side,-1);
 let blocked=true;
 const rig=new FlightCameraRig(new T.PerspectiveCamera(),{heightAt:()=>-17.2,
  obstruction:()=>blocked?{distance:5,top:20}:null});
 const update=()=>{rig.update(state,{mode:'exterior'},0,{replay:shot});return rig.stats().replayShot;};
 assert.ok(update().fallback);
 blocked=false;
 assert.equal(update().template,'maize-slide');
 rec.retry(retry);retry.time=15;rec.write(retry);
 const clean=createReplay(rec);
 assert.ok(clean.clips.every(c=>!c.slide));
 assert.equal(rec.sample(1,12).ural178.track.length,0);
});

test('legacy frames recover actual liftoff and strike without replaying the ground roll',()=>{
 const s=createFlight(null,frame),rec=new FlightRecording();
 rec.observe(s);
 s.time=35;rec.write(s);
 s.time=36;s.airborne=true;rec.write(s);
 s.time=37;s.ural178.strikeAt=s.time;rec.write(s);
 s.time=90;rec.write(s);
 const {clips}=createReplay(rec);
 assert.equal(clips.length,1);
 assert.deepEqual(clips[0].markers.map(m=>m.type),['takeoff','strike']);
 assert.equal(clips[0].start,33);
 assert.equal(clips[0].end,44);
});

test('a bounce in the replacement approach never becomes another liftoff',()=>{
 const s=createFlight(null,frame),rec=new FlightRecording();
 rec.observe(s);
 s.time=8;s.airborne=true;rec.write(s);
 s.time=9;s.ural178.strikeAt=9;s.ural178.stage='strike';rec.write(s);
 s.time=70;s.ural178.stage='final';rec.write(s);
 rec.retry(s);
 s.time=93;s.landed=true;s.airborne=false;s.ural178.stage='slide';rec.write(s);rec.event('slide',s);
 s.time=94;s.airborne=true;rec.write(s);
 s.time=98;s.airborne=false;s.ural178.stopAt=98;rec.write(s);
 const {clips}=createReplay(rec);
 assert.deepEqual(clips.map(c=>c.segment),[0,1]);
 assert.deepEqual(clips[1].markers.map(m=>m.type),['touchdown','parked']);
});

test('RWY 12 departures, skips and retries meet a moving flock beyond the stopping envelope',()=>{
 for(const [path,power,rotate,pitch] of [
  ['stand',.75,166,12],['skipPush',.68,170,8],['skipTaxi',.93,175,14]
 ]){
  let s=createFlight(null,{...frame,ural178:{fromStand:true}});
  assert.ok(stepFlaps(s));
  while(s.ground.stage==='gate'&&s.time<60)advanceFlight(s,{},.02);
  if(path==='skipPush')assert.ok(skipPushback(s));
  while(s.ground.stage==='leaving'&&s.time<120)advanceFlight(s,{},.02);
  assert.equal(s.ground.stage,'taxi');
  if(path==='skipTaxi')assert.ok(skipTaxi(s));
  while(!s.ground.takeoffCleared&&!s.result&&s.time<260)advanceFlight(s,groundPilot(s),.02);
  assert.equal(s.ural178.stage,'takeoff',path);
  assert.ok(Math.abs(s.x)<4&&Math.abs(s.yaw)<.01);
  if(path==='skipPush')s=restoreCheckpoint(s);
  setLever(s,power);
  let rotation=false,approach;
  const start=s.time;
  while(!s.ural178.strikeAt&&!s.result&&s.time-start<85){
   if(s.speed*KT>=rotate)rotation=true;
   if(s.ural178.flock&&!approach)approach={time:s.time,z:s.z};
   const input=rotation?{stick:{pitch:(pitch*Math.PI/180-s.pitch)*21,roll:0}}:{};
   advanceFlight(s,input,.02);
  }
  const u=s.ural178,e=u.encounter;
  assert.ok(e&&e.height>=30&&e.climb>0&&e.required>e.remaining,path);
  assert.equal(u.strikeAt,s.mission.triggerTime);
  assert.equal(s.checkpoint.ural178.strikeAt,u.strikeAt);
  assert.equal(s.mission.events.filter(e=>e.type==='birds').length,1);
  assert.ok(s.engines.every(e=>e.damageCause==='bird-strike'));

  console.log(path,'station, AGL, kt, climb, remaining, required',
   ...[-s.z,e.height,e.speed*KT,e.climb,e.remaining,e.required].map(x=>x.toFixed(1)));
  const pre=birdAt(u.flock,e.bird,approach.time);
  for(let i=0;i<50;i++)advanceFlight(s,{},.02);
  const post=birdAt(u.flock,e.bird,s.time);
  assert.ok(pre.z<approach.z-100&&post.z>s.z+50&&post.x-pre.x>25&&post.z>pre.z);
  assert.equal(s.mission.events.filter(e=>e.type==='birds').length,1);
 }
});

test('runway end distinguishes a real departure from unloaded wheels or an excursion',()=>{
 const s=runwayStart();
 s.velocity.z=-90;
 s.z=-2200;
 assert.ok(returnEnvelope(s,1).required<returnEnvelope(s,1).remaining);
 for(const [x,z,airborne,flightEstablished] of [[0,-4601,false,false],[0,-4601,true,false],[36,-1000,false,false],[0,-4601,true,true]]){
  const f=structuredClone(s);
  Object.assign(f,{x,z,airborne,y:airborne?10:0,verticalSpeed:2});
  Object.assign(f.runwayContact,{flightEstablished,supported:!airborne});
  afterUral(f,()=>{},s,.01);
  assert.equal(f.result?.outcome,flightEstablished?undefined:'runway');
  assert.ok(!f.ural178.strikeAt);
 }
});

test('crop follow uses the retained loaded path even when touchdown was off the plot',()=>{
 const s=createFlight(null,frame),rec=new FlightRecording();
 rec.observe(s);
 const hit=(time,x,z)=>({x,z,time,yaw:0,hits:[{key:'left',x,z}]});
 const first=hit(1,-100,-5976);
 s.offField={strip:'land',touchdown:{time:1,part:'engine-1',point:first}};
 s.time=1;s.ural178.track.push(first);rec.write(s);
 assert.equal(createReplay(rec).clips[0].slide,null);
 const retry=structuredClone(s);
 s.time=2;s.ural178.track.push(hit(2,-100,-6000));rec.write(s);
 const replay=createReplay(rec);
 const clip=replay.clips[0];
 assert.ok(clip.start<=1.5&&clip.end>=1.5);
 replay.elapsed=1.5-clip.start;
 const {state,shot}=replayFrame(replay);
 assert.equal(shot.template,'maize-slide');
 assert.equal(state.offField.strip,'land');
 assert.equal(state.ural178.track.length,1);
 rec.retry(retry);
 retry.time=3;rec.write(retry);
 assert.ok(createReplay(rec).clips.every(c=>!c.slide));
});
