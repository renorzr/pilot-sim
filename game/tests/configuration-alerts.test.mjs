import test from 'node:test';
import assert from 'node:assert/strict';
import {aircraftRegistry,aircraftDefinition} from '../src/aircraft/registry.js';
import {takeoffFlapsReady} from '../src/aircraft/flaps.js';
import {stepConfiguration} from '../src/sim/configuration.js';
import {updateFlightAlerts} from '../src/sim/alerts.js';
import {FT,KT,advanceFlight,beginGoAround,confirmAction,createFlight,restoreCheckpoint,saveCheckpoint,setDetent,setLever,stepFlaps,toggleGear} from '../src/flight.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {AlertAudio,audibleAlert,alertWave} from '../src/audio/alerts.js';
import {t} from '../src/i18n/index.js';

const config=s=>updateFlightAlerts(s).items.filter(v=>v.configuration);
const keys=s=>config(s).map(v=>v.key.slice(7)).sort();
function rig(){
 const node=()=>({gain:{},connect(){},disconnect(){}});
 const audio=new AlertAudio({createGain:node,createBuffer:(_,n,rate)=>({duration:n/rate,getChannelData:()=>new Float32Array(n)}),
  createBufferSource:()=>({...node(),playbackRate:{},start(){},stop(){this.onended();}})},node());
 return audio;
}
function surfaces(s,index){
 s.flaps=s.flapPosition=index;
 const rule=aircraftDefinition(s).flaps.confOne;
 if(rule)s.slatAngle=rule.slatDegrees[index];
}
function approach(d,ft=200){
 const s=createFlight('landing',{aircraft:d.defaultAppearance});
 s.y=d.airframe.referenceHeight+ft/FT;s.autoThrustActive=false;s.throttle=0;s.airData.ias=140/KT;
 s.flightDirector=false;s.landingChecklistConfirmed=false;
 return s;
}

