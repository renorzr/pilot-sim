import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {AIRPORTS,airportOf,airportRunwayId,runwayOptions,runwayOf} from '../src/airports/registry.js';
import {FlightCameraRig} from '../src/views/camera-rig.js';
import {createViewState} from '../src/views/view-state.js';
import {sampleClouds} from '../src/views/dynamic-clouds.js';
import {AIRLINE_ROUTES} from '../src/missions/catalog.js';
import {createFlight} from '../src/flight.js';
import {canPrepareDestination,createDestinationPreview} from '../src/views/destination-preparation.js';
import {createAirportWorldManager} from '../src/views/airport-world-manager.js';

const route=AIRLINE_ROUTES.find(r=>r.origin==='shuangliu'&&r.destination==='jfk');

test('destination previews warm a clear overview in the selected frame at every runway end',()=>{
 let count=0;
 for(const airport of AIRPORTS)for(const runway of runwayOptions(airport.id)){
  const id=airportRunwayId(airport.id,runway.id),preview=createDestinationPreview(id,{operationsSeed:170});
  assert.equal(preview.airportId,id);assert.equal(preview.runwayId,runway.id);
  const frame=airportOf(id),camera=new PerspectiveCamera(),rig=new FlightCameraRig(camera);
  rig.update(preview,createViewState('cockpit'),0,{cinematic:true,cinematicTime:0,airport:frame});
  assert.equal(rig.mode,'intro',id);
  const field=sampleClouds(preview,camera.position,frame,true);
  assert(field.mid<0&&field.inside===0&&field.blanket===0,id);
  assert.equal(preview.levelId,airport.id+'-landing');count++;
 }
 assert.equal(count,66);
});

test('Shuangliu to JFK preparation retains the aircraft, mass and landing configuration without changing flight',()=>{
 for(const model of ['a319','a320','a380']){
  const flight=createFlight(null,{levelId:route.id,aircraft:{model},runways:{shuangliu:'02R',jfk:'04L'}}),before=structuredClone(flight);
  const preview=createDestinationPreview(flight.airline.destination,flight);
  assert.equal(preview.airportId,'jfk@04L');assert.equal(preview.runwayId,'04L');
  assert.deepEqual(preview.aircraft,flight.aircraft);assert.equal(preview.weight,flight.weight);assert.equal(preview.landingConfig,flight.landingConfig);
  assert.equal(preview.weather.referenceHeading,runwayOf(preview).heading);
  assert.deepEqual(flight,before);
 }
});

test('JFK alternate-runway preparation advances 99 to 100 only after the real warm-up settles',async()=>{
 const document={createElement(){return{ownerDocument:document,style:{},setAttribute(){},appendChild(){},remove(){}};}},views=[];
 let finish;
 const textures=new Promise(resolve=>{finish=resolve;});
 const manager=createAirportWorldManager({host:document.createElement(),createWorld:(host,onReady,onError,id)=>{
  const view={id,onReady,updates:[],activations:0,disposed:false};views.push(view);
  return{update(state){view.updates.push(state.airportId);},settled:()=>textures,activate(){view.activations++;},dispose(){view.disposed=true;}};
 }});
 try{
  manager.useAirport('shuangliu');views[0].onReady();manager.prefetch('jfk@04L');views[1].onReady();
  const flight=createFlight(null,{levelId:route.id,runways:{jfk:'04L'}}),warming=manager.warmPrepared(createDestinationPreview(flight.airline.destination,flight),{});
  assert.equal(manager.prepared().progress.percent,99);assert(!manager.prepared().warmed);
  assert.deepEqual(views[1].updates,['jfk@04L']);assert.equal(manager.current().id,'shuangliu');assert.equal(views[1].activations,0);assert(!views[0].disposed);
  finish();await warming;
  assert.equal(manager.prepared().progress.percent,100);assert(manager.prepared().warmed);
  manager.useAirport('jfk@04L');assert(manager.ready());assert.equal(views[1].activations,1);assert(views[0].disposed);
  assert.deepEqual(views[1].updates,['jfk@04L','jfk@04L']);
 }finally{finish();manager.dispose();}
});

test('historical NYC preparation retains its dedicated event frame',()=>{
 assert.equal(createDestinationPreview('us1549').airportId,'us1549');
});

test('cancelled warm-up and late callbacks cannot publish or reclaim an active world',async()=>{
 const hosts=new Set(),contacts=new Set(),events=[],views=[];
 const document={createElement(){return{ownerDocument:document,style:{},setAttribute(){},appendChild(node){hosts.add(node);},remove(){hosts.delete(this);}};}};
 const finish=Promise.withResolvers();
 const report=value=>events.push(value);
 const manager=createAirportWorldManager({host:document.createElement(),onReady:report,onError:report,onProgress:report,onPrefetch:report,
  createWorld(host,ready,error,id,progress,{activate}){
   const view={ready,error,progress,update(){},settled:()=>finish.promise,activate(){contacts.add(id);},dispose(){contacts.delete(id);}};
   views.push(view);if(activate)view.activate();return view;
  }});
 manager.useAirport('jfk');views[0].ready();
 manager.prefetch('lga');views[1].ready();
 const warm=manager.warmPrepared({airportId:'lga'},{});
 assert.deepEqual([...contacts],['jfk']);
 manager.retainDestination(null);
 const count=events.length;
 views[1].progress({percent:100});views[1].error('late');views[1].ready();
 finish.resolve();await warm;
 assert.equal(events.length,count);assert.equal(hosts.size,1);
 assert(manager.ready());assert.deepEqual([...contacts],['jfk']);
 manager.dispose();views[0].error('late');views[0].ready();
 assert.equal(events.length,count);assert.equal(hosts.size,0);assert.equal(contacts.size,0);
});

