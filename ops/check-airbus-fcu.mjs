import {managedApproachSpeed} from '../game/src/aircraft/systems.js';
// Run against the local fcu-fit fixture. Each PNG is one 100 ms simulation
// step. Encode the numbered PNGs at 10 fps without a second flight.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';
import {segments} from '../game/src/aircraft/seven-segment.js';
import {FCU_FRAME_ASSET} from '../game/src/views/fcu-layout.js';

// A frame-only change needs the real panel geometry and hit tests on every
// layout, without re-recording the unrelated 75-step segment animation.
const models=process.argv.slice(2);
const fitOnly=models[0]==='--fit-only';
if(fitOnly)models.shift();
assert(models.length,'Specify aircraft model(s)');
const base=process.env.FCU_TEST_URL||'http://127.0.0.1:18083/';
const root=await evidenceDirectory('airbus-fcu','fcu');
const clip={x:340,y:470,width:960,height:144,scale:2};
const actions=new Map([
 [5,'Increase target speed'],[12,'Increase target heading'],[19,'Increase target altitude'],
 [26,'Flight director FD'],[33,'Flight director FD'],[40,'.fcu-label'],
 [47,'.fcu-power'],[57,'.fcu-power'],[65,'.fcu-label'],
]);
const pad=(value,n=3)=>String(Math.round(value)).padStart(n,'0');
const raf='new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))';
function observe(){
 const s=window.__fcuFit.snapshot(),panel=document.querySelector('.fcu-panel');
 const rect=e=>e.getBoundingClientRect(),inside=(a,b)=>a.left>=b.left-.5&&a.top>=b.top-.5&&a.right<=b.right+.5&&a.bottom<=b.bottom+.5;
 const bounds=rect(panel.querySelector('.fcu-target-bank'));
 const outputs=[...panel.querySelectorAll('output')];
 const windows=outputs.map(o=>{
  const svg=o.querySelector('svg');
  return {label:svg.ariaLabel,groups:[...svg.querySelectorAll('g')].map(g=>
   g.matches('.lit')?g.children.length===2?'+':'-':
   [...g.children].map((p,i)=>p.matches('.lit')?'abcdefg'[i]:'').join('')),
   dot:!!svg.querySelector('circle.lit'),
   fits:inside(rect(svg),rect(o))&&rect(o).width>0&&rect(o).height>0&&
    [...svg.querySelectorAll('path,circle')].every(p=>inside(rect(p),rect(svg)))};
 });
 const targets=[...panel.querySelectorAll('.fcu-target-bank button,.fcu-target-bank output')];
 return {model:s.aircraft.model,time:s.time,timeOfDay:s.timeOfDay,speedMode:s.speedMode,selectedSpeed:s.selectedSpeed,
  selectedHeading:s.selectedHeading,altitudeMSL:s.altitudeMSL,command:s.guidance.verticalSpeed,actual:s.verticalSpeed,
  loc:s.locCaptured,gs:s.gsCaptured,fd:s.flightDirector,ap:s.autoPilot,bus:s.systems.power?.source,
  power:s.systems.fcuPowered!==false,windows,
  fits:targets.every(el=>inside(rect(el),bounds)&&rect(el).width>0&&rect(el).height>0)&&
   targets.every((el,i)=>targets.slice(i+1).every(other=>{
    const a=rect(el),b=rect(other);
    return a.right<=b.left+.5||b.right<=a.left+.5||a.bottom<=b.top+.5||b.bottom<=a.top+.5;
   }))};
}

function verify(s){
 assert(s.fits&&s.windows.every(w=>w.fits),'Clipping or overlap at '+s.model+' '+s.time);
 const fpm=Math.round(Math.abs(s.command)*60*3.28084);
 const digits=[s.speedMode==='managed'?'---':pad(s.selectedSpeed),s.loc?'---':pad(s.selectedHeading%360),
  pad(s.altitudeMSL,5),s.gs||!s.fd&&!s.ap?'----':(s.command<0&&fpm?'-':'+')+pad(fpm,4)];
 assert.equal(s.windows.length,4);
 for(const [i,w] of s.windows.entries()){
  const text=digits[i],dot=s.power&&[s.speedMode==='managed',s.loc,s.gs,false][i];
  assert.equal(w.dot,dot);
  assert.deepEqual(w.groups,s.power?[...text].map((c,j)=>i===3&&text.length===5&&!j?c:segments[c]??'g'):[]);
  assert.equal(w.label,['SPD','HDG','ALT','VS'][i]+' '+(s.power?text+(dot?' ●':''):'OFF'));
 }
}