for(const d of aircraftRegistry.list()){
 const classic=d.id==='737-300',name=d.id+' v'+d.version,f=d.flaps;
 const approved=d.family==='b747'?['5','10','20']:classic?d.version===1?['5','15']:['1','5','15']:['1','2','3'];
 test(name+' ground power, every handle position, actual travel, jam, rollback and no thrust intervention',()=>{
  const s=createFlight('takeoff',{aircraft:d.defaultAppearance});
  s.flightDirector=false;s.spoilersArmed=true;s.controls.rudderTrim=1;
  assert.equal(aircraftDefinition(s),d);
  for(const v of [0,.18,.78,.8499,.85,.9,.96,1]){
   setLever(s,v);advanceFlight(s,{brake:true},.01);
   assert.equal(s.throttle,v);assert.equal(keys(s).includes('selection'),v>=.85);
  }
  setDetent(s,'IDLE');assert.deepEqual(keys(s),[]);
  if(!classic){setDetent(s,'FLX');assert(keys(s).includes('selection'));}
  setDetent(s,'TOGA');assert(keys(s).includes('leading'));
  for(const [i,label] of f.labels.entries()){
   surfaces(s,i);assert.equal(takeoffFlapsReady(s),approved.includes(label));
   assert.equal(keys(s).length===0,approved.includes(label),label);
  }
  surfaces(s,0);
  const index=f.labels.indexOf(classic||d.family==='b747'?'5':'1');
  for(let i=0;i<index;i++)assert(stepFlaps(s));
  stepConfiguration(s,.02);assert.deepEqual(keys(s),['leading','position']);
  s.flightEnvelope.flapJam=s.flapPosition;stepConfiguration(s,20);assert(keys(s).includes('jam'));
  s.flightEnvelope.flapJam=null;stepConfiguration(s,20);assert.deepEqual(keys(s),[]);
  if(f.confOne){s.slatAngle-=1;assert.deepEqual(keys(s),['leading']);stepConfiguration(s,1);}
  s.spoilersDeployed=true;assert.deepEqual(keys(s),['speedbrake']);
  setDetent(s,'IDLE');assert.deepEqual(keys(s),[]);
  s.engines[0].lever=.9;assert.deepEqual(keys(s),['speedbrake']);
  s.reverse=true;assert.deepEqual(keys(s),[]);
  s.reverse=false;s.airborne=true;s.verticalSpeed=2;s.gear=false;s.gearPosition=0;assert.deepEqual(keys(s),[]);
 });
 test(name+' landing gear, GPWS boundaries, actual flaps, go-around and independent warnings with assistance off',()=>{
  const s=approach(d),audio=rig();
  for(const index of f.landingConfigurations){
   s.landingConfig=index;surfaces(s,index);
   assert.deepEqual(keys(s),[]);
  }
  assert.deepEqual(keys(s),[]);
  s.gear=false;s.gearPosition=0;assert.deepEqual(keys(s),['gear-up','low-gear']);
  s.airline={eventPlan:{events:[{id:'gust-1',type:'gust',status:'active'}],revision:1}};
  s.mission={triggered:true,fault:{active:true,type:'hydraulic'},acknowledged:false};
  s.engines[0].status='failed';s.stallWarning.active=true;s.terrain.level=2;
  const items=config(s);
  assert.equal(items.find(v=>v.key==='config-gear-up').sound,classic?'gearHorn':'master');
  for(const v of items)assert.doesNotMatch(t(v.label,'en'),/\p{Script=Han}/u);
  confirmAction(s);assert(items.every(v=>!v.silenced));
  audio.update(s,true);confirmAction(s);confirmAction(s);
  assert(items.find(v=>v.sound!=='gear').silenced);
  assert(!items.find(v=>v.sound==='gear').silenced,'decoding speech must remain pending');
  audio.buffers.gear={duration:1.2};s.time=1.7;audio.update(s,true);
  assert(audio.stats().sounds.includes('gear'));confirmAction(s);
  assert(items.every(v=>v.silenced));assert(!s.landingChecklistConfirmed&&!s.mission.acknowledged);
  assert(s.stallWarning.active&&s.terrain.level===2&&s.alerts.items.every(v=>!v.acknowledged));
  assert.equal(s.airline.eventPlan.events[0].acknowledgedAt,undefined);
  assert.equal(s.throttle,0);const starts=audio.stats().starts;
  for(const v of audio.sources.values())v.source?.onended();
  s.time+=60;audio.update(s,true);assert.equal(audio.stats().starts,starts);assert(!audio.stats().active);
  assert.deepEqual(keys(s),['gear-up','low-gear']);
  s.gear=true;s.gearPosition=.6;assert.deepEqual(keys(s),['gear-unlocked','low-gear']);
  assert(config(s).find(v=>v.sound==='gear').silenced);
  assert(!config(s).find(v=>v.sound!=='gear').silenced);
  s.gearPosition=1;assert.deepEqual(keys(s),[]);
  s.flapPosition=.7;assert.deepEqual(keys(s),['low-flaps']);
  s.airData.ias=(classic||d.family==='a330'?159:160)/KT;assert.deepEqual(keys(s),[]);
  s.airData.ias=145/KT;s.y=d.airframe.referenceHeight+246/FT;assert.deepEqual(keys(s),[]);
  s.y=d.airframe.referenceHeight+244/FT;assert.deepEqual(keys(s),['low-flaps']);
  s.gearPosition=.4;s.airData.ias=190/KT;assert(!keys(s).includes('low-gear'));
  s.airData.ias=189/KT;s.y=d.airframe.referenceHeight+501/FT;assert(!keys(s).includes('low-gear'));
  s.y=d.airframe.referenceHeight+499/FT;assert(keys(s).includes('low-gear'));
  s.y=d.airframe.referenceHeight+25/FT;assert(!keys(s).includes('low-gear'));
  s.y=d.airframe.referenceHeight+200/FT;s.goAround=true;assert.deepEqual(keys(s),[]);
  s.goAround=false;assert(config(s).every(v=>!v.silenced));audio.update(s,true);assert(audio.stats().sounds.includes('gear'));
  audio.dispose();
 });
 test(name+' power and flap logic is independent of the Mode 4 speed gate',()=>{
  const s=approach(d,700);s.gear=false;s.gearPosition=0;s.airData.ias=195/KT;s.throttle=.78;
  surfaces(s,1);assert.deepEqual(keys(s),[]);
  s.engines[0].lever=.1;assert.deepEqual(keys(s),classic?['gear-up']:[]);
  s.throttle=.1;assert.deepEqual(keys(s),d.engines.length===4?[]:['gear-up']);
  if(classic){
   surfaces(s,f.labels.indexOf('15'));s.engines[0].lever=null;s.throttle=.36;assert.deepEqual(keys(s),['gear-up']);
   s.throttle=.5;assert.deepEqual(keys(s),[]);surfaces(s,f.labels.indexOf('25'));assert.deepEqual(keys(s),['gear-up']);
  }else{
   s.y=d.airframe.referenceHeight+751/FT;assert.deepEqual(keys(s),[]);
   s.y=d.airframe.referenceHeight+749/FT;s.throttle=.78;s.flaps=2;
   assert.deepEqual(keys(s),d.family==='a330'?['gear-up']:[]);
   s.flaps=3;assert.deepEqual(keys(s),['gear-up']);
   s.engines[1].lever=1;assert.deepEqual(keys(s),d.family==='a330'?[]:['gear-up']);
   if(d.engines.length===4){s.engines[2].lever=1;assert.deepEqual(keys(s),[]);}
   s.flaps=4;assert.deepEqual(keys(s),d.engines.length===4?[]:['gear-up']);
  }
  beginGoAround(s);assert.deepEqual(keys(s),[]);
 });
}

