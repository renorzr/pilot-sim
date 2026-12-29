import '../../ops/lib/recorded-airports.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceFlight,restoreCheckpoint,setDetent,toggleAutoThrust,toggleReverse} from '../src/flight.js';
import {sampleWeather,windReadout} from '../src/sim/weather.js';
import {advanceRescueMedia,rescueLine,switchRescueLanguage} from '../src/history/rescue-media.js';
import {cx780Heat} from '../src/history/cx780/profile.js';
import {wheelSupportHeight} from '../src/aircraft/ground-contact.js';
import {stepEngines} from '../src/sim/engines.js';
import {normalizeHistoricalProgress,recordHistoricalResult} from '../src/history/progress.js';
import {createCx780StopMedia,cx780Clip,cx780MediaReady} from '../src/history/cx780/media.js';
import {radioClipDuration,clipUrl} from '../src/comms/radio.js';
import {radioLineText} from '../src/i18n/index.js';
import {selectEngineMaster} from '../src/history/cx780/propulsion.js';
import {advanceCx780,selectCx780Lever,toggleCx780SpeedBrake} from '../src/history/cx780/runtime.js';
import {stepBrakeHeat,createWheelBrakes} from '../src/sim/ground-brakes.js';
import {soundTargets} from '../src/audio/soundscape.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import script from '../src/history/cx780/radio-script.json' with {type:'json'};
import {flyCx780,newCx780} from './helpers/cx780-pilot.mjs';

test('scenario pins historical runway, geometry and livery, and the master separately cuts fuel',()=>{
 const s=newCx780();
 assert.equal(s.airportLayout.layoutId,'vhhh/2010-v2');
 assert.equal(s.runwayId,'07L');
 assert.equal(s.aircraft.livery,'cathay-bhll-2010');
 assert.equal(s.aircraft.assetVersion,3);
 assert.equal(s.weight,173.6);

 assert.equal(toggleReverse(s),undefined);
 for(let i=0;i<4000;i++)stepEngines(s,s.speed,.02);
 const [left,right]=s.engines;
 assert.ok(left.n1>69&&left.n1<72);
 assert.ok(right.n1>16&&right.n1<19);
 assert.ok(left.thrustN>100000&&right.thrustN<5000);
 assert.ok(s.propulsion.asymmetricMoment>0);

 const stuck=right.meterPosition;
 setDetent(s,'IDLE');
 selectCx780Lever(s,1,.93);
 toggleAutoThrust(s);
 selectEngineMaster(s,1);
 for(let i=0;i<300;i++)stepEngines(s,s.speed,.02);
 assert.equal(right.fuelFlow,0);
 assert.equal(right.thrustN,0);
 assert.equal(right.meterPosition,stuck);
 selectEngineMaster(s,1);
 for(let i=0;i<500;i++)stepEngines(s,s.speed,.02);
 assert.equal(right.meterPosition,stuck);
 assert.ok(right.n1<19);
 assert.ok(left.n1>69);
});

test('neutral controls leave the aircraft off the final approach',()=>{
 const s=newCx780();
 assert.ok(s.x<-1000&&s.y>500&&s.yaw>.3);
 assert.equal(s.phase,'intercept');
 for(let i=0;i<4000;i++)advanceFlight(s,{},.01);
 assert.equal(s.autoPilot,false);
 assert.equal(s.apprArmed,false);
 assert.equal(s.locCaptured,false);
 assert.equal(s.gsCaptured,false);
 assert.equal(s.cx780.stage,'intercept');
 assert.ok(Math.abs(s.airData.groundTrack)>.15);
});

