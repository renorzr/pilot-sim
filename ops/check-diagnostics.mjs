// Run against a local static QA bundle with playwright-core on NODE_PATH
// and CHROMIUM pointing to the installed browser. Each case runs separately.
import {createRequire} from 'node:module';
import {stat,readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {unzipSync} from '../game/node_modules/three/examples/jsm/libs/fflate.module.js';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const [url,scenario='taxi']=process.argv.slice(2);
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
assert(['taxi','replay','soak'].includes(scenario));
const start=Date.now(),log=(...args)=>console.log((Date.now()-start)/1000,...args);
const output='qa/diagnostics/'+scenario;
await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const mobile=scenario!=='taxi';
const page=await browser.newPage({viewport:mobile?{width:844,height:390}:{width:1100,height:620},
 deviceScaleFactor:mobile?1:.45,isMobile:mobile,hasTouch:mobile,acceptDownloads:true});
const client=await page.context().newCDPSession(page);
const heap=async()=>Math.round((await client.send('Runtime.getHeapUsage')).usedSize/1048576);
const requests=[],faults=[];
let count=0,bytes=0;
page.on('request',r=>{if(!['GET','HEAD'].includes(r.method())||/^https?:/.test(r.url())&&!r.url().startsWith(url))requests.push(r.method());});
page.on('response',r=>{bytes+=Number(r.headers()['content-length']||0);if(r.status()>=400)log('http',r.status(),new URL(r.url()).pathname.slice(-54));});
page.on('pageerror',e=>{faults.push(e.name);log('error',e.name);});
page.on('download',()=>count++);
const click=selector=>page.locator(selector).first()[mobile?'tap':'click']({timeout:45000});
const status=()=>page.evaluate(()=>{
 const sim=window.__flightSim,s=sim?.snapshot(),r=sim?.replay();
 return {time:s?.time,playing:s?.playing,level:s?.levelId,ground:s?.ground?.stage,guide:s?.traffic?.guide?.state,
  speed:s?.speed,render:sim?.frameStats()?.renderCount,paused:r?.paused,index:r?.index,elapsed:r?.elapsed,
  ready:!!document.querySelector('.flight-card .primary-button:enabled'),progress:document.querySelector('.airport-loading')?.dataset.loadingStage,percent:document.querySelector('progress')?.value};
});
async function capture(screen,touch=mobile){
 const before=await status();
 const [file]=await Promise.all([page.waitForEvent('download',{timeout:40000}),
  touch?click('.diagnostics-export:visible'):Promise.all([...'7700'].flatMap(key=>
   ['keyDown','keyUp'].map(type=>client.send('Input.dispatchKeyEvent',{type,key,code:'Digit'+key}))))]);
 const after=await status(),path=output+'/'+count+'.zip';
 assert(file.suggestedFilename().endsWith('.zip'));
 await file.saveAs(path);
 const size=(await stat(path)).size;
 assert(size<=1048576);
 const files=unzipSync(await readFile(path));
 assert.equal(Object.keys(files).length,2);
 const decode=name=>{
  const text=new TextDecoder().decode(files[name+'.json']);
  assert(!/diagSECRET|https?:|token=|Bearer |password|stack/i.test(text));
  return JSON.parse(text);
 };
 const data=decode('summary'),timeline=decode('timeline');
 assert.equal(data.trigger.screen,screen);
 assert.equal(data.version,1);
 assert(data.build&&data.build!=='dev');
 assert(timeline.samples.every(x=>x.t>=data.trigger.t-60000&&x.t<=data.trigger.t));
 assert.equal(before.playing,after.playing);
 if(screen==='pause'||screen==='menu')assert.equal(before.time,after.time);
 if(screen==='flight')assert(after.playing&&after.time>=before.time);
 if(screen==='replay'){
  assert.equal(before.paused,after.paused);
  if(before.paused)assert.equal(before.elapsed,after.elapsed);
 }
 log(screen,touch?'touch':'keyboard',{size,rows:timeline.samples.length,events:timeline.events.length,
  cost:await page.evaluate(()=>window.qaCost),heapMB:await heap(),before:before.elapsed??before.time,after:after.elapsed??after.time});
 return {data,timeline};
}

async function select(level){
 await click('[data-stage-id="training"]');
 await click('[data-level-id="'+level+'"]');
 await click('.enter-level');
 for(let i=0;i<60;i++){
  const s=await status();
  if(s.ready)break;
  if(i%5===0)log('loading',s,Math.round(bytes/1048576),'MiB');
  await page.waitForTimeout(1500);
 }
 log('briefing',await status(),Math.round(bytes/1048576),'MiB');
 await click('.flight-card .primary-button');
}

// A QA-only timing hook can bypass diagnostics on alternating frames of the
// same live scene. No flight, replay, camera or rendering state is assigned.
async function timing(n=12){
 if(!await page.evaluate(()=>Number.isFinite(window.qaCost))){
  log('No ops/qa/diagnostics-timing.mjs plugin in this build, skipping frame comparison');
  return;
 }
 const metrics=await page.evaluate(async n=>{
  const samples=[[],[]];
  const raf=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())));
  let prev=await raf();
  for(let i=0;i<n;i++){
   const off=i%4===1||i%4===2;
   window.qaOff=off;
   const next=await raf();
   samples[+off].push(Math.round(next-prev));prev=next;
  }
  window.qaOff=false;
  return samples.map(rows=>rows.sort((a,b)=>a-b));
 },n);
 log('rAF ms on/off',metrics);
}
async function negatives(){
 const prev=count;
 await page.keyboard.type('7070');
 await page.keyboard.down('Control');
 for(const key of '7700')await page.keyboard.press(key);
 await page.keyboard.up('Control');
 await page.evaluate(()=>{
  const key=(key,options={})=>window.dispatchEvent(new KeyboardEvent('keydown',{key,...options}));
  key('7');key('7',{repeat:true});key('0');key('0');
  key('7');key('7',{isComposing:true});key('0');key('0');
  key('7');key('7');window.dispatchEvent(new Event('blur'));key('0');key('0');
  for(const tag of ['input','textarea','div']){
   const field=document.createElement(tag);field.contentEditable='true';document.body.append(field);
   for(const key of '7700')field.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));
   field.remove();
  }
 });
 await page.keyboard.type('77');
 await page.waitForTimeout(3050);
 await page.keyboard.type('00');
 await page.waitForTimeout(150);
 assert.equal(count,prev);
}
async function storm(){
 await page.evaluate(()=>{
  for(let i=0;i<5000;i++){
   window.dispatchEvent(new ErrorEvent('error',{message:'Bearer diagSECRET',filename:'https://diagSECRET',error:new TypeError('password=diagSECRET')}));
  }
  const img=document.createElement('img');img.alt='diagSECRET';
  document.body.append(img);img.dispatchEvent(new Event('error'));img.remove();
  window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection',{promise:Promise.resolve(),reason:{name:'diagSECRET'}}));
 });
}
async function exercise(){
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForSelector('.stage-tabs',{timeout:60000});
 if(await page.evaluate(()=>document.documentElement.lang!=='zh-CN'))await click('.menu-header .language-switch');
 log('menu ready',await heap());
 if(scenario==='soak'){
  await negatives();
  await click('.menu-header .language-switch');
  await click('.menu-settings');
  assert.equal(await page.locator('.settings-panel .diagnostics-export').textContent(),'Export diagnostics');
  const earlier=(await capture('menu')).data.trigger.t;
  for(let i=0;i<13;i++){
   await page.waitForTimeout(4750);await storm();
   if(i%4===0)log('heap MiB',await heap());
  }
  const {timeline}=await capture('menu');
  assert(timeline.samples.length>90&&timeline.samples[0].t>earlier);
  assert(timeline.events.every(e=>e.t>earlier));
  assert(timeline.events.some(e=>e.reason==='IMG'));
  assert(timeline.events.some(e=>e.reason==='TypeError'&&e.count>=1000));
  return;
 }
 if(!mobile)await capture('menu');
 if(scenario==='taxi'){
  await select('taxi');
  await page.waitForFunction(()=>window.__flightSim.snapshot().traffic?.guide,{},{timeout:30000});
  log('guide ready',await status());
  await timing();
  await page.waitForFunction(()=>window.__flightSim.snapshot().speed>1);
  const {data}=await capture('flight');
  const d=data.trigger.ground;
  log('taxi',d);
  assert(d.comparable);
  assert(Math.abs(Math.hypot(...d.aircraftXZ.map((x,i)=>x-d.guide.xz[i]))-d.distance)<.003);
  assert(Math.abs(d.guideStation-d.aircraftStation-d.gap)<.002);
  await page.keyboard.press('p');
  await page.waitForSelector('.pause-menu');
  await capture('pause');
  return;
 }
 await select('basic-landing');
 await capture('flight');
 await click('.pause-button');
 await page.waitForSelector('.pause-menu');
 await capture('pause');
 await click('.pause-menu .menu-primary');
 log('landing',await status());
 await page.keyboard.down('ArrowUp');
 await page.waitForFunction(()=>!!window.__flightSim.snapshot().result,null,{timeout:90000});
 await page.keyboard.up('ArrowUp');
 if(await page.locator('.failure-skip').count())await click('.failure-skip');
 await page.waitForFunction(()=>window.__flightSim.replay()?.elapsed>.1&&!!window.__flightSim.viewStats().replayShot,null,{timeout:45000});
 await timing();
 await capture('replay',false);
 await click('.replay-pause');
 await page.waitForFunction(()=>window.__flightSim.replay()?.paused);
 const {data,timeline}=await capture('replay');
 const f=data.displayed.frame;
 const actual=await page.evaluate(()=>{const sim=window.__flightSim,v=sim.viewStats(),a=sim.aircraftStats();
  return {position:v.position,orientation:v.orientation,projection:v.projection,template:v.replayShot.template,aircraft:a.position,visible:a.visible};
 });
 for(const key of ['position','orientation','projection','template'])assert.deepEqual(f[key],actual[key]);
 assert.deepEqual(f.aircraft.position,actual.aircraft);
 assert.equal(f.aircraft.visible,actual.visible);
 assert.equal(f.elapsed,data.trigger.replay.elapsed);
 log('clip',f.clip,f.elapsed,f.template,'inFrame',f.aircraft.inFrame,'frames',timeline.samples.filter(s=>s.frame).length);
 await page.screenshot({path:output+'/replay.png',timeout:15000}).catch(e=>log('screenshot',e.name));
}
try{
 await exercise();
 assert.equal(requests.length,0);assert.equal(faults.length,0);
 log('passed',count,'downloads');
}catch(error){
 log('failed',error.name,error.message.slice(0,95),await status().catch(()=>null));
 await page.screenshot({path:output+'/failure.png',timeout:5000}).catch(()=>{});
 throw error;
}finally{await browser.close();}