// Compare decoded SVG pixels before CSS lighting or viewport resampling.
async function compareGlazing(reference){
 const frame=document.querySelector('.cockpit-frame'),airbus=new Image();
 airbus.src=reference;
 await Promise.all([airbus.decode(),frame.decode()]);
 const {width,height}=window.__fcuFit.layout.artboard;
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 function pixels(img){
  if(img.naturalWidth!==width||img.naturalHeight!==height)throw Error('Unexpected frame size');
  ctx.clearRect(0,0,width,height);
  ctx.drawImage(img,0,0);
  return ctx.getImageData(0,0,width,height).data;
 }
 const a=pixels(airbus),b=pixels(frame);
 // Below the central shield leave room for the MCP and left nameplate.
 let differences=0;
 for(let y=0;y<578;y++)for(let x=0;x<width;x++){
  if(y>=512&&x>=404&&x<1243||y>=536&&x>=125&&x<382)continue;
  const i=4*(y*width+x);
  if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]||a[i+3]!==b[i+3])differences++;
 }
 return {differences,mask:getComputedStyle(document.querySelector('.cockpit-sun')).maskImage,src:frame.currentSrc};
}

// Test hit centres after overscan, with the same frame and yoke as the game.
function alignment(){
 const box=selector=>document.querySelector(selector).getBoundingClientRect();
 const frame=box('.cockpit-frame'),inputs=document.querySelectorAll('.cockpit-rig :is(button,input):enabled');
 const missed=[...inputs].filter(el=>{
  const r=el.getBoundingClientRect();
  return !el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
 }).map(el=>el.ariaLabel||el.textContent||el.id);
 const bays=['.pfd','.heading-display','.engine-display'].map(selector=>{
  const r=box(selector);
  return [(r.left-frame.left)*1585/frame.width,(r.top-frame.top)*992/frame.height,
   r.width*1585/frame.width,r.height*992/frame.height];
 });
 return {missed,bays};
}

