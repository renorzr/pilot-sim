// Point at a local static Vite build with game/scripts/lax-night.html as an
// extra entry. Keep benchmark and recording passes separate.
import {connect} from './cdp.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL('scripts/lax-night.html',process.argv[2]);
assert(['127.0.0.1','localhost'].includes(url.hostname));
const label=process.argv[3],record=label==='record';
const prefetch=['prefetch','prefetch-day','prefetch-base'].includes(label);
assert(prefetch||['base','day','night','record'].includes(label));
const b=await connect('about:blank',800,450);
const out='qa/lax-night/'+label;
await mkdir(out,{recursive:true});
try{
 await b.send('Network.enable');
 await b.send('Network.setBlockedURLs',{urls:['https://*']});
 await b.send('Network.clearBrowserCache');
 await b.send('Storage.clearDataForOrigin',{origin:url.origin,storageTypes:'all'});
 await b.send('Page.navigate',{url:url.href});
 await b.waitFor('typeof window.start==="function"',60000);
 for(const name of record?['approach','departure']:['performance']){
  const departure=name==='departure',level=departure?'lax-sha':'lax-landing';
  const mode=label==='night'||record||label==='prefetch'?'night':'day';
  console.log(new Date(),label,name,await b.evaluate(`start('${level}','${mode}')`));
  const frames=[];
  const draw=(steps,orbit=[0,0],save=false,settle=false)=>b.evaluate(`draw(${steps},${JSON.stringify(orbit)},${save},${settle})`);
  const first=await draw(departure?500:record?7250:9250,[0,-12],false,true);
  console.log('warm',first);
  if(!record){
   // A second pass includes uploaded approach detail and initial light batches.
   await draw(0,[0,0],false,true);
  }
  if(prefetch){
   // The light-only queue yields to normal surface loading. Leave the main
   // thread free between frames until the background requests also settle.
   let last=-1,quiet=0;
   for(let i=0;i<120&&quiet<6;i++){
    await new Promise(resolve=>setTimeout(resolve,1000));
    const count=b.events.filter(e=>e.method==='Network.loadingFinished').length;
    quiet=count===last?quiet+1:0;
    last=count;
   }
   assert.equal(quiet,6);
   break;
  }
  const count=record?departure?162:96:12;
  for(let i=0;i<count;i++){
   // Taxi and lineup are shown faster than the ground roll and climb.
   const steps=departure?(i<78?155:60):record?50:5;
   const orbit=departure?[i<22?5:i<44?-5:i>119?9:0,i>119?1:0]:[0,0];
   const {image,...frame}=await draw(steps,orbit,record);
   assert(frame.triangles>10000);
   if(record)await writeFile(out+'/'+name+i+'.jpg',Buffer.from(image.split(',')[1],'base64'));
   frames.push(frame);
   console.log(new Date(),name,i,frame.time,frame.phase,frame.z,frame.ms);
   await writeFile(out+'/'+name+'.json',JSON.stringify(frames));
  }
  if(departure)assert(frames.at(-1).airborne&&frames.at(-1).z< -6000);
 }
 const files=b.events.filter(e=>e.method==='Network.responseReceived'&&e.params.response.url.startsWith('http')).map(({params:p})=>{
  const response=p.response;
  assert.equal(new URL(response.url).origin,url.origin);
  assert.ok([200,206].includes(response.status),response.url);
  return [new URL(response.url).pathname,response.status,b.events.find(e=>e.method==='Network.loadingFinished'&&e.params.requestId===p.requestId)?.params.encodedDataLength];
 });
 for(const [path,,bytes] of files)assert(Number.isSafeInteger(bytes)&&bytes>0,'Incomplete response '+path);
 await writeFile(out+'/files.json',JSON.stringify(files));
 assert.deepEqual(b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'),[]);
}finally{await b.close();}