test('actual brake adapters do not substitute wheel braking, rudder trim, or spoiler arming',()=>{
 for(const key of ['cx780','sichuan','qf32']){
  const s=createFlight('takeoff');s[key]={parkBrake:true};s.throttle=1;surfaces(s,2);
  assert.deepEqual(keys(s),['parking']);s[key].parkBrake=false;
  if(key==='cx780'){s.cx780.speedBrakePosition=.3;assert.deepEqual(keys(s),['speedbrake']);}
 }
});
test('a new cause sounds independently, C preserves concurrent engine and envelope alerts across seeks and retry',()=>{
 const s=createFlight('takeoff'),audio=rig(),r=new FlightRecording();
 s.time=1;s.throttle=1;s.engines[0].status='failed';
 s.flightEnvelope.conditions=[{key:'envelope-overspeed',level:'warning',priority:90,repeat:3}];
 const before=config(s);r.observe(s);audio.update(s,true);assert.deepEqual(audio.stats().sounds,['envelope-overspeed','master']);
 s.time=1.2;confirmAction(s);r.observe(s);assert(before.every(v=>v.silenced));
 assert(s.alerts.items.every(v=>!v.acknowledged));
 s.time=2;saveCheckpoint(s,'config');r.observe(s);s.spoilersDeployed=true;config(s);audio.update(s,true);
 assert.equal(audio.stats().starts,3);assert.equal(audibleAlert(s).item.key,'config-speedbrake');
 s.time=3;s.throttle=0;config(s);r.observe(s);
 s.time=4;s.throttle=1;config(s);audio.update(s,true);r.observe(s);
 assert(config(s).every(v=>!v.silenced&&v.soundedAt===4));
 const restored=restoreCheckpoint(s);assert(config(restored).every(v=>v.silenced));
 assert.equal(r.sample(0,3.5).alerts.items.some(v=>v.configuration),false);
 assert(r.sample(0,1.4).alerts.items.filter(v=>v.configuration).every(v=>v.silenced));
 assert(r.sample(0,4).alerts.items.filter(v=>v.configuration).every(v=>!v.silenced));
 restored.throttle=0;config(restored);restored.throttle=1;assert(config(restored).every(v=>!v.silenced));
 audio.dispose();
});
test('1549 final water approach uses the ordinary terrain-relative rules, including with engines failed',()=>{
 const s=createFlight(null,{levelId:'history-us1549',historical:{mode:'challenge',practice:true,finalApproach:true}});
 advanceFlight(s,{},.01);
 const normal=approach(aircraftDefinition(s),300);surfaces(normal,2);
 normal.gear=false;normal.gearPosition=0;normal.engines.forEach(e=>e.status='failed');
 assert.deepEqual(keys(s),['gear-up','low-gear']);assert.deepEqual(keys(s),keys(normal));
 const audio=rig();audio.buffers.gear={duration:1.2};audio.update(s,true);confirmAction(s);
 assert.equal(audibleAlert(s).item.key,'dual-engine');
 assert(!s.alerts.items.find(v=>v.key==='dual-engine').acknowledged);
 audio.dispose();
});

