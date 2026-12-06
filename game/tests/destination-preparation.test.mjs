import test from 'node:test';
import assert from 'node:assert/strict';
import {AIRPORTS,airportRunwayId,runwayOptions,runwayOf} from '../src/airports/registry.js';
import {AIRLINE_ROUTES} from '../src/missions/catalog.js';
import {createFlight} from '../src/flight.js';
import {createDestinationPreview} from '../src/views/destination-preparation.js';
import {createAirportWorldManager} from '../src/views/airport-world-manager.js';

const route=AIRLINE_ROUTES.find(r=>r.origin==='shuangliu'&&r.destination==='jfk');

test('destination previews use the exact selected frame at all sixty runway ends',()=>{
 let count=0;
 for(const airport of AIRPORTS)for(const runway of runwayOptions(airport.id)){
  const id=airportRunwayId(airport.id,runway.id),preview=createDestinationPreview(id);
  assert.equal(preview.airportId,id);assert.equal(preview.runwayId,runway.id);
  assert.equal(preview.levelId,airport.id+'-landing');count++;
 }
 assert.equal(count,60);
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
