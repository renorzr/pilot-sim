import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceFlight,restoreCheckpoint,setDetent,toggleAutoThrust,toggleReverse} from '../src/flight.js';
import {stepEngines} from '../src/sim/engines.js';
import {normalizeHistoricalProgress,recordHistoricalResult} from '../src/history/progress.js';
import {cx780Clip,cx780MediaReady} from '../src/history/cx780/media.js';
import {radioClipDuration,clipUrl} from '../src/comms/radio.js';
import {radioLineText} from '../src/i18n/index.js';
import {selectEngineMaster} from '../src/history/cx780/propulsion.js';
import {requestCx780Evacuation,selectCx780Lever,toggleCx780SpeedBrake} from '../src/history/cx780/runtime.js';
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
 assert.equal(s.aircraft.assetVersion,2);
 assert.equal(s.weight,173.6);
 assert.equal(requestCx780Evacuation(s),false);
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

test('continuous high-energy flight reaches evacuation and historical score with decodable replay and practice retry',()=>{
 const recording=new FlightRecording();
 const {s,stop,evidence}=flyCx780({brakeDelay:4,reverseDelay:9,observe:(state,input)=>recording.observe(state,input)});
 assert.equal(s.result.title,'撤离完成');
 assert.equal(s.result.levelCleared,true);
 assert.equal(s.cx780.evacuation,1);
 assert.ok(s.touchdown.groundKt>218&&s.touchdown.groundKt<246);
 assert.ok(s.touchdown.ias>s.touchdown.groundKt+2);
 assert.ok(s.touchdown.n1[0]>68&&s.touchdown.n1[0]<75);
 assert.ok(s.touchdown.n1[1]>16&&s.touchdown.n1[1]<20);
 assert.ok(stop.remainingM>0);
 assert.ok(evidence.warning);
 assert.ok(evidence.reverseAt>0);
 assert.ok(evidence.maxTemp>650);
 assert.ok(evidence.releaseAt.filter(Boolean).length>0);
 assert.ok(evidence.releaseAt.filter(Boolean).every(t=>t>evidence.stoppedAt));
 const segment=recording.segments[0];
 assert.equal(segment.cx780ChannelVersion,1);
 const reverse=recording.sample(segment.id,evidence.reverseAt+.25);
 assert.ok(reverse.engines[0].reversePosition>.95);
 assert.equal(reverse.engines[1].reversePosition,0);
 assert.equal(reverse.engines[1].reverseFault,true);
 reverse.reverse=false;
 const sound=soundTargets(reverse);
 assert.ok(sound.engines[0].reverse>0);
 assert.equal(sound.engines[1].reverse,0);
 const final=recording.sample(segment.id,s.time);
 assert.ok(final.cx780.evacuation>.999);
 assert.equal(final.cx780.wheels[0].released,s.cx780.wheels[0].released);
 const opening=recording.sample(segment.id,2);
 assert.equal(opening.engines[0].master,true);
 assert.equal(opening.cx780.wheels[0].temperature,25);
 assert.equal(recording.sample(segment.id,s.time).cx780.evacuation,final.cx780.evacuation);

 const practice=restoreCheckpoint(s);
 assert.ok(practice.mission.practice);
 assert.equal(practice.result,null);
 assert.equal(practice.cx780.stage,'evac-ready');
 assert.ok(practice.cx780.wheels[0].temperature>650);
 assert.equal(practice.engines[0].master,false);
 assert.equal(practice.engines[0].fuelFlow,0);
 const progress=normalizeHistoricalProgress(null);
 const scored=recordHistoricalResult(progress,s);
 assert.equal(scored.records['history-cx780:challenge:1'].bestScore,s.result.score);
 assert.deepEqual(normalizeHistoricalProgress(scored),scored);
 assert.equal(recordHistoricalResult(scored,{...practice,result:s.result}),scored);
 assert.equal(newCx780().cx780.wheels[0].temperature,25);
});

test('no brakes overruns, gear omission fails, early isolation can still land, and releasing the park brake interrupts evacuation',()=>{
 const overrun=flyCx780({noBrakes:true}).s;
 assert.equal(overrun.cx780.failure,'overrun');
 assert.ok(overrun.cx780.remainingM<0);
 assert.ok(overrun.airData.groundSpeed>5);
 assert.equal(flyCx780({suppressGear:true}).s.cx780.failure,'gear');
 const early=flyCx780({cutRight:true,stopOnly:true});
 assert.equal(early.s.result,null);
 assert.ok(early.stop.remainingM>0);
 assert.ok(early.s.touchdown.n1[1]<15);
 assert.equal(flyCx780({interrupt:true}).s.cx780.failure,'evac-interrupted');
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
 const reference=flyCx780({stopOnly:true});
 const alternate=flyCx780({stopOnly:true,wind:{speedKt:10,directionDeg:130}});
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
