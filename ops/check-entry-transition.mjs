import assert from 'node:assert/strict';
import {entryBrand} from '../game/src/missions/menu-catalog.js';

// Observe the rendered transition without intercepting game handlers or clocks.
function observeEntry(){
 const frames=[],events=[];
 const start=performance.now();
 const record=e=>events.push([e.animationName,e.type,performance.now()-start]);
 document.addEventListener('animationstart',record);
 document.addEventListener('animationend',record);
 let frame;
 function sample(){
  const dialog=document.querySelector('.entry-transition[open]');
  if(dialog){
   const cover=dialog.firstElementChild,brand=cover.firstElementChild;
   const css=getComputedStyle(cover),rect=brand.getBoundingClientRect();
   const image=brand.querySelector('img'),box=image.getBoundingClientRect();
   frames.push({ms:performance.now()-start,x:parseFloat(css.getPropertyValue('--x')),y:parseFloat(css.getPropertyValue('--y')),
    radius:parseFloat(css.getPropertyValue('--radius')),clip:css.clipPath,
    width:cover.offsetWidth,height:cover.offsetHeight,viewport:[innerWidth,innerHeight],black:css.backgroundColor,
    brand:brand.textContent,label:dialog.getAttribute('aria-label'),logo:image.naturalWidth,
    src:image.src,visible:box.width>0,box:[box.x,box.y,box.width,box.height],naturalHeight:image.naturalHeight,
    brandOpacity:+getComputedStyle(brand).opacity,
    center:[rect.x+rect.width/2,rect.y+rect.height/2],color:css.color,opacity:+getComputedStyle(dialog).opacity,
    ready:dialog.dataset.ready==='true',card:!!document.querySelector('.briefing-card'),
    loading:!!document.querySelector('.briefing-card .airport-loading')});
  }
  frame=requestAnimationFrame(sample);
 }
 sample();
 return ()=>{
  cancelAnimationFrame(frame);
  document.removeEventListener('animationstart',record);
  document.removeEventListener('animationend',record);
  return {frames,events};
 };
}

export async function triggerEntry(b,selector,input='mouse',repeat=false){
 const id=await b.evaluate('document.querySelector(".page-history .level-tile.selected")?.dataset.levelId');
 const carrier=id&&entryBrand({stage:'history',id});
 if(id)assert(carrier,id);
 const rect=await b.evaluate(`(()=>{
  const button=document.querySelector('${selector}');
  button.scrollIntoView({block:'nearest'});
  if('${input}'==='keyboard')button.focus();
  return button.getBoundingClientRect().toJSON();
 })()`);
 const {result}=await b.send('Runtime.evaluate',{expression:'('+observeEntry+')()'});
 const x=rect.x+rect.width*(input==='keyboard'?.5:.34),y=rect.y+rect.height*.5;
 for(let i=0;i<=(repeat?1:0);i++){
  if(input==='keyboard'){
   await b.key('Enter','Enter');await b.key('Enter','Enter','keyUp');
  }else if(input==='touch'){
   await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else for(const type of ['mousePressed','mouseReleased'])await b.send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:i+1});
 }
 return async({cancelled=false,delayed=false}={})=>{
  await b.waitFor((cancelled?'!!document.querySelector(".page-history")':'!!document.querySelector(".briefing-card")')+
    '&&!document.querySelector(".entry-transition")',30000);
  const {result:{value:{frames,events}}}=await b.send('Runtime.callFunctionOn',{objectId:result.objectId,
    functionDeclaration:'function(){return this()}',returnByValue:true});
  const first=frames[0],covered=frames.find(f=>f.clip==='none'&&f.opacity===1&&f.brandOpacity===1&&f.visible);
  const opacity=frames.filter(f=>f.ready).map(f=>f.opacity);
  console.log({input,id,frames:frames.length,events,opacity});
  assert(first,'No entry frames');
  for(const f of frames){
   assert.equal(f.label,carrier?.name??'云际航空');
   assert(f.src.endsWith(carrier?.src??'/assets/brand/cloudline_air_icon.svg'),f.src);
   assert.equal(f.brand,carrier?(f.visible?'':carrier.name):'云际航空');
   if(carrier&&f.visible){
    const [left,top,w,h]=f.box;
    assert(left>0&&top>0&&Math.abs(left*2+w-f.width)<2&&Math.abs(top*2+h-f.height)<2);
    assert(Math.abs(w*f.naturalHeight/f.logo-h)<1&&w>=Math.min(240,f.width*.8));
   }
  }
  if(delayed)assert(frames.some(f=>!f.visible&&f.brandOpacity===1));
  if(cancelled){
   assert(frames.every(f=>!f.card));
   return {first,events};
  }
  assert(Math.abs(first.x-x)<2&&Math.abs(first.y-y)<2);
  assert(first.clip.startsWith('circle(')&&!first.card);
  assert.equal(events.filter(([n,t])=>n==='entry-cover'&&t==='animationstart').length,1);
  assert(covered?.logo);
  assert.equal(events.filter(([n,t])=>n==='entry-cover'&&t==='animationend').length,1);
  assert.equal(covered.black,'rgb(0, 0, 0)');
  assert.equal(covered.color,'rgb(255, 255, 255)');
  const {width,height,center,radius}=covered;
  assert.deepEqual([width,height],covered.viewport);
  assert(Math.abs(center[0]-width/2)<2&&Math.abs(center[1]-height/2)<2);
  for(const u of [0,width])for(const v of [0,height])assert(radius>=Math.hypot(u-first.x,v-first.y));
  assert(opacity.some(value=>value<1&&value>0));
  assert(opacity.every((value,i)=>!i||value<=opacity[i-1]));
  assert(frames.every(f=>!f.ready||f.card));
  return {input,first,covered,events,fade:frames.find(f=>f.ready)};
 };
}

