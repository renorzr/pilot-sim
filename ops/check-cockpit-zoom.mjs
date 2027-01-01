// Run against a static game with the project's CDP browser. No state setters.
import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {evidenceDirectory} from './qa/run.mjs';

const [url='http://127.0.0.1:18083/',...cases]=process.argv.slice(2);
const output=await evidenceDirectory('cockpit-zoom','cockpit-zoom');
const missions={a320:'autopilot',b747:'history-kai-tak-1993',classic:'history-taca110'};
const zoom='.instrument-zoom',rig='.cockpit-rig',close='.zoom-close';
const open=id=>'[data-open-panel='+id+']',select=id=>'[data-select-panel='+id+']';
const hdg='.fcu-selection:nth-child(2) .fcu-step-buttons button:first-child';
const dh='.classic-ra-controls button:last-child';
const get=selector=>'document.querySelector('+JSON.stringify(selector)+')';
const sim='window.__flightSim.snapshot()';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Split TACA at the mission boundary. On a software renderer a full pass
// can take longer than the remaining unpowered glide.
const selected=cases.length?cases:['smoke',...Object.keys(missions)];
for(const name of selected.flatMap(id=>id==='classic'?['classic-flight','classic-holds','classic-displays']:id)){
 const smoke=name==='smoke',model=smoke?'a320':name.startsWith('classic-')?'classic':name,level=missions[model];
 assert(level,name);
 const start=Date.now(),log=(...args)=>console.log(name,(Date.now()-start)/1000,...args);
 const b=await connect(url,390,844),{send,evaluate,waitFor}=b;
 const shot=async id=>b.screenshot(output+'/'+name+'-'+id+'.png');
 const touch=(type,...touchPoints)=>send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints});
 const key=async(code,value)=>{await b.key(code,value);await b.key(code,value,'keyUp');};
 const size=async(width,height,mobile=true)=>{
  await send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:mobile&&smoke?2:1,
   screenOrientation:width>height?{type:'landscapePrimary',angle:90}:{type:'portraitPrimary',angle:0}});
  await waitFor('innerWidth==='+width+'&&innerHeight==='+height);
 };
 const point=(selector,x=.5,y=.5,id=1)=>evaluate(`(()=>{
  const r=${get(selector)}.getBoundingClientRect();
  return {x:r.left+r.width*${x},y:r.top+r.height*${y},id:${id}};
 })()`);
 async function tap(selector,expected=selector){
  await waitFor('!!'+get(selector),12000);
  const p=await point(selector);
  const hit=await evaluate(`(()=>{const el=document.elementFromPoint(${p.x},${p.y});return ${get(expected)}?.contains(el)?'ok':el?.outerHTML.slice(0,120)})()`);
  assert.equal(hit,'ok',selector+' hit '+hit);
  // Queue up immediately behind down. A software-rendered frame may take
  // longer than the 400 ms hold threshold if we wait for the first reply.
  await Promise.all([touch('Start',p),touch('End')]);
 }
 async function menu(selector){
  await waitFor('!!'+get(selector),45000);
  await evaluate(get(selector)+'.scrollIntoView({block:"nearest",inline:"center",behavior:"instant"})');
  await tap(selector);
  log(selector);
 }
 const settings=()=>evaluate(`(({selectedHeading,selectedSpeed,selectedAltitude,speedMode,autoPilot,flightDirector,autoThrust,apprArmed,systems})=>
  [selectedHeading,selectedSpeed,selectedAltitude,speedMode,autoPilot,flightDirector,autoThrust,apprArmed,systems.fcuPowered!==false,systems.decisionHeightFt??200])(${sim})`);
 const visible=async id=>{
  await waitFor(get(zoom)+'?.dataset.panel==='+JSON.stringify(id),5000);
  const status=await evaluate(`(()=>{
   const stage=document.querySelector('.stage').getBoundingClientRect(),z=${get(zoom)},r=z.getBoundingClientRect();
   const fit=r.left>=stage.left-.5&&r.right<=stage.right+.5&&r.top>=stage.top&&r.bottom<=stage.bottom+.5;
   const hits=[...document.querySelectorAll('.zoom-close,.stick-pad,.touch-controls input,.aural-ack')].filter(el=>el.offsetWidth).every(el=>{
    const a=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(a.x+a.width/2,a.y+a.height/2));
   });
   return [document.querySelectorAll('.instrument-zoom').length,document.querySelectorAll('.cockpit-faces canvas').length,
    z.querySelectorAll('canvas').length,fit,hits,z.scrollWidth<=z.clientWidth+1,${sim}.playing,Math.round(r.width),Math.round(r.height)];
  })()`);
  log(id,status.join(' '));
  assert.deepEqual(status.slice(0,7),[1,3,id==='fcu'?0:1,true,true,true,true]);
 };
 async function launch(){
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await size(390,844);
  await menu('[data-stage-id='+(model==='a320'?'training':'history')+']');
  const tile='[data-level-id='+level+']';
  await waitFor('!!'+get(tile));
  const steps=await evaluate(`(()=>{
   const cards=[...document.querySelectorAll('.training-strip .level-tile')];
   return cards.indexOf(${get(tile)})-cards.findIndex(el=>el.classList.contains('selected'));
  })()`);
  const arrow=steps>0?'ArrowRight':'ArrowLeft';
  for(let i=0;i<Math.abs(steps);i++)await key(arrow,arrow);
  await waitFor(get(tile)+'.classList.contains("selected")',6000);
  await menu(model==='a320'?'.practice':'.enter-level');
  await waitFor('!!document.querySelector(".confirm-panel,.briefing-card")');
  if(await evaluate('!!document.querySelector(".confirm-panel")'))await menu('.confirm-panel .menu-primary');
  await waitFor('!!document.querySelector(".briefing-card .primary-button:enabled")&&!document.querySelector(".entry-cover")',45000);
  if(model==='b747')await menu('[data-start=igs]');
  await menu('.briefing-card .primary-button:enabled');
  await waitFor(`${sim}.playing&&${sim}.time>0&&!!${get(open('fcu'))}`,30000);
  assert.equal(await evaluate(sim+'.levelId'),level);
  assert(await evaluate('!!document.querySelector(".cockpit-faces[inert] .fcu-physical")&&!document.querySelector(".external-instruments-toggle,.autopilot-toggle")'));
  log('ready',await evaluate(`[${sim}.aircraft.model,${sim}.time,document.querySelectorAll('canvas').length]`));
 }
 async function fcu(){
  const before=await settings(),status=await evaluate(get('.autopilot-status')+'.innerText');
  await tap(rig+' '+hdg,open('fcu'));
  await visible('fcu');
  assert.deepEqual(await settings(),before);
  assert.equal(await evaluate(get('.autopilot-status')+'.innerText'),status);
  await tap(zoom+' '+hdg);
  before[0]=Math.min(before[0]+5,360)%360;
  assert.deepEqual(await settings(),before);
  const readout=await evaluate(`['.cockpit-rig','.instrument-zoom'].map(root=>{
   const out=document.querySelector(root+' .fcu-selection:nth-child(2) output');
   return out.querySelector('svg')?.ariaLabel||out.textContent;
  })`);
  assert.equal(readout[0],readout[1]);
  assert.equal(Number(readout[0].replace('HDG ','')),Math.round(before[0]));
  if(model==='a320'){
   await tap(zoom+' .fcu-power');
   assert(await evaluate('[...document.querySelectorAll(".airbus-fcu")].every(el=>el.dataset.powered==="false")'));
   await tap(zoom+' .fcu-power');
   assert(await evaluate('[...document.querySelectorAll(".airbus-fcu")].every(el=>el.dataset.powered==="true")'));
  }
  if(smoke)await shot('portrait');
  const t=await evaluate(sim+'.time');
  await size(844,390);
  await visible('fcu');
  await waitFor(sim+'.time>'+t);
  if(smoke)await shot('landscape');
  await tap(close);
  await waitFor('!'+get(zoom));
  assert.deepEqual(await settings(),before);
  log('FCU/MCP retained',readout);
 }
 // Compare small pixel samples in one paint, including the live gauges.
 // Larger backings can differ slightly through antialiasing.
 async function compare(id){
  const selector={pfd:'.pfd',nd:'.heading-display',engine:'.engine-display'}[id];
  const info=await evaluate(`(()=>{
   const panel=document.querySelector('.cockpit-faces ${selector}');
   const a=panel.querySelector('canvas')||panel,b=document.querySelector('.instrument-zoom canvas');
   const scratch=document.createElement('canvas');scratch.width=60;scratch.height=40;
   const ctx=scratch.getContext('2d',{willReadFrequently:true});
   function pixels(c){
    ctx.drawImage(c,0,0,60,40);return ctx.getImageData(0,0,60,40).data;
   }
   const x=pixels(a),y=pixels(b);
   return {delta:x.reduce((s,n,i)=>s+Math.abs(n-y[i]),0)/x.length,
    lit:y.filter((n,i)=>i%4!==3&&n>110).length,
    scale:b.clientWidth/a.clientWidth,resolution:b.width/b.clientWidth,
    time:${sim}.time,signature:y.reduce((s,n,i)=>s+n*(i+1),0)};
  })()`);
  log('paint',id,info);
  assert(info.delta<10&&info.lit>5&&info.scale>1.2&&info.resolution>=1);
  return info;
 }
 async function dual(){
  const stick=await point('.touch-controls .stick-pad',.6,.48);
  const lever=await point('#throttle',.5,.35,2);
  await touch('Start',{...stick,x:stick.x-20});
  await touch('Move',stick);
  let held;
  try{
   await touch('Start',stick,lever);
   await waitFor(`(s=>s.stickRoll>.1&&s.throttle>.6&&s.throttle<.75&&s.playing)(${sim})`,5000);
   // Sample the warning and both inputs together. The earlier check of the
   // open panel alone cannot detect another layer appearing during a drag.
   held=await evaluate(`(()=>{
    const {stickRoll,throttle,time,playing}=${sim};
    const ack=document.querySelector('.flight-alerts .aural-ack');
    const r=ack?.getBoundingClientRect();
    const alertReachable=!!r&&ack.textContent.includes('ALL ENG FAIL')&&!ack.matches(':disabled')
     &&ack.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    return {stickRoll,throttle,time,playing,alertReachable,panel:${get(zoom)}?.dataset.panel};
   })()`);
   log('dual',held);
   assert(held.playing&&held.panel==='pfd'&&held.stickRoll>.1&&held.throttle>.6&&held.throttle<.75);
   if(model==='classic')assert(held.alertReachable,'ALL ENG FAIL must be reachable during dual input');
  }finally{
   await touch('End');
  }
  await waitFor(sim+'.stickRoll===0&&'+sim+'.stickPitch===0',5000);
  if(model==='classic')assert.equal(await evaluate(sim+'.throttle'),held.throttle);
 }
 async function classicHolds(){
  const height=async()=>(await settings()).at(-1);
  const h=await height();
  await tap(zoom+' '+dh);
  assert.equal(await height(),h+10);
  await key('BracketRight',']');
  assert.equal(await height(),h+20);
  const test=zoom+' .classic-ra-controls [aria-pressed]';
  await waitFor(get(test)+'.disabled===false',45000);
  log('ready for TEST',await evaluate(sim+'.time'));
  await touch('Start',await point(test));
  await waitFor(get(test)+'.ariaPressed==="true"');
  assert.equal(await evaluate(get(rig+' .classic-ra-controls [aria-pressed]')+'.ariaPressed'),'true');
  await compare('pfd');
  await touch('End');
  await waitFor(get(test)+'.ariaPressed==="false"');
  // A second input switches the window while the first still owns capture.
  await touch('Start',await point(zoom+' '+dh));
  await waitFor(sim+'.systems.decisionHeightFt>'+ (h+30),5000);
  await b.click(select('nd'));
  await visible('nd');
  const stopped=await height();
  await delay(520);
  await touch('End');
  await key('BracketRight',']');
  assert.equal(await height(),stopped);
  await tap(select('pfd'));
  await waitFor(get(zoom+' .classic-ra-controls')+'.ariaLabel==="DH '+stopped+' ft"');
  assert.equal(await evaluate(get(rig+' .classic-ra-controls')+'.ariaLabel'),'DH '+stopped+' ft');
  await touch('Start',await point(zoom+' '+dh));
  await waitFor(sim+'.systems.decisionHeightFt>'+stopped);
  await b.click(close);
  await waitFor('!'+get(zoom));
  const closed=await height();
  await delay(550);
  await touch('End');
  assert.equal(await height(),closed);
  log('released DH',stopped,closed);
 }
 async function desktop(){
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await size(1280,800,false);
  await waitFor('!!document.querySelector(".cockpit-rig .controls")&&!document.querySelector(".panel-hit,.instrument-zoom")');
  const expected=await settings();
  await b.click(rig+' '+hdg);
  expected[0]=Math.min(360,expected[0]+5)%360;
  assert.deepEqual(await settings(),expected);
  if(model==='classic'){
   await b.click(rig+' '+dh);
   assert.equal((await settings()).at(-1),expected.at(-1)+10);
  }
  log('desktop direct');
 }
 async function displays(){
  const classic=model==='classic';
  const before=await settings();
  if(classic)await key('BracketRight',']');
  await tap(classic?rig+' '+dh:open('pfd'),open('pfd'));
  await visible('pfd');
  assert.deepEqual(await settings(),before);
  const first=await compare('pfd');
  if(classic){
   await waitFor(get('.aural-ack')+'?.textContent.includes("ALL ENG FAIL")');
   await visible('pfd');
  }
  if(model!=='b747')await dual();
  else await waitFor(sim+'.time>'+ (first.time+.5));
  const second=await compare('pfd');
  assert(second.time>first.time&&second.signature!==first.signature);
  if(classic){await shot('gauges');return;}
  if(model==='a320'){
   await size(390,844);
   await visible('pfd');
   await compare('pfd');
   await shot('primary');
   await size(568,320);
   await visible('pfd');
   await compare('pfd');
   if(await evaluate('document.documentElement.lang!=="en"'))await tap('.stage .language-switch');
   await waitFor('document.documentElement.lang==="en"');
   assert.equal(await evaluate(get(close)+'.ariaLabel'),'Close enlarged instrument');
   await tap(select('fcu'));
   await visible('fcu');
   await shot('narrow');
   await tap(zoom+' .fcu-mode-bank button:first-child');
   await waitFor(sim+'.autoPilot&&'+get('.autopilot-status b')+'.dataset.mode==="ON"');
   await size(844,390);
   await tap(close);
   assert(await evaluate(sim+'.autoPilot'));
   await tap(open('nd'));
  }else await tap(select('nd'));
  await secondary();
 }
 async function secondary(){
  await visible('nd');
  await compare('nd');
  await tap(close);
  await tap(open('engine'));
  await visible('engine');
  await compare('engine');
  if(model==='b747')await shot('eicas');
  // The right display leaves the left side of the primary accessible.
  await tap(open('pfd'));
  await visible('pfd');
  if(model==='a320'){
   await tap('[data-view-mode=exterior]');
   await waitFor('!!document.querySelector(".external-camera-input")&&!'+get(zoom));
   await tap('.external-instruments-toggle');
   await waitFor('document.querySelectorAll(".external-instruments canvas").length===3');
   await tap('.autopilot-toggle');
   await waitFor('!!document.querySelector(".touch-autopilot .fcu-panel")&&!document.querySelector(".external-instruments")');
   await tap('[data-view-mode=cockpit]');
   await waitFor('!!'+get(open('fcu'))+'&&!'+get(zoom));
  }
  await desktop();
 }
 try{
  await launch();
  if(name==='classic-holds'){
   await size(667,375);
   await tap(open('pfd'));
   await visible('pfd');
   await classicHolds();
  }else if(name==='classic-displays'){
   await size(844,390);
   await tap(open('nd'));
   await secondary();
  }else{
   if(name==='classic-flight'){
    await waitFor(sim+'.systems.power.source==="APU"',45000);
    log('APU power',await evaluate(sim+'.time'));
   }
   if(smoke||model!=='a320')await fcu();
   else await size(844,390);
   if(!smoke)await displays();
  }
  assert.equal(b.events.filter(e=>e.method==='Runtime.exceptionThrown').length,0);
  log('passed');
 }catch(error){
  log('failed',await evaluate(`[document.body.innerText.slice(0,250).replaceAll('\\n',' '),window.__flightSim?.snapshot().time]`));
  console.error(b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.params.entry?.level==='error').slice(-3).map(e=>e.params.entry?.text||e.params.exceptionDetails?.exception?.description?.slice(0,240)));
  await shot('failure');
  throw error;
 }finally{await b.close();}
}
