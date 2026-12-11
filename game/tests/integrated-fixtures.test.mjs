import test from 'node:test';
import assert from 'node:assert/strict';
import {IntegratedFixtures,integratedCruise} from './helpers/integrated-fixtures.mjs';
import {createFlight,advanceFlight} from '../src/flight.js';
import {canSkipCruise} from '../src/missions/airline.js';
test('real integration snapshots are immutable and each consumer owns an independent deep clone',()=>{
 const f=new IntegratedFixtures(),spec={scenario:'takeoff-50-ticks',aircraft:'a320',weather:'mission-default',seed:17,faults:[],dt:.02,policy:'throttle-1',voices:['e','g']};
 const prepare=()=>{const s=createFlight(null,{levelId:'takeoff',pilotVoice:'e',towerVoice:'g'});for(let i=0;i<50;i++)advanceFlight(s,{throttle:1},.02);return s;};
 const a=f.get(spec,prepare),before=structuredClone(a),b=f.get({...spec},()=>{throw Error('duplicate integration');});
 assert.deepEqual(a,b);assert.notEqual(a,b);assert(Object.isFrozen(f.states.get(f.key(spec))));assert(Object.isFrozen(f.states.get(f.key(spec)).radio));
 assert.throws(()=>{f.states.get(f.key(spec)).radio.pilotVoice='h';},TypeError);
 a.engines[0].health=0;a.radio.towerVoices.kansai='j';advanceFlight(a,{pitch:1},.02);
 assert.deepEqual(b,before);assert.deepEqual(f.get(spec,prepare),before);assert.equal(f.metrics.builds,1);assert.equal(f.metrics.hits,2);
 for(const change of [{dt:.01},{seed:18},{weather:'storm'},{aircraft:'a319'},{voices:['h','g']},{faults:['engine']},{policy:'other'}])f.get({...spec,...change},prepare);
 assert.equal(f.metrics.builds,8);
});
test('snapshot results are order independent, including concurrent independent consumers',async()=>{
 const f=new IntegratedFixtures(),spec={scene:'isolation'},build=()=>({controls:{pitch:0},route:['real-prefix'],systems:{gear:true}});
 const original=f.get(spec,build);
 for(const order of [[0,1,2],[2,0,1],[1,2,0]]){
  const values=await Promise.all(order.map(async i=>{const s=f.get(spec,build);await Promise.resolve();s.controls.pitch=i;s.route.push(i);return s;}));
  assert.deepEqual(values.map(s=>s.controls.pitch),order);assert.deepEqual(f.get(spec,build),original);
 }
});
test('mutable containers and function-bearing keys are refused instead of leaking shared state',()=>{
 const f=new IntegratedFixtures();assert.throws(()=>f.get({scene:'bad'},()=>({map:new Map()})),/plain/);assert.throws(()=>f.key({driver:()=>{}}));for(const bad of [NaN,Infinity,undefined,new Map(),new Date()])assert.throws(()=>f.key({bad}));const cycle={};cycle.self=cycle;assert.throws(()=>f.key(cycle),/cycles/);
});
