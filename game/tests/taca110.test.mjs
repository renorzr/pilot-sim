import {hasMainPower,mcpDigits} from '../src/aircraft/classic-scales.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight,toggleGear,stepFlaps,restoreCheckpoint,radioAltitude,targetSpeed,FT} from '../src/flight.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {createReplay,replayFrame,advanceReplay} from '../src/replay/highlights.js';
import {airportOf} from '../src/airports/registry.js';
import {surfaceHeight,waterAt} from '../src/terrain/heightfield.js';
import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {clipUrl,radioClipDuration,setRadioLanguage,holdRadioForPlayback} from '../src/comms/radio.js';
import {tacaClip,tacaSpeaker} from '../src/history/taca110/media.js';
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
  if(s.gear&&s.flaps<s.landingConfig&&i%20===0)stepFlaps(s);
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
 assert.equal(targetSpeed(last),targetSpeed(s));
 assert(last.taca110.tracks.length>100);
 assert.equal(r.sample(0,90).taca110.tracks.length,0);
 const mid=r.sample(0,105);
 assert(mid.taca110.tracks.every(p=>p.time<=105&&zone(p)==='crest'));
 assert(mid.taca110.tracks.length<last.taca110.tracks.length);
 assert.equal(r.sample(0,105).taca110.tracks.length,mid.taca110.tracks.length);
 assert(Number.isFinite(r.sample(0,43).airData.wind.y));
 assert.equal(restoreCheckpoint(s).taca110.tracks.length,0);
 assert.equal(last.offField.outcome,'stopped');assert.equal(last.result.score,s.result.score);
 for(const [time,bus,start] of [[39,'APU','hung'],[4,'GEN','running'],[7,'BAT','cranking'],[21,'BAT','abort'],[33,'APU','cranking'],[48,'APU','off']]){
  const q=r.sample(0,time);
  assert.equal(q.systems.power.source,bus);assert.equal(q.engines[0].start,start);
  const mcp=mcpDigits('hdg',q.selectedHeading,hasMainPower(q.systems.power.source));
  assert.equal(mcp.trim().length,bus==='BAT'?0:3);
  assert(Number.isFinite(q.engines[0].n1));
  assert.equal(q.taca110.hail,time<32);
  if(time>=7)assert.equal(q.totalThrustN,0);
  if(time===39)assert(q.taca110.ignition&&q.engines.every(e=>e.n1<22));
 }
 assert.equal(s.radio.history.map(l=>l.event).join('/'),
  'taca110-mayday/taca110-mayday/taca-power/taca-restart/taca-assess/taca-brace');
 for(const [i,line] of s.radio.history.entries()){
  if(i)assert(line.started>=s.radio.history[i-1].until+.54);
  assert.equal(r.sample(0,line.started+.1).radio.active.clip,line.clip);
 }
 for(const line of s.radio.history)for(const lang of ['zh','en']){
  const c=tacaClip(line.clip,lang)??historicalClip(line.clip,lang);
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
 assert.throws(()=>airportOf({...s,airportLayout:{...s.airportLayout,revision:1}}));
 for(const [x,y,area] of [[0,4.43,'crest'],[-28,2.165,'slope'],[-40,0,'slope'],[-41,0,'water'],[-294,0,'rough']]){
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
 assert(first);assert(!first.levelCleared);assert(!s.radio.fired['taca110-mayday']);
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
  assert.equal(hits[0].object===world.river,waterAt(x,z,s));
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

test('the chart bend, variable shoulders, side canals and legacy edition stay distinct',async()=>{
 const {layoutFor}=await import('../src/history/taca110/layout.js');
 const {sweepStrip}=await import('../src/history/off-field-surface.js');
 const old=layoutFor('michoud-1988-v1'),s=flight('crest');
 assert.equal(airportOf(s).runway.heading,257);
 assert.equal(surfaceHeight(0,0,old.id),5);
 assert.equal(waterAt(-52,452,old.id),true);
 assert.equal(waterAt(-52,452,s),false);
 assert.equal(waterAt(-52,160,s),true);
 assert.equal(waterAt(300,1120,s),true);
 assert.equal(waterAt(300,-1200,s),true);
 assert.equal(waterAt(300,610,s),false);
 assert.equal(zone({x:-14,z:452}),'slope');
 assert.equal(zone({x:-14,z:0}),'crest');
 const hit=sweepStrip(layout.strip,{x:-52,y:0,z:160},{x:-52,y:0,z:806});
 assert(hit.fraction>0&&hit.fraction<.3);
 const a={...s,x:-53,y:1,z:452,roll:0,pitch:0},b={...a,z:160};
 const wet=layout.sweepWater(a,b);
 assert(wet.fraction>0&&wet.fraction<1);
 assert.equal(zone(wet.point),'water');
 const airport=airportOf(s),p=airport.unproject(77,452),q=airport.project(p.longitude,p.latitude);
 assert(Math.hypot(q.x-77,q.z-452)<1e-6);
});

test('storm ramps and veil are continuous through hail and breakout boundaries',async()=>{
 const {storm}=await import('../src/history/taca110/storm.js');
 const s=flight();
 for(const time of [2,4,29,32,35,39,42,45,46]){
  const values=t=>{
   s.time=t;storm(s);
   return [s.taca110.hailDensity,s.taca110.cloud,s.weather.rain,s.weather.visibility/8680];
  };
  const a=values(time-.001),b=values(time+.001);
  assert(a.every((v,i)=>Math.abs(v-b[i])<.003));
 }
});

test('loaded wheel geometry fades on grass and clears on reverse seek',async()=>{
 const T=await import('three'),{buildMichoud}=await import('../src/history/taca110/world.js');
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),world=buildMichoud(scene,camera,new T.Texture());
 const s=flight('crest');
 for(let i=0;i<1000&&!s.result&&s.taca110.tracks.length<12;i++)advanceFlight(s,{brake:true},.01);
 const g=scene.getObjectByName('michoud-wheel-marks').geometry;
 world.update(s);
 assert(g.drawRange.count>0);
 const alpha=g.attributes.color.getW(0);
 assert(Number.isFinite(alpha)&&alpha>0);
 const a=g.attributes.position;
 for(let i=0;i<g.drawRange.count;i++){
  assert(Math.abs(a.getY(i)-surfaceHeight(a.getX(i),a.getZ(i),s)-.018)<.001);
 }
 world.update({...s,time:s.time+20});
 assert(g.attributes.color.getW(0)<alpha);
 world.update({...s,time:46});
 assert.equal(g.drawRange.count,0);
 world.update(s);
 assert.equal(g.attributes.color.getW(0),alpha);
 world.dispose();
});

test('incident playback preserves each scored field, eligibility and progress across physical outcomes',async()=>{
 const {createFailurePrelude,advanceFailurePrelude}=await import('../src/failure/presentation.js');
 for(const [practice,input,outcome,kind] of [
  ['slope',{},'excursion','land'],['crest',{pitch:-1},'hard','land'],
  ['water',{pitch:-1},'impact','water'],['crest',{brake:true},'stopped',null],
  ['water',{},'afloat',null]
 ]){
  const s=flight(practice);
  for(let i=0;i<4000&&!s.result;i++)advanceFlight(s,input,.02);
  assert.equal(s.result?.outcome,outcome,practice);
  const result=structuredClone(s.result),progress=()=>recordHistoricalResult(normalizeHistoricalProgress(null),s);
  const before=progress(),p=createFailurePrelude(s);
  assert.equal(p?.kind??null,kind);
  if(p){
   for(let i=0;i<200&&p.active;i++)advanceFailurePrelude(p,.1,{replayReady:true,media:{bypass:true}});
   assert(!p.active);
  }
  assert.deepEqual(s.result,result);
  assert.deepEqual(progress(),before);
 }
});

function flyTo(s,time,r){
 while(s.time<time&&!s.result){
  advanceFlight(s,{},.01);
  r?.observe(s);
 }
 assert(s.time>=time);
}
const exchange=['taca110-mayday','taca110-ack'];
for(const lang of ['zh','en'])test(lang+' distress takes, actual order and both sides of the flameout checkpoint',async()=>{
 const initial=flight(null,'challenge');
 flyTo(initial,4.9);
 assert(!initial.radio.active&&!initial.radio.pending.length);
 const s=restoreCheckpoint(initial);
 setRadioLanguage(s,lang);
 flyTo(s,5.1);
 assert.equal(s.checkpointLabel,'DUAL FLAMEOUT');
 assert.equal(s.checkpoint.propulsion.availableThrustN,0);
 assert(s.checkpoint.radio.fired[exchange[0]]);
 assert.equal(s.checkpoint.radio.pending.map(l=>l.clip).join(),exchange.join());
 assert.equal(s.radio.active.started,s.checkpoint.time);
 flyTo(s,11);
 const retry=restoreCheckpoint(s);
 flyTo(retry,23);
 assert.equal(retry.radio.history.map(l=>l.clip).join(),[...exchange,'us1549-power-0'].join());
 for(const [i,id] of exchange.entries()){
  const line=retry.radio.history[i],c=tacaClip(id,lang);
  assert.equal(line.role,i?'tower':'pilot');
  assert.equal(c.role,line.role);
  assert.equal(c.channel,'vhf');
  assert.equal(line.channel,c.channel);
  assert.equal(c.actor,lang==='zh'?line.speakerVoice:i?'aria':'guy');
  assert.equal(line.emergency,'distress');
  assert.equal(radioLineText(line,lang),c.text);
  assert.match(tacaSpeaker(line.role,lang),i?/空管|ATC/:/CAPT/);
  assert.doesNotMatch(c.text+c.synthesisText+tacaSpeaker(line.role,lang),/1549|cactus|鸟击|bird|hudson/i);
  assert.match(c.text,/TACA 110/);
  assert.match(c.synthesisText,/塔卡幺幺洞|Taca one one zero/);
  if(!i){
   for(const t of [c.text,c.synthesisText]){
    assert.equal(t.match(/mayday/ig)?.length,3);
    assert.match(t,/双发失去推力.*迫降|lost thrust in both engines.*forced landing/i);
   }
  }else assert.match(c.text,/收到遇险呼叫|roger mayday/i);
  assert.equal(clipUrl(id,lang),'/'+c.path+'?v='+c.sha256.slice(0,16));
  const url=new URL('../../public/'+c.path,import.meta.url);
  assert.equal((await stat(url)).size,c.bytes);
  assert.equal(createHash('sha256').update(await readFile(url)).digest('hex'),c.sha256);
  assert.equal(radioClipDuration(id,lang),c.duration+.2);
  assert(retry.radio.history[i+1].started>=line.started+c.duration+.74);
 }
});

test('a busy channel delays the intact pair ahead of ordinary traffic without delaying engine work',()=>{
 const s=flight();
 s.radio.active={id:1,clip:'busy',started:0,until:17};
 s.radio.pending.push({clip:'us1549-assess-0',role:'pilot'});
 flyTo(s,16.1);
 assert.equal(s.radio.active.clip,'busy');
 assert.equal(s.taca110.stage,'apu');
 assert.equal(s.systems.power.apu,'starting');
 assert.equal(s.radio.pending.map(l=>l.clip).join(),[...exchange,'us1549-assess-0','us1549-power-0'].join());
 flyTo(s,18);
 assert.equal(s.radio.active.clip,exchange[0]);
 assert(Math.abs(s.radio.active.started-17.55)<.03);
 flyTo(s,34);
 assert.equal(s.radio.history.slice(0,5).map(l=>l.clip).join(),['busy',...exchange,'us1549-assess-0','us1549-power-0'].join());
});

test('APU retry keeps recorded media progress and excludes superseded dialogue from default highlights',()=>{
 const r=new FlightRecording(),s=flight();
 setRadioLanguage(s,'en');r.observe(s);
 flyTo(s,15.95,r);
 assert.equal(s.radio.active.clip,exchange[1]);
 holdRadioForPlayback(s,{...s.radio.active,elapsed:3.45},.1,16000);
 flyTo(s,16.1,r);
 setRadioLanguage(s,'zh');flyTo(s,22,r);
 const a=restoreCheckpoint(s);r.retry(a);
 assert.equal(a.radio.active.played,3.45);
 holdRadioForPlayback(a,{},1.8,18000);
 assert(a.radio.active.until>a.time+1.8);
 assert.equal(a.radio.active.clip,exchange[1]);
 assert.equal(a.radio.language,'en');
 assert.equal(r.sample(1,a.time).radio.active.played,3.45);
 flyTo(a,24,r);
 assert.equal(a.radio.history.map(l=>l.clip).join(),[...exchange,'us1549-power-0'].join());
 const replay=createReplay(r);replay.director.complete();
 const path=replay.clips.slice(replay.startIndex);
 assert.equal(path.length,2);
 assert.equal(path[0].end,path[1].start);
 assert.equal(path[1].segment,1);
 replay.loading=false;
 for(const [index,clip] of exchange.entries()){
  const line=a.radio.history[index];
  replay.elapsed=line.started-.19;
  advanceReplay(replay,.5);
  const frame=replayFrame(replay);
  assert.equal(frame.state.radio.active.clip,clip);
  assert.equal(frame.state.time,line.started);
 }
 replay.elapsed=path[0].duration-.1;
 advanceReplay(replay,.15);
 assert.equal(replay.audioEpoch,0);
 assert.equal(replayFrame(replay).state.radio.active.clip,exchange[1]);
 for(const clip of replay.clips.slice(0,replay.startIndex)){
  assert(clip.end<=5||clip.start>=17.5);
 }
 for(const [i,t,clip] of [[0,6,exchange[0]],[0,14,exchange[1]],[1,16.4,exchange[1]],[1,19,'us1549-power-0']]){
  replay.index=replay.startIndex+i;replay.elapsed=t-path[i].start;
  const radio=replayFrame(replay).state.radio;
  assert.equal(radio.language,'en');
  assert.equal(radio.active.clip,clip);
 }
 replay.director.dispose();
});

test('legacy TACA timeline without distress metadata still reads its original intercom',()=>{
 const s=flight(),r=new FlightRecording();
 r.observe(s);
 s.radio.active={clip:'us1549-power-0',role:'copilot',id:1,started:.5};
 s.time=.5;r.observe(s);s.time=1;r.observe(s);
 delete r.segments[0].audio;
 const replay=createReplay(r);replay.director.complete();replay.elapsed=.7;
 assert.equal(replayFrame(replay).state.radio.active.clip,'us1549-power-0');
 replay.director.dispose();
});

test('the replacement owns the entire exchange at the dual flameout boundary',()=>{
 const s=flight(),r=new FlightRecording();
 r.observe(s);flyTo(s,8,r);
 const a=restoreCheckpoint(s);setRadioLanguage(a,'en');r.retry(a);
 flyTo(a,22,r);
 const p=createReplay(r);p.director.complete();
 const path=p.clips.slice(p.startIndex);
 assert.equal(path.length,2);
 assert.equal(path[0].end,s.checkpoint.time);
 assert.equal(path[0].radioStarts.length,0);
 assert.equal(path[1].radioStarts.length,3);
 p.index++;p.loading=false;
 advanceReplay(p,.5);
 const frame=replayFrame(p);
 assert.equal(frame.state.radio.language,'en');
 assert.equal(frame.state.radio.active.clip,exchange[0]);
 assert.equal(frame.state.time,frame.state.radio.active.started);
 p.director.dispose();
});

for(const practice of [null,'crest','slope','water'])test('TACA flap selection, retry and seek '+(practice||'full'),()=>{
 const s=flight(practice),r=new FlightRecording(),initial=practice?7:0;
 assert.equal(s.aircraft.definitionVersion,2);assert.equal(s.aircraft.assetVersion,2);
 assert.equal(s.flaps,initial);assert.equal(s.flapPosition,initial);
 r.observe(s);advanceFlight(s,{},.02);assert(stepFlaps(s));r.observe(s);
 const t=s.time;
 advanceFlight(s,{},.05);r.observe(s);
 assert.equal(r.sample(0,t-.001).flaps,initial);
 const after=r.sample(0,t+.025);
 assert.equal(after.flaps,initial+1);assert(after.flapPosition>initial&&after.flapPosition<initial+1);
 assert(stepFlaps(s,-1));const retry=restoreCheckpoint(s);r.retry(retry);
 assert.equal(retry.taca110.practice,practice);
 assert.equal(retry.flaps,initial);assert.equal(r.sample(1,retry.time).flapPosition,initial);
});

test('both Michoud revisions render the 737 water replay, reset on retry and release the wake',async()=>{
 const T=await import('three'),{buildMichoud}=await import('../src/history/taca110/world.js');
 const {frame:legacy}=await import('../src/history/taca110/legacy-layout.js');
 const s=flight('water','challenge'),r=new FlightRecording();
 r.observe(s);
 while(!s.result&&s.time<90){advanceFlight(s,{brake:true},.02);r.observe(s);}
 const sampleState=time=>r.sample(0,time),entry=s.water.firstImpact.time;
 for(const id of [layout.id,legacy]){
  const scene=new T.Scene(),world=buildMichoud(scene,new T.PerspectiveCamera(),new T.Texture(),id);
  const foam=scene.getObjectByName('ditching-world-foam'),spray=scene.getObjectByName('ditching-side-spray');
  world.update(sampleState(entry+.6),sampleState);
  assert(foam.visible&&spray.visible);
  const p=new T.Vector3().setFromMatrixPosition(new T.Matrix4().fromArray(foam.instanceMatrix.array));
  assert(Number.isFinite(p.x)&&Math.abs(p.x-s.x)<50&&p.y>0&&p.y<.2);
  world.update(sampleState(entry-1),sampleState);assert(!spray.visible);
  world.update(flight());assert(!foam.visible&&!spray.visible);
  world.dispose();assert(!foam.parent&&!spray.parent);
 }
});