async function checkControls(b,model,render,click){
 const classic=model==='737-300';
 const state=()=>b.evaluate(`(()=>{
  const {systems,flightDirector,throttle}=window.__fcuFit.snapshot();
  return {dh:systems.decisionHeightFt??200,flightDirector,throttle};
 })()`);
 for(const [width,height] of [[844,390],[1585,992]]){
  await b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await render();
  const {missed,bays}=await b.evaluate('('+alignment.toString()+')()');
  assert.deepEqual(missed,[],model+' '+width+' missed '+missed.join(', '));
  const expected=[[120,583,514,316],[674,583,256,316],[968,583,259,316]];
  bays.forEach((r,i)=>r.forEach((value,j)=>assert(Math.abs(value-expected[i][j])<1,model+' bay '+i)));
  if(classic){
   const before=await state();
   await click('.classic-ra-controls button:last-child');
   assert.equal((await state()).dh,before.dh+10);
   await click('.classic-ra-controls button:first-child');
  }
  const before=await state();
  await click('Flight director FD');
  assert.notEqual((await state()).flightDirector,before.flightDirector);
  await click('Flight director FD');
  assert.equal((await state()).flightDirector,before.flightDirector);
  await b.click('#throttle');await render();
  const after=await state();
  assert(Math.abs(after.throttle-.5)<.03);
  assert.notEqual(after.throttle,before.throttle);
  // Move the lever off its centre for the other viewport.
  const p=await b.evaluate(`(()=>{const r=document.querySelector('#throttle').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height*.24}})()`);
  for(const type of ['mousePressed','mouseReleased'])await b.send('Input.dispatchMouseEvent',{type,...p,button:'left',clickCount:1});
  await render();assert((await state()).throttle>.7);
 }
}
for(const model of models){
 assert(/^(a319|a320|a321-211|a330-203|a330-342|a380|737-300)$/.test(model));
 const start=performance.now(),dir=root+'/'+model,frames=[];
 await mkdir(dir);
 for(const time of model==='737-300'?['day']:['day','night']){
  const b=await connect(base+'tests/fixtures/browser/fcu-fit.html?model='+model+'&time='+time,1585,992);
  const render=()=>b.evaluate(raf);
  const sample=()=>b.evaluate('('+observe.toString()+')()');
  const click=async label=>{
   await b.click(label.startsWith('.')?label:'[aria-label="'+label+'"]');
   await render();
  };
  const capture=async name=>{
   const png=await b.send('Page.captureScreenshot',{format:'png',clip,captureBeyondViewport:false});
   await writeEvidence(dir+'/'+name+'.png',Buffer.from(png.data,'base64'));
  };
  try{
   await b.waitFor('window.__fcuFit?.ready&&document.querySelector(".cockpit-frame")?.naturalWidth>0');
   await b.evaluate('window.__fcuFit.language("en")');await render();
   const initial=await sample();
   console.log(model,time,'ready ms',Math.round(performance.now()-start));
   assert.equal(initial.model,model);assert.equal(initial.timeOfDay,time);
   if(model==='737-300'){
    const reference=new URL(FCU_FRAME_ASSET.slice(1),base).href;
    const {differences,mask,src}=await b.evaluate('('+compareGlazing.toString()+')('+JSON.stringify(reference)+')');
    assert.notEqual(src,reference);
    assert.equal(mask,'url("'+src+'")');
    assert.equal(differences,0,'Classic windshield, seals or shield differ from A320');
   }
   if(time==='day'&&(model==='737-300'||model==='a320'))await checkControls(b,model,render,click);
   if(model==='737-300'){
    const names=async()=>(await sample()).windows.map(w=>w.label);
    assert.equal(initial.bus,'GEN');
    assert.deepEqual(await names(),[pad(managedApproachSpeed(await b.evaluate("window.__fcuFit.snapshot()"))),pad(initial.selectedHeading),pad(initial.altitudeMSL,5)]);
    await click('Increase target heading');
    assert.equal((await names())[1],pad((initial.selectedHeading+5)%360));
    await capture('GEN');
    for(const n of [2,3])await click('.classic-power button:nth-child('+n+')');
    assert.equal((await sample()).bus,'BAT');
    assert.deepEqual(await names(),['OFF','OFF','OFF']);await capture('BAT');
   }else{
    for(const [width,height] of [[640,400],[844,390],[1585,992]]){
     await b.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
     await render();verify(await sample());
    }
    if(time==='night'){
     await click('Increase target speed');await click('Increase target altitude');
     await b.evaluate('window.__fcuFit.tick()');await render();
     const night=await sample();verify(night);frames.push(night);await capture('night');
    }else if(fitOnly){
     await click('Increase target heading');
     const day=await sample();verify(day);frames.push(day);
     assert.equal(day.selectedHeading,(initial.selectedHeading+5)%360);
     await capture('day');
    }else{
     for(let i=0;i<75;i++){
      const action=actions.get(i);
      if(action)await click(action);
      await b.evaluate('window.__fcuFit.tick()');await render();
      const s=await sample();
      frames.push({i,action,...s});verify(s);
      assert(Math.abs(s.time-(i+1)/10)<1e-6);
      assert.equal(s.fd,i<26||i>=33);
      assert.equal(s.power,i<47||i>=57);
      assert.equal(s.speedMode,i<5||i>=40&&i<65?'managed':'selected');
      assert.equal(s.selectedHeading,(initial.selectedHeading+(i>=12?5:0))%360);
      assert.equal(s.altitudeMSL,initial.altitudeMSL+(i>=19?500:0));
      await capture(pad(i));
      if((i+1)%25===0){
       await writeEvidence(dir+"/states.json",JSON.stringify(frames));
       console.log(model,i+1,"frames verified");
      }
     }
    }
   }
   assert.equal(b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error').length,0);
  }catch(error){
   console.error(b.events.filter(e=>e.method==='Runtime.exceptionThrown').slice(-1).map(e=>e.params.exceptionDetails.exception?.description?.slice(0,400)));
   throw error;
  }finally{
   await b.close();
   await writeEvidence(dir+'/states.json',JSON.stringify(frames));
  }
 }
 console.log(model,'passed ms',Math.round(performance.now()-start));
}
