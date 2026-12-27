// Run against a local static build with Chromium CDP, one case at a time.
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {connect} from './cdp.mjs';
import {chooseMapAirport} from './airport-selection.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';
import {AIRLINE_ROUTES} from '../game/src/missions/catalog.js';
import {boardingSource} from '../game/src/audio/boarding-announcement.js';

const [url,scenario]=process.argv.slice(2);
assert(['loop','change','failure'].includes(scenario));
const dir=await evidenceDirectory('boarding',scenario);
const b=await connect(url,...(scenario==='loop'?[1280,800]:[1024,640]),process.argv[4]),log=[],start=Date.now();
const card='.dispatch-card',primary=card+' .primary-button';
const playing='document.querySelector("audio")?.paused===false';
const ready='document.querySelector(".dispatch-card .primary-button")?.disabled===false';
const settle=()=>b.evaluate('new Promise(r=>requestAnimationFrame(r))');
async function click(selector){
 await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
 await b.click(selector);await settle();
}
async function observe(label){
 const info=await b.evaluate(`(()=>{
  const a=document.querySelector('audio'),c=document.querySelector('.dispatch-card');
  return {lang:document.documentElement.lang,flight:c?.querySelector('header b')?.innerText,
   button:c?.querySelector('.primary-button')?.innerText,stage:c?.querySelector('.airport-loading')?.innerText,
   error:c?.querySelector('[role=alert]')?.innerText,src:a?.getAttribute('src'),paused:a?.paused,
   time:a?.currentTime,duration:a?.duration,muted:a?.muted};
 })()`);
 log.push({label,ms:Date.now()-start,...info});console.log(log.at(-1));
 return info;
}
async function language(lang){
 if(await b.evaluate('document.documentElement.lang')!==lang)await click('.language-switch');
 assert.equal(await b.evaluate('document.documentElement.lang'),lang);
}
async function route(id){
 const route=AIRLINE_ROUTES.find(r=>r.id===id);
 if(scenario==='loop'){
  await click('[data-route-slot=origin]');
  await chooseMapAirport(b,route.origin);await chooseMapAirport(b,route.destination);
 }else{
  for(const [i,code] of id.split('-').entries()){
   const current=await b.evaluate('document.querySelector(".enter-flight").dataset.routeId');
   if(current?.split('-')[i]===code)continue;
   await click(i?'[data-route-slot=destination]':'[data-route-slot=origin]');
   await click('.airport-search input');
   await b.send('Input.insertText',{text:code.toUpperCase()});
   await b.waitFor('document.querySelectorAll("[data-airport-option]").length===1');
   await b.key('Enter','Enter');await b.key('Enter','Enter','keyUp');await settle();
  }
 }
 assert.equal(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId'),id);
 return route;
}
function throttle(on){
 return b.send('Network.emulateNetworkConditions',{offline:false,latency:on?600:0,downloadThroughput:on?1400000:-1,uploadThroughput:-1});
}
// Retain references only in the observer, including detached players. Record
// actual DOM events without replacing play(), timers, loading or simulation.
let probe;
async function events(){
 const {result}=await b.send('Runtime.callFunctionOn',{objectId:probe,functionDeclaration:'function(){return this()}',returnByValue:true});
 return result.value;
}
async function open(route,slow=false){
 if(slow)await throttle(true);
 await click('.enter-flight');
 await b.waitFor(playing+' && document.querySelector("audio").currentTime>0',30000);
 const first=await observe('playing');
 assert.equal(first.src,boardingSource(route));
 assert(first.flight.startsWith(route.flight.number));
 if(slow){
  assert(first.stage&&await b.evaluate('document.querySelector(".dispatch-card .primary-button").disabled'));
  await throttle(false);
  await b.screenshot(dir+'/loading.png');
 }
 return first;
}
async function checkReady(name='ready'){
 for(let i=0;i<60;i++){
  if(await b.evaluate(ready)){
   await observe(name);await b.screenshot(dir+'/'+name+'.png');return;
  }
  if(i%5===0)assert(!(await observe('loading')).error);
  await sleep(2000);
 }
 assert.fail('Scene did not become ready');
}
async function exit(action){
 await click(action);
 await b.waitFor('!document.querySelector(".dispatch-card")');
 const {players}=await events();
 assert(players.length&&players.every(p=>p.paused&&!p.src));
 assert.equal(await b.evaluate('document.querySelectorAll("audio").length'),0);
 if(action===primary)await b.waitFor('window.__flightSim.snapshot().playing');
 else await b.waitFor('!!document.querySelector(".world-route-map")');
 await observe(action);
}
try{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs,.world-route-map")',90000);
 await b.send('Network.enable');
 probe=(await b.send('Runtime.evaluate',{expression:`(()=>{
  const players=[],history=[];
  for(const type of ['play','playing','ended','error','volumechange'])document.addEventListener(type,e=>{
   const a=e.target;
   if(!(a instanceof HTMLAudioElement))return;
   if(!players.includes(a))players.push(a);
   history.push({type,at:performance.now(),player:players.indexOf(a),src:a.getAttribute('src'),time:a.currentTime,
    muted:a.muted,active:players.filter(p=>!p.paused).length});
  },true);
  return ()=>({history,players:players.map(a=>({paused:a.paused,src:a.getAttribute('src')}))});
 })()`})).result.objectId;
 await language(scenario==='loop'?'en':'zh-CN');
 if(!await b.evaluate('!!document.querySelector(".world-route-map")'))await click('[data-stage-id=airline]');
 await b.waitFor('!!document.querySelector(".world-route-map")');
 if(scenario==='failure'){
  await route('sin-pvg');
  await b.send('Network.setCacheDisabled',{cacheDisabled:true});
  await b.send('Network.setBlockedURLs',{urls:['*boarding-announcements*']});
  await click('.enter-flight');
  await b.waitFor('document.querySelector("audio")?.hasAttribute("src")===false');
  assert((await events()).history.some(e=>e.type==='error'));
  await observe('audio-error');
  await checkReady();await exit(primary);
 }else{
  const loop=scenario==='loop';
  const first=await open(await route(loop?'sha-pvg':'sin-sha'),true);
  assert.equal(first.lang,loop?'en':'zh-CN');
  await language(loop?'zh-CN':'en');
  assert.equal((await observe('language')).src,first.src);
  await click('.sound-button');assert.equal((await observe('mute')).muted,true);
  await click('.sound-button');assert.equal((await observe('unmute')).muted,false);
  await checkReady();
  if(loop){
   const waitingSince=Date.now();
   for(let i=1;i<=3;i++){
    while((await events()).history.filter(e=>e.type==='ended').length<i){
     assert(Date.now()-waitingSince<180000,'Announcement stalled');
     await sleep(500);
    }
    await observe('ended '+i);
   }
   const {history}=await events(),plays=history.filter(e=>e.type==='play'),ends=history.filter(e=>e.type==='ended');
   assert.equal(plays.length,3);
   for(let i=1;i<=2;i++){
    const gap=plays[i].at-ends[i-1].at;
    console.log('gap ms',gap);
    assert(gap>=29950&&gap<32000);
   }
  }
  if(!loop)await b.waitFor(playing+' && document.querySelector("audio").currentTime<8',50000);
  await exit('.edit-route');
  const next=await open(await route(loop?'pvg-sha':'sin-pvg'));
  assert.notEqual(next.src,first.src);
  if(loop)await exit('.edit-route');
  else{
   await checkReady('changed-ready');
   await b.waitFor(playing+' && document.querySelector("audio").currentTime<8',50000);
   await exit(primary);
  }
  const {history,players}=await events();
  assert.equal(players.length,2);
  assert(history.every(e=>e.active<=1&&e.src===(e.player?next.src:first.src)));
  const changed=history.findIndex(e=>e.player===1);
  assert(changed>0&&history.slice(changed).every(e=>e.player===1));
 }
 assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
 console.log(scenario,'passed',Date.now()-start);
}catch(error){
 await observe('failure').catch(()=>{});
 await b.screenshot(dir+'/failed.png').catch(()=>{});
 throw error;
}finally{
 const media=await events().catch(()=>null);
 const network=b.events.filter(e=>e.method==='Network.responseReceived').map(({params:{response:r}})=>[r.url,r.status,r.fromDiskCache]);
 await b.close();
 await writeEvidence(dir+'/result.json',JSON.stringify({log,media,network},null,2));
}
