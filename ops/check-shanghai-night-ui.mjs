// Use a dedicated local CDP profile. Build game/scripts/shanghai-views.html
// as an additional Vite entry for the review only, alongside the application.
import {chooseMapAirport} from './airport-selection.mjs';
import {connect} from './cdp.mjs';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const base=new URL(process.argv[2]),out='qa/shanghai-night';
assert(['localhost','127.0.0.1'].includes(base.hostname));
await mkdir(out,{recursive:true});
const bases=process.argv[3]==='bases',comparison=bases||process.argv[3]==='facades';
const trafficReview=['traffic','record'].includes(process.argv[3]);
const compact=comparison||trafficReview;
const rangeReview=process.argv[3]==='range';
const b=await connect('about:blank',rangeReview?800:compact?960:1280,rangeReview?450:compact?540:720,process.env.RESUME_TARGET||null);
const shots=new URL('scripts/shanghai-views.html',base);
const navigate=async url=>{
 await b.send('Page.navigate',{url:url.href});
 await b.waitFor('typeof window.measure==="function"&&location.href==='+JSON.stringify(url.href),90000);
};
const errors=()=>b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');
async function capture(id){
 const {data}=await b.send('Page.captureScreenshot',{format:'jpeg',quality:95});
 await writeFile(out+'/'+id+'.jpg',Buffer.from(data,'base64'));
}
async function measure(name,mode,count){
 const record=await b.evaluate(`window.measure('${name}','${mode}',${count})`);
 assert.equal(record.timeOfDay,mode);
 assert(record.triangles>10000);
 assert.deepEqual(errors(),[]);
 console.log(new Date().toISOString(),record);
 return record;
}
async function facades(){
 const version=process.argv[4];
 assert(['before','after'].includes(version));
 const path=out+'/'+version+(bases?'-bases':'')+'.json';
 const log=process.env.RESUME_SHOTS==='1'?JSON.parse(await readFile(path,'utf8')):[];
 // Keep completed stills. Restart an interrupted pullback from its
 // settled anchor, preserving the same direction of LOD transitions.
 for(const key of ['homes','towers']){
  const start=log.findIndex(r=>r.label===key+'-start');
  if(start>=0&&!log.some(r=>r.label===key+'-35'))log.splice(start);
 }
 async function take(name,mode,distance,label,count=1){
  if(log.some(row=>row.label===label))return;
  const row=await b.evaluate(`window.measure('${name}','${mode}',${count},${distance},true)`);
  assert.equal(row.timeOfDay,mode);
  assert(row.buildings>0&&row.triangles>10000);
  assert.deepEqual(errors(),[]);
  const data=await b.evaluate('window.reviewFrame.split(",")[1]');
  assert(data.length>10000,'Blank canvas '+label);
  await writeFile(out+'/'+version+'-'+label+'.jpg',Buffer.from(data,'base64'));
  log.push({...row,label});
  console.log(new Date().toISOString(),label,row.ms,row.calls,row.buildings);
  await writeFile(path,JSON.stringify(log));
 }
 shots.searchParams.set('airport','pudong');
 if(!process.env.RESUME_TARGET)await navigate(shots);
 if(bases){
  for(const name of ['bases','jinmao','shanghai'])await take(name,'night',0,name);
  return;
 }
 for(const name of ['homes','towers']){
  const near=name==='homes'?300:1100;
  for(const distance of [near,2150,5200])await take(name,'night',distance,name+distance);
  await take(name,'day',near,name+'-day');
  await take(name,'night',3150,name+'-start');
  for(let i=0;i<36;i++)await take(name,'night',3150+30*i,name+'-'+i,0);
 }
 shots.searchParams.set('airport','xiaoshan');
 await navigate(shots);
 await take('final','day',0,'xiaoshan');
}
async function rangeShots(){
 const version=process.argv[4];
 assert(['before','after'].includes(version));
 const prefix=out+'/range-'+version;
 await navigate(shots);
 const records=[];
 for(const capture of [true,false]){
  if(!capture){
   await b.send('Page.navigate',{url:'about:blank'});
   await b.waitFor('location.href==="about:blank"');
   await navigate(shots);
  }
  for(let i=0;i<(capture?53:48);i+=capture?1:4){
   const {image,...row}=await b.evaluate('trafficRange('+i+','+capture+')');
   assert(row.triangles>10000&&row.calls>0&&row.ms>0);
   assert.equal(row.lights.failed,0);
   assert.deepEqual(errors(),[]);
   if(capture)await writeFile(prefix+'-'+i+'.jpg',Buffer.from(image,'base64'));
   records.push({...row,capture});
   await writeFile(prefix+'.json',JSON.stringify(records));
   console.log(version,i,row.ms,row.core,row.regional,row.points);
  }
 }
}
async function trafficShots(){
 await navigate(shots);
 const records=[];
 if(process.argv[3]!=='record')for(const name of ['straight','curve','deck','portal']){
  const record=await b.evaluate(`measure('${name}','night',6,0,false,1/12)`);
  assert.equal(record.timeOfDay,'night');
  assert(record.triangles>10000&&record.calls>0);
  records.push(record);
  console.log(record);
  await writeFile(out+'/traffic.json',JSON.stringify(records,null,2));
 }
 // Record separately so JPEG readback is excluded from the measurements.
 for(const name of ['straight','curve','deck','portal']){
  await b.evaluate(`measure('${name}','night',1)`);
  const start=Number(process.env['RESUME_'+name.toUpperCase()]||0);
  console.log(new Date().toISOString(),name,start);
  let previous;
  for(let i=start;i<(name==='straight'?42:30);i++){
   const paused=name==='straight'&&i>=15&&i<27;
   const delta=i===start?(start+1-(name==='straight'?Math.max(0,Math.min(12,start-14)):0))/10:paused?0:.1;
   const data=await b.evaluate(`trafficFrame(${delta})`);
   if(paused&&previous)assert(data===previous,'Paused frame moved');
   if(name==='straight'&&i===27)assert(data!==previous,'Traffic did not resume');
   previous=data;
   await writeFile(out+'/'+name+i+'.jpg',Buffer.from(data.split(',')[1],'base64'));
  }
 }
 assert.deepEqual(errors(),[]);
}
async function practices(pauseOnly=false){
 await b.send('Page.navigate',{url:base.href});
const frame=()=>b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
const click=async q=>{
 await b.waitFor('document.querySelector('+JSON.stringify(q)+')!=null');
 await b.evaluate('document.querySelector('+JSON.stringify(q)+').scrollIntoView({block:"nearest"})');
 await frame();await b.click(q);await frame();
};
const tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');await frame()};
const state=async()=>await b.evaluate('window.__flightSim.snapshot()');

 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',90000);
 if(await b.evaluate('document.documentElement.lang==="en"'))await click('.language-switch');
 await click('[data-stage-id=airline]');
 for(const id of pauseOnly?['pudong']:['hongqiao','pudong']){
  await chooseMapAirport(b,id);
  assert(await b.evaluate('document.querySelector("[data-lighting=practice]").ariaPressed==="true"'));
  await click('[data-lighting=practice]:last-child');
  await capture(id+'-menu');
  await click('[data-level-id='+id+'-landing]');
  await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',300000);
  assert.equal((await state()).timeOfDay,'night');
  await click('.flight-card .primary-button');
  if(await b.evaluate('!!document.querySelector(".skip-intro")'))await click('.skip-intro');
  await b.waitFor('!document.querySelector(".airport-intro")&&window.__flightSim.snapshot().time>0',90000);
  await capture(id+'-cockpit');
  if(pauseOnly){
   const sample=()=>b.evaluate(`(()=>{
    const {time,playing}=window.__flightSim.snapshot();
    const {ticks,regional}=window.__flightSim.stats().city.roadTraffic;
    return {time,playing,ticks,clock:regional.clock};
   })()`);
   await tap('KeyP','p');
   const frozen=await sample();
   assert(!frozen.playing&&Number.isFinite(frozen.clock));
   await capture('traffic-paused');
   await new Promise(resolve=>setTimeout(resolve,1500));
   assert.deepEqual(await sample(),frozen);
   await tap('KeyP','p');
   await b.waitFor('window.__flightSim.stats().city.roadTraffic.regional.clock>'+frozen.clock,30000);
   const resumed=await sample();
   assert(resumed.playing&&resumed.time>frozen.time);
   console.log({frozen,resumed});
   await capture('traffic-resumed');
   break;
  }
  await b.restartMission();
  assert.equal((await state()).timeOfDay,'night');
  await tap('KeyK','k');
  assert.equal((await state()).timeOfDay,'night');
  assert((await state()).mission.practice);
  await click('.level-menu-button');
  await click('[data-stage-id=airline]');
  await click('[data-level-id='+id+'-landing]');
  await b.waitFor('window.__flightSim.snapshot().timeOfDay==="day"');
  await frame();await capture(id+'-day-return');
  console.log(id,'practice, retry, checkpoint and day return passed');
  await click('.level-menu-button');
  await click('[data-stage-id=airline]');
 }
 assert.deepEqual(errors(),[]);
}
// node ops/check-shanghai-night-ui.mjs <fixture URL> terminals before|after
async function terminals(){
 const version=process.argv[4];
 assert(['before','after'].includes(version));
 const path=out+'/'+version+'-terminals.json';
 const rows=process.env.RESUME_SHOTS==='1'?JSON.parse(await readFile(path,'utf8')):[];
 for(const id of ['pudong','hongqiao']){
  shots.searchParams.set('airport',id);
  await navigate(shots);
  async function take(name,mode,suffix=mode,offset=0){
   const label=[id,name,suffix].join('-');
   if(rows.some(row=>row.label===label))return;
   const row=await b.evaluate(`measure('${name}','${mode}',1,${offset},true)`);
   assert.equal(row.id,id);
   assert.equal(row.timeOfDay,mode);
   assert(row.triangles>10000);
   assert.deepEqual(errors(),[]);
   const data=await b.evaluate('window.reviewFrame.split(",")[1]');
   assert(data.length>10000,label);
   await writeFile(out+'/'+version+'-'+label+'.jpg',Buffer.from(data,'base64'));
   rows.push({...row,label});
   await writeFile(path,JSON.stringify(rows,null,2));
   console.log(new Date().toISOString(),label,row.ms,row.triangles);
  }
  for(const name of ['apron','approach','aerial']){
   await take(name,'day');
   await take(name,'night');
   if(version==='after'&&name==='apron')await take(name,'day','return');
  }
  await take('final','night');
  if(id==='pudong')await take('skyline','night');
  if(version==='after')for(const offset of [90,100,110])await take('approach','night','move'+offset,offset);
 }
}
try{
 if(rangeReview)await rangeShots();
 else if(process.argv[3]==='terminals')await terminals();
 else if(comparison)await facades();
 else if(trafficReview)await trafficShots();
 else if(process.argv[3]==='pause')await practices(true);
 else if(process.argv[3]==='practice')await practices();
 else if(process.argv[3]==='bytes'){
  await b.send('Network.enable');
  const samples=[];
  for(const mode of ['day','night']){
   await b.send('Network.clearBrowserCache');
   await b.send('Storage.clearDataForOrigin',{origin:base.origin,storageTypes:'indexeddb,cache_storage'});
   for(const cache of ['cold','warm']){
    const start=b.events.length;
    shots.searchParams.set('run',mode+cache);
    await navigate(shots);
    await measure('stand',mode,1);
    const requests=new Map(),bytes={};
    for(const {method,params:p} of b.events.slice(start)){
     if(method==='Network.responseReceived')requests.set(p.requestId,p.response.url);
     if(method!=='Network.loadingFinished')continue;
     const url=requests.get(p.requestId);
     if(!url?.startsWith(base.origin))continue;
     const path=new URL(url).pathname;
     bytes[path]=(bytes[path]||0)+p.encodedDataLength;
    }
    const total=Object.values(bytes).reduce((a,b)=>a+b,0);
    samples.push({mode,cache,total,bytes});
    console.log(mode,cache,total);
    await writeFile(out+'/network.json',JSON.stringify(samples,null,2));
    await b.send('Page.navigate',{url:'about:blank'});
    await b.waitFor('location.href==="about:blank"');
   }
  }
 }else for(const id of process.argv.slice(3)){
  assert(['hongqiao','pudong'].includes(id));
  shots.searchParams.set('airport',id);
  if(!process.env.RESUME_TARGET)await navigate(shots);
  const path=out+'/'+id+'.json';
  const measurements=process.env.RESUME_SHOTS==='1'?JSON.parse(await readFile(path,'utf8').catch(()=>'[]')):[];
  for(const name of ['stand','taxi','final',...(id==='pudong'?['skyline','river']:[])]){
   for(const mode of ['day','night']){
    if(measurements.some(m=>m.name===name&&m.timeOfDay===mode))continue;
    measurements.push(await measure(name,mode,6));
    await capture([id,name,mode].join('-'));
    await writeFile(out+'/'+id+'.json',JSON.stringify(measurements,null,2));
   }
  }
 }
}finally{console.log(errors().slice(0,2));await b.close();}
