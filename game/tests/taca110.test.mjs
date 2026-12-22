import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,toggleGear,stepFlaps,restoreCheckpoint,radioAltitude,FT} from '../src/flight.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {createReplay,replayFrame} from '../src/replay/highlights.js';
import {airportOf} from '../src/airports/registry.js';
import {surfaceHeight,waterAt} from '../src/terrain/heightfield.js';
import {historicalClip} from '../src/history/media.js';
import {radioLineText} from '../src/i18n/index.js';
import {layout,zone} from '../src/history/taca110/layout.js';
import {recordHistoricalResult,normalizeHistoricalProgress} from '../src/history/progress.js';
const flight=(practice=null,mode='guided')=>createFlight(null,{levelId:layout.levelId,taca110:{practice,mode}});
test('complete manual glide, restart sequence, checkpoints and three replay channels',()=>{
 const s=flight(),r=new FlightRecording(),labels=[],stages=new Set();
 r.observe(s);
 for(let i=0;i<15000&&!s.result;i++){
  if(s.time>44&&!s.gear)assert(toggleGear(s));
  if(s.gear&&i%20===0)stepFlaps(s);
  const angle=s.y<26?4.25:s.time>45?-1.2:-1.22;
  const input={stick:{pitch:s.landed?0:(angle-s.pitch*57)*.65,roll:0},brake:true};
  advanceFlight(s,input,.01);r.observe(s,input);
  stages.add(s.taca110.stage);
  if(s.time>5.01)assert.equal(s.totalThrustN,0);
  if(labels.at(-1)!==s.checkpointLabel){
   const a=restoreCheckpoint(s);
   labels.push(a.checkpointLabel);
   assert.equal(a.airportLayout.layoutId,layout.id);
   assert.equal(a.weather.gust.seed,110);
   assert.equal(a.time,s.checkpoint.time);
   assert.equal(a.radio.sequence,s.checkpoint.radio.sequence);
   assert.equal(a.systems.power.source,s.checkpoint.systems.power.source);
   assert(a.mission.practice);
  }
 }
 assert.equal(labels.join('/'),'HAIL/DUAL FLAMEOUT/APU START/VISUAL');
 assert.equal([...stages].join('/'),'storm/flameout/windmill/apu/starter/hung/shutdown/visual');
 assert.equal(s.offField.heat,undefined);
 assert(s.result?.levelCleared,s.result?.outcome);
 assert(recordHistoricalResult(normalizeHistoricalProgress(null),s).records['history-taca110:guided:1']);
 assert.equal(s.aircraft.livery,'taca-n75356');
 assert.equal(r.segments.length,1);
 const last=r.sample(0,s.time);
 assert.equal(last.offField.outcome,'stopped');assert.equal(last.result.score,s.result.score);
 for(const [time,bus,start] of [[39,'APU','hung'],[4,'GEN','running'],[7,'BAT','cranking'],[21,'BAT','abort'],[33,'APU','cranking'],[48,'APU','off']]){
  const q=r.sample(0,time);
  assert.equal(q.systems.power.source,bus);assert.equal(q.engines[0].start,start);
  assert.equal(q.taca110.hail,time<32);
  if(time>=7)assert.equal(q.totalThrustN,0);
  if(time===39)assert(q.taca110.ignition&&q.engines.every(e=>e.n1<22));
 }
 assert.equal(s.radio.history.length,4);
 for(const line of s.radio.history)for(const lang of ['zh','en']){
  const c=historicalClip(line.clip,lang);
  assert.equal(radioLineText(line,lang),c.text);
  assert(c.duration>0&&c.sha256.length===64);
 }
 const replay=createReplay(r);replay.director.complete();
 replay.elapsed=39;assert.equal(replayFrame(replay).state.engines[0].start,'hung');
 replay.elapsed=10;assert.equal(replayFrame(replay).state.systems.power.source,'BAT');
 replay.director.dispose();
});
test('layout identity, crest, bank, channel and ground clearance',()=>{
 const s=flight();
 assert.throws(()=>airportOf({...s,airportLayout:{...s.airportLayout,revision:2}}));
 for(const [x,y,area] of [[0,5,'crest'],[-28,2.5,'slope'],[-40,0,'slope'],[-41,0,'water'],[-440,0,'rough']]){
  s.z=0;s.x=x;
  assert.equal(zone(s),area);assert.equal(surfaceHeight(x,0,s),y);assert.equal(waterAt(x,0,s,y),area==='water');
  assert.equal(radioAltitude(s),(s.y-y)*FT);
 }
});
for(const practice of ['slope','water','crest'])test('challenge '+practice+' contact, settlement and seek',()=>{
 const s=flight(practice,'challenge'),r=new FlightRecording();
 r.observe(s);
 for(let i=0;i<2500&&!s.result;i++){
  advanceFlight(s,{brake:true,rudder:practice==='crest'&&s.landed?1:0},.02);r.observe(s);
 }
 const first=s.result;
 assert(first);assert(!first.levelCleared);
 advanceFlight(s,{},.02);assert.equal(s.result,first);
 if(practice==='water'){
  assert.equal(s.offField?.heat,undefined);
  assert.equal(s.result.outcome,'afloat');assert(s.water);assert.equal(zone(s.water.firstImpact.point),'water');
  assert.equal(r.sample(0,s.time).water.firstImpact.part,s.water.firstImpact.part);
  assert(!r.sample(0,47).water);
 }else{
  assert.equal(zone(s.offField.touchdown.point),practice);
  assert.equal(s.offField.hazard,'slope');
  assert.equal(first.outcome,'excursion');
 }
});