test('manual approach scores at the stop and preserves reverse, replay and practice evidence',()=>{
 const recording=new FlightRecording();
 let crab,cut,restored,groundCut;
 const {s,stop,evidence}=flyCx780({brakeDelay:4,reverseDelay:9,cycleRight:true,observe:(state,input)=>{
  recording.observe(state,input);
  if(state.z<600&&state.z>300)crab=state.yaw;
  if(!state.engines[1].master)cut=state.engines[1].fuelFlow;
  else if(cut===0)restored=state.engines[1].meterPosition;
  if(state.landed&&!state.result&&!groundCut&&state.cx780.stoppedSeconds>1.5){
   const ground=structuredClone(state);
   assert.equal(selectEngineMaster(ground,0),true);
   assert.equal(selectEngineMaster(ground,1),true);
   advanceFlight(ground,{brake:true},.01);
   groundCut=ground.engines.every(e=>e.fuelFlow===0);
  }
 }});
 assert.equal(s.result.thermalOutcome,'hot');
 assert.equal(s.result.levelCleared,true);
 assert.ok(s.cx780.stoppedSeconds>=2-1e-6&&s.cx780.stoppedSeconds<2.01);
 assert.ok(crab>.035&&Math.abs(s.touchdown.headingError)<crab*.6);
 assert.ok(Math.abs(s.touchdown.lateralSpeed)<2&&s.touchdown.offset<10);
 assert.ok(s.touchdown.groundKt>218&&s.touchdown.groundKt<246);
 assert.ok(s.touchdown.ias>s.touchdown.groundKt+2);
 assert.ok(s.touchdown.n1[0]>68&&s.touchdown.n1[0]<75);
 assert.ok(s.touchdown.n1[1]>16&&s.touchdown.n1[1]<20);
 assert.ok(stop.remainingM>0&&evidence.minClearance>50);
 assert.equal(cut,0);
 assert.equal(restored,.043);
 assert.equal(groundCut,true);
 assert.ok(evidence.warning);
 assert.ok(s.result.peakBrakeTemp>s.result.brakeTemp);
 const segment=recording.segments[0];
 const reverse=recording.sample(segment.id,evidence.reverseAt+.25);
 assert.ok(reverse.engines[0].reversePosition>.95);
 assert.equal(reverse.engines[1].reversePosition,0);
 assert.equal(reverse.engines[1].reverseFault,true);
 reverse.reverse=false;
 assert.ok(soundTargets(reverse).engines[0].reverse>0);
 assert.equal(soundTargets(reverse).engines[1].reverse,0);
 const final=recording.sample(segment.id,s.time);
 assert.equal(final.cx780.stage,'stopped');
 assert.ok(Math.abs(final.cx780.brakeTemp-s.result.brakeTemp)<.001);
 assert.deepEqual(recording.timeline.find(e=>e.type==='result').data,s.result);
 const practice=restoreCheckpoint(s);
 assert.ok(practice.mission.practice);
 assert.equal(practice.result,null);
 assert.equal(practice.cx780.stage,'approach');
 assert.equal(practice.engines[1].meterPosition,.043);
 const oldRecords={'history-cx780:challenge:1':{mode:'challenge',revision:1,bestScore:80}};
 const progress=normalizeHistoricalProgress({version:1,records:oldRecords});
 const scored=recordHistoricalResult(progress,s);
 assert.equal(scored.records['history-cx780:challenge:2'].bestScore,s.result.score);
 assert.equal(scored.records['history-cx780:challenge:1'].bestScore,80);
 assert.equal(recordHistoricalResult(scored,{...practice,result:s.result}),scored);
 assert.equal(newCx780().cx780.wheels[0].temperature,25);
});

test('dual shutdown allows a glide on sufficient energy and never improves the historical score',()=>{
 const {s,stop}=flyCx780({cutAt:3200});
 assert.equal(s.result.success,true);
 assert.equal(s.result.disposition,'glide');
 assert.equal(s.result.levelCleared,false);
 assert.equal(s.result.score,undefined);
 assert.ok(stop.remainingM>0&&s.touchdown.n1.every(n=>n<15));
 const progress=normalizeHistoricalProgress(null);
 assert.equal(recordHistoricalResult(progress,s),progress);
 const short=flyCx780({cutAt:20000}).s;
 assert.equal(short.result.success,false);
 assert.equal(short.touchdown,null);
 assert.equal(short.cx780.failure,'water');
});

