import {triggerEntry} from './check-entry-transition.mjs';
// Run against a local static build with Chromium CDP, one case at a time.
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {connect} from './cdp.mjs';
import {chooseMapAirport} from './airport-selection.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';
import {AIRLINE_ROUTES} from '../game/src/missions/catalog.js';
import sounds from '../game/src/audio/boarding-sounds.json' with {type:'json'};
import {boardingSource} from '../game/src/audio/boarding-announcement.js';

const [url,scenario]=process.argv.slice(2);
assert(['loop','change','failure'].includes(scenario));
const dir=await evidenceDirectory('boarding',scenario);
const b=await connect(url,...(scenario==='loop'?[960,600]:[900,540]),process.argv[4]?.startsWith('--')?null:process.argv[4],process.argv.includes('--swiftshader')?.5:1),log=[],start=Date.now();
const card='.dispatch-card',primary=card+' .primary-button';
const ready='!document.querySelector(".entry-transition")&&document.querySelector(".dispatch-card .primary-button")?.disabled===false';
const settle=()=>b.evaluate('new Promise(r=>requestAnimationFrame(r))');
async function click(selector){
 await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
 await b.click(selector);await settle();
}
async function observe(label){
 const info=await b.evaluate(`(()=>{
  const c=document.querySelector('.dispatch-card');
  return {lang:document.documentElement.lang,flight:c?.querySelector('header b')?.innerText,
   button:c?.querySelector('.primary-button')?.innerText,stage:c?.querySelector('.airport-loading')?.innerText,
   error:c?.querySelector('[role=alert]')?.innerText};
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
 if(await b.evaluate('document.querySelector(".enter-flight").dataset.routeId')===id)return route;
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
// Observe the briefing's output with a silent side branch. Do not replace
// start(), fetch(), timers or any game state. Keep samples in the page.
async function monitor(nodes){
 const gains=nodes.filter(n=>n instanceof GainNode&&n.context.state==='running');
 const output=gains.find(g=>gains.filter(n=>n.context===g.context).length===1);
 if(!output)return null;
 const c=output.context,rate=c.sampleRate;
 let clickClock;
 document.querySelector('.enter-flight').addEventListener('click',()=>{clickClock=c.currentTime;},{capture:true,once:true});
 const module=new Blob([`
 registerProcessor('capture',class extends AudioWorkletProcessor{
  data=new Float32Array(4096);
  i=0;
  process(inputs){
   const samples=inputs[0][0];
   if(samples){
    this.data.set(samples,this.i);
    this.i+=samples.length;
    if(this.i===this.data.length){
     this.port.postMessage({frame:currentFrame+samples.length-this.i,data:this.data});
     this.i=0;
    }
   }
   return true;
  }
 });`],{type:'text/javascript'});
 const url=URL.createObjectURL(module);
 try{await c.audioWorklet.addModule(url);}finally{URL.revokeObjectURL(url);}
 const tap=new AudioWorkletNode(c,'capture',{numberOfOutputs:0});
 let frame,zero,count=0,peak=0;
 const data=new Float32Array(95*rate);
 tap.port.onmessage=({data:chunk})=>{
  frame??=chunk.frame;
  const start=chunk.frame-frame;
  if(start+chunk.data.length>data.length)return;
  data.set(chunk.data,start);
  count=start+chunk.data.length;
  for(let i=0;i<chunk.data.length;i++){
   const value=Math.abs(chunk.data[i]);
   if(value>.0001)zero??=start+i;
   peak=Math.max(peak,value);
  }
 };
 output.connect(tap);
 return async (action,urls)=>{
  const info={state:c.state,clickClock,clock:c.currentTime,gain:output.gain.value,rate,peak,frame,zero,
   elapsed:zero==null?0:(count-zero)/rate};
  if(action!=='measure')return info;
  // Decode references *after* recording. Enumerating live source nodes
  // while the scene loads can stall decoding or miss an already ended tone.
  const buffers=[];
  for(const url of urls){
   const response=await fetch(url,{cache:'force-cache'});
   buffers.push(await c.decodeAudioData(await response.arrayBuffer()));
  }
  const [terminal,tone,voice]=buffers;
  const bed=terminal.getChannelData(0);
  // Locate the actual random start in the decoded stereo loop. Match using
  // one channel, then measure the residual after subtracting the known bed.
  // Web Audio interpolates a sub-frame start (25 ms is 1102.5 frames
  // at 44.1 kHz). Check both phases against the recorded samples.
  let offset,phase,best=Infinity;
  for(const f of [0,.5])for(let i=0;i<bed.length;i++){
   let error=0;
   for(let k=0;k<1600&&error<best;k+=31){
    const j=(i+k)%bed.length;
    error+=(data[zero+k]-bed[j]*(1-f)-bed[(j+1)%bed.length]*f)**2;
   }
   if(error<best){best=error;offset=i;phase=f;}
  }
  const residual=data.slice(zero,zero+Math.round(info.elapsed*rate));
  for(let i=0;i<residual.length;i++){
   const j=(i+offset)%bed.length;
   residual[i]-=bed[j]*(1-phase)+bed[(j+1)%bed.length]*phase;
  }
  // Find each onset in the rendered samples, including leading quiet frames.
  function locate(node,expected){
   const signal=node.getChannelData(0);
   const at=i=>signal[i]*(1-phase)+signal[i+1]*phase;
   let sample,score=Infinity;
   for(let i=Math.round((expected-.25)*rate);i<(expected+.25)*rate;i++){
    let error=0;
    for(let k=0;k<rate*.72&&error<score;k+=83)error+=(residual[i+k]-at(k))**2;
    if(error<score){score=error;sample=i;}
   }
   let maxError=0;
   for(let i=1;i<signal.length-1&&sample+i<residual.length;i++){
    maxError=Math.max(maxError,Math.abs(residual[sample+i]-at(i)));
   }
   return {seconds:sample/rate,maxError};
  }
  const first=locate(tone,5),speech=locate(voice,first.seconds+tone.duration);
  const end=speech.seconds+voice.duration;
  const next=info.elapsed>end+31?locate(tone,end+30):null;
  let gapPeak=0;
  for(let i=Math.ceil(end*rate)+1;i<Math.floor((next?.seconds??end)*rate)-1;i++)gapPeak=Math.max(gapPeak,Math.abs(residual[i]));
  return {...info,offset:offset/rate,wraps:Math.floor((offset+residual.length)/bed.length),
   first,speech,end,next,gapPeak};
 };
}

let probe,urls,networkStart;
async function audioNodes(type){
 const {result}=await b.send('Runtime.evaluate',{expression:type+'.prototype'});
 return (await b.send('Runtime.queryObjects',{prototypeObjectId:result.objectId})).objects.objectId;
}
async function attach(){
 const nodes=await audioNodes('GainNode');
 const {result,exceptionDetails}=await b.send('Runtime.callFunctionOn',{objectId:nodes,
  functionDeclaration:'function(){return ('+monitor.toString()+')(this)}',awaitPromise:true});
 if(exceptionDetails)throw Error(exceptionDetails.exception.description);
 probe=result.objectId;
}
async function audio(action='read'){
 const args=[{value:action}];
 if(action==='measure')args.push({value:urls});
 const {result,exceptionDetails}=await b.send('Runtime.callFunctionOn',{objectId:probe,
  functionDeclaration:'function(...args){return this(...args)}',arguments:args,returnByValue:true,awaitPromise:true});
 if(exceptionDetails)throw Error(exceptionDetails.exception.description);
 return result.value;
}
async function until(condition,seconds){
 const start=Date.now();
 while(Date.now()-start<seconds*1000){
  const info=await audio();
  if(condition(info))return info;
  await sleep(200);
 }
 throw Error('Audio stalled: '+JSON.stringify(await audio()));
}
async function open(route,slow=false){
 const src=boardingSource(route);
 urls=[...['terminal','chime'].map(kind=>src.slice(0,src.lastIndexOf('/')+1)+sounds[kind].sha256.slice(0,20)+'.flac'),src];
 // Observe the prepared output before the real click, including the
 // first samples of the random loop. Throttle the subsequent scene load.
 await b.waitFor(`performance.getEntriesByType('resource').some(r=>r.name.endsWith('${src}'))`);
 await attach();
 assert(probe,'No prepared audio output');
 const before=await audio();
 assert.equal(before.peak,0);
 await throttle(true);
 const verify=await triggerEntry(b,'.enter-flight',slow?'mouse':'keyboard',true);
 const media=await until(a=>a.elapsed>0,30);
 const onset=(media.frame+media.zero)/media.rate-media.clickClock;
 log.push({media,onset});console.log({media,onset});
 assert(onset>=0&&onset<.5);
 const transition=await verify();
 log.push(transition);
 await throttle(false);
 const first=await observe('playing');
 assert(first.flight.startsWith(route.flight.number));
 if(slow){
  assert(first.stage&&await b.evaluate('document.querySelector(".dispatch-card .primary-button").disabled'));
  await b.screenshot(dir+'/loading.png');
 }
 return first;
}
async function checkReady(name='ready'){
 for(let i=0;i<60;i++){
  if(await b.evaluate(ready)){
   await observe(name);await b.screenshot(dir+'/'+name+'.png');return;
  }
  if(i%3===0)assert(!(await observe('loading')).error);
  await sleep(2000);
 }
 assert.fail('Scene did not become ready');
}
async function exit(action){
 await click(action);
 await b.waitFor('!document.querySelector(".dispatch-card")');
 if(probe)assert.equal((await audio()).state,'closed');
 if(action===primary)await b.waitFor('window.__flightSim.snapshot().playing');
 else await b.waitFor('!!document.querySelector(".world-route-map")');
 await observe(action);
}
async function measure(loop){
 const requests=b.events.slice(networkStart).filter(e=>e.method==='Network.responseReceived').map(e=>e.params.response);
 for(const url of urls)assert(requests.some(r=>r.url.endsWith(url)&&r.status===200),url);
 const info=await audio('measure');
 log.push(info);console.log(info);
 assert.equal(info.gain,1);
 assert(info.peak>.1&&info.peak<1);
 assert(Math.abs(info.first.seconds-5)<.002);
 assert(Math.abs(info.speech.seconds-info.first.seconds-2.75)<.002);
 for(const track of [info.first,info.speech])assert(track.maxError<.001,'Unexpected change to background or PA');
 if(loop){
  assert(info.wraps>=2&&info.next);
  assert(Math.abs(info.next.seconds-info.end-30)<.002);
  assert(info.next.maxError<.001&&info.gapPeak<.001);
 }
 return info;
}
try{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs,.world-route-map")',90000);
 await b.send('Network.enable');
 const loop=scenario==='loop';
 await language(loop?'en':'zh-CN');
 networkStart=b.events.length;
 if(scenario==='failure'){
  await b.send('Network.setCacheDisabled',{cacheDisabled:true});
  await b.send('Network.setBlockedURLs',{urls:['*boarding-announcements*']});
 }
 if(!await b.evaluate('!!document.querySelector(".world-route-map")'))await click('[data-stage-id=airline]');
 await b.waitFor('!!document.querySelector(".world-route-map")');
 if(scenario==='failure'){
  await route('sin-pvg');
  await click('.enter-flight');
  await checkReady();
  assert(b.events.filter(e=>e.method==='Network.loadingFailed'&&e.params.blockedReason==='inspector').length>=3);
  await exit(primary);
 }else{
  const selected=await route(loop?'pkx-sha':'sin-sha');
  await open(selected,loop);
  await language(loop?'zh-CN':'en');
  await checkReady();
  assert.equal((await audio()).state,'running');
  if(loop){
   await until(a=>a.elapsed>78,90);
   await measure(true);
   await until(a=>a.elapsed>82,12);
   await exit(primary);
  }else{
   await until(a=>a.elapsed>29,40);
   const first=await measure(false);
   await click('.sound-button');assert.equal((await audio()).gain,0);
   await click('.sound-button');assert.equal((await audio()).gain,1);
   await exit('.edit-route');
   const old=probe;
   await open(selected);
   await until(a=>a.elapsed>9,15);
   assert.notEqual((await measure(false)).offset,first.offset);
   await exit('.edit-route');
   const reopened=probe;
   await open(await route('sin-pvg'));
   await checkReady('changed-ready');
   await until(a=>a.elapsed>10,20);
   await measure(false);
   await exit(primary);
   for(probe of [old,reopened])assert.equal((await audio()).state,'closed');
  }
 }
 assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
 console.log(scenario,'passed',Date.now()-start);
}catch(error){
 await observe('failure').catch(()=>{});
 await b.screenshot(dir+'/failed.png').catch(()=>{});
 throw error;
}finally{
 const media=probe?await audio().catch(()=>null):null;
 const network=b.events.filter(e=>e.method==='Network.responseReceived').map(({params:{response:r}})=>[r.url,r.status,r.fromDiskCache]);
 await b.close();
 await writeEvidence(dir+'/result.json',JSON.stringify({log,media,network},null,2));
}
