import {selectFleet} from './fleet-selection.mjs';
// Run in a dedicated QA browser with node ops/qa/run.mjs run -- node ops/check-cloud-menu.mjs URL
import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {checkEnglishUI} from './check-english-ui.mjs';
import {trainingStages,trainingOrder} from '../game/src/missions/menu-catalog.js';
import {TRAINING_MISSIONS,HISTORICAL_MISSIONS,getLevel} from '../game/src/missions/catalog.js';
import {evidenceDirectory,finishEvidence} from './qa/run.mjs';

const url=process.argv[2]||'http://127.0.0.1:18083/';
const mode=process.argv[3]||'matrix';
const out=await evidenceDirectory('cloud-menu','cloud-menu');
const start=Date.now(),b=await connect(url,1280,800);
const query=sel=>'document.querySelector('+JSON.stringify(sel)+')';
const wait=sel=>b.waitFor('!!'+query(sel));
const tick=()=>b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
async function click(sel,touch=false){
 await wait(sel);
 await b.evaluate(query(sel)+'.scrollIntoView({block:"nearest",inline:"nearest"})');
 const point=await b.evaluate(`(()=>{
  const el=${query(sel)},r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
  return !el.disabled&&el.contains(document.elementFromPoint(x,y))?{x,y}:null;
 })()`);
 assert(point,'Unreachable '+sel);
 if(!touch)await b.click(sel);
 else{
  await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
}
async function key(code,value=code){
 await b.key(code,value);await b.key(code,value,'keyUp');
}
async function focus(sel){
 assert(await b.evaluate('document.activeElement.matches('+JSON.stringify(sel)+')'),'Focus '+sel);
}
async function language(en){
 if(await b.evaluate('document.documentElement.lang==="en"')!==en)await click('.language-switch');
 await b.waitFor('document.documentElement.lang==='+JSON.stringify(en?'en':'zh-CN'));
}
async function capture(name){
 await tick();
 await b.evaluate('Promise.all([...document.querySelectorAll(".cloud-menu img")].map(i=>i.decode())).then(()=>true)');
 const brand=await b.evaluate(`(()=>{
  const header=document.querySelector('.menu-header');
  if(!header)return !document.querySelector('.cloud-menu');
  const img=header.querySelector('.cloudline-mark img');
  const r=img.getBoundingClientRect(),mark=img.parentElement.getBoundingClientRect();
  const nav=header.querySelector('nav');
  return img.currentSrc===new URL('assets/brand/cloudline_air_icon.svg',document.baseURI).href&&
   img.naturalWidth===img.naturalHeight&&r.width>0&&Math.abs(r.width-r.height)<1&&
   getComputedStyle(img).filter==='none'&&r.left>=0&&r.top>=0&&r.bottom<=innerHeight&&
   mark.right<=nav.getBoundingClientRect().left;
 })()`);
 assert(brand,'Cloudline icon source, colour or bounds in '+name);
 if(await b.evaluate('document.documentElement.lang==="en"'))await checkEnglishUI(b,name);
 const overflow=await b.evaluate(`[...document.querySelectorAll('.cloud-menu,.cloud-menu :is(button,.level-grid:not(.training-strip),.level-detail,.detail-scroll,.planner,.route-panel,.route-options,.airport-search),dialog[open],dialog button,.briefing-card')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth]).slice(0,4)`);
 await b.screenshot(out+'/'+name+'.png');
 console.log(Date.now()-start,name,JSON.stringify(overflow));
 assert.equal(overflow.length,0,'Horizontal overflow in '+name);
}
async function size(width,height){
 await b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await tick();
}
const stage=id=>click('[data-stage-id='+id+']');
const home=()=>click('.menu-home');
const snapshot=expr=>b.evaluate('window.__flightSim.snapshot().'+expr);
const label=sel=>b.evaluate(query(sel)+'.innerText.trim()');
const records=()=>b.evaluate(`['training','recent','completed','levels'].map(k=>localStorage.getItem('pilot-sim.'+k+'.v1'))`);

async function checkScene(home,canvasCount){
 await tick();
 const stats=await b.evaluate(`new Promise(resolve=>{
  const start=window.__flightSim.frameStats();
  let frames=0;
  requestAnimationFrame(function count(){
   if(++frames<5)return requestAnimationFrame(count);
   const end=window.__flightSim.frameStats(),menu=document.querySelector('.cloud-menu');
   resolve({
    scenes:document.querySelectorAll('.home-scene').length,
    apron:!!menu&&getComputedStyle(menu,'::before').backgroundImage.includes('brand/apron.webp'),
    canvases:document.querySelectorAll('canvas').length,
    updates:end.updateCount-start.updateCount,renders:end.renderCount-start.renderCount
   });
  });
 })`);
 console.log('scene',home,stats);
 assert.equal(stats.scenes,Number(home));
 assert.equal(stats.apron,!home);
 assert.equal(stats.canvases,canvasCount);
 assert(stats.updates<=5&&stats.renders<=5,'Extra world loop');
}

async function homeSmoke(){
 assert.match(await label('.recent-flight'),/暂无飞行记录|No flights yet/);
 assert.match(await label('.home-start'),/开始新任务|New mission/);
 const count=await b.evaluate('document.querySelectorAll("canvas").length');
 await capture('first-home');
 await click('.home-start');await wait('.catalog');
 await checkScene(false,count);
 await home();await focus('.home-start');await checkScene(true,count);
 console.log('home round trip ms',Date.now()-start);
}

// Dedicated QA profile with a previous CTU–SHA start and a takeoff personal best.
async function savedHome(){
 const before=await records();
 const count=await b.evaluate('document.querySelectorAll("canvas").length');
 for(const [width,height] of [[1672,941],[844,390]]){
  await size(width,height);
  for(const en of [false,true]){
   await language(en);
   const text=await label('.recent-flight');
   for(const value of [getLevel('ctu-sha').flight.number,'CTU → SHA','A320',en?'Chengdu Shuangliu':'成都双流',en?'Shanghai Hongqiao':'上海虹桥'])assert(text.includes(value),text);
   assert.equal(await label('.home-start'),en?'New mission':'开始新任务');
   await capture((en?'en':'zh')+'-'+width+'-home');
   assert(await b.evaluate(`[...document.querySelectorAll('.page-home button')].every(e=>{
    const r=e.getBoundingClientRect();
    return r.top>=0&&r.bottom<=innerHeight&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   })`),'Offscreen home control');
  }
 }
 await click('.home-start');await wait('[data-level-id=taxi].selected');
 await home();
 for(const [id,sel] of Object.entries({training:'.level-grid',airline:'.enter-flight',history:'[data-level-id=history-sichuan8633]',records:'.flight-log'})){
  await stage(id);await wait(sel);await checkScene(false,count+Number(id==='airline'));
  await home();await focus('[data-stage-id='+id+']');await checkScene(true,count);
 }
 await click('.recent-flight');await wait('.log-starts button');await home();await focus('.recent-flight');
 await click('.recent-flight');await click('.log-starts button');await wait('[data-route-id=ctu-sha]');
 await home();assert.deepEqual(await records(),before);
}
async function matrix(width,height,en){
 await size(width,height);await language(en);
 const prefix=(en?'en':'zh')+'-'+width+'-';
 if(mode==='matrix')await capture(prefix+'home');
 await stage('training');
 await click('.category-list button:first-child');await centered('taxi');
 assert.equal(await b.evaluate('document.querySelectorAll(".level-tile").length'),TRAINING_MISSIONS.length);
 await capture(prefix+'training');await checkCards();
 await click('.level-tile:last-child');await focus('.level-tile:last-child');
 await click('.category-list button:nth-child(3)');
 await centered('rejected-takeoff');
 await click('.practice');
 await focus('#confirm-title');
 if(mode==='matrix')await capture(prefix+'confirm');
 await click('.confirm-panel footer button:first-child');await focus('.practice');
 await home();await stage('history');
 assert.equal(await b.evaluate('document.querySelectorAll(".level-tile").length'),HISTORICAL_MISSIONS.length);
 await click('[data-level-id=history-sichuan8633]');await waitCentered('history-sichuan8633');
 await capture(prefix+'history');await checkCards();
 if(mode==='matrix'||width===375&&en){await home();await stage('records');await capture(prefix+'records');}
 await home();await stage('airline');await capture(prefix+'airline');
 await click('.swap-airports');await click('.route-events');
 await capture(prefix+'runways');await home();
 if(mode==='layout'&&!(width===375&&en))return;
 await click('.menu-settings');await focus('#settings-title');
 await capture(prefix+'settings');await key('Tab');await focus('.close-settings');
 await click('.open-help');await focus('#help-title');await capture(prefix+'help');
 await key('Escape');await focus('.open-help');await key('Escape');await focus('.menu-settings');
}
async function checkCards(){
 const overlaps=await b.evaluate(`(()=>{
  const tiles=[...document.querySelectorAll('.level-tile')];
  const rects=tiles.map(e=>e.getBoundingClientRect());
  return tiles.filter((e,i)=>{
   const a=rects[i];
   return e.scrollHeight>e.clientHeight+2||rects.slice(i+1).some(r=>a.x<r.right&&a.right>r.x&&a.y<r.bottom&&a.bottom>r.y);
  }).map(e=>e.dataset.levelId);
 })()`);
 assert.equal(overlaps.length,0,'Overlapping or clipped cards '+overlaps.join());
}

async function select(sel,value){
 const index=await b.evaluate(`(()=>{const e=${query(sel)};e.focus();return [...e.options].findIndex(o=>o.value===${JSON.stringify(value)})})()`);
 assert(index>=0);
 await key('Home');
 for(let n=0;n<index;n++)await key('ArrowDown');
 // Arrow keys commit immediately. Enter would open the native popup.
 assert.equal(await b.evaluate(query(sel)+'.value'),value);
}

async function interactions(){
 await language(true);
 await size(844,390);
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true});
 await click('.menu-settings',true);await wait('.settings-panel');
 const muted=()=>b.evaluate('document.querySelector(".menu-header .sound-button").ariaLabel');
 const initial=await muted();
 await click('.settings-panel .sound-button');assert.notEqual(await muted(),initial);
 await select('.settings-panel label:nth-of-type(1) select','low');
 await select('.settings-panel label:nth-of-type(2) select','0.35');
 await key('Escape');await focus('.menu-settings');
 await click('.menu-header .sound-button');assert.equal(await muted(),initial);
 assert.equal(await b.evaluate('localStorage.getItem("pilot-sim.cabin-motion")'),'0.35');
 assert.equal(await b.evaluate('localStorage.getItem("pilot-sim.cloud-quality")'),'low');
 await click('[data-stage-id=training]',true);await wait('.level-grid');
 await click('.category-list button:first-child',true);await centered('taxi');
 await click('[data-level-id=takeoff]',true);await tick();
 await key('KeyH','h');await wait('.help-panel');
 await key('KeyK','k');await key('KeyP','p');await key('KeyG','g');await key('Escape');
 assert.equal(await snapshot('playing'),false);await focus('[data-level-id=takeoff]');
 await click('.practice');await key('Escape');await focus('.practice');
 await click('.practice');await click('.confirm-panel .menu-primary');
 await wait('.briefing-card .primary-button:enabled');
 assert.equal(await snapshot('mission.practice'),true);
 await capture('practice-briefing');
 await click('.briefing-card .primary-button');await b.waitFor('window.__flightSim.snapshot().playing');
 await key('KeyF','f');
 await b.advanceThrust();
 await b.waitFor('window.__flightSim.snapshot().speed>2');
 await click('.level-menu-button');await wait('.catalog');
 assert.equal(await snapshot('playing'),false);
 const time=await snapshot('time');
 const position=()=>b.evaluate('(({levelId,phase,x,y,z,time,mission})=>[levelId,phase,x,y,z,time,mission.practice])(window.__flightSim.snapshot())');
 const paused=await position(),saved=await records();
 await click('.enter-level');await wait('.confirm-panel');await key('Escape');
 await key('KeyP','p');await key('KeyK','k');assert.equal(await snapshot('time'),time);
 await home();await capture('resume');
 assert.equal(await label('.home-start'),'Resume flight');
 assert.match(await label('.recent-flight'),/Phase practice/);
 const count=await b.evaluate('document.querySelectorAll("canvas").length');
 await stage('history');await checkScene(false,count);await home();await checkScene(true,count);
 assert.deepEqual(await position(),paused);
 await click('.home-start');await b.waitFor('window.__flightSim.snapshot().playing');
 await b.waitFor('window.__flightSim.snapshot().time>'+time);
 const resumed=await position();
 console.log('resume',paused,resumed);
 assert.deepEqual(resumed.slice(0,2),paused.slice(0,2));
 assert.equal(resumed[6],true);
 assert(resumed[4]<paused[4]&&paused[4]-resumed[4]<30,'Position discontinuity');
 assert.deepEqual(await records(),saved);
 await click('.level-menu-button');await wait('.catalog');
 await click('.enter-level');await click('.confirm-panel .menu-primary');
 await wait('.briefing-card');assert.equal(await snapshot('mission.practice'),false);
 await key('KeyH','h');await wait('.help-panel');await key('Escape');await wait('.briefing-card');
 await click('.level-menu-button');await wait('.catalog');await key('Escape');await wait('.briefing-card');
 await click('.level-menu-button');await home();await stage('records');await capture('actual-start');
 await b.send('Page.reload');await wait('.home-menu');
 assert.equal(await b.evaluate('document.documentElement.lang'),'en');
 await focus('.home-actions h1');
 assert.equal(await label('.home-start'),'New mission');
 assert.deepEqual(await records(),saved);
 assert.equal(await b.evaluate('localStorage.getItem("pilot-sim.cloud-quality")'),'low');
 assert.equal(await b.evaluate('localStorage.getItem("pilot-sim.cabin-motion")'),'0.35');
 await language(false);await size(1672,941);
 await capture('home-recent');await click('.home-start');
 await centered('takeoff');
 assert.equal(await b.evaluate('document.querySelector(".tile-recommended").closest(".level-tile").dataset.levelId'),'taxi');
}

