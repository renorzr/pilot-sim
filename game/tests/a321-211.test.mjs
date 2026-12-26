import test from 'node:test';
import {SEA_LEVEL_DENSITY} from '../src/sim/constants.js';
import assert from 'node:assert/strict';
import {flightLimits} from '../src/sim/flight-envelope.js';
import {createFlight,restoreCheckpoint,minimumSelectableSpeed} from '../src/flight.js';
import {runwayFixture} from './helpers/runway-fixture.mjs';
import {flySelectedAircraft} from './helpers/selected-aircraft-pilot.mjs';
import {stepEngines} from '../src/sim/engines.js';
import {sweptRunwayBody} from '../src/sim/runway-contact.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {aircraftIdentity,aircraftResources} from '../src/aircraft/catalog.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {readAirlineAppearance,saveAirlineAppearance} from '../src/missions/aircraft-selection.js';

const model='a321-211',d=aircraftDefinition(model);
const close=(a,b,key)=>assert(Math.abs(a-b)<Math.max(.00001,Math.abs(b)*1e-6),key+' '+a+' vs '+b);
test('VQ-BOZ shares the A320 panel and pins independent assets and wheel stations',()=>{
 assert.equal(d.cockpit.adapter,'a320-v1');
 assert.equal(d.cockpit.fcuLayout,aircraftDefinition('a320').cockpit.fcuLayout);
 const values=new Map(),store={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 saveAirlineAppearance(store,d.defaultAppearance);
 const a=readAirlineAppearance(store,model);
 assert.equal(aircraftIdentity(a),'a321-211:1:2:wingtip-fence:ural-vq-boz-2019:1:a321-211-uv1');
 for(const size of [2048,4096])assert.equal(aircraftResources(a,size).paint.width,size);
 const {main,nose}=d.geometry.contacts;
 close(main[0].z-nose[0].z,16.9,'wheelbase');
 close(main[2].x-main[0].x,7.59,'track');
 const s=runwayFixture({model});
 const up={...s,gearPosition:0,gear:false};
 for(const [pitch,part] of [[0,'engine'],[.26,'tail']]){
  const hit=sweptRunwayBody({...up,pitch,y:10},{...up,pitch,y:0});
  assert(hit?.part.startsWith(part),hit?.part);
 }
 const legacy=runwayFixture(),r=new FlightRecording();delete legacy.aircraft;r.observe(legacy);
 assert.equal(aircraftDefinition(r.sample(0,legacy.time)).id,'a320');
});
for(const [left,right,failed] of [[1,1],[.4,1],[1,0,true],[.3,.5]])test('A321 independent thrust, yaw, N1 and recording '+left+'/'+right,()=>{
 const s=runwayFixture({model});
 s.throttle=1;s.autoThrust=false;
 s.engines[0].health=left;s.engines[1].health=right;
 if(failed)s.engines[1].status='failed';
 for(let i=0;i<500;i++)stepEngines(s,0,.1);
 const [l,r]=s.engines;
 const rated=146800*(s.airData.density/SEA_LEVEL_DENSITY)**.7;
 close(l.thrustN,rated*left,'left');close(r.thrustN,rated*right,'right');
 close(s.propulsion.asymmetricMoment,(l.thrustN-r.thrustN)*5.35,'moment');
 close(l.n1,99,'N1');if(failed)assert(r.n1<13);
 const recording=new FlightRecording();recording.observe(s);
 const frame=recording.sample(0,s.time);
 for(const key of Object.keys(d.defaultAppearance))assert.equal(frame.aircraft[key],s.aircraft[key],key);
 for(const key of ['gearPosition','pitch','roll','y'])close(frame[key],s[key],key);
 for(const e of s.engines){
  const f=frame.engines[e.id];assert.equal(f.status,e.status);
  for(const key of ['health','command','spool','n1','thrustN','maxThrustN'])close(f[key],e[key],key);
 }
});
test('A321 ordinary route retains VQ-BOZ across departure, arrival and retry',()=>{
 const s=createFlight(null,{levelId:'pkx-hgh',randomEvents:false,aircraft:{model}});
 flySelectedAircraft(s);
 assert(s.result?.levelCleared,s.result?.title+' '+s.result?.reason+' '+s.time);
 for(const flight of [s,restoreCheckpoint(s)])assert.equal(aircraftIdentity(flight.aircraft),aircraftIdentity(d.defaultAppearance));
});
test('A321 replay preserves gear travel, contact pose and compression',()=>{
 const s=runwayFixture({model}),r=new FlightRecording();
 assert(d.geometry.runwayContact.body.some(p=>p.id.startsWith('belly-keel')&&p.y<-1.16));
 for(const [i,position] of [1,.5,0].entries()){
  s.time=i*.1;s.gearPosition=position;s.gear=i===0;s.pitch=.07*i;s.roll=-.03*i;s.y+=i;
  s.runwayContact.compression.MainGear_L=.1*position;
  r.observe(s);
  const f=r.sample(0,s.time);
  for(const key of ['gearPosition','pitch','roll','y'])close(f[key],s[key],key);
  assert.equal(f.gear,s.gear);
  for(const {id} of d.geometry.runwayContact.groups)close(f.runwayContact.compression[id],s.runwayContact.compression[id],id);
 }
});
test('A321 instrument limits use actual flap positions and landing speed',()=>{
 const s=runwayFixture({model,mode:'landing'});
 assert.equal(s.vapp,148);
 assert.equal(minimumSelectableSpeed(s),143);
 s.flapPosition=0;s.slatAngle=18;assert.equal(flightLimits(s).flapKt,235);
 for(const [i,limit] of [225,215,195,190].entries()){
  s.slatAngle=d.flaps.confOne.slatDegrees[i+1];
  s.flapPosition=i+1;
  assert.equal(flightLimits(s).maxKt,limit);
 }
});
