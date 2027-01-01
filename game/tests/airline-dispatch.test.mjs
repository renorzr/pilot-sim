import {isDeepStrictEqual} from 'node:util';
import test from 'node:test';
import assert from 'node:assert/strict';
import {getLevel} from '../src/missions/catalog.js';
import {airlineLiveries,dispatchAvailability,readAirlineAppearance} from '../src/missions/aircraft-selection.js';
import {routeFleet,routeAircraft,selectModel,adjacentModel,prepareDispatch,randomSettings,resolveDispatch} from '../src/missions/airline-dispatch.js';
import {rememberDispatch,recoverDispatch} from '../src/missions/dispatch-recovery.js';
import {createFlight} from '../src/flight.js';
import {resolveAircraft} from '../src/aircraft/catalog.js';
import {routeResources} from '../src/offline/route.js';

const route=getLevel('pvg-sha'),aircraft=routeAircraft(route,'a320');
const alternate=model=>resolveAircraft({model,livery:airlineLiveries(model).find(p=>!p.id.startsWith('yunji')).id});
const noDraw=()=>assert.fail('unexpected re-roll');
function draws(...values){
 return ()=>values.length?values.shift():noDraw();
}

test('available aircraft use any admitted pair, including when the default runway fails',()=>{
 const fleet=routeFleet(route);
 assert(!dispatchAvailability(route,'b747-400').available);
 for(const choice of fleet){
  assert(choice.available,choice.model);
  for(const pudong of choice.origin)for(const hongqiao of choice.destination)
   assert(dispatchAvailability(route,choice.model,{runways:{pudong,hongqiao}}).available);
 }
 const limited=routeFleet(getLevel('lga-jfk'));
 assert(limited.filter(p=>!p.available).every(p=>p.reason&&p.iata==='LGA'));
 assert.equal(adjacentModel(alternate('a320'),limited,1).model,'737-300');
});

test('list, arrows and automatic replacement reset paint, while retaining the same model preserves it',()=>{
 const fleet=routeFleet(route),limited=routeFleet(getLevel('lga-jfk'));
 const a=alternate('a321-211');
 assert.equal(selectModel(a,fleet),a);
 assert.equal(selectModel(a,fleet,a.model),a);
 for(const next of [selectModel(a,fleet,'a319'),adjacentModel(a,fleet,-1),selectModel(a,limited)]){
  assert.notEqual(next.model,a.model);
  assert.deepEqual(next,readAirlineAppearance(null,next.model));
  assert.equal(selectModel(next,fleet,a.model).livery,'yunji-a321-211');
 }
 assert.equal(adjacentModel(adjacentModel(a,fleet,1),fleet,-1).livery,'yunji-a321-211');
 assert.equal(selectModel(a,limited).model,'a320');
 assert.equal(selectModel(alternate('a319'),limited).model,'a319');
});

test('four independent random choices survive editing, and offline and dispatch use the same frames',()=>{
 const prepared=prepareDispatch(route,aircraft,undefined,{},draws(.01,.99));
 assert.deepEqual(prepared.settings,randomSettings);
 assert.deepEqual(prepared.runways,{pudong:'15',hongqiao:'36R'});
 assert.equal(prepared.timePlan,undefined);
 assert.equal(prepared.eventSeed,undefined);
 const result=resolveDispatch(route,prepared,draws(.6,.25));
 assert.equal(result.eventSeed,2**30);
 assert.equal(result.timePlan.arrival,'night');
 const same=resolveDispatch(route,prepareDispatch(route,aircraft,result,{},noDraw),noDraw);
 assert.deepEqual(same,result);
 const manual=resolveDispatch(route,prepareDispatch(route,aircraft,result,{origin:'16L',time:'day'},noDraw),noDraw);
 assert.deepEqual(manual.runways,{pudong:'16L',hongqiao:'36R'});
 assert.equal(manual.timePlan.departure,'day');
 assert.equal(manual.eventSeed,result.eventSeed);
 const off=resolveDispatch(route,prepareDispatch(route,aircraft,manual,{events:'off',destination:'18L'},noDraw),noDraw);
 assert.equal(off.randomEvents,false);
 assert.equal(off.timePlan,manual.timePlan);
 const reset=resolveDispatch(route,prepareDispatch(route,aircraft,off,randomSettings,draws(.5,0)),draws(.75,0));
 assert.deepEqual(reset.settings,randomSettings);
 assert(reset.randomEvents);
 assert.equal(reset.eventSeed,0);
 const appearance=alternate('a320');
 const offline=routeResources(route,prepared.runways,appearance,'zh');
 assert(isDeepStrictEqual(routeResources(route,same.runways,appearance,'zh'),offline));
 assert.equal(same.runways,prepared.runways);
});

test('changed model invalidates only an incompatible frame, route changes only replace affected choices',()=>{
 const initial=prepareDispatch(route,aircraft,undefined,{origin:'17R',destination:'18L'},noDraw);
 const result=resolveDispatch(route,initial,draws(.25,.5));
 const next=prepareDispatch(route,routeAircraft(route,'a380'),result,{},draws(0));
 assert.equal(next.settings.origin,'random');
 assert.deepEqual(next.runways,{pudong:'15',hongqiao:'18L'});
 assert.equal(next.eventSeed,result.eventSeed);
 assert.equal(next.timePlan,result.timePlan);
 const changed=getLevel('ctu-sha');
 const updated=prepareDispatch(changed,routeAircraft(changed,'a380'),next,{},draws(.99));
 assert.deepEqual(updated.runways,{shuangliu:'20R',hongqiao:'18L'});
 assert.equal(updated.settings.destination,'18L');
 assert.equal(updated.eventSeed,result.eventSeed);
 const mixed={...next,timePlan:{departure:'day',arrival:'night'}};
 assert.equal(prepareDispatch(route,aircraft,mixed,{},noDraw).timePlan,undefined);
});

test('manual night with events and random lighting without events survive start and interrupted loading',t=>{
 const rows=new Map();
 const original=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 t.after(()=>{if(original)Object.defineProperty(globalThis,'sessionStorage',original);else delete globalThis.sessionStorage;});
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{setItem:(k,v)=>rows.set(k,v),getItem:k=>rows.get(k),removeItem:k=>rows.delete(k)}});
 for(const changes of [{time:'night'},{events:'off'}]){
  const d=resolveDispatch(route,prepareDispatch(route,aircraft,undefined,changes,()=>0),()=>.75);
  const s=createFlight(null,{levelId:route.id,...d,aircraft:alternate('a320')});
  assert.equal(s.timeOfDay,'night');
  assert.equal(s.airline.eventPlan.enabled,changes.events!=='off');
  assert.equal(s.airline.eventPlan.seed,d.eventSeed);
  rememberDispatch(s,d.settings);
  const draft={},recovered=recoverDispatch(createFlight,draft);
  assert.equal(recovered.aircraft.livery,s.aircraft.livery);
  assert.equal(recovered.airline.eventPlan.seed,d.eventSeed);
  assert.deepEqual(recovered.airline.timePlan,d.timePlan);
  assert.equal(draft.current.step,3);
  assert.deepEqual(draft.current.dispatch.settings,d.settings);
  assert.deepEqual(resolveDispatch(route,prepareDispatch(route,aircraft,draft.current.dispatch,{},noDraw),noDraw),d);
 }
});
