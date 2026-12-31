import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {observeInstallation} from '../src/install.js';
import {createFlightClock,watchFlightActivity} from '../src/flight-activity.js';

function browser(userAgent='Android'){
 const media=Object.assign(new EventTarget(),{matches:false});
 const document=Object.assign(new EventTarget(),{hidden:false});
 const win=Object.assign(new EventTarget(),{navigator:{userAgent},document,matchMedia:()=>media});
 const show=visible=>{document.hidden=!visible;document.dispatchEvent(new Event('visibilitychange'));};
 return {win,show,media};
}
function offer(win,prompt){
 const event=Object.assign(new Event('beforeinstallprompt',{cancelable:true}),{prompt});
 win.dispatchEvent(event);
 return event;
}

test('Android needs a browser offer, consumes it once, and can retry with a fresh event',async()=>{
 const {win}=browser(),store=observeInstallation(win),seen=[];
 const off=store.subscribe(()=>seen.push(store.snapshot()));
 assert.equal(store.snapshot(),null);
 let calls=0;
 const first=offer(win,()=>{calls++;});
 first.userChoice=Promise.resolve({outcome:'dismissed'});
 assert(first.defaultPrevented);
 const result=store.prompt();
 assert.equal(await store.prompt(),undefined);
 assert.equal(await result,'dismissed');
 assert.equal(calls,1);
 offer(win,()=>{throw Error('expired');});
 assert.equal(await store.prompt(),'error');
 offer(win,async()=>({outcome:'accepted'}));
 assert.equal(await store.prompt(),'accepted');
 offer(win,()=>{});
 assert.equal(store.snapshot(),null);
 assert.deepEqual(seen.slice(0,6),['android',null,'android',null,'android',null]);
 off();store.dispose();
});
test('appinstalled and standalone discard a pending offer without prompting',async()=>{
 for(const signal of ['appinstalled','standalone']){
  const {win,media}=browser(),store=observeInstallation(win);
  let calls=0;
  offer(win,()=>{calls++;});
  if(signal==='appinstalled')win.dispatchEvent(new Event(signal));
  else{media.matches=true;media.dispatchEvent(new Event('change'));}
  assert.equal(store.snapshot(),null);
  media.matches=false;
  await store.prompt();
  assert.equal(calls,0);
  store.dispose();
 }
});
test('iPhone guide is for the web page only, desktop keeps its native behavior',()=>{
 const {win,media}=browser('iPhone'),store=observeInstallation(win);
 assert.equal(store.snapshot(),'iphone');
 win.navigator.standalone=true;
 assert.equal(store.snapshot(),null);
 win.navigator.standalone=false;
 media.matches=true;
 assert.equal(store.snapshot(),null);
 media.matches=false;
 win.dispatchEvent(new Event('appinstalled'));
 assert.equal(store.snapshot(),null);
 store.dispose();
 const desktop=browser('Linux'),native=observeInstallation(desktop.win);
 assert(!offer(desktop.win,()=>{}).defaultPrevented);
 assert.equal(native.snapshot(),null);
 native.dispose();
});

function sentinel(){
 const lock=new EventTarget();
 lock.releases=0;
 lock.release=async()=>{lock.releases++;lock.dispatchEvent(new Event('release'));};
 return lock;
}
test('hide releases once, page return waits for confirmation, clean up a new lock on pause',async()=>{
 const {win,show}=browser(),locks=[];
 win.navigator.wakeLock={request:async type=>{
  assert.equal(type,'screen');
  const lock=sentinel();locks.push(lock);return lock;
 }};
 let count=0;
 const start=()=>watchFlightActivity(win,()=>count++);
 const stop=start();await Promise.resolve();
 win.dispatchEvent(new Event('blur'));
 assert.equal(count,0);
 show(false);win.dispatchEvent(new Event('pagehide'));show(true);stop();
 assert.equal(count,1);assert.equal(locks.length,1);assert.equal(locks[0].releases,1);
 const pause=start();await Promise.resolve();pause();
 assert.equal(locks[1].releases,1);
});
test('unavailable, rejected and system-released locks never interrupt flight',async()=>{
 for(const mode of ['missing','reject','revoked']){
  const {win}=browser(),lock=sentinel();
  if(mode!=='missing')win.navigator.wakeLock={request:async()=>{
   if(mode==='reject')throw Error('denied');
   return lock;
  }};
  let pauses=0;
  const stop=watchFlightActivity(win,()=>pauses++);
  await Promise.resolve();
  lock.dispatchEvent(new Event('release'));
  assert.equal(pauses,0);
  win.dispatchEvent(new Event('pagehide'));
  assert.equal(pauses,1);
  stop();assert.equal(lock.releases,0);
 }
});
test('late request cannot replace the resumed lock, hidden startup never requests',async()=>{
 const {win,show}=browser(),first=sentinel(),second=sentinel();
 const pending=Promise.withResolvers();
 let calls=0,pauses=0;
 win.navigator.wakeLock={request:()=>++calls===1?pending.promise:Promise.resolve(second)};
 const start=()=>watchFlightActivity(win,()=>pauses++);
 start();show(false);start();assert.equal(calls,1);assert.equal(pauses,2);
 show(true);const stop=start();
 pending.resolve(first);await Promise.resolve();
 assert.equal(first.releases,1);assert.equal(second.releases,0);
 stop();assert.equal(second.releases,1);
});

