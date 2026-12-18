// Run against a loopback Vite build with scripts/night-views.html as input.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {connect} from './cdp.mjs';
import {AIRPORTS} from '../game/src/airports/registry.js';

const base=new URL(process.argv[2]);
assert(['localhost','127.0.0.1'].includes(base.hostname));
const out='qa/night-views';
await mkdir(out,{recursive:true});
for(const id of process.argv.length>3?process.argv.slice(3):AIRPORTS.map(a=>a.id)){
 const start=Date.now(),b=await connect(new URL('scripts/night-views.html?airport='+id,base).href,800,450);
 const log=(...args)=>console.log(id,(Date.now()-start)/1000,...args);
 try{
  await b.waitFor('typeof window.segment==="function"',90000);
  for(const mode of ['takeoff','landing'])for(const light of ['night','day']){
   const key=JSON.stringify(mode)+','+JSON.stringify(light);
   const run=await b.evaluate('segment('+key+')');
   log(mode,light,run);
   assert.equal(run.timeOfDay,light);
   assert.equal(run.count,16);
   for(const view of ['cockpit','exterior']){
    for(const index of light==='night'?Array.from({length:16},(_,i)=>i):[0]){
     const shot=await b.evaluate('draw('+key+',"'+view+'",'+index+','+(index===0)+')');
     assert.equal(shot.camera,view);
     assert(shot.triangles>10000&&shot.image.length>5000);
     assert.equal(shot.error+shot.failed,0);
     await writeFile(out+'/'+[id,mode,light,view,index].join('-')+'.jpg',Buffer.from(shot.image,'base64'));
    }
    log(mode,light,view);
   }
  }
  const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');
  assert(!errors.length,JSON.stringify(errors.slice(0,2)).slice(0,1000));
  log('passed');
 }finally{await b.close();}
}
