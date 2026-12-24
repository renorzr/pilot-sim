// Run against a local game build including tests/fixtures/browser/lax-hollywood.html.
// Encode the contiguous frame-%04d.png sequence at 24 fps.
import assert from 'node:assert/strict';
import {createInterface} from 'node:readline/promises';
import {connect} from './cdp.mjs';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';

const base=process.argv[2]||'http://127.0.0.1:18083/';
const out=await evidenceDirectory('lax-hollywood','hollywood');
const start=Date.now(),frames=[],views={},count=144;
const browser=await connect('about:blank',1280,720);
const {evaluate,send}=browser;
const url=new URL('tests/fixtures/browser/lax-hollywood.html',base);
function log(...args){console.log((Date.now()-start)/1000,...args);}
const preview=process.argv.includes('--inspect');
async function hold(){
 if(!preview)return;
 const input=createInterface({input:process.stdin,output:process.stdout});
 try{await input.question('Checkpoint. Enter to continue.\n');}finally{input.close();}
}
async function capture(name,pose){
 const value=await evaluate('survey.render('+JSON.stringify(pose)+')');
 assert.equal(value.letters,9);
 assert.ok(value.tiles.includes('mount-lee'));
 assert.equal(value.failed.length,0);
 assert.equal(value.pending,0);
 await browser.screenshot(out+'/'+name+'.png');
 return value;
}
function route(t){
 // Slow on approach, then bank the line of sight around the eastern end
 // as the camera clears the panel tops. Positions in east/up/south metres.
 const d=480*(1-t)**3+195*(1-t)-18;
 const k=1/(1+Math.exp((d-95)/29));
 return [3+14*k,9+d*.33+17*k,d,24+18*k,2-3*k];
}
async function segment(end){
 const t=Date.now(),n=frames.length;
 while(frames.length<end){
  const i=frames.length,pose=route(i/(count-1));
  const frame=await capture('frame-'+String(i).padStart(4,'0'),pose);
  if(i)assert.equal(frame.frame,frames[i-1].frame+1);
  frames.push({...frame,pose});
  if(!i||i%24===0||frame.detail!==frames[i-1].detail)log(i,frame);
 }
 log('segment',end-n,'frames',(Date.now()-t)/1000,'seconds');
 await writeEvidence(out+'/frames.json',JSON.stringify(frames));
}
try{
 await send('Network.enable');
 await send('Page.navigate',{url:url.href});
 let last;
 while(true){
  const status=await evaluate('window.survey && ({ready:survey.ready,error:survey.error,progress:survey.progress})');
  if(status?.error)throw Error(status.error);
  if(status?.ready){
   log('ready',status.ready);
   assert.equal(status.ready.airport,'lax');
   assert.ok(status.ready.blocks>1e6);
   break;
  }
  const progress=status?.progress?.join(' ');
  if(last!==progress){last=progress;log(progress);}
  if(browser.events.some(e=>e.method==='Runtime.exceptionThrown')||Date.now()-start>240000)
   throw Error('World failed to become ready');
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 for(const [id,pose] of Object.entries({
  front:[1,13,108,35,2],oblique:[-66,13,46,40,-15],rear:[7,20,-92,38,2],
  feet:[40,0,-16,43,31,-7],
 })){
  views[id]=await capture(id,pose);
  assert.ok(views[id].detail);
  log(id,views[id]);
 }
 await writeEvidence(out+'/views.json',JSON.stringify(views));
 await segment(6);
 await hold();
 for(let end=24;end<=count;end+=24)await segment(end);
 const changes=frames.filter((v,i)=>i&&frames[i-1].detail!==v.detail);
 assert.equal(changes.length,1);
 assert.ok(!frames[0].detail&&frames.at(-1).detail);
 const requests=browser.events.filter(e=>e.method==='Network.responseReceived').map(e=>e.params.response);
 assert.ok(requests.some(r=>r.url.includes('/cities/lax/buildings-v2')));
 assert.ok(requests.every(r=>r.url.startsWith('blob:')||r.url.startsWith('data:')||new URL(r.url).origin===url.origin&&r.status<400));
 assert.ok(!browser.events.some(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'));
 log('passed',requests.length,'responses, detail at',changes[0].distance);
}finally{
 for(const e of browser.events){
  if(e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error')
   console.error(JSON.stringify(e.params).slice(0,800));
 }
 await evaluate('window.survey?.dispose()').catch(()=>{});
 await browser.close();
}
