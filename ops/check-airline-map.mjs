import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';

import {connect} from './cdp.mjs';
import {chooseAirportPractice,chooseMapAirport} from './airport-selection.mjs';
import {AIRPORTS} from '../game/src/airports/registry.js';
import {AIRLINE_ROUTES} from '../game/src/missions/catalog.js';
const evidence = await evidenceDirectory('check-airline-map', 'check-airline-map');
const url=process.argv[2]||'http://127.0.0.1:18082/',b=await connect(url,1360,820),report={url};
const settle=()=>b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
async function click(selector){
 await b.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await settle();
 const hit=await b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e===h||e.contains(h);})()`);
 assert(hit,'Occluded click: '+selector);await b.click(selector);await settle();
}
const routeId=()=>b.evaluate('document.querySelector(".enter-flight").dataset.routeId');
const viewport=()=>b.evaluate('JSON.stringify([...document.querySelectorAll("[data-city-id] circle:last-of-type")].map(e=>[e.getAttribute("cx"),e.getAttribute("cy")]))');
async function english(){assert.deepEqual(await b.evaluate('document.body.innerText.split("\\n").filter(s=>/\\p{Script=Han}/u.test(s))'),[]);assert.deepEqual(await b.evaluate('window.__flightSim.missingTranslations()'),[]);}
// These two routes are monotone in screen x. Measure the icon against the
// painted SVG path independently of the application's distance sampler.
async function recordMotion(duration,newRoute){
 // Start observing before the click. Waiting for paint and CDP round trips
 // can lose the entire first flash on a software renderer.
 if(newRoute)await new Promise((resolve,reject)=>{
  const previous=document.querySelector('.route-plane');
  const observer=new MutationObserver(()=>{
   const current=document.querySelector('.route-plane');
   if(!current||current===previous)return;
   clearTimeout(timeout);
   observer.disconnect();
   resolve();
  });
  const timeout=setTimeout(()=>{observer.disconnect();reject(Error('No new route'));},20000);
  observer.observe(document.querySelector('.world-route-map'),{childList:true,subtree:true});
 });
 const line=document.querySelector('.route-line'),flash=document.querySelector('.route-flash');
 const gradient=document.getElementById(flash.getAttribute('stroke').slice(5,-1));
 const plane=document.querySelector('.route-plane'),length=line.getTotalLength();
 const point=f=>line.getPointAtLength(f*length),a=point(0),b=point(1);
 const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
 const frames=[],start=performance.now();
 return new Promise((resolve,reject)=>{
  const observer=new MutationObserver(sample);
  observer.observe(plane,{attributes:true,attributeFilter:['transform']});
  function sample(){
   try{
    const time=performance.now(),matrix=plane.transform.baseVal;
    const {e:x,f:y}=matrix.getItem(0).matrix;
    let lo=0,hi=1;
    for(let i=0;i<20;i++){
     const mid=(lo+hi)/2;
     if((point(mid).x-x)*(b.x-a.x)<0)lo=mid;else hi=mid;
    }
    const position=(lo+hi)/2,p=point(position-.0001),q=point(position+.0001);
    const angle=matrix.getItem(1).angle*Math.PI/180;
    const alignment=(Math.sin(angle)*(q.x-p.x)-Math.cos(angle)*(q.y-p.y))/distance(p,q);
    if(distance({x,y},point(position))>.1||!(alignment>.9999))throw Error('Off route or wrong heading at '+position);
    let sweep=null;
    if(getComputedStyle(flash).display!=='none'){
     const back=-Number(flash.getAttribute('stroke-dashoffset'))/length;
     const span=parseFloat(flash.getAttribute('stroke-dasharray'))/length;
     const front=back+span;
     const tail={x:gradient.x1.baseVal.value,y:gradient.y1.baseVal.value};
     const tip={x:gradient.x2.baseVal.value,y:gradient.y2.baseVal.value};
     if((back>=0&&distance(tail,point(back))>.1)||(front<=1&&distance(tip,point(front))>.1))throw Error('Gradient off route');
     sweep=front/(1+span);
    }
    frames.push({time,position,sweep});
    if(time-start<duration)return;
    observer.disconnect();
    resolve({length,frames,scale:matrix.getItem(2).matrix.a,
     sameStroke:flash.getAttribute('d')===line.getAttribute('d')&&getComputedStyle(flash).strokeWidth===getComputedStyle(line).strokeWidth,
     white:!!gradient.querySelector('stop[stop-color="white"]'),
     passive:[plane,flash,line].every(el=>getComputedStyle(el).pointerEvents==='none')});
   }catch(error){observer.disconnect();reject(error);}
  }
  if(newRoute)sample();
 });
}

async function motionChecks(cycle){
 const started=performance.now();
 report.motion=[];
 async function measure(name,duration=0,previousStart){
  const {frames,length,scale,sameStroke,white,passive}=await b.evaluate(`(${recordMotion})(${duration},${previousStart===undefined})`);
  const first=frames[0],last=frames.at(-1);
  const epoch=previousStart??first.time;
  const pulses=[],wraps=[];
  let maxGap=0;
  for(const [i,frame] of frames.entries()){
   const elapsed=frame.time-epoch,phase=elapsed%3000;
   const prev=frames[i-1];
   if(prev){
    maxGap=Math.max(maxGap,frame.time-prev.time);
    if(prev.position>frame.position+.1)wraps.push({before:prev.time-epoch,after:elapsed});
   }
   const error=Math.abs((frame.position*3-1)*20000-elapsed%20000);
   assert(Math.min(error,20000-error)<100,name+' speed or progress changed at '+elapsed);
   if(frame.sweep!==null){
    if(prev?.sweep==null)pulses.push({start:elapsed,from:frame.sweep});
    Object.assign(pulses.at(-1),{end:elapsed,to:frame.sweep});
    assert(Math.abs(frame.sweep*1000-phase)<100||phase>2900&&frame.sweep<.1||phase<100&&frame.sweep>.9,name+' sweep direction or speed');
   }else assert(phase<100||phase>900,name+' flash disappeared early');
  }
  const stats={name,length,scale,frames:frames.length,first,last,maxGap,wraps,pulses};
  report.motion.push(stats);
  console.log(JSON.stringify(stats));
  assert(sameStroke&&white&&passive,name+' must use the blue stroke geometry and allow pointer events through');
  if(previousStart===undefined)assert(Math.abs(first.position-1/3)<.002,name+' did not restart near one third');
  if(duration>=3000)assert(pulses.length&&frames.some(f=>f.sweep===null),name+' missing flash or pause');
  if(duration>=20000){
   // Every recorded frame must match the two clocks above. Bracket the
   // reset with its adjacent frames instead of assuming a fixed frame rate.
   assert.equal(wraps.length,1);
   assert(wraps[0].before<20100&&wraps[0].after>19900);
   assert.equal(pulses.length,7);
   // First and last visible frames can be well inside the sweep. Infer
   // travel time from the actual distance between those frames.
   const durations=pulses.filter(p=>p.to-p.from>.2).map(p=>(p.end-p.start)/(p.to-p.from));
   assert(durations.length>=3,'Insufficient flash samples');
   const durationMs=durations.reduce((a,b)=>a+b)/durations.length;
   assert(Math.abs(durationMs-1000)<80,'Expected a one-second flash');
   const starts=pulses.map(p=>p.start-durationMs*p.from);
   for(let i=1;i<starts.length;i++)assert(Math.abs(starts[i]-starts[i-1]-durationMs-2000)<100,'Expected a two-second pause');
   assert(frames.some(f=>f.position>.64)&&last.position<.36);
  }
  return {epoch,length,scale};
 }
 const origin=cycle?'daxing':'pudong',destination=cycle?'shuangliu':'xiaoshan';
 async function endpoints(from,to){
  const route=AIRLINE_ROUTES.find(r=>r.origin===from&&r.destination===to);
  assert.equal(await routeId(),route.id);
  assert(await b.evaluate(`(()=>{
   const line=document.querySelector('.route-line');
   return ${JSON.stringify([from,to])}.every((id,i)=>{
    const pin=document.querySelector('[data-pin="'+id+'"] circle'),p=line.getPointAtLength(i*line.getTotalLength());
    return Math.hypot(pin.cx.baseVal.value-p.x,pin.cy.baseVal.value-p.y)<.1;
   });
  })()`),'Route must start and end at the selected pins');
 }
 if(!cycle)await click('.language-switch');
 await chooseMapAirport(b,origin);
 assert.equal(await b.evaluate('document.querySelectorAll(".route-line,.route-flash,.route-plane").length'),0);
 const name=cycle?'pkx-ctu':'pvg-hgh';
 async function select(){
  await chooseMapAirport(b,destination);
  await endpoints(origin,destination);
  await b.evaluate(`new Promise((resolve,reject)=>{
   const start=performance.now();
   function check(){
    const f=document.querySelector('.route-flash');
    if(f.style.display!=='none'&&-f.getAttribute('stroke-dashoffset')/f.getTotalLength()>.46)resolve();
    else if(performance.now()-start>6000)reject(Error('No visible flash'));
    else requestAnimationFrame(check);
   }
   check();
  })`);
  await b.screenshot(`${evidence}/${name}.png`);
 }
 const [flight]=await Promise.all([measure(name,cycle?20300:4050),select()]);
 if(!cycle){
  await click('.map-tools button:first-child');
  const zoom=await measure('zoom in',3050,flight.epoch);
  assert(zoom.length>flight.length*1.6);
  await click('.map-tools button:nth-child(2)');
  const restored=await measure('zoom out',0,flight.epoch);
  assert(Math.abs(restored.length-flight.length)<.1);
  await b.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:false});
  await settle();
  const small=await measure('compact',3100,flight.epoch);
  assert(small.length<flight.length&&Math.abs(small.scale-.72)<.001);
  await b.screenshot(`${evidence}/compact.png`);
 }
 await Promise.all([measure('swapped',3400),click('.swap-airports')]);
 await endpoints(destination,origin);
 await click('.map-zoom');
 assert(await b.evaluate('!!document.querySelector(".route-line")&&!document.querySelector(".route-plane")'));
 await click('.map-focus');
 assert(await b.evaluate('!!document.querySelector(".route-plane")'));
 await click('[data-route-slot=destination]');
 assert.equal(await b.evaluate('document.querySelectorAll(".route-line,.route-flash,.route-plane").length'),0);
 report.motionSeconds=(performance.now()-started)/1000;
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');
 assert.equal(report.errors.length,0,'Unexpected browser errors');
 report.passed=true;
}

const motion=process.argv.includes('--motion-cycle')||process.argv.includes('--motion-interactions');
try{
 await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',120000);
 if(await b.evaluate('document.documentElement.lang!=="zh-CN"'))await click('.language-switch');
 await click('[data-stage-id=airline]');await b.waitFor('!!document.querySelector(".world-route-map")');
 if(await b.evaluate('!!JSON.parse(localStorage.getItem("pilot-sim.airline-map.v1"))?.bounds'))await click('.map-zoom');
 assert.equal(await b.evaluate('document.querySelectorAll(".airline-mode-tabs,[data-airline-mode]").length'),0);
 if(motion)await motionChecks(process.argv.includes('--motion-cycle'));
 else await checkPlanner();
}catch(e){report.error=e.message;await b.screenshot(`${evidence}/failed.png`).catch(()=>{});throw e;}
finally{await writeEvidence(`${evidence}/browser.json`,JSON.stringify(report,null,2));await b.close();}

async function checkPlanner(){
 async function focused(){
  const pins=await b.evaluate(`(()=>{
   const panel=document.querySelector('.route-panel').getBoundingClientRect();
   return [...document.querySelectorAll('[data-pin] circle:last-of-type')].filter(el=>{
    const r=el.getBoundingClientRect();return r.left>=0&&r.right<panel.left&&r.top>=0&&r.bottom<innerHeight;
   }).length;
  })()`);
  assert.equal(pins,2,'Both endpoints must fit beside the panel');
 }
 for(const airport of AIRPORTS){
  await chooseMapAirport(b,airport.id);
  assert.equal(await b.evaluate('document.querySelector(".practice-entry").dataset.selectedAirport'),airport.id);
  assert.equal(await b.evaluate('document.querySelectorAll(".practice-entry [data-level-id]").length'),2);
 }
 await click('[data-route-slot=origin]');
 await click('.airport-search input');
 await b.send('Input.insertText',{text:'成都'});
 await b.waitFor('!!document.querySelector("[data-airport-option=shuangliu]")');
 await click('[data-airport-option=shuangliu]');
 assert(await b.evaluate('document.querySelector("[data-city-id=shanghai]").dataset.reachable==="true"'));
 await click('[data-city-id=shanghai] circle:last-of-type');
 assert.equal(await b.evaluate('document.querySelectorAll("[data-airport-option]").length'),2);
 await click('[data-airport-option=hongqiao]');
 assert.equal(await routeId(),'ctu-sha');await focused();
 await b.screenshot(`${evidence}/desktop-zh.png`);
 await click('.language-switch');await english();await settle();
 await click('[data-route-slot=origin]');assert.equal(await b.evaluate('document.querySelectorAll("[data-set-endpoint]").length'),0);
 for(const route of AIRLINE_ROUTES){await chooseMapAirport(b,route.origin);await chooseMapAirport(b,route.destination);assert.equal(await routeId(),route.id);await focused();}
 report.routes=AIRLINE_ROUTES.length;console.log(AIRLINE_ROUTES.length+' routes and automatic focus passed');
 await click('.map-zoom');
 // Keyboard and pointer selection use the same alternating endpoint flow.
 await b.evaluate('document.querySelector("[data-city-id=new-york]").focus()');await b.key('Enter','Enter');await b.key('Enter','Enter','keyUp');await settle();assert(await b.evaluate('!!document.querySelector("[data-airport-option=jfk]")'));await click('[data-airport-option=jfk]');assert.equal(await b.evaluate('document.querySelector(".practice-entry").dataset.selectedAirport'),'jfk');
 await click('[data-airport-id=lax] circle:last-of-type');assert.equal(await routeId(),'jfk-lax');await click('.swap-airports');assert.equal(await routeId(),'lax-jfk');
 await focused();const detail=await viewport();await click('.map-zoom');assert.notEqual(await viewport(),detail);
 await b.screenshot(`${evidence}/desktop-en.png`);
 for(const [width,height]of[[844,390],[700,390]]){
  await b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await settle();
  for(const ap of AIRPORTS){await chooseMapAirport(b,ap.id);assert.equal(await b.evaluate('document.querySelector(".practice-entry").dataset.selectedAirport'),ap.id);}
  await click('.practice-entry summary');
  for(const action of ['takeoff','landing']){
   const sel='.practice-entry [data-level-id$="-'+action+'"]';
   await b.evaluate(`document.querySelector('${sel}').scrollIntoView({block:'nearest'})`);await settle();
   assert(await b.evaluate(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect();return r.top>=0&&r.bottom<=document.querySelector('.enter-flight').getBoundingClientRect().top;})()`));
  }
  await click('.practice-entry summary');
  await b.evaluate('document.querySelector(".enter-flight").scrollIntoView({block:"nearest"})');await settle();
  const rect=await b.evaluate('document.querySelector(".enter-flight").getBoundingClientRect().toJSON()');assert(rect.top>=0&&rect.bottom<=height&&rect.right<=width);await english();await b.screenshot(`${evidence}/${width}-en.png`);await click('.language-switch');await b.screenshot(`${evidence}/${width}-zh.png`);await click('.language-switch');
 }
 await b.send('Emulation.setDeviceMetricsOverride',{width:1360,height:820,deviceScaleFactor:1,mobile:false});await settle();
 await click('[data-route-slot=origin]');await chooseMapAirport(b,'xiaoshan');const plannedRoute=await routeId();
 for(const id of['xiaoshan-takeoff','xiaoshan-landing']){
  await chooseAirportPractice(b,id);await b.waitFor(`window.__flightSim.snapshot().levelId===${JSON.stringify(id)}&&!!document.querySelector('.briefing-card')`,120000);
  await b.screenshot(`${evidence}/${id}-brief.png`);await click('.level-menu-button');await b.waitFor('!!document.querySelector(".world-route-map")');assert.equal(await routeId(),plannedRoute);assert.equal(await b.evaluate('document.querySelector(".practice-entry").dataset.selectedAirport'),'xiaoshan');
 }
 await click('.enter-flight');await b.waitFor(`window.__flightSim.snapshot().levelId===${JSON.stringify(plannedRoute)}&&!!document.querySelector('.briefing-card')`,120000);report.actualBriefing=await b.evaluate('window.__flightSim.snapshot().levelId');
 await click('.edit-route');
 assert.equal(await routeId(),plannedRoute);
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(report.errors,[]);report.passed=true;console.log('Unified map: '+AIRLINE_ROUTES.length+' routes, multi-airport cities, EN/ZH, 3 landscape sizes, both practices and route return passed');
}
