import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {AIRPORTS,airportOf,airportRunwayId,runwayOptions,runwayOf} from '../src/airports/registry.js';
import {FlightCameraRig} from '../src/views/camera-rig.js';
import {createViewState} from '../src/views/view-state.js';
import {sampleClouds} from '../src/views/dynamic-clouds.js';
import {AIRLINE_ROUTES} from '../src/missions/catalog.js';
import {createFlight} from '../src/flight.js';
import {createDestinationPreview} from '../src/views/destination-preparation.js';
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
