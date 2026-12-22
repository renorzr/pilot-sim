import test from 'node:test';
import assert from 'node:assert/strict';
import {ALL_MISSIONS} from '../src/missions/catalog.js';
import {advanceSimulation,createFlight,saveCheckpoint,restoreCheckpoint} from '../src/flight.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {G,massOf} from '../src/sim/constants.js';
import {activeOffField,interval,landingStrip,surfaceAt,sweepStrip} from '../src/history/off-field-surface.js';
import {integrateOffField} from '../src/history/off-field-landing.js';

import {farm,levee,ural178,taca110} from './helpers/off-field-layouts.mjs';

function fixture(strip,{gear=false,x=0,z=0,roll=0,pitch=.025,sink=1,forward=55,side=0}={}){
 const s=createFlight('landing',{operationsSeed:1});
 Object.assign(s,{x,z,roll,pitch,y:surfaceAt(strip,x,z).height+(gear?3.6:2.4),
  gear,gearPosition:Number(gear),brake:true,velocity:{x:side,y:-sink,z:-forward}});
 saveCheckpoint(s,'近地');
 return s;
}
function run(s,strip,obstacles=[],recording,layout=strip===farm?ural178:taca110){
 const force={x:0,y:-G*massOf(s),z:0};
 recording?.observe(s);
 for(let i=0;i<5000&&!s.result;i++){
  s.time+=.01;
  integrateOffField(s,force,.01,{...layout,strip,obstacles});
  recording?.observe(s);
 }
 return s;
}
test('farmland belly stop, checkpoint retry and replay',()=>{
 const s=fixture(farm),rec=new FlightRecording();
 run(s,farm,[],rec);
 assert.equal(s.result?.outcome,'stopped');
 assert.ok(s.offField.stable>=1.5&&s.offField.supported&&s.offField.damage>0);
 assert.ok(s.z< -250&&s.z> -800);
 assert.ok(!s.offField.touchdown.part.includes('Gear'));
 const retry=restoreCheckpoint(s);
 assert.equal(retry.offField,undefined);
 rec.retry(retry);
 run(retry,farm,[],rec);
 for(const other of [retry,rec.sample(0,s.time),rec.sample(1,s.time)]){
  assert.equal(other.z,s.z);
  assert.deepEqual(other.offField,s.offField);
  assert.deepEqual(other.result,s.result);
 }
});

test('gear on both surfaces responds to braking and rolling resistance',()=>{
 const stops=[];
 for(const strip of [farm,levee]){
  const s=run(fixture(strip,{gear:true}),strip);
  assert.equal(s.result?.outcome,'stopped');
  assert.match(s.offField.touchdown.part,/Gear/);
  assert.ok(s.runwayContact.supported);
  assert.ok(Object.values(s.runwayContact.compression).some(n=>n>0));
  stops.push(-s.z);
 }
 assert.ok(stops[1]>stops[0]);
 const unbraked=fixture(farm,{gear:true});
 unbraked.brake=false;
 run(unbraked,farm);
 assert.ok(-unbraked.z>stops[0]*2);
});

test('slope normals move the airframe downhill and leave the levee',()=>{
 for(const sign of [-1,1]){
  const s=run(fixture(levee,{x:sign*22,roll:sign*.19,side:sign*9}),levee);
  assert.equal(s.result?.outcome,'excursion');
  assert.equal(s.offField.hazard,'water');
  assert.ok(Math.abs(s.x-sign*30)<1e-6);
  assert.ok(s.offField.touchdown.normal.x*sign>0);
 }
});
test('hard impact retains incoming sink before suspension response',()=>{
 for(const gear of [true,false]){
  const s=run(fixture(farm,{gear,sink:9,pitch:.04}),farm);
  assert.equal(s.result?.outcome,'hard');
  assert.ok(s.offField.touchdown.normalSpeed< -8);
  assert.equal(s.offField.damage,1);
 }
});
const wall=cz=>({id:'wall',cx:0,cz,angle:0,width:50,depth:.01,baseY:0,topY:10});
test('a thin obstacle during slide wins before the far edge',()=>{
 const s=run(fixture(levee,{z:-2200}),levee,[wall(-2300)]);
 assert.equal(s.result?.outcome,'obstacle');
 assert.equal(s.offField.obstacleId,'wall');
 assert.ok(s.offField.touchdown.time<s.offField.endTime);
 const exit=run(fixture(levee,{z:-2200}),levee,[wall(-2450)]);
 assert.equal(exit.result?.outcome,'excursion');
 assert.equal(exit.z,-2400);
});
test('coarse sweep intersects both slopes even with both endpoints outside',()=>{
 const hit=sweepStrip(levee,{x:-60,y:2,z:0},{x:60,y:2,z:0});
 assert.ok(Math.abs(hit.fraction-39/120)<1e-12);
 for(const face of levee.faces)for(const point of face.corners)
  assert.equal(surfaceAt(levee,point.x,point.z).height,point.y);
});