async function planner(){
 await size(1280,800);await language(true);await stage('airline');
 const route=()=>b.evaluate('document.querySelector(".enter-flight").dataset.routeId');
 await click('.map-zoom');await click('[data-route-slot=origin]');
 await b.evaluate('document.querySelector("[data-city-id=new-york]").focus()');
 await key('Enter');await wait('[role=option]');await key('ArrowDown');await key('Escape');
 await focus('.airport-search input');
 await click('[data-city-id=new-york] circle:last-of-type');await click('[data-airport-option=jfk]');
 await click('[data-airport-id=lax] circle:last-of-type');assert.equal(await route(),'jfk-lax');
 await click('.swap-airports');assert.equal(await route(),'lax-jfk');
 await click('.map-zoom');
 await click('[data-route-slot=origin]');
 await click('[data-airport-id=daxing] circle:last-of-type');
 await click('[data-airport-id=xiaoshan] circle:last-of-type');
 assert.equal(await route(),'pkx-hgh');
 await selectFleet(b,{model:'a380'});await capture('aircraft');
 await selectFleet(b,{model:'a320'});
 const alternate=await b.evaluate('document.querySelector("[data-route-runway=daxing]").options[1].value');
 await select('[data-route-runway=daxing]',alternate);
 assert.equal(await b.evaluate('document.querySelector("[data-route-runway=daxing]").value'),alternate);
 await capture('route-selection');
 if(await b.evaluate('document.querySelector(".enter-flight").disabled'))await select('[data-route-runway=daxing]','17L');
 await click('.enter-flight');await wait('.briefing-card');
 assert.equal(await snapshot('levelId'),'pkx-hgh');
 await capture('route-briefing');
}
const tile=id=>'[data-level-id="'+id+'"]';
const position=()=>b.evaluate(`(()=>{
 const grid=document.querySelector('.level-grid'),detail=document.querySelector('.detail-scroll');
 return {category:document.querySelector('.category-list [aria-pressed=true]').textContent,
  selected:document.querySelector('.level-tile.selected').dataset.levelId,grid:grid.scrollLeft,detail:detail.scrollTop};
})()`);
async function waitCentered(id){
 await b.waitFor(`(()=>{
  const list=document.querySelector('.training-strip');
  const tile=list.querySelector('.selected[aria-pressed=true]');
  const center=e=>{const r=e.getBoundingClientRect();return r.left+r.width/2};
  return tile.dataset.levelId===${JSON.stringify(id)}&&Math.abs(center(tile)-center(list))<=1;
 })()`,5000);
}
async function centered(id){
 await waitCentered(id);
 const info=await b.evaluate(`(()=>{
  const grid=document.querySelector('.training-strip'),cards=[...grid.children],tile=grid.querySelector('.selected');
  const bounds=grid.getBoundingClientRect(),r=tile.getBoundingClientRect();
  const partial=el=>{
   if(!el)return false;
   const a=el.getBoundingClientRect(),width=Math.min(bounds.right,a.right)-Math.max(bounds.left,a.left);
   return width>4&&width<a.width;
  };
  const tabs=[...document.querySelectorAll('.category-list button')];
  return {ids:cards.map(el=>el.dataset.levelId),pressed:tabs.map(el=>el.ariaPressed==='true'),
   full:r.left>=bounds.left&&r.right<=bounds.right&&r.top>=bounds.top&&r.bottom<=bounds.bottom,
   single:cards.every(el=>Math.abs(el.getBoundingClientRect().y-r.y)<1),
   neighbors:[partial(tile.previousElementSibling),partial(tile.nextElementSibling)],
   title:document.querySelector('.level-detail h2').textContent.endsWith(tile.querySelector('strong').textContent),
   scene:!document.querySelector('.level-detail img')&&!!tile.querySelector('img.mission-scene')};
 })()`);
 assert.deepEqual(info.ids,trainingOrder);
 assert.deepEqual(info.pressed,trainingStages.map(([,ids])=>ids.includes(id)));
 assert.deepEqual(info.neighbors,[id!==trainingOrder[0],id!==trainingOrder.at(-1)]);
 assert(info.single&&info.full&&info.title&&info.scene,JSON.stringify(info));
}
async function swipe(touch=false,expected='low-visibility'){
 const {x,y,width}=await b.evaluate(`(()=>{
  const r=document.querySelector('.training-strip').getBoundingClientRect();
  return {x:r.left+r.width*.2,y:r.y+r.height/2,width:r.width};
 })()`);
 async function input(type,step){
  const point={x:x+width*.6*step/8,y};
  if(touch)await b.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:type==='End'?[]:[point]});
  else await b.send('Input.dispatchMouseEvent',{type:'mouse'+({Start:'Pressed',Move:'Moved',End:'Released'})[type],
   ...point,button:'left',buttons:type==='End'?0:1,clickCount:1});
 }
 await input('Start',0);
 for(let i=1;i<=8;i++){
  await input('Move',i);
  await new Promise(r=>setTimeout(r,25));
 }
 // Release without a fling so that the expected nearest tile is deterministic.
 await new Promise(r=>setTimeout(r,180));
 await input('End',8);
 if(expected.startsWith('history-'))await waitCentered(expected);
 else await centered(expected);
}
async function historyInput(){
 const check=async id=>{
  await waitCentered(id);
  const level=getLevel(id);
  const detail=await b.evaluate(`[document.querySelector('.detail-scroll h2').textContent,
   document.querySelector('.event-date time').dateTime,document.querySelector('.level-tile.selected strong').textContent]`);
  assert.deepEqual(detail,[level.title,level.eventDate,level.title]);
 };
 const category=i=>click('.category-list button:nth-child('+i+')');
 await language(false);await stage('training');
 await click('.category-list button:first-child');await centered('taxi');
 await key('ArrowRight');await centered('takeoff');
 const dimensions=()=>b.evaluate(`['.catalog-left','.level-tile.selected'].map(sel=>{
  const el=document.querySelector(sel);return [el.offsetWidth,el.offsetHeight];
 })`);
 const training=await dimensions();
 await home();await stage('history');await check('history-us1549');
 assert.deepEqual(await dimensions(),training);
 await key('ArrowLeft');await check('history-us1549');
 await key('ArrowRight');await check('history-qf32');
 await swipe(false,'history-us1549');await check('history-us1549');
 await key('ArrowRight');await category(3);await check('history-af447');
 await key('ArrowRight');await check('history-cx780');
 await key('ArrowRight');await check('history-cx780');
 await category(1);await check('history-cx780');
 await size(390,844);
 await b.send('Emulation.setTouchEmulationEnabled',{enabled:true});
 await swipe(true,'history-af447');await check('history-af447');
 await category(2);await check('history-us1549');
 await key('ArrowRight');await check('history-qf32');
 await key('ArrowRight');await key('ArrowRight');await check('history-taca110');
 await key('ArrowRight');await check('history-ural178');
 await size(844,390);await check('history-ural178');
 await home();await stage('history');await check('history-ural178');
 assert.equal(await b.evaluate('document.querySelectorAll(".level-tile").length'),5);
 console.log('Training and history dimensions, keyboard, mouse drag, touch swipe, filters and return OK');
}
async function trainingSmoke(){
 await language(false);await stage('training');
 await click('.category-list button:nth-child(3)');await centered('rejected-takeoff');
 await swipe();
 await capture('desktop-cross-stage');
 await home();await stage('training');await centered('low-visibility');
 console.log(Date.now()-start,'Desktop drag across stage and return');
}
// Hit the exposed edge directly. The generic click helper scrolls a target
// into view first, which would hide bugs in adjacent-card hit testing.
async function adjacent(id){
 const point=await b.evaluate(`(()=>{
  const el=${query(tile(id))},r=el.getBoundingClientRect();
  const list=el.parentElement.getBoundingClientRect();
  const x=(Math.max(r.left,list.left)+Math.min(r.right,list.right))/2,y=r.y+r.height/2;
  return el.contains(document.elementFromPoint(x,y))?{x,y}:null;
 })()`);
 assert(point,id);
 for(const type of ['mousePressed','mouseReleased'])await b.send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
 await centered(id);
}
async function trainingInput(){
 await language(false);await stage('training');
 const tab=i=>click('.category-list button:nth-child('+i+')');
 const moveToLast=async from=>{
  const steps=trainingOrder.indexOf('engine-out')-trainingOrder.indexOf(from);
  for(let i=0;i<steps;i++)await key('ArrowRight');
  await centered('engine-out');await key('ArrowRight');await centered('dual-glide');
 };
 await tab(1);await centered('taxi');await capture('desktop-first');
 await adjacent('takeoff');await adjacent('handling');
 await key('ArrowLeft');await centered('takeoff');await focus(tile('takeoff'));
 await key('ArrowRight');await centered('handling');
 await tab(3);await tab(1);await tab(2);await centered('autopilot');
 await tab(3);await key('ArrowLeft');await centered('low-visibility');
 await key('ArrowRight');await centered('rejected-takeoff');
 await key('ArrowRight');await centered('athr-failure');
 await moveToLast('athr-failure');await capture('desktop-last');
 await checkCards();
 for(const [width,height] of [[844,390],[375,812]]){
  await size(width,height);await centered('dual-glide');await capture(width+'-last');
  await language(width===844);await tab(1);await centered('taxi');await capture(width+'-first');
  await tab(3);await centered('rejected-takeoff');
  if(width===844){
   await b.send('Emulation.setTouchEmulationEnabled',{enabled:true});
   await swipe(true);
   await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  }
  await capture(width+'-middle');await checkCards();
  await b.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  const previous=width===844?'crosswind':'low-visibility';
  await key('ArrowLeft');await centered(previous);
  await moveToLast(previous);
  await b.send('Emulation.setEmulatedMedia',{features:[]});
 }
}
async function trainingEntry(){
 await catalog();
 console.log(Date.now()-start,'History and training positions restored');
 const [progress]=await records();
 await smoke();await centered('dual-glide');
 assert.equal(await snapshot('mission.practice'),false);
 await click('.practice');await focus('#confirm-title');
 await key('ArrowRight');await key('Escape');await focus('.practice');await centered('dual-glide');
 await click('.practice');await click('.confirm-panel .menu-primary');
 await wait('.briefing-card .primary-button:enabled');
 assert.equal(await snapshot('levelId'),'dual-glide');
 assert.equal(await snapshot('mission.practice'),true);
 await capture('phase-practice');
 await click('.level-menu-button');await centered('dual-glide');
 assert.equal((await records())[0],progress);
}
async function remember(id){
 await click(tile(id));await tick();
 if(id.startsWith('history-'))await waitCentered(id);
 else await centered(id);
 const maxScroll=await b.evaluate(`(()=>{
  const detail=document.querySelector('.detail-scroll');
  detail.scrollBy(0,85);
  return detail.scrollHeight-detail.clientHeight;
 })()`);
 await tick();
 const before=await position();
 assert.equal(before.selected,id);
 assert.equal(before.detail,Math.min(85,maxScroll));
 return before;
}
async function returnFromBriefing(before){
 await click('.enter-level');await wait('.briefing-card');
 assert.equal(await snapshot('levelId'),before.selected);
 await click('.level-menu-button');await wait('.catalog');await tick();
 assert.deepEqual(await position(),before);
 console.log(Date.now()-start,'Briefing return',before);
}
async function catalog(){
 await language(false);await size(844,390);await stage('training');
 await click('.category-list button:nth-child(3)');await centered('rejected-takeoff');
 const training=await remember('flap-jam');
 assert(training.grid>0);
 await home();await stage('history');
 await click('.category-list button:nth-child(2)');
 const history=await remember('history-ural178');
 assert(history.grid>0&&history.detail>0);
 await home();await stage('training');await tick();
 assert.deepEqual(await position(),training);
 await home();await stage('history');await tick();
 assert.deepEqual(await position(),history);
 await click('.category-list button:first-child');await home();
}
async function catalogLayout(){
 for(const [w,h] of [[1672,941],[844,390],[375,812]]){
  await size(w,h);
  for(const en of [false,true]){
   await language(en);
   const prefix=(en?'en':'zh')+'-'+w+'-';
   if(mode==='catalog'){
    await stage('training');await click('.category-list button:first-child');
    await centered('taxi');await click('.category-list button:nth-child(2)');await centered('autopilot');
    await capture(prefix+'training');await checkCards();
    await home();
   }
   await stage('history');
   await click(tile('history-us1549'));await waitCentered('history-us1549');
   await click(tile('history-sichuan8633'));await waitCentered('history-sichuan8633');
   await capture(prefix+'history');await checkCards();
   assert(await b.evaluate('getComputedStyle(document.querySelector(".historical-records")).fontSize===getComputedStyle(document.querySelector(".detail-scroll")).fontSize'));
   await home();
  }
 }
}
async function smoke(){
 await size(844,390);await stage('training');
 await click('.category-list button:nth-child(3)');await centered('rejected-takeoff');
 const before=await remember('dual-glide');
 assert(before.grid>0,JSON.stringify(before));
 await returnFromBriefing(before);
}
try{
 await b.waitFor('window.__flightSim&&!!document.querySelector(".home-menu")',60000);
 if(mode==='history-input')await historyInput();
 else if(mode==='training-smoke')await trainingSmoke();
 else if(mode==='training-input')await trainingInput();
 else if(mode==='training-entry')await trainingEntry();
 else if(mode==='home-smoke')await homeSmoke();
 else if(mode==='home-saved')await savedHome();
 else if(mode==='smoke')await smoke();
 else if(mode==='catalog'||mode==='history-layout'){
  if(mode==='catalog')await catalog();
  await catalogLayout();
 }else if(mode==='empty-log'||mode==='legacy-log'){
  const legacy=mode==='legacy-log';
  await language(false);
  await click(legacy?'.recent-flight':'[data-stage-id=records]');
  await wait('.flight-log');
  assert.equal(await b.evaluate('document.querySelectorAll(".log-completed button").length'),0);
  assert.equal(await b.evaluate('document.querySelectorAll(".log-starts button").length'),legacy?1:0);
  assert.deepEqual(await b.evaluate('[...document.querySelectorAll(".log-summary strong")].map(e=>e.innerText)'),['0','—','—']);
  assert.equal(await b.evaluate('!!document.querySelector(".log-contact")'),false);
  if(legacy){
   assert(await b.evaluate('document.querySelector(".log-starts").innerText.includes("阶段练习")'));
   assert(await b.evaluate('document.querySelector(".log-coverage:nth-of-type(2)").innerText.includes("PKX → HGH")'));
   assert(await b.evaluate('document.querySelector(".flight-log").innerText.includes("旧存档")'));
  }else assert.equal(await b.evaluate('document.querySelectorAll(".log-coverage span,.log-scores button").length'),0);
  await capture(mode+'-zh');
  await language(true);await size(844,390);await capture(mode+'-en');
  if(legacy){
   await click('.log-starts button');
   await wait('[data-level-id=takeoff].selected');
  }
 }
 else if(mode==='actions')await interactions();
 else if(mode==='route')await planner();
 else if(mode==='progress'){
  await language(false);
  await size(1672,941);await stage('training');
  assert.equal(await b.evaluate('document.querySelectorAll(".level-tile.completed").length'),2);
  assert.equal(await b.evaluate('document.querySelector(".level-tile.selected").dataset.levelId'),'taxi');
  await centered('taxi');
  const [progress]=await records();
  const saved=JSON.parse(progress).levels;
  assert.equal(await label('.training-count'),'2 / '+TRAINING_MISSIONS.length);
  for(const id of ['takeoff','handling']){
   assert.equal(await b.evaluate(query(tile(id))+'.querySelectorAll(".tile-stars svg").length'),saved[id].stars);
  }
  await capture('training-progress');await checkCards();
  await home();await stage('records');await capture('saved-scores');
  await language(true);await size(844,390);await capture('scores-en');
  const id=await b.evaluate('document.querySelector(".log-scores button").textContent.includes("Takeoff")?"takeoff":"handling"');
  await click('.log-scores button');await centered(id);
  assert((await label('.detail-scroll')).includes(String(saved[id].bestScore)));
  assert.equal((await records())[0],progress);
 }else if(mode==='layout'||mode==='matrix'){
  for(const [w,h] of [[375,812],[844,390],[1280,800]]){
   for(const en of [true,false])await matrix(w,h,en);
  }
 }
 else throw Error('Unknown menu check: '+mode);
 // Records-only checks never enter a failure scene. Report optional incident
 // audio preloads separately, retaining the strict checks for other modes.
 const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');
 if(mode==='empty-log'||mode==='legacy-log'){
  const preload=e=>e.method==='Log.entryAdded'&&e.params.entry.source==='network'&&
   /\/assets\/radio\/failure\/[^/]+\.mp3\?/.test(e.params.entry.url);
  const missing=errors.filter(preload);
  if(missing.length)console.warn('Incident audio preloads failed',missing.length,missing[0].params.entry.text);
  assert.equal(errors.length,missing.length,JSON.stringify(errors.filter(e=>!preload(e)).slice(0,2)).slice(0,450));
 }else
 assert.equal(errors.length,0,JSON.stringify(errors.slice(0,2)).slice(0,450));
} catch(error){
 await b.screenshot(out+'/failure.png');
 console.log(await b.evaluate('[document.activeElement?.className,document.body.innerText.slice(0,360)]'));
 throw error;
}finally{await b.close();await finishEvidence();}
