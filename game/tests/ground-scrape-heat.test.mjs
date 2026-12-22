import test from 'node:test';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {readFile} from 'node:fs/promises';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {advanceFlight,createFlight,saveCheckpoint,restoreCheckpoint} from '../src/flight.js';
import {G,massOf} from '../src/sim/constants.js';
import {stepScrape} from '../src/sim/ground-scrape-heat.js';
import {layout} from '../src/history/taca110/layout.js';
import {integrateOffField} from '../src/history/off-field-landing.js';
import {prepareUral178Scene} from '../src/history/ural178/index.js';
import {afterUral} from '../src/history/ural178/runtime.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {createReplay,replayFrame} from '../src/replay/highlights.js';

const frame=await prepareUral178Scene(null,p=>readFile(new URL('../../public/'+p,import.meta.url)));
const taca=()=>createFlight(null,{levelId:layout.levelId,operationsSeed:110});
const corn=()=>createFlight(null,{...frame,operationsSeed:178});

// Controlled load histories isolate thermal response from the trajectory.
function contact(s,{zone='left',slip=80,sink=1,load=1,material='grass',moisture=.65,count=1}={}){
 const d=aircraftDefinition(s),weight=massOf(s)*G;
 const anchor=d.geometry.runwayContact.body.find(p=>p.id===d.scrapeHeat.zones[zone]?.[0]);
 const row={anchor,slip,normalSpeed:-sink,impulse:weight*.01*load/count};
 const site={strip:{material},scrape:{[material]:{moisture}}};
 s.offField??={damage:.2,strip:'corn',zone:'crest'};
 s.time+=.01;
 stepScrape(s,.01,s.time,Array(count).fill(row),site,weight);
}
test('wetness, load, probe grouping, impact, air cooling and non-scraping contacts',()=>{
 const run=options=>{
  const s=taca();
  for(let i=0;i<30;i++)contact(s,options);
  return s;
 };
 for(const options of [{zone:'wheel'},{load:0},{material:'water'}])assert.equal(run(options).offField.heat,undefined);
 const s=run(),z=s.offField.heat.zones.left;
 const read=options=>run(options).offField.heat.zones.left;
 assert.ok(z.temperature>0&&!z.fire&&!z.leak);
 assert.equal(read({count:2}).temperature,z.temperature);
 assert.equal(read({slip:0}).temperature,0);
 assert.ok(read({moisture:0}).temperature>z.temperature);
 assert.ok(read({material:'pavement'}).temperature>z.temperature);
 assert.ok(read({load:.3}).temperature<z.temperature);
 assert.ok(read({sink:4}).leak>0);
 const previous=z.temperature;
 for(let i=0;i<100;i++)stepScrape(s,.01,s.time+=.01);
 assert.ok(z.temperature<previous&&z.slip===0&&z.load===0);
});

