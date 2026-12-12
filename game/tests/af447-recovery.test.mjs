import test from 'node:test';import assert from 'node:assert/strict';
import {createFlight,advanceFlight,KT,RAD,setMotion,confirmAction} from '../src/flight.js';
import {flightDiagnostic} from './helpers/test-diagnostics.mjs';
import {refreshAirData} from '../src/sim/aerodynamics.js';
import {recoveryPilot} from './helpers/af447-pilot.mjs';
const make=mode=>createFlight(null,{levelId:'history-af447',af447:{mode}});
for(const mode of ['guided','challenge'])for(const strategy of ['alpha','attitude'])for(const delay of [0,3,6])for(const perturb of [false,true])test(`${mode}: ${strategy}, ${delay}s reaction, perturb=${perturb}`,t=>{
 const s=make(mode),trace=[];
 if(perturb){s.roll+=2*RAD;s.pitch+=.5*RAD;setMotion(s,{speed:s.speed-2/KT,verticalSpeed:s.verticalSpeed-.3});}
 const initialStall=s.airData.stalled;
 for(let i=0;i<18000&&!s.result;i++){
  advanceFlight(s,s.time<delay?{}:recoveryPilot(s,strategy),.01);
  if(i%500===0)trace.push({t:+s.time.toFixed(1),alpha:+(s.airData.alpha/RAD).toFixed(2),trueKt:+(s.speed*KT).toFixed(1),measuredKt:s.airDataSensors.sources.map(x=>+(x.ias*KT).toFixed(1)),altM:+s.y.toFixed(1),thrustN:Math.round(s.totalThrustN),stable:+s.af447.stableSeconds.toFixed(1)});
 }
 flightDiagnostic(t,{mode,strategy,delay,perturb,time:s.time,result:s.result,trace},()=>{
 assert.equal(initialStall,mode==='challenge');assert(s.result?.physicalSuccess,JSON.stringify(trace));assert(s.af447.stableSeconds>=20);assert(s.y>3000);assert(!s.systems.thrustLocked);assert(s.af447.minimumAltitude>=s.af447.startAltitude-7000,'reasonable recovery window');
 if(mode==='challenge'){assert(s.af447.recoverySeen);assert(s.af447.stallSeconds>0);assert(s.result.altitudeLossM>30);}
 else assert(!s.af447.stallSeen,'guided pilot can prevent stall');
 });
});
for(const [name,pilot]of [['hold aft stick',()=>({pitch:1,throttle:1})],['thrust alone',()=>({throttle:1})],['confirmation alone',s=>{confirmAction(s);return{};}]])test(`challenge negative: ${name}`,()=>{
 const s=make('challenge');for(let i=0;i<50000&&!s.result;i++)advanceFlight(s,pilot(s),.01);
 assert(!s.result?.success);assert.equal(s.result?.reason,'water');assert.equal(s.impact.type,'water');assert(s.af447.stallSeen);
});
test('low indicated speed never removes physical control authority or physical stall',()=>{
 const s=make('challenge');for(let i=0;i<1000;i++)advanceFlight(s,{pitch:1},.01);assert(s.airData.stalled);
 const pitch=s.pitch;for(let i=0;i<600;i++)advanceFlight(s,{pitch:-1},.01);assert(s.pitch<pitch-.08);assert(s.airDataSensors.sources.some(x=>x.ias*KT<60));
});