// Run on the history page. Hold only the old carrier response while a new
// dialog opens. Real Escape and menu clicks exercise cancellation and re-entry.
export async function checkHistoryChange(b){
 const select=async id=>{
  const tile='[data-level-id="history-'+id+'"]';
  await b.evaluate(`document.querySelector('${tile}').scrollIntoView({block:'nearest'})`);
  await b.click(tile);
  await b.waitFor(`!!document.querySelector('${tile}.selected')`);
 };
 const cancel=async()=>{
  await b.key('Escape','Escape');
  await b.key('Escape','Escape','keyUp');
 };
 await b.send('Network.setCacheDisabled',{cacheDisabled:true});
 await b.send('Fetch.enable',{patterns:['sichuan','air-france'].map(file=>({urlPattern:'*/history-transition/'+file+'.svg'}))});
 try{
  const start=b.events.length;
  await select('sichuan8633');
  const first=await triggerEntry(b,'.enter-level');
  await b.waitFor('document.querySelector(".entry-carrier")?.textContent==="四川航空 SICHUAN AIRLINES"');
  await b.evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve()))');
  const pending=b.events.slice(start).filter(e=>e.method==='Fetch.requestPaused');
  assert(pending.length);
  await cancel();
  await first({cancelled:true});
  await select('qf32');
  const second=await triggerEntry(b,'.enter-level');
  for(const event of pending)await b.send('Fetch.continueRequest',{requestId:event.params.requestId});
  await b.waitFor('document.querySelector(".entry-carrier img")?.naturalWidth>0');
  await b.evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve()))');
  await cancel();
  await second({cancelled:true});
  const repeat=await triggerEntry(b,'.enter-level');
  await b.evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve()))');
  await cancel();
  await repeat({cancelled:true});
  await select('af447');
  const third=await triggerEntry(b,'.enter-level');
  await b.evaluate(`new Promise(resolve=>{
   function sample(){
    const brand=document.querySelector('.entry-carrier');
    if(!brand||+getComputedStyle(brand).opacity===1)resolve();
    else requestAnimationFrame(sample);
   }
   requestAnimationFrame(sample);
  })`);
  const delayed=b.events.slice(start).filter(e=>e.method==='Fetch.requestPaused'&&e.params.request.url.endsWith('/air-france.svg'));
  assert(delayed.length);
  for(const event of delayed)await b.send('Fetch.continueRequest',{requestId:event.params.requestId});
  await third({delayed:true});
 }finally{
  await b.send('Fetch.disable');
  await b.send('Network.setCacheDisabled',{cacheDisabled:false});
 }
}