test('brief dual interruption resets, sustained cutoff is sticky, and cutoff at first contact qualifies',()=>{
 const s=newCx780();
 const step=()=>advanceCx780(s,.01,{checkpoint:()=>{}});
 const fuel=on=>s.engines.forEach(e=>Object.assign(e,{master:on,fuelFlow:on ? .1 : 0}));
 fuel(false);
 for(let i=0;i<299;i++)step();
 assert.equal(s.cx780.glideLanding,false);
 fuel(true);
 step();
 assert.equal(s.cx780.dualCutSeconds,0);
 fuel(false);
 for(let i=0;i<300;i++)step();
 assert.equal(s.cx780.glideLanding,true);
 fuel(true);
 step();
 assert.equal(s.cx780.glideLanding,true);
 const contact=newCx780();
 Object.assign(contact,{x:0,y:4.7,z:-600,yaw:0,pitch:0,roll:0,gear:true,gearPosition:1,velocity:{x:0,y:-1,z:-110}});
 contact.y=wheelSupportHeight(contact);
 contact.engines.forEach(e=>Object.assign(e,{master:false,fuelFlow:0}));
 advanceCx780(contact,.01,{checkpoint:()=>{}});
 assert.ok(contact.touchdown);
 assert.equal(contact.cx780.dualCutSeconds,.01);
 assert.equal(contact.cx780.glideLanding,true);
});

test('touchdown assesses runway heading independently from lateral drift',()=>{
 for(const [yaw,lateralSpeed,roll,sink] of [[.18,0,0,1],[0,8.1,0,1],[0,0,.201,1],[0,0,0,7.01]]){
  const s=newCx780();
  Object.assign(s,{x:0,y:4.7,z:-600,yaw,pitch:0,roll,gear:true,gearPosition:1,velocity:{x:lateralSpeed,y:-sink,z:-110}});
  s.y=wheelSupportHeight(s);
  advanceCx780(s,.01,{checkpoint:()=>{}});
  assert.equal(s.cx780.failure,'impact');
  assert.equal(s.touchdown,null);
 }
});

test('missing gear and insufficient braking fail before settlement',()=>{
 const overrun=flyCx780({noBrakes:true}).s;
 assert.equal(overrun.cx780.failure,'overrun');
 assert.ok(overrun.cx780.remainingM<0);
 assert.ok(overrun.airData.groundSpeed>5);
 assert.equal(flyCx780({suppressGear:true}).s.cx780.failure,'gear');
});

test('increasing measured wheel heat lowers the score and delayed reverse can cause a fire on pavement',()=>{
 const hot=flyCx780({reverseDelay:12}).s.result;
 const fire=flyCx780({reverseDelay:16}).s.result;
 assert.ok(hot.brakeTemp<cx780Heat.fire&&fire.brakeTemp>cx780Heat.fire);
 assert.equal(hot.thermalOutcome,'hot');
 assert.equal(fire.thermalOutcome,'fire');
 assert.equal(fire.success,false);
 assert.equal(fire.physicalSuccess,true);
 assert.equal(fire.levelCleared,false);
 assert.ok(fire.remainingM>0);
});

test('stop timer resets on movement and uses the hottest wheel at the exact threshold',()=>{
 for(const [temperature,outcome] of [[419.99,'controlled'],[420,'hot'],[949.99,'hot'],[950,'fire']]){
  const s=newCx780();
  Object.assign(s,{x:0,z:-1200,y:4.77,airborne:false,landed:true,yaw:0,pitch:0,noseWheelDown:true});
  Object.assign(s.cx780,{stage:'rollout',touchCount:1,stoppedSeconds:1.99});
  s.cx780.wheels.at(-1).temperature=temperature;
  const step=()=>advanceCx780(s,.01,{checkpoint:()=>{}});
  s.airData.groundSpeed=.12;
  step();
  assert.equal(s.cx780.stoppedSeconds,0);
  s.airData.groundSpeed=.119;
  for(let i=0;i<199;i++)step();
  assert.equal(s.result,null);
  step();
  assert.equal(s.result.thermalOutcome,outcome);
  assert.equal(s.result.brakeTemp,temperature);
 }
});

