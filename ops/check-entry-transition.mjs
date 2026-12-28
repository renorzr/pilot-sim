import assert from 'node:assert/strict';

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
   frames.push({ms:performance.now()-start,x:parseFloat(css.getPropertyValue('--x')),y:parseFloat(css.getPropertyValue('--y')),
    radius:parseFloat(css.getPropertyValue('--radius')),clip:css.clipPath,
    width:cover.offsetWidth,height:cover.offsetHeight,viewport:[innerWidth,innerHeight],black:css.backgroundColor,
    brand:brand.textContent,logo:brand.querySelector('.game-icon')?.naturalWidth,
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
 return async()=>{
  await b.waitFor('!!document.querySelector(".briefing-card")&&!document.querySelector(".entry-transition")',30000);
  const {result:{value:{frames,events}}}=await b.send('Runtime.callFunctionOn',{objectId:result.objectId,
    functionDeclaration:'function(){return this()}',returnByValue:true});
  const first=frames[0],covered=frames.find(f=>f.clip==='none'&&f.opacity===1);
  const opacity=frames.filter(f=>f.ready).map(f=>f.opacity);
  console.log({input,x,y,first,covered,events,frames:frames.length,opacity});
  assert(Math.abs(first.x-x)<2&&Math.abs(first.y-y)<2);
  assert(first.clip.startsWith('circle(')&&!first.card);
  assert.equal(events.filter(([n,t])=>n==='entry-cover'&&t==='animationstart').length,1);
  assert(covered&&covered.logo&&covered.brand==='云际航空');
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