function evacuate(s,r){
 s.landed=true;s.airborne=false;s.offField.outcome='stopped';
 if(s.taca110)s.taca110.stopAt=s.time;
 else afterUral(s);
 r.observe(s);
 const at=s.time;
 advanceFlight(s,{},0);
 assert.equal(s.time,at);assert.ok(!s.result);
 for(let i=0;i<2500&&!s.result;i++){advanceFlight(s,{},.01);r.observe(s);}
 const result=s.result;
 assert.ok(result);
 advanceFlight(s,{},.01);
 assert.equal(s.result,result);
}
for(const create of [taca,corn])for(const severe of [false,true]){
 test(create.name+' stopped '+(severe?'spread blocks exits':'local fire fades, evacuation succeeds'),()=>{
  const s=create(),r=new FlightRecording();
  if(s.ural178)s.ural178.strikeAt=.1;
  const input=s.taca110?{}:{material:'farmland',moisture:.25,zone:'belly'};
  const steps=s.taca110?(severe?680:390):(severe?320:180);
  r.observe(s);
  for(let i=0;i<steps;i++){contact(s,input);r.observe(s);}
  const heat=s.offField.heat;
  const repeat=create();
  for(let i=0;i<steps;i++)contact(repeat,input);
  assert.ok(isDeepStrictEqual(repeat.offField.heat,heat));
  assert.equal(heat.events[0]?.type,'ignition');
  assert.equal(heat.events.length,1);
  saveCheckpoint(s,'fire');
  const retry=restoreCheckpoint(s);
  assert.ok(isDeepStrictEqual(retry.offField.heat,heat));
  const stopped=s.time;
  evacuate(s,r);
  evacuate(retry,new FlightRecording());
  assert.ok(isDeepStrictEqual(retry.offField.heat,heat));
  assert.equal(retry.result.score,s.result.score);
  assert.equal(s.result.levelCleared,!severe);
  assert.ok(s.result.score<60&&s.result.penalty>0);
  if(severe)assert.equal(s.result.outcome,'fire');
  if(s.ural178)assert.equal(s.ural178.evacuated===233,!severe);
  const change=r.events.find(e=>e.type===(severe?'spread':'extinguished'));
  assert.ok(change?.time>stopped);
  assert.equal(r.events.filter(e=>e.type===(severe?'failure':'complete')).length,1);
  const replay=createReplay(r);
  replay.director?.complete();
  if(s.ural178){
   const cues=replay.clips.flatMap(c=>c.markers.map(m=>m.type));
   assert.ok(cues.includes('ignition')&&cues.includes(change.type));
   assert.equal(cues.includes('failure'),severe);
   assert.ok(replay.clips.every((c,i,a)=>!i||a[i-1].end<c.start));
  }else assert.ok(replay.clips.some(c=>c.type==='ignition'));
  for(const time of [s.time,stopped,0,change.time,s.time]){
   replay.elapsed=time;
   const sample=s.ural178?r.sample(0,time):replayFrame(replay).state;
   if(time===0)assert.ok(!sample.offField?.heat);
   else if(time===stopped)assert.ok(isDeepStrictEqual(sample.offField.heat,s.checkpoint.offField.heat));
   else if(time===change.time)assert.equal(sample.offField.heat.events.at(-1).type,change.type);
   else assert.ok(isDeepStrictEqual(sample.offField.heat,heat));
  }
  replay.director?.dispose();
 });
}
test('loaded high-speed 737 nacelles ignite on the levee under solver impulses',()=>{
 const s=taca();
 Object.assign(s,{x:0,z:530,y:7.15,gear:false,gearPosition:0,pitch:0,velocity:{x:0,y:-1,z:-84}});
 const force={x:0,y:-G*massOf(s),z:0};
 for(let i=0;i<3400&&!s.offField?.outcome;i++){
  s.time+=.01;
  integrateOffField(s,force,.01,layout);
 }
 assert.equal(s.offField.outcome,'stopped');
 assert.ok(s.z< -500&&s.offField.heat.unsafe);
 assert.ok(s.offField.heat.zones.left.anchor.id.startsWith('engine-'));
});

test('simultaneous nacelle ignition retains both sources and one Ural highlight',()=>{
 const s=corn(),r=new FlightRecording();
 s.offField={damage:.1};
 r.observe(s);
 const d=aircraftDefinition(s),w=massOf(s)*G;
 const rows=['left','right'].map(k=>({
  anchor:d.geometry.runwayContact.body.find(p=>p.id===d.scrapeHeat.zones[k][0]),
  slip:88,impulse:w*.005,normalSpeed:-1
 }));
 const site={strip:{material:'farmland'},scrape:{farmland:{moisture:.25}}};
 for(let i=0;i<500;i++){
  stepScrape(s,.01,s.time+=.01,rows,site,w);
  r.observe(s);
 }
 r.write(s);
 const replay=createReplay(r);
 assert.equal(r.events.filter(e=>e.type==='ignition').length,2);
 assert.equal(replay.clips.filter(c=>c.type==='ignition').length,1);
 replay.elapsed=s.time-replay.clips[0].start;
 assert.ok(isDeepStrictEqual(replayFrame(replay).state.offField.heat,s.offField.heat));
});

test('wind moves smoke, replay seek reconstructs sprites and a legacy frame clears them',async()=>{
 const {Scene}=await import('three');
 const {createScrapeEffects}=await import('../src/history/scrape-effects.js');
 const s=taca(),scene=new Scene(),draw=createScrapeEffects(scene);
 for(let i=0;i<400;i++)contact(s);
 const heat=s.offField.heat;
 assert.ok(heat.peak>0);
 const root=scene.getObjectByName('ground scrape');
 const positions=()=>root.children.filter(c=>c.visible).map(c=>c.position.toArray());
 draw(s);
 const original=positions();
 assert.ok(original.length>20);
 const other=structuredClone(s);
 other.offField.heat.wind.x+=10;
 draw(other);
 assert.ok(positions().some(([x],i)=>x>original[i][0]));
 draw({offField:{}});
 assert.equal(root.visible,false);
 draw(s);
 assert.ok(isDeepStrictEqual(positions(),original));
});