test('brakes heat in proportion to work and fuse release depends on heat soak',()=>{
 const [wheel,cold]=createWheelBrakes();
 wheel.forceN=55000;
 wheel.wheelSpeed=60;
 stepBrakeHeat([wheel,cold],.5,60);
 assert.equal(wheel.energyJ,1650000);
 assert.equal(cold.energyJ,0);
 wheel.temperature=950;
 wheel.forceN=0;
 wheel.wheelSpeed=0;
 for(let i=0;i<900;i++)stepBrakeHeat([wheel,cold],.05,0);
 assert.ok(wheel.released);
 assert.ok(wheel.pressure<1);
 assert.equal(cold.pressure,1);
 assert.equal(wheel.energyJ,1650000);

 const airborne=newCx780();
 const rolling=airborne.cx780.wheels[0];
 Object.assign(rolling,{energyJ:100,loadN:180000,forceN:55000,wheelSpeed:60,temperature:700});
 advanceFlight(airborne,{},.01);
 assert.equal(rolling.energyJ,100);
 assert.equal(rolling.loadN,0);
 assert.equal(rolling.forceN,0);
 assert.ok(rolling.temperature<700);
});

test('both languages ship hashed recordings and use clip-accurate subtitles',async()=>{
 assert.ok(cx780MediaReady());
 assert.equal(script.mayday.zh,"Mayday，Mayday，Mayday。国泰七八零，双发推力控制异常。");
 for(const language of ['zh','en']){
  const actors=new Map();
  for(const [id,line] of Object.entries(script)){
   const clip=cx780Clip(id,language);
   const bytes=await readFile(new URL('../../public/'+clip.path,import.meta.url));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),clip.sha256);
   assert.equal(clip.bytes,bytes.length);
   assert.equal(clipUrl('cx780-'+id,language),'/'+clip.path+'?v='+clip.sha256.slice(0,16));
   assert.equal(radioClipDuration('cx780-'+id,language),clip.duration+.2);
   assert.equal(radioLineText({clip:'cx780-'+id,text:line.zh},language),line[language]);
   assert.equal(actors.get(line.actor)??clip.actor,clip.actor);
   actors.set(line.actor,clip.actor);
  }
  assert.equal(new Set(actors.values()).size,5);
 }
});

test('heavy main-wheel contact can rebound and accumulates physical damage',()=>{
 const s=newCx780();
 Object.assign(s,{x:0,z:-600,y:5.05,pitch:.02,roll:0,yaw:0,autoPilot:false,gear:true,gearPosition:1});
 s.velocity={x:0,y:-4.8,z:-119};
 let bouncing=false;
 for(let i=0;i<70&&!s.result;i++){
  advanceFlight(s,{},.01);
  if(s.cx780.touchCount&&s.airborne&&s.velocity.y>0)bouncing=true;
 }
 assert.ok(s.touchdown.impulse>500000);
 assert.ok(s.cx780.impactDamage>0);
 assert.ok(bouncing);
});

test('touchdown and stop margins respond continuously to wind',()=>{
 const reference=flyCx780();
 const alternate=flyCx780({wind:{speedKt:10,directionDeg:130}});
 assert.ok(reference.stop.remainingM>0&&alternate.stop.remainingM>0);
 assert.ok(Math.abs(reference.s.touchdown.groundKt-alternate.s.touchdown.groundKt)>.3);
 assert.ok(Math.abs(reference.stop.remainingM-alternate.stop.remainingM)>5);
});