test('background discards queued time even when no hidden ticks run',()=>{
 let now=0;
 const clock=createFlightClock(()=>now);
 assert.equal(clock.flightStep(clock.elapsed(now=3900)),2);
 clock.reset(true);
 assert.equal(clock.pending,0);
 assert.equal(clock.elapsed(now=70000),null);
 clock.reset();
 assert.equal(clock.flightStep(clock.elapsed(now+30)),.03);
});

test('standalone launch stays within the hosting prefix and PNG sizes match',async()=>{
 const folder=new URL('../../public/assets/brand/',import.meta.url);
 const manifest=JSON.parse(await readFile(new URL('yunji.webmanifest',folder)));
 assert.equal(manifest.display,'standalone');
 assert.equal(manifest.orientation,'any');
 for(const base of ['/','/pilot-sim/']){
  const url=new URL(base+'assets/brand/yunji.webmanifest','https://example.test');
  for(const field of ['scope','start_url'])assert.equal(new URL(manifest[field],url).pathname,base);
 }
 assert(manifest.icons.some(icon=>icon.purpose==='maskable'));
 for(const {src,sizes} of [...manifest.icons,{src:'yunji-apple.png',sizes:'180x180'}]){
  const png=await readFile(new URL(src,folder));
  assert.equal(png.toString('ascii',1,4),'PNG');
  assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),sizes);
 }
});

test('route lists resolve selected airframes, airports, runway calls and both languages',async()=>{
 const {routeResources,airportGroup}=await import('../src/offline/route.js');
 const {AIRPORTS,runwayOptions}=await import('../src/airports/registry.js');
 const {AIRLINE_ROUTES}=await import('../src/missions/catalog.js');
 const {AIRLINE_AIRCRAFT,airlineAppearance,airlineLiveries}=await import('../src/missions/aircraft-selection.js');
 const {aircraftResources}=await import('../src/aircraft/catalog.js');
 const {existsSync}=await import('node:fs');
 const lock=JSON.parse(await readFile(new URL('../../ops/assets/store-lock.json',import.meta.url)));
 const paths=new Set(lock.packs.flatMap(p=>p.files.map(f=>'/'+p.prefix+f.path)));
 const local=path=>existsSync(new URL('../../public'+path,import.meta.url));
 const hongkong=JSON.parse(await readFile(new URL('../../ops/assets/hongkong/radio-assets.json',import.meta.url)));
 for(const row of hongkong.assets)paths.add('/'+row.path);
 const route=AIRLINE_ROUTES.find(a=>a.id==='sha-pvg');
 const plane=airlineAppearance({model:'a320'});
 const plans=['zh','en'].map(lang=>routeResources(route,{},plane,lang));
 assert(plans[0].urls.length>plans[1].urls.length);
 assert.equal(plans[0].boarding,plans[1].boarding);
 assert.equal(airportGroup(AIRPORTS.find(a=>a.id==='hongqiao')).region,'shanghai');
 assert.deepEqual(airportGroup(AIRPORTS.find(a=>a.id==='lga')).folders,['jfk','new-york']);
 const requested=new Set();
 for(const {model} of AIRLINE_AIRCRAFT)for(const {id:livery} of airlineLiveries(model)){
  const appearance=airlineAppearance({model,livery}),plan=routeResources(route,{},appearance,'en');
  assert(plan.urls.includes(aircraftResources(appearance).paint.url));
  for(const url of plan.urls)requested.add(url);
 }
 for(const a of AIRPORTS){
  const mission=AIRLINE_ROUTES.find(r=>r.origin===a.id);
  for(const {id} of runwayOptions(a.id))for(const lang of ['en','zh']){
   const plan=routeResources(mission,{[a.id]:id},plane,lang);
   assert(plan.boarding);
   for(const url of plan.urls)requested.add(url);
  }
 }
 for(const url of requested){
  const path=url.split(/[?#]/)[0];
  assert(paths.has(path)||local(path),path);
 }
});