test('retry after prepared airport takeover ignores stale callbacks and waits for replacement tiles',async()=>{
 const views=[],errors=[],progress=[],ready=[];
 const document={createElement(){return{ownerDocument:document,style:{},setAttribute(){},appendChild(){},remove(){}};}};
 const tiles=Promise.withResolvers();
 const manager=createAirportWorldManager({
  host:document.createElement(),onError:message=>errors.push(message),
  onReady:()=>ready.push(manager.current().id),onProgress:value=>progress.push(value.percent),
  createWorld(host,onReady,onError,id,onProgress,{activate}){
   const view={id,onReady,onError,onProgress,activateAtCreation:activate,disposed:false,
    update(){},settled:()=>tiles.promise,dispose(){this.disposed=true;}};
   views.push(view);
   return view;
  },
 });
 try{
  const state={airportId:'jfk@04L'};
  manager.useAirport('training');
  manager.prefetch(state.airportId);
  const failed=views[1];
  assert.equal(failed.activateAtCreation,false);
  failed.onError('city transfer failed');
  assert.deepEqual(errors,[]);
  manager.useAirport(state.airportId);
  assert.deepEqual(errors,['city transfer failed']);
  manager.retry();
  const replacement=views[2];
  assert(failed.disposed&&replacement.activateAtCreation);
  assert.equal(replacement.id,state.airportId);
  const count=progress.length;
  failed.onProgress({percent:100});failed.onReady();failed.onError('stale');
  assert.equal(progress.length,count);
  assert.deepEqual(errors,['city transfer failed']);
  assert.equal(manager.current().ready,false);
  replacement.onReady();
  const warming=manager.warmPrepared(state,{});
  assert.equal(progress.at(-1),99);
  assert.equal(manager.ready(),false);
  assert.deepEqual(ready,[]);
  tiles.resolve();await warming;
  assert.equal(progress.at(-1),100);
  assert.equal(manager.ready(),true);
  assert.deepEqual(ready,[state.airportId]);
 }finally{tiles.resolve();manager.dispose();}
});

test('touch defers the second scene to stable departure, including direct enroute transfers',()=>{
 for(const phase of ['departure','climb','cruise-ready','enroute','enroute-descent']){
  assert.equal(canPrepareDestination({phase},true),!['departure','climb'].includes(phase));
  assert(canPrepareDestination({phase},false));
  for(const terminal of [{arrivalMode:'return'},{arrivalReached:true},{cruiseSkipped:true}])
   assert(!canPrepareDestination({phase,...terminal},false));
 }
});

test('a failed warm-up cannot unlock arrival and a foreground render error is retryable',async()=>{
 const views=[],errors=[],prefetch=[];
 const document={createElement(){return{ownerDocument:document,style:{},setAttribute(){},appendChild(){},remove(){}};}};
 const manager=createAirportWorldManager({host:document.createElement(),onError:e=>errors.push(e),onPrefetch:e=>prefetch.push(e),
  createWorld(host,ready,error){
   const view={ready,error,dispose(){},update(){throw Error('lost');}};
   views.push(view);return view;
  }});
 manager.useAirport('lax');views[0].ready();
 manager.prefetch('shuangliu');views[1].ready();
 await manager.warmPrepared({airportId:'shuangliu'},{});
 assert(!manager.prepared().warmed);assert(prefetch.at(-1).error);assert(manager.ready());assert.equal(errors.length,0);
 manager.update();assert(!manager.ready());assert.equal(errors.length,1);
 views[0].ready();assert(!manager.ready());
 manager.retry();views[0].error('late');views[2].ready();
 assert(manager.ready());assert.equal(errors.length,1);
 manager.dispose();
});

test('an interrupted A321 dispatch recovers only the selected flight and valid runway choices',async()=>{
 const {rememberDispatch,recoverDispatch}=await import('../src/missions/dispatch-recovery.js');
 const rows=new Map();
 const storage={getItem:key=>rows.get(key),setItem:(key,value)=>rows.set(key,value),removeItem:key=>rows.delete(key)};
 const original=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 try{
  Object.defineProperty(globalThis,'sessionStorage',{value:storage,configurable:true});
  const s=createFlight(null,{levelId:'lax-ctu',aircraft:{model:'a321-211'},runways:{lax:'25R',shuangliu:'02R'},randomEvents:true});
  rememberDispatch(s);
  const recovered=recoverDispatch(createFlight);
  assert.equal(recovered.aircraft.model,'a321-211');assert.equal(recovered.runwayId,'25R');
  assert.equal(recovered.airline.destination,s.airline.destination);
  assert.equal(recovered.operationsSeed,s.operationsSeed);assert.equal(recovered.airline.eventPlan.seed,s.airline.eventPlan.seed);
  assert.deepEqual(recovered.airline.timePlan,s.airline.timePlan);
  const [key]=rows.keys();
  rows.set(key,rows.get(key).replace('25R','99Z'));assert.equal(recoverDispatch(createFlight),null);
  rememberDispatch(null);assert.equal(rows.size,0);
  storage.setItem=storage.getItem=()=>{throw Error('denied');};
  rememberDispatch(s);assert.equal(recoverDispatch(createFlight),null);
 }finally{if(original)Object.defineProperty(globalThis,'sessionStorage',original);else delete globalThis.sessionStorage;}
});