test('selected speedbrake extends gradually and changes the actual drag polar',()=>{
 const s=newCx780(),before=s.airData.cd;
 assert.equal(toggleCx780SpeedBrake(s),true);
 assert.equal(s.cx780.speedBrakePosition,0);
 for(let i=0;i<25;i++)advanceFlight(s,{},.01);
 assert.ok(s.cx780.speedBrakePosition>0&&s.cx780.speedBrakePosition<.5);
 assert.ok(s.airData.cd>before);
});

test('each stop recording uses the right bilingual cast, captions and independent media clock',async()=>{
 for(const thermalOutcome of ['controlled','hot','fire']){
  const s=newCx780();
  s.result={thermalOutcome};
  const media=createCx780StopMedia(s);
  for(const language of ['zh','en']){
   if(language==='en')assert.equal(switchRescueLanguage(media,language),true);
   const {asset}=media;
   const data=await readFile(new URL('../../public/'+asset.path,import.meta.url));
   assert.equal(createHash('sha256').update(data).digest('hex'),asset.sha256);
   for(const event of asset.events)assert.equal(event.text,script[event.id][language]);
   assert.equal(asset.events[1].id,{controlled:'rescue',hot:'hot-brakes',fire:'brake-fire'}[thermalOutcome]);
  }
  const time=s.time;
  advanceRescueMedia(media,.4,{ready:true,playing:true,elapsed:.4});
  assert.equal(rescueLine(media).id,'shutdown');
  advanceRescueMedia(media,.01,{ended:true});
  assert.equal(media.elapsed,media.duration);
  assert.equal(s.time,time);
 }
});

test('07L local wind remains within the observed horizontal variation and fades at touchdown',()=>{
 const s=newCx780(),a=s.weather.approach;
 assert.equal(a.id,'cx780-07l');
 a.startedAt=0;
 let peak=0;
 for(let z=0;z<=10000;z+=100){
  const y=a.runwayGround+15.24+z*.0524;
  const sample=sampleWeather(s.weather,{x:0,y,z},45);
  const readout=windReadout(sample.wind,s.weather.referenceHeading);
  assert(readout.speedKt>=13-1e-9&&readout.speedKt<=14+1e-9);
  assert(readout.directionDeg>=143-1e-9&&readout.directionDeg<=150+1e-9);
  assert.equal(sample.wind.y,0);
  assert(sample.approachWindStrength<=1.1+1e-9);
  peak=Math.max(peak,sample.approachWindStrength);
 }
 assert(peak>.3);
 assert.deepEqual(windReadout(sampleWeather(s.weather,{x:0,y:a.runwayGround,z:0},95).wind,s.weather.referenceHeading),
  {speedKt:14,directionDeg:143,verticalFpm:0});
});

