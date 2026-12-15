// Two real approach selections per end. Measure the game's moving airport
// introduction through the cut to the flying aircraft, without clock/pose writes.
import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {chooseMapAirport} from './airport-selection.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';

const output=await evidenceDirectory('check-hongkong-region-ui','region');
const [base,current]=process.argv.slice(2);
const samples=[];
async function run(url,runway,cold){
 const b=await connect('about:blank',844,520,null,.5);
 const origin=new URL(url).origin;
 const click=async selector=>{
  await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:"nearest"})`);
  await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  await b.click(selector);
 };
 const tap=async key=>{await b.key(key,key);await b.key(key,key,'keyUp');};
 try{
  await b.send('Network.enable');
  await b.send('Network.setBlockedURLs',{urls:['https://*']});
  if(cold){
   await b.send('Network.clearBrowserCache');
   await b.send('Storage.clearDataForOrigin',{origin,storageTypes:'indexeddb'});
  }
  await b.send('Page.navigate',{url});
  await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',60000);
  await click('[data-stage-id="airline"]');
  if(!await b.evaluate('!!document.querySelector("[data-city-id=hong-kong] circle:last-of-type")'))await click('.map-zoom');
  await chooseMapAirport(b,'hongkong');
  const select='[data-practice-runway]';
  const index=await b.evaluate(`Array.from(document.querySelector('${select}').options,o=>o.value).indexOf('${runway}')`);
  assert(index>=0);await click(select);await tap('Home');
  for(let i=0;i<index;i++)await tap('ArrowDown');
  await tap('Enter');
  assert.equal(await b.evaluate(`document.querySelector('${select}').value`),runway);
  const start=performance.now();
  await click('[data-level-id="hongkong-landing"]');
  await b.waitFor('!!document.querySelector(".flight-card .primary-button:not(:disabled)")',60000);
  const readyMs=performance.now()-start;
  await click('[data-view-mode="exterior"]');
  await click('.flight-card .primary-button');
  const frames=await b.evaluate(`new Promise(resolve=>{
   const rows=[];
   function step(now){
    const s=window.__flightSim.snapshot(),stats=window.__flightSim.stats(),city=stats.city;
    rows.push({now,time:s.time,z:s.z,runway:s.runwayId,calls:stats.calls,gpu:city.gpuBytes,region:city.region});
    if(rows.filter(r=>r.time>0).length>=8||rows.length>=100)resolve(rows);
    else requestAnimationFrame(step);
   }
   requestAnimationFrame(step);
  })`);
  const city=await b.evaluate('window.__flightSim.stats().city');
  const traffic=await b.evaluate(`performance.getEntriesByType('resource').map(r=>[r.name,r.transferSize,r.encodedBodySize])`);
  const sum=pattern=>traffic.filter(([name])=>pattern.test(name)).reduce((s,[,n])=>s+n,0);
  const dt=frames.slice(1).map((r,i)=>r.now-frames[i].now).sort((a,b)=>a-b);
  const sample={url,runway,cold,readyMs,firstFrameMs:frames[0].now,modelMs:city.timings.readyMs,
   p50:dt[Math.floor(dt.length*.5)],p95:dt[Math.floor(dt.length*.95)],calls:Math.max(...frames.map(r=>r.calls)),
   gpu:Math.max(...frames.map(r=>r.gpu)),source:city.sourceBytes,restored:city.restoredTiles,
   app:sum(/\.js($|\?)/),detail:sum(/region\/v1\/(?!core)/),total:sum(/./)};
  console.log(JSON.stringify(sample));samples.push({...sample,frames,traffic});
  await writeEvidence(output+'/passes.json',JSON.stringify(samples,null,2));
  assert(readyMs<60000&&sample.calls<150&&sample.gpu<64*1024*1024&&sample.source<2*1024*1024);
  assert(frames.at(-1).time>0&&frames.at(-1).runway===runway);
  assert.equal(!cold,sample.restored>0);
  assert(traffic.every(([name])=>!name.startsWith('http')||new URL(name).origin===origin));
  if(url===current){
   assert(frames.some(f=>f.region.resident>0));
   assert(frames.every(f=>!f.region.errors&&f.region.resident<=10));
  }
 }catch(e){
  console.error(await b.evaluate('document.body.innerText.slice(-400)'));
  await b.screenshot(output+'/failure.png');throw e;
 }finally{await b.close();}
}
const passes=['07R','25L'].flatMap(runway=>[base,current].flatMap(url=>[true,false].map(cold=>({runway,url,cold}))));
for(const [i,{url,runway,cold}] of passes.entries()){
 if(process.argv.includes("--current-only")&&url!==current)continue;
 if(i<Number(process.env.PILOT_HK_PASS_FROM||0))continue;
 await run(url,runway,cold);
}
