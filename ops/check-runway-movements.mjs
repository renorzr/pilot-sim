// Standalone keyboard/clock review, like check-arrival-escort. Only the
// integrated prefixes are prepared in Node. Never write a browser pose.
import assert from 'node:assert/strict';
import {mkdir,writeFile,appendFile,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connect} from './cdp.mjs';

const [mode,url='http://127.0.0.1:18084/']=process.argv.slice(2);
const root='qa/runway';
if(mode==='prepare'){
 await mkdir(root,{recursive:true});
 const {createFlight,advanceFlight,stepFlaps,KT}=await import('../game/src/flight.js');
 const {pilotInput}=await import('../game/tests/pilot.mjs');
 for(const [kind,levelId] of [['departure','pkx-pvg'],['arrival','hgh-pkx']]){
  const s=createFlight(null,{levelId,randomEvents:false,operationsSeed:11,pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g'});
  for(let i=0;i<85000&&!s.result;i++){
   if(kind==='departure'&&s.ground?.stage==='taxi')break;
   if(s.airline.phase==='approach'){
    if(s.z<12500)break;
    if(!s.flaps&&s.z<19500&&s.speed*KT<228)stepFlaps(s);
   }
   advanceFlight(s,pilotInput(s),.02);
  }
  assert(s.airportId==='daxing'&&!s.result&&s.traffic.runway.kind===kind&&(kind==='departure'?s.traffic.runway.start===s.time:s.traffic.runway.start==null));
  console.log(kind,s.time,s.z,s.traffic.runway.clear);
  await writeFile(root+'/'+kind+'.json',JSON.stringify(s));
 }
}else if(mode==='bundle'){
 await mkdir(root,{recursive:true});
 execFileSync('game/node_modules/.bin/esbuild',['game/scripts/runway-movements.js','--bundle','--format=esm',
  '--define:import.meta.env={"BASE_URL":"/","VITE_ASSET_ORIGIN":""}','--outfile='+root+'/scene.js']);
 await writeFile(root+'/index.html','<!doctype html><style>body{margin:0}main{height:100vh}canvas{width:100%;height:100%}</style><main></main><script type="module" src="./scene.js"></script>');
}
else{
 assert(['departure','arrival'].includes(mode));
 const departure=mode==='departure',started=Date.now();
 const target=process.argv[4];
 const b=await connect(url+'index.html?'+mode,departure?900:1536,departure?540:864,target);
 const path=root+'/'+mode,log=path+'/frames.jsonl';
 await mkdir(path,{recursive:true});
 const tap=async code=>{
  const key=code.at(-1).toLowerCase();
  await b.key(code,key);
  await b.key(code,key,'keyUp');
 };
 const advance=seconds=>b.evaluate('window.runwayReview.advance('+seconds+')');
 let number=0;
 const visible=new Set();
 async function draw(){
  const {image,...r}=await b.evaluate('window.runwayReview.draw()');
  if(r.pose?.visible)visible.add(r.pose.phase);
  const frame=++number;
  await writeFile(path+'/'+frame+'.png',Buffer.from(image.split(',')[1],'base64'));
  await appendFile(log,JSON.stringify({frame,...r})+'\n');
  console.log(frame,r.steps,r.pose?.phase,r.pose?.visible,Math.round(r.ms)+'ms');
  return r;
 }
 async function lookAtLead(s){
  const yaw=s.yaw-Math.atan2(s.lead.x-s.x,s.z-s.lead.z);
  const x=Math.round((s.azimuth-yaw)/.007);
  if(!x)return;
  for(const [type,dx] of [['mousePressed',0],['mouseMoved',x],['mouseReleased',x]])
   await b.send('Input.dispatchMouseEvent',{type,x:450+dx,y:240,buttons:type==='mouseReleased'?0:1,button:'left',clickCount:1});
 }
 try{
  await b.waitFor('!!window.runwayReview',240000);
  console.log('ready',(Date.now()-started)/1000);
  let s=await advance(0);
  if(target){
   assert.equal(await b.evaluate('location.search'),'?'+mode);
   const frames=(await readFile(log,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
   assert(frames.at(-1).steps<=s.steps);
   for(const f of frames)if(f.pose?.visible)visible.add(f.pose.phase);
   number=frames.length;
  }else await writeFile(log,'');
  if(departure){
   if(!target){
    await b.key('KeyW','w');
    s=await advance(1);
    await b.key('KeyW','w','keyUp');
   }
   for(const t of [1,6,12,16,18,19,20,21,22,23,24,25,26,28]){
    if(t<s.elapsed-.001)continue;
    s=await advance(t-s.elapsed);
    await lookAtLead(s);
    s=await draw();
    assert(s.pose.visible&&!s.entry&&s.stage==='taxi');
   }
   assert(s.cleared&&s.x> -510);
   for(const phase of ['roll','rotate','climb'])assert(visible.has(phase));
   await tap('KeyK');
   s=await advance(5);
   await lookAtLead(s);
   assert((await draw()).pose.phase==='roll');
   await tap('KeyS');
   await advance(1);
   s=await draw();
   assert(!s.pose&&s.stage==='holding'&&!s.entry);
  }else{
   if(!s.ap)await tap('KeyA');
   if(s.scale===1)await tap('KeyX');
   while(s.elapsed==null&&s.z>9500)s=await advance(.25);
   assert(s.elapsed!=null&&s.ap);
   if(!target)assert(!(await draw()).pose.visible);
   for(const t of [3,6,8,9,10,12,16,21,25,27,29,31,33,35,37,39,41,43,45]){
    if(t<s.elapsed-.001)continue;
    if(!s.gear&&s.z<11000)await tap('KeyG');
    if(s.flaps<3&&s.z<9250)await tap('KeyF');
    s=await advance((t-s.elapsed)/2);
    s=await draw();
    assert(s.scale===2&&s.z>150&&!s.goAround);
    if(t>=6)assert(s.pose.visible);
    if(s.cleared)break;
   }
   for(const phase of ['final','rollout','exit','clear'])assert(visible.has(phase),phase);
   assert(s.cleared);
   await tap('KeyT');
   await advance(1);
   s=await draw();
   assert(s.goAround&&s.pose.phase==='clear');
   await tap('KeyK');
   await advance(.5);
   s=await draw();
   assert(s.goAround&&s.pose.phase==='clear');
  }
  assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
  console.log('passed',mode,(Date.now()-started)/1000);
 }finally{await b.close();}
}