test('fixed flight ticks route only a bound historical layout within its strip',t=>{
 const strip=landingStrip({id:'test-strip',material:'farmland',minZ:-2000,maxZ:200,profile:[[400,0],[600,0]]});
 const offField={...ural178,levelId:'test-off-field',strip};
 const level={id:offField.levelId,airportId:'training',kind:'off-field',stage:'history',mode:'landing',offField};
 ALL_MISSIONS.push(level);
 t.after(()=>ALL_MISSIONS.splice(ALL_MISSIONS.indexOf(level),1));
 const s=createFlight('landing',{levelId:level.id,operationsSeed:2,weather:{wind:{speedKt:0}}});
 Object.assign(s,{x:500,y:2.35,z:0,gear:false,gearPosition:0,autoThrust:false,throttle:0,
  pitch:.02,velocity:{x:0,y:-1,z:-55}});
 assert.equal(activeOffField(s,offField,.01),true);
 for(const invalid of [{id:'fixture/v2'},{levelId:'history-us1549'},{airportId:'us1549'}])
  assert.equal(activeOffField(s,{...offField,...invalid},.01),false);
 assert.equal(activeOffField({...s,airportLayout:{layoutId:'uubw/2019-v2'}},offField,.01),false);
 assert.equal(activeOffField({...s,y:1000},offField,.01),false);
 assert.equal(activeOffField({...s,x:0},{...offField,strip:farm},.01),false);
 assert.equal(activeOffField({...s,x:300},offField,.01),false);
 assert.equal(activeOffField({...s,mission:undefined},offField,.01),false);
 saveCheckpoint(s,'近地');
 const rec=new FlightRecording();
 const fly=(state,dt)=>{
  rec.observe(state);
  while(!state.result&&state.time<40)advanceSimulation(state,{},dt,{onStep:v=>rec.observe(v)});
  assert.equal(state.result?.outcome,'stopped');
 };
 fly(s,.01);
 const retry=restoreCheckpoint(s);
 rec.retry(retry);
 fly(retry,.1);
 assert.equal(retry.z,s.z);
 assert.deepEqual(retry.offField,s.offField);
 assert.deepEqual(rec.sample(1,s.time).offField,s.offField);
});

for(const [outcome,options,obstacles] of [
 ['hard',{sink:8,gear:true},[]],
 ['excursion',{z:-2370},[]],
 ['obstacle',{z:-2100},[wall(-2200)]]
])test(outcome+' replays the impact tick without leaking it into the retry',()=>{
 const rec=new FlightRecording(),s=run(fixture(levee,options),levee,obstacles,rec);
 assert.equal(s.result?.outcome,outcome);
 const retry=restoreCheckpoint(s);
 rec.retry(retry);
 assert.equal(rec.sample(1,retry.time).offField,undefined);
 run(retry,levee,obstacles,rec);
 for(const other of [retry,rec.sample(0,s.time),rec.sample(1,s.time)]){
  assert.equal(other.x,s.x);assert.equal(other.z,s.z);
  assert.deepEqual(other.offField,s.offField);
  assert.deepEqual(other.impact,s.impact);
  assert.deepEqual(other.result,s.result);
 }
 assert.equal(rec.sample(1,s.time-.01).result,null);
});

test('insufficient support resets the stop timer',()=>{
 const s=fixture(levee,{forward:0,sink:0});
 s.offField={touchdown:{time:0},damage:0,stable:1.499};
 s.time=.01;
 integrateOffField(s,{x:0,y:0,z:0},.01,{strip:levee});
 assert.equal(s.result,null);
 assert.equal(s.offField.stable,0);
});

test('a ditch and an indexed obstacle in one step settle in chronological order',()=>{
 for(const earlier of [true,false]){
  const s=fixture(farm,{z:-2050});
  const layout={...ural178,sweepObstacles:(a,b)=>{
   // The scene index returns a hit just before or after the ditch lip.
   if(a.z<=-2100||b.z> -2100)return null;
   const fraction=(-2100-a.z)/(b.z-a.z);
   return {fraction:earlier?fraction/2:(1+fraction)/2,obstacleId:'fence'};
  }};
  run(s,farm,[],undefined,layout);
  assert.equal(s.result?.outcome,earlier?'obstacle':'excursion');
  if(earlier)assert.equal(s.offField.obstacleId,'fence');
  else{
   assert.equal(s.offField.hazard,'ditch');
   assert.equal(s.z,-2100);
  }
 }
});

test('a scene can supply its own sampled surface and continuous sweep',()=>{
 let samples=0,sweeps=0;
 const strip={id:'survey-fixture/v1',material:'farmland',ceiling:0,
  sample(x,z){samples++;return surfaceAt(farm,x,z);},
  sweep(a,b){sweeps++;return sweepStrip(farm,a,b);},
  interval(a,b){return interval(farm,a,b);}
 };
 const s=run(fixture(strip,{forward:18}),strip,[],undefined,ural178);
 assert.equal(s.result?.outcome,'stopped');
 assert.equal(s.offField.layoutId,'uubw/2019-v1');
 assert.ok(samples>1&&sweeps>1);
});

test('lateral slope and bank change normal speed, drift and damage',()=>{
 const tilted=landingStrip({id:'tilt/v1',material:'farmland',minZ:-2400,maxZ:100,
  profile:[[-200,12],[200,-12]]});
 const flat=run(fixture(farm),farm),s=run(fixture(tilted,{roll:.06}),tilted,[],undefined,ural178);
 assert.ok(s.x>flat.x+1);
 assert.equal(s.result?.outcome,'stopped');
 const banked=run(fixture(farm,{roll:.17}),farm);
 assert.ok(banked.offField.damage>flat.offField.damage);
 const cross=run(fixture(tilted,{side:4,roll:.06}),tilted,[],undefined,ural178);
 assert.notEqual(cross.offField.touchdown.normalSpeed,s.offField.touchdown.normalSpeed);
});

test('wheel loads retain gear identity in a field with contact recording enabled',async()=>{
 const {recordContact}=await import('../src/history/ural178/contact-trail.js');
 const s=fixture(farm,{gear:true});
 const groups=new Set();
 run(s,farm,[],null,{...ural178,recordContact(...args){
  recordContact(...args);
  for(const hit of s.offField.contacts)groups.add(hit.key);
 }});
 assert.ok([...groups].filter(key=>key.startsWith('wheel:')).length>=3);
});