test('CX780 brake carriers, local fire, cooling, seek and retry on the production GLB',async()=>{
 const THREE=await import('three');
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const {createAircraftVisual}=await import('../src/aircraft/visual.js');
 const {brakeMounts,brakeAppearance}=await import('../src/history/cx780/brake-effects.js');
 const {aircraftDefinition}=await import('../src/aircraft/registry.js');
 const s=newCx780(),d=aircraftDefinition(s);
 const bytes=await readFile(new URL('../../public/'+d.visual.assetVersions[s.aircraft.assetVersion].path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
 const v=createAircraftVisual({THREE,scene,appearance:s.aircraft});
 try{
  s.gearPosition=1;
  v.update(s);
  const cloud=()=>v.group.children.find(o=>o.isInstancedMesh);
  v.updateBrakes({...s,cx780:null},0,false);
  assert.equal(cloud(),undefined);
  const mounts=brakeMounts(d);
  mounts.forEach(({node,x,y,z},i)=>{
   const p=d.geometry.contacts.main[i];
   const center=scene.getObjectByName(node).localToWorld(new THREE.Vector3(x,y,z));
   assert.ok(center.distanceTo(new THREE.Vector3(p.x,p.y+d.visual.rig.wheelRadius,p.z))<1e-5);
  });
  const temps=[25,419.99,420,949.99,950,1020,660,50];
  s.cx780.wheels.forEach((w,i)=>Object.assign(w,{temperature:temps[i],released:i<2}));
  const draw=(state,replay=true)=>{
   v.updateBrakes(state,.1,replay);
   return Array.from(cloud().instanceMatrix.array.slice(0,cloud().count*16));
  };
  const saved=structuredClone(s);
  const first=draw(s);
  assert.deepEqual(s,saved);
  const flames=()=>{
   const p=cloud().geometry.attributes.puff;
   return Array.from({length:cloud().count},(_,i)=>i).filter(i=>p.getZ(i)<0);
  };
  assert.equal(flames().length,8);
  for(const j of flames()){
   const m=new THREE.Matrix4();cloud().getMatrixAt(j,m);
   assert.ok(Math.abs(m.elements[12]-5.108)<.08);
   assert.ok([1.25,2.85].some(z=>Math.abs(m.elements[14]-z)<.25));
  }
  assert.ok(brakeAppearance(800).glow>brakeAppearance(500).glow);
  assert.ok(brakeAppearance(420).smoke>0);
  assert.ok(first.some((x,i)=>i%16===14&&x>12),'trails aft');
  const cooled=structuredClone(s);
  cooled.time+=8;
  cooled.cx780.wheels.forEach(w=>w.temperature=600);
  draw(cooled);assert.equal(flames().length,0);
  assert.deepEqual(draw(s),first);
  Object.assign(cooled,{result:{thermalOutcome:'hot'},velocity:{x:0,z:0}});
  cooled.airData.wind={x:-5,z:0};
  const stopped=draw(cooled,false);
  assert.ok(stopped.some((x,i)=>i%16===12&&x< -8));
  assert.ok(stopped.some((y,i)=>i%16===13&&y> -1));
  assert.notDeepEqual(draw(cooled,false),stopped);
  assert.deepEqual(draw(s),first);
  assert.deepEqual(draw(newCx780(),false),[]);
  assert.equal(cloud().visible,false);
  assert.deepEqual(draw({...s,cx780:null}),[]);

  // Seek across the recorded threshold in both directions on the same rig.
  const recording=new FlightRecording();
  recording.observe(saved);
  const later=structuredClone(saved);
  later.time+=.1;
  later.cx780.wheels[4].temperature=940;
  later.cx780.wheels[5].temperature=940;
  recording.observe(later);
  const sample=t=>recording.sample(recording.segments[0].id,t);
  const before=draw(sample(saved.time));
  assert.equal(flames().length,8);
  draw(sample(later.time));
  assert.equal(flames().length,0);
  assert.deepEqual(draw(sample(saved.time)),before);
  s.gearPosition=0;
  v.update(s);
  assert.deepEqual(draw(s),[]);
  assert.equal(cloud().count,0);
 }finally{v.dispose();}
});

import {stepFlaps,KT} from '../src/flight.js';
import {stepConfiguration} from '../src/sim/configuration.js';
import {flapDamageLimitKt} from '../src/sim/flight-envelope.js';
import {updateCx780Relief} from '../src/history/cx780/runtime.js';
test('CX780 F RELIEF leaves CONF 2 slats extended and holds eight degrees down to the release threshold',()=>{
 const s=newCx780();assert(stepFlaps(s));
 for(const [kt,relief] of [[210,true],[201,true],[199,false],[204,false],[205,true]]){
  s.speed=kt/KT;updateCx780Relief(s);stepConfiguration(s,15);
  assert.equal(s.cx780.flapRelief,relief);assert.equal(s.flaps,2);assert.equal(s.slatAngle,20);
  assert.equal(s.flapPosition,relief?1:2);
  assert.equal(flapDamageLimitKt(s),relief?215:205);
 }
});