for(const d of aircraftRegistry.list()){
 test(d.id+' v'+d.version+' integrated rollout, clean approach and moving gear with actual controls',()=>{
  const options={aircraft:d.defaultAppearance,operationsSeed:42};
  const departure=createFlight('takeoff',options),audio=rig();
  setDetent(departure,'TOGA');advanceFlight(departure,{brake:true},.01);
  audio.update(departure,true);
  assert(audio.stats().sounds.includes(d.id==='737-300'?'takeoffHorn':'master'));
  confirmAction(departure);setDetent(departure,'IDLE');advanceFlight(departure,{brake:true},.01);
  assert(!departure.alerts.items.some(v=>v.configuration));
  const index=d.flaps.labels.indexOf(d.id==='737-300'||d.family==='b747'?'5':'1');
  for(let i=0;i<index;i++)stepFlaps(departure);
  for(let i=0;i<200&&!takeoffFlapsReady(departure);i++)advanceFlight(departure,{brake:true},.05);
  assert(takeoffFlapsReady(departure));
  setDetent(departure,'TOGA');advanceFlight(departure,{},.05);
  assert(!departure.alerts.items.some(v=>v.configuration));
  const s=createFlight('landing',options);
  advanceFlight(s,{},.05);
  assert(!s.alerts.items.some(v=>v.configuration));
  toggleGear(s);
  for(let i=0;i<10;i++)advanceFlight(s,{},.05);
  assert(s.alerts.items.some(v=>v.key==='config-gear-up'));
  toggleGear(s);advanceFlight(s,{},.05);assert(s.alerts.items.some(v=>v.key==='config-gear-unlocked'));
  for(let i=0;i<15;i++)advanceFlight(s,{},.05);
  assert(!s.alerts.items.some(v=>v.configuration));
  audio.dispose();
 });
}
test('Classic takeoff pulses have gaps while the gear horn sustains and the master chime is distinct',()=>{
 const samples=kind=>alertWave(24000,kind).data;
 const rms=(data,start,end)=>Math.sqrt(data.slice(24000*start,24000*end).reduce((n,v)=>n+v*v,0)/(24000*(end-start)));
 for(const kind of ['takeoffHorn','gearHorn','master']){
  const data=samples(kind);
  assert(rms(data,.05,.2)>.1&&rms(data,.55,.58)>.05);
  assert.equal(rms(data,.34,.4)>.1,kind!=='takeoffHorn');
  assert(data.every(v=>Number.isFinite(v)&&Math.abs(v)<.5));
 }
});

test('decoding starts a pending GPWS cue between slow frames, never after pause, expiry or a new activation',async t=>{
 t.mock.method(globalThis,'fetch',async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}));
 for(const action of ['confirm','pause','clear','replace']){
  const s=approach(aircraftDefinition()),audio=rig();
  s.gear=false;s.gearPosition=0;config(s);
  const decoded=Promise.withResolvers();
  audio.context.decodeAudioData=()=>decoded.promise;
  const ready=audio.loadVoice('gear');
  audio.update(s,true);
  if(action==='confirm')confirmAction(s);
  if(action==='pause')audio.pause();
  if(action==='clear'||action==='replace'){
   s.gearPosition=1;config(s);
   if(action==='replace'){s.gearPosition=0;config(s);}
  }
  decoded.resolve({duration:1.2});await ready;
  assert.equal(audio.stats().sounds.includes('gear'),action==='confirm');
  if(action==='confirm'){
   confirmAction(s);assert(config(s).every(v=>v.silenced));
   assert.equal(audio.stats().starts,2);
  }
  audio.dispose();
 }
});