test('rendered faces match collision heights, shoreline limits, roofs and hail clock',async()=>{
 const T=await import('three'),{buildMichoud}=await import('../src/history/taca110/world.js');
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),world=buildMichoud(scene,camera,new T.Texture());
 scene.updateMatrixWorld();
 const s=flight();
 for(const [x,z] of [[-500,30],[-440.1,20],[-439.9,0],[-40.1,0],[-39.9,0],[-20,0],[0,0],[18,0],[65,0]]){
  const hits=new T.Raycaster(new T.Vector3(x,100,z),new T.Vector3(0,-1,0)).intersectObjects(scene.children);
  assert(Math.abs(hits[0].point.y-surfaceHeight(x,z,s))<1e-5);
  assert.equal(hits[0].object!==world.terrain,waterAt(x,0,s));
 }
 const {cx,cz,topY}=layout.obstacles[0];
 const roof=new T.Raycaster(new T.Vector3(cx,100,cz),new T.Vector3(0,-1,0)).intersectObjects(scene.children)[0];
 assert.equal(roof.point.y,topY);
 assert(layout.sweepObstacles({...s,x:cx,y:topY+10,z:cz},{...s,x:cx,y:topY,z:cz}));
 world.update(s);assert(!camera.children[0].visible);
 for(let i=0;i<111;i++)advanceFlight(s,{},.02);
 world.update(s);assert(camera.children[0].visible);
 world.dispose();
});

test('a single substep straddling the bank chooses the first loaded wheel or water probe',async()=>{
 const {integrateOffField}=await import('../src/history/off-field-landing.js');
 for(const roll of [0,-.02]){
  const s=flight('crest');
  // With wings level the right main catches the bank above the water.
  // A slight left bank brings the other main to water first in the same sweep.
  Object.assign(s,{x:-42.5,y:2.75,z:0,pitch:0,roll,velocity:{x:0,y:-40,z:-70}});
  integrateOffField(s,{x:0,y:0,z:0},.004,layout);
  if(roll){
   assert(s.water);assert.equal(zone(s.water.firstImpact.point),'water');
   assert(!s.offField.touchdown);
  }else{
   assert(!s.water);assert.equal(s.offField.zone,'slope');
   assert.equal(zone(s.offField.touchdown.point),'slope');
  }
 }
});
