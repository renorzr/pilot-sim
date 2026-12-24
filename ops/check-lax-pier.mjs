// CDP inspection of the game renderer with a separate, deterministic camera.
// Keep the same target between the waterline timing pass and the full capture.
import assert from 'node:assert/strict';
import {mkdir,writeFile,appendFile,access} from 'node:fs/promises';
import {connect} from './cdp.mjs';

const [base='http://127.0.0.1:18083/',mode='smoke',dir='qa/lax-pier',target]=process.argv.slice(2);
const count=Number(process.env.PIER_FRAMES||180);
const width=Number(process.env.PIER_WIDTH||832);
const height=width*9/16;
const start=Date.now();
const url=new URL('tests/fixtures/browser/lax-pier.html',base);
await mkdir(dir,{recursive:true});
const b=await connect(url.href,width,height,target);
const elapsed=()=>((Date.now()-start)/1000).toFixed(2);
const errors=()=>b.events.filter(e=>e.method==='Runtime.exceptionThrown'||
 e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||
 e.method==='Log.entryAdded'&&e.params.entry.level==='error');
let keep=false;
async function size(w){
 await b.send('Emulation.setDeviceMetricsOverride',{width:w,height:w*9/16,deviceScaleFactor:1,mobile:false});
 await b.waitFor(`document.querySelector('canvas')?.width===${w}`);
}
async function frame(shot,timeOfDay,prepare){
 const name=typeof shot==='number'?String(shot).padStart(4,'0'):shot+'-'+timeOfDay;
 const file=dir+'/'+name+'.png';
 if(await access(file).then(()=>true,()=>false))return;
 const arg=typeof shot==='number'?shot/(count-1):shot;
 const {url:data,...stats}=await b.evaluate(`inspectPier(${JSON.stringify(arg)},"${timeOfDay}",${prepare})`);
 assert.ok(stats.piles>1000&&stats.triangles>0&&data.startsWith('data:image/png;base64,'));
 assert.equal(stats.failed.length,0);
 if(prepare)assert.equal(stats.pending,0);
 assert.equal(errors().length,0);
 await writeFile(file,Buffer.from(data.split(',')[1],'base64'));
 await appendFile(dir+'/frames.jsonl',JSON.stringify({name,...stats})+'\n');
 if(prepare||mode==='smoke'||shot%10===0)console.log(elapsed(),name,Math.round(stats.ms),'ms',stats.triangles,'triangles',stats.near?'near':'far');
}
try{
 console.log('Target',b.target.id);
 for(let previous='';;){
  const p=await b.evaluate('({ready:window.ready,progress:window.progress,failure:window.failure})');
  if(p.failure||errors().length)throw Error(p.failure||'Renderer error');
  if(p.ready)break;
  if(Date.now()-start>240000)throw Error('LAX load stalled at '+JSON.stringify(p));
  const now=JSON.stringify(p.progress);
  if(previous!==now)console.log(elapsed(),now);
  previous=now;
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 assert.equal(await b.evaluate('location.href'),url.href);
 const resources=await b.evaluate('performance.getEntriesByType("resource").map(e=>e.name).filter(u=>/^https?:/.test(u))');
 assert.ok(resources.every(r=>new URL(r).origin===url.origin));
 console.log('Ready',elapsed(),resources.length,'local requests');
 if(mode==='smoke'){
  const first=Math.round(count*.36);
  for(let i=first;i<first+5;i++)await frame(i,'day',i===first);
  keep=true;
 }else if(mode==='stills'){
  await size(1600);
  for(const period of ['day','night'])for(const name of ['coast','sea'])await frame(name,period,true);
  keep=true;
 }else if(mode==='fly'){
  await size(width);
  const first=Number(process.env.PIER_START||0),end=Number(process.env.PIER_END||count);
  assert.ok(first>=0&&first<end&&end<=count);
  for(let i=first;i<end;i++)await frame(i,'day',i===first);
  keep=end<count;
 }else throw Error('Expected smoke, stills or fly');
 console.log('Done',elapsed());
}finally{
 if(errors().length)console.error(JSON.stringify(errors()).slice(0,1600));
 if(keep)b.disconnect();
 else{
  await b.evaluate('window.closePier?.()').catch(()=>{});
  await b.close();
 }
}
