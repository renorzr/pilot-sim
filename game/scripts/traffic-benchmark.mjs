// Run each version in a separate Node process. This measures the recorder,
// not the GPU. V8 serialization preserves reference sharing inside each chunk.
import {serialize} from 'node:v8';
import assert from 'node:assert/strict';
import {createFlight,advanceFlight} from '../src/flight.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {groundPilot} from '../tests/ground-pilot.mjs';
import {pilotInput} from '../tests/pilot.mjs';

const s=createFlight(null,{levelId:'pkx-sin',aircraft:{model:'b747-400'},timeOfDay:'night',
 operationsSeed:11,eventSeed:11,randomEvents:false,pilotVoice:'e',towerVoice:'g'});
assert.equal(s.airline.flight.number,'YJ2101');
assert.equal(s.ground.stand,'107');
assert.equal(s.runwayId,'17L');
assert.equal(s.timeOfDay,'night');
const rec=new FlightRecording();
rec.observe(s);
let phase,airborne=0;
const elapsed=()=>Math.round(performance.now())/1000;
for(let i=0;i<120000&&!s.result&&airborne<500;i++){
 const input=groundPilot(s)??pilotInput(s,{skip:false});
 advanceFlight(s,input,.01);
 rec.observe(s,input);
 if(s.airborne)airborne++;
 const key=[s.ground?.stage,s.traffic?.guide?.state,s.traffic?.parkedGuides?.length,s.airborne].join('/');
 if(key!==phase){
  console.log(elapsed(),s.time.toFixed(2),key);
  phase=key;
 }
}
rec.write(s);
assert.equal(airborne,500,s.result?.title??s.ground?.stage);
const {segments:[seg]}=rec;
assert.equal(rec.segments.length,1);
const times=Array.from({length:1024},(_,i)=>((i*641+97)%1024)/1024*s.time);
for(const t of times.slice(0,128))rec.sample(0,t);
let guides=0,aprons=0;
const durations=times.map(t=>{
 const start=performance.now(),frame=rec.sample(0,t),ms=performance.now()-start;
 if(frame.traffic?.guide)guides++;
 if(frame.traffic?.blocks)aprons++;
 return ms;
}).sort((a,b)=>a-b);
const peakKiB=process.resourceUsage().maxRSS;
const trafficBytes=seg.trafficChannel?serialize(seg.trafficChannel).byteLength:
 seg.chunks.reduce((sum,{apron,runways})=>sum+serialize({apron,runways}).byteLength,0);
const {frames,bytes,duration}=rec.stats();
console.log({version:seg.trafficChannel?.version??0,frames,duration,playerBytes:bytes,trafficBytes,
 peakKiB,p50ms:durations[511],p95ms:durations[972],guides,aprons,wallSeconds:elapsed()});
