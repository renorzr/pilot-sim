import {existsSync} from 'node:fs';
import {connect} from './cdp.mjs';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';

const [base,version,...ids]=process.argv.slice(2);
assert(['127.0.0.1','localhost'].includes(new URL(base).hostname));
assert(['before','after'].includes(version));
for(const id of ids){
 assert(['hongqiao','pudong'].includes(id));
 const dir='qa/'+version+'-'+id;
 await mkdir(dir,{recursive:true});
 const b=await connect(new URL('scripts/shanghai-views.html?airport='+id,base).href,640,360);
 try{
  await b.waitFor('typeof districtFrame==="function"');
  const timingOnly=process.env.DISTRICT_TIMING==='1';
  const resume=process.env.RESUME_SHOTS==='1';
  const saved=i=>resume&&existsSync(dir+'/'+i+'.json')&&existsSync(dir+'/'+i+'.jpg');
  if(timingOnly)await b.evaluate('districtFrame(0,false)');
  else for(let i=0;i<=72;i++){
   if(saved(i)){
    if(!saved(i+1))await b.evaluate('districtFrame(0,false).then(()=>districtFrame('+i+'/72,false))');
    continue;
   }
   const {image,...row}=await b.evaluate('districtFrame('+i+'/72,true)');
   assert(image.length>5000&&row.triangles>10000&&!row.unavailable&&!row.lights?.failed);
   await writeFile(dir+'/'+i+'.jpg',Buffer.from(image,'base64'));
   await writeFile(dir+'/'+i+'.json',JSON.stringify(row));
   if(i%6===0)console.log(new Date(),id,i,row.calls,row.tiles.length,row.pending);
  }
  if(timingOnly||!resume||!existsSync(dir+'/timing.json')){
   const perf=await b.evaluate(`(async()=>{
    const rows=[];
    for(let i=0;i<=24;i++)rows.push(await districtFrame(i/24,false));
    return rows;
   })()`);
   assert(perf.every(row=>row.triangles>10000&&!row.unavailable&&!row.lights?.failed));
   await writeFile(dir+'/timing.json',JSON.stringify(perf));
  }
  if(!timingOnly)for(const mode of ['day','night']){
   if(resume&&existsSync(dir+'/'+mode+'.jpg'))continue;
   await b.evaluate("measure('final','"+mode+"',1,0,true)");
   await writeFile(dir+'/'+mode+'.jpg',Buffer.from(await b.evaluate('reviewFrame.split(",")[1]'),'base64'));
  }
  assert.deepEqual(b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'),[]);
 }finally{await b.close();}
}
