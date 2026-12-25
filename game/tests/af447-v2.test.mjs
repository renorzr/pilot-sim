import {airbusFcu} from '../src/aircraft/airbus-fcu.js';
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {createFlight,advanceFlight,setMotion,confirmAction,KT,RAD} from '../src/flight.js';
import {indicatedAirspeed,indicatedSpeedValid,updateAirDataSensors} from '../src/sim/air-data-sensors.js';
import {refreshAirData,liftIntegrity} from '../src/sim/aerodynamics.js';
import {updateFlightEnvelope,flightLimits} from '../src/sim/flight-envelope.js';
import {updateStallWarning} from '../src/sim/stall-warning.js';
import {stepAttitude} from '../src/sim/controls.js';import {assessAf447} from '../src/history/af447/assessment.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {AF447_CHALLENGE_SNAPSHOT,AF447_PRESETS} from '../src/history/af447/profile.js';
import {candidate,trajectory} from '../../ops/calibrate-af447.mjs';
import {recoveryPilot} from './helpers/af447-pilot.mjs';
import {createVisibleRecoveryPilot,visibleObservation} from './helpers/af447-visible-pilot.mjs';
import {setRadioLanguage} from '../src/comms/radio.js';import {queueAf447} from '../src/history/af447/media.js';
const make=(mode='challenge')=>createFlight(null,{levelId:'history-af447',af447:{mode}});
test('full challenge snapshot reproduces continuous erroneous flight; derived forces and weather agree',()=>{
 const generated=candidate(15),s=make();for(const key of Object.keys(AF447_CHALLENGE_SNAPSHOT)){assert.deepEqual(generated[key],AF447_CHALLENGE_SNAPSHOT[key],key);}
 for(const key of ['alpha','ias','gamma','q','lift','drag'])assert(Math.abs(s.airData[key]-generated.airData[key])<1e-7,key);
 assert.equal(s.time,0);assert.equal(s.af447.stableSeconds,0);assert.equal(s.airDataSensors.age,AF447_PRESETS.challenge.sensorAge);
});
for(const mode of ['guided','challenge'])for(const gain of [.6,1])test(`${mode}: recovery using only visible instruments, gain ${gain}`,()=>{
 const s=make(mode),pilot=createVisibleRecoveryPilot({gain});for(let i=0;i<14000&&!s.result;i++)advanceFlight(s,pilot(visibleObservation(s)),.01);
 assert(s.result?.success);assert(s.airDataSensors.phase==='unreliable');assert.notEqual(indicatedAirspeed(s),s.speed);assert(s.y>5000);assert.equal(s.radio.active,null);assert.equal(s.radio.pending.length,0);
});
for(const interval of [.25,.5,1])test(`visible feedback tolerates ${interval}s observation intervals with real held input`,()=>{
 const s=make(),pilot=createVisibleRecoveryPilot();let input,next=0;
 for(let i=0;i<15000&&!s.result;i++){if(s.time>=next){input=pilot(visibleObservation(s));next=s.time+interval;}advanceFlight(s,input,.01);}
 assert(s.result?.success);assert(s.y>5000);assert(s.flightEnvelope.damage.structure<.12);
});
test('delays spend actual height; long delay and early pull fail through ocean impact',()=>{
 const results=[0,5,15,30,45,60].map(delay=>trajectory({delay}));
 for(let i=1;i<5;i++){assert(results[i].success);assert(results[i].minimumAltitude<results[i-1].minimumAltitude-700);assert(results[i].damage>results[i-1].damage);}
 assert(!results[5].success);assert.equal(results[5].reason,'water');const early=trajectory({wrong:s=>s.time<30?recoveryPilot(s):{pitch:1,throttle:1}});assert.equal(early.reason,'water');assert(early.stallEntries>=2,'premature pull-up must physically re-stall');
});
test('missing, NaN and invalid selected measurements fail closed in live and old replay frames',()=>{
 for(const sensors of [undefined,{sources:[]},{selected:0,sources:[{ias:NaN,valid:true}]},{sources:[{ias:42,valid:false}]}]){const s=make();s.airDataSensors=sensors;assert(!indicatedSpeedValid(s));updateStallWarning(s,.01,()=>{});assert(!s.stallWarning.available);if(!Number.isFinite(sensors?.sources?.[0]?.ias))assert(Number.isNaN(indicatedAirspeed(s)));}
 const s=make(),r=new FlightRecording();r.observe(s);delete r.segments[0].chunks[0].af447;const frame=r.sample(0,0);assert(!indicatedSpeedValid(frame));assert(Number.isNaN(indicatedAirspeed(frame)));
 const normal=createFlight('takeoff');assert.equal(indicatedAirspeed(normal),normal.speed);assert(indicatedSpeedValid(normal));
});
test('real motion silences then re-arms stall warning while distortion persists, silence never counts as recovery',()=>{
 const s=make();assert(s.airData.stalled);advanceFlight(s,{},.01);assert(!s.stallWarning.available);assert.equal(s.af447.stableSeconds,0);
 let sounded=false,silent=false;
 for(let i=0;i<4000&&!s.result;i++){
  advanceFlight(s,{pitch:-1,throttle:1},.01);
  if(s.airData.stalled&&!s.stallWarning.available){silent=true;assert.equal(s.af447.stableSeconds,0);}
  if(s.airData.stalled&&s.stallWarning.active){sounded=true;assert.equal(s.af447.stableSeconds,0);}
 }
 assert(silent&&sounded);assert.equal(s.airDataSensors.phase,'unreliable');
 // Availability can also return at an inaccurate value during continued stall.
 s.pitch=1;refreshAirData(s);s.airDataSensors.sources=[{ias:80/KT,valid:true,aoaValid:true,mach:.2}];updateStallWarning(s,.01,()=>{});assert(s.stallWarning.active);assert(s.airData.stalled);
 s.speed=20/KT;updateStallWarning(s,.01,()=>{});assert(s.stallWarning.active,'AF447 availability uses measurements, not hidden true IAS');
});
for(const altitude of [11000,2000])test(`real overspeed damage at ${altitude}m is independent of measurement, reduces lift/control and score`,()=>{
 const a=make('guided');a.y=altitude;a.pitch=.04;refreshAirData(a);const l=flightLimits(a);setMotion(a,{speed:(l.airframeKt+70)/KT,verticalSpeed:0});
 const b=structuredClone(a);a.airDataSensors.sources=[{ias:20,valid:false,aoaValid:false}];b.airDataSensors.sources=[{ias:600,valid:true,aoaValid:true}];
 for(let i=0;i<800;i++){updateFlightEnvelope(a,.01);updateFlightEnvelope(b,.01);}
 assert.deepEqual(a.flightEnvelope.damage,b.flightEnvelope.damage);assert(a.flightEnvelope.damage.structure>0);assert(altitude>5000?l.airframeKt<330:l.airframeKt===330);
 const damage=a.flightEnvelope.damage.structure;confirmAction(a);setMotion(a,{speed:240/KT});updateFlightEnvelope(a,.01);assert.equal(a.flightEnvelope.damage.structure,damage);
 const healthy=structuredClone(a);healthy.flightEnvelope.damage.structure=0;refreshAirData(a);refreshAirData(healthy);assert(liftIntegrity(a)<liftIntegrity(healthy));assert(a.airData.lift<healthy.airData.lift);assert(a.airData.drag>healthy.airData.drag);
 a.stickPitch=healthy.stickPitch=.7;a.pitchRate=healthy.pitchRate=0;stepAttitude(a,.05);stepAttitude(healthy,.05);assert(a.pitchRate<healthy.pitchRate);
 const score=s=>{s.result=null;s.pitch=.04;s.roll=0;setMotion(s,{speed:240/KT,verticalSpeed:0});s.systems.thrustLocked=false;s.af447.stableSeconds=19.99;assessAf447(s,.02);return s.result?.score;};assert(score(a)<score(healthy));
});
test('a real dive damages the aircraft; reverse seeking preserves damage and retry resets only the new attempt',()=>{
 const s=make(),r=new FlightRecording();r.observe(s);let damaged;
 for(let i=0;i<8000&&!s.result;i++){advanceFlight(s,{pitch:-1,throttle:1},.01);r.observe(s);if(s.flightEnvelope.damage.structure>.1&&!damaged)damaged=structuredClone(s);}
 assert(damaged);assert.equal(s.result?.reason,'water');
 for(const t of [damaged.time,0,damaged.time]){const frame=r.sample(0,t);assert(Math.abs(frame.flightEnvelope.damage.structure-(t?damaged.flightEnvelope.damage.structure:0))<1e-5);if(!indicatedSpeedValid(frame))assert.notEqual(indicatedAirspeed(frame),frame.speed);}
 const fresh=make();r.retry(fresh);assert.equal(fresh.flightEnvelope.damage.structure,0);assert.equal(fresh.af447.stableSeconds,0);assert.equal(fresh.airDataSensors.age,57);assert.equal(fresh.stickPitch,AF447_CHALLENGE_SNAPSHOT.stickPitch);assert(r.sample(0,damaged.time).flightEnvelope.damage.structure>.1);
});
test('terminal score includes the final force-integrated tick of load damage (isolated observation-window fixture)',()=>{
 const s=make('guided');s.y=2000;s.pitch=7.3*RAD;s.roll=0;s.systems.thrustLocked=false;
 s.flightEnvelope.damage.structure=.09;s.flightEnvelope.exposure.positiveLoad=2;setMotion(s,{speed:321/KT,verticalSpeed:0});s.af447.stableSeconds=19.99;
 const before=s.flightEnvelope.damage.structure;advanceFlight(s,{},.02);
 assert(s.result?.success);assert(s.flightEnvelope.damage.structure>before);
 assert.equal(s.result.score,Math.round(100-s.flightEnvelope.damage.structure*50));assert(s.result.score<Math.round(100-before*50));
});
test('no teaching radio can be queued, including after retries and language changes',()=>{
 for(const mode of ['guided','challenge'])for(const language of ['zh','en']){const s=make(mode);setRadioLanguage(s,language);for(const key of ['disconnect','airspeed','recognize','unload','recover','speed-back','stable'])assert.equal(queueAf447(s,key),false);assert.equal(s.radio.pending.length,0);assert.equal(s.radio.active,null);}
});
test('briefing owns teaching; flight panel, shared warning and HUD cannot expose true speed or a solution',async()=>{
 const panel=await readFile(new URL('../src/history/af447/Panel.jsx',import.meta.url),'utf8'),brief=panel.split('export function Af447Panel')[0],flight=panel.split('export function Af447Panel')[1].split('export function Af447Result')[0];
 for(const text of ['持续失真','降低迎角','响应延迟','20秒','IAS或Mach','告警静默'])assert(brief.includes(text),text);
 assert(!/stableSeconds|airData\.alpha|sources|降低迎角|af447Instruction/.test(flight));
 const hud=await readFile(new URL('../src/ExternalView.jsx',import.meta.url),'utf8');assert(hud.includes('indicatedSpeedValid(s)'));assert(!/s\.speed\s*\*\s*KT/.test(hud));
 for(const mode of ['guided','challenge'])assert.deepEqual(airbusFcu(make(mode)).spd,{digits:'---',dot:false});
});
