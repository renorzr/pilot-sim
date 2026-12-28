// Isolated, static cockpit review. Compare two source trees with the same
// controls, physical checkpoints, viewport, airport and lighting.
import assert from 'node:assert/strict';
import {mkdir,writeFile,appendFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {connect} from './cdp.mjs';

const [mode,name,version='after',url='http://127.0.0.1:18084/']=process.argv.slice(2);
const game=resolve(process.env.RUNWAY_GAME??'game');
const root='qa/runway/'+version;
const cases={
 'kix-out':['kix-hgh','kansai',true],
 'hgh-out':['hgh-kix','xiaoshan',true],
 'kix-in':['hgh-kix','kansai',false],
 'hgh-in':['kix-hgh','xiaoshan',false],
 'lga-in':['jfk-lga','lga',false],
};
async function samples(folder){
 const lines=(await readFile(folder+'/frames.jsonl','utf8')).trim().split('\n');
 return lines.map(line=>JSON.parse(line));
}
function matched(a,b){
 for(const key of ['t','time','x','z','yaw','speed','phase','stage','entry','goAround','scale','steps','gear','flaps'])
  assert.equal(a[key],b[key],key+' at '+a.t);
}
await mkdir(root,{recursive:true});
if(mode==='prepare'){
 const {createFlight,advanceFlight,stepFlaps,KT}=await import(game+'/src/flight.js');
 const {pilotInput}=await import(game+'/tests/pilot.mjs');
 for(const key of name.split(',')){
  const [levelId,airport,departure]=cases[key],start=Date.now();
  const s=createFlight(null,{levelId,randomEvents:false,eventSeed:11,operationsSeed:11,
   timeOfDay:'day',pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g'});
  for(let i=0;i<85000&&!s.result;i++){
   if(departure&&s.ground?.stage==='taxi')break;
   if(s.airline.phase==='approach'){
    if(s.z<12500)break;
    if(!s.flaps&&s.z<19500&&s.speed*KT<228)stepFlaps(s);
   }
   advanceFlight(s,pilotInput(s),.02);
   if(i%10000===9999)console.log(key,i,s.airline.phase,Math.round(s.z));
  }
  console.log(key,s.airportId,s.airline.phase,s.time,s.z,s.result?.title,(Date.now()-start)/1000);
  assert(s.airportId===airport&&!s.result&&(departure?s.ground.stage==='taxi':s.airline.phase==='approach'));
  await writeFile(root+'/'+key+'.json',JSON.stringify(s));
 }
}
else if(mode==='bundle'){
 const {build}=await import('../game/node_modules/esbuild/lib/main.js');
 // A diagnostic second pass masks one plane's mesh instances only. Compare
 // composited screenshots so scenery, depth, windshield and panel count.
 const source=await readFile('game/scripts/runway-movements.js','utf8');
 await build({stdin:{contents:source,resolveDir:game+'/src'},bundle:true,format:'esm',jsx:'automatic',
  define:{'import.meta.env':'{"BASE_URL":"/","VITE_ASSET_ORIGIN":""}'},outfile:root+'/scene.js',
  plugins:[{name:'pixel-reference',setup(build){
   build.onLoad({filter:/airport-operations-world\.js$/},async({path})=>{
    const code=await readFile(path,'utf8');
    return {contents:code.replace('function drawRunway(state,camera,m){',`
     let reviewId;
     function drawRunway(state,camera,m){
      reviewId=m?.id??'baseline';`).replace('mesh.setMatrixAt(mesh.count,matrix);',`
      if(mesh.name.startsWith('runway-')&&mesh.geometry.attributes.coverage)
       (mesh.userData.ids??=[])[mesh.count]=reviewId;
      mesh.setMatrixAt(mesh.count,matrix);`)};
   });
   build.onLoad({filter:/\/src\/world\.js$/},async({path})=>{
    const code=await readFile(path,'utf8');
    return {contents:code.replace('renderCount++;',`
     window.projectPlane=p=>{
      const v=new THREE.Vector3(p.x,p.height+5,p.z).project(cityCamera);
      return {x:Math.round(640+642*v.x),y:Math.round(244-246*v.y),r:Math.ceil(31000/p.d)+3};
     };
     window.referencePass=id=>{
      const restore=[];
      scene.traverse(mesh=>{
       if(!mesh.visible||!mesh.userData.ids)return;
       const a=mesh.geometry.attributes.coverage;
       for(let i=0;i<mesh.count;i++)if(mesh.userData.ids[i]===id){
        const value=a.getX(i);
        restore.push(()=>{a.setX(i,value);a.needsUpdate=true;});
        a.setX(i,0);a.needsUpdate=true;
       }
      });
      renderer.render(scene,camera);
      for(const reset of restore)reset();
      return restore.length;
     };
     renderCount++;`)};
   });
  }}]});
 await writeFile(root+'/index.html','<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./scene.css"><main class="sim-shell"><div class="stage" data-time-of-day="day"><div class="scenery"></div><div class="cockpit-rig"></div></div></main><script type="module" src="./scene.js"></script>');
}
else if(mode==='compare'){
 for(const key of name.split(',')){
  const a=await samples('qa/runway/before/'+key),b=await samples('qa/runway/after/'+key);
  assert.equal(a.length,b.length);
  a.forEach((frame,i)=>matched(frame,b[i]));
  for(const frames of [a,b]){
   const ids=new Set(),frustum=new Set(),patches=new Map();
   for(const {scheduled,poses,t} of frames){
    for(const m of scheduled)if(m.start!=null)ids.add(m.id);
    for(const p of poses){
     if(!p.visible||['staged','clear'].includes(p.phase))continue;
     frustum.add(p.id);
     if(!p.diff?.pixelsChanged)continue;
     if(!patches.has(p.id))patches.set(p.id,[]);
     patches.get(p.id).push([t,p.phase,p.diff.pixelsChanged]);
    }
   }
   // A patch is evidence for review, not an automatic recognition score.
   console.log(key,frames===a?'before':'after',JSON.stringify({frames:frames.length,
    scheduled:ids.size,frustum:frustum.size,patches:Object.fromEntries(patches)}));
  }
 }
}
else{
 assert.equal(mode,'capture');
 const departure=cases[name][2],start=Date.now(),path=root+'/'+name;
 await mkdir(path,{recursive:true});
 const target=process.env.RUNWAY_TARGET;
 const times=process.env.RUNWAY_TIMES.split(',').map(Number);
 const before=process.env.RUNWAY_PAIRED?'qa/runway/before/'+name:null;
 const referenceFrames=before&&await samples(before);
 const b=await connect(url+version+'/index.html?'+name,1280,801,target);

 const tap=async code=>{
  const key=code.at(-1).toLowerCase();
  await b.key(code,key);
  await b.key(code,key,'keyUp');
 };
 const screenshot=async()=>(await b.send('Page.captureScreenshot',{format:'png'})).data;
 const advance=seconds=>b.evaluate('runwayReview.advance('+seconds+')');
 const log=path+'/frames.jsonl';
 try{
  if(target)assert.equal(await b.evaluate('location.pathname+location.search'),'/'+version+'/index.html?'+name);
  else if(!process.env.RUNWAY_APPEND)await writeFile(log,'');
  let last='';
  for(let i=0;i<480;i++){
   const error=b.events.find(e=>e.method==='Runtime.exceptionThrown');
   if(error)throw Error(error.params.exceptionDetails.exception?.description??error.params.exceptionDetails.text);
   const progress=await b.evaluate('window.runwayReview?"ready":JSON.stringify(window.progress)');
   if(progress==='ready')break;
   if(progress!==last&&i%10===0){console.log((Date.now()-start)/1000,progress?.slice(0,140));last=progress;}
   await new Promise(resolve=>setTimeout(resolve,500));
  }
  console.log('ready',(Date.now()-start)/1000);
  let s=await advance(0);
  if(!departure&&!target){if(!s.ap)await tap('KeyA');await tap('KeyX');}
  async function drive(){
   if(!departure){
    if(!s.gear&&s.z<11000)await tap('KeyG');
    if(s.flaps<3&&s.z<9250||s.flaps<4&&s.z<7400)await tap('KeyF');
    return advance(.25);
   }
   assert.equal(s.stage,'taxi');
   const angle=Math.atan2(s.target.x-s.x,s.z-s.target.z)-s.yaw;
   const roll=Math.max(-.85,Math.min(.85,Math.atan2(Math.sin(angle),Math.cos(angle))*1.9-s.yawRate*1.2));
   const lever=Math.max(0,Math.min(.18,.072+(6.17-s.speed)*.14));
   await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:Math.round(500+500*roll),y:Math.round(3000*lever)});
   return advance(.25);
  }
  for(const t of times){
   while(s.steps<t*100)s=await drive();
   assert.equal(s.steps,t*100);
   const frame=await b.evaluate('runwayReview.draw()');
   const baseline=referenceFrames?.find(row=>row.t===t);
   if(before)matched({t,...frame},baseline);
   const image=await screenshot();
   await writeFile(path+'/'+t+'.png',Buffer.from(image,'base64'));
   const candidates=frame.poses.filter(p=>p.visible&&p.phase!=='staged'&&p.phase!=='clear');
   const paired=before&&candidates.length&&(await readFile(before+'/'+t+'.png')).toString('base64');
   for(const p of candidates){
    p.region=await b.evaluate('window.projectPlane?.('+JSON.stringify(p)+')');
    const {x:cx=640,y:cy=245,r=1280}=p.region??{};
    let reference;
    // When both versions show the same movement use an isolated reference
    // pass instead. The paired images may be identical at touchdown.
    if(before&&!baseline.poses.some(q=>q.kind===p.kind&&q.visible)){
     // Moving scenery may contribute residuals. Inspect paired patches too.
     reference=paired;
    }else{
     assert(await b.evaluate('referencePass('+JSON.stringify(p.id)+')')>0);
     reference=await screenshot();
    }
    p.reference=reference===paired?'paired':'isolated';
    p.diff=await b.evaluate(`(async()=>{
     const canvas=new OffscreenCanvas(1280,801),ctx=canvas.getContext('2d',{willReadFrequently:true});
     async function pixels(data){
      const bitmap=await createImageBitmap(await (await fetch('data:image/png;base64,'+data)).blob());
      ctx.drawImage(bitmap,0,0);
      return ctx.getImageData(0,0,1280,490).data;
     }
     const a=await pixels('${image}'),b=await pixels('${reference}');
     let pixelsChanged=0,peak=0,x0=1280,x1=0,y0=490,y1=0;
     for(let i=0;i<a.length;i+=4){
      const x=i/4%1280,y=Math.floor(i/5120);
      if(Math.abs(x-(${cx}))>${r}||Math.abs(y-(${cy}))>${r})continue;
      const delta=Math.max(...[0,1,2].map(k=>Math.abs(a[i+k]-b[i+k])));
      if(delta<8)continue;
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      pixelsChanged++;peak=Math.max(peak,delta);
     }
     return {pixelsChanged,peak,box:pixelsChanged?[x0,y0,x1,y1]:null};
    })()`);
   }
   if(!departure)assert(frame.ap&&!frame.goAround&&frame.scale===2);
   await appendFile(log,JSON.stringify({t,...frame})+'\n');
   console.log(t,Math.round(s.z),frame.poses.map(p=>p.id+' '+p.phase+' '+(p.diff?.pixelsChanged??'-')).join(', '),(Date.now()-start)/1000);
  }
  if(departure){
   await tap('KeyK');
   const retry=await advance(.1);
   assert.equal(retry.stage,'taxi');
   await tap('KeyS');
   const hold=await advance(1);
   assert(hold.stage==='holding'&&!hold.entry);
   console.log('retry / skip',hold.time,hold.stage,hold.entry);
  }else{
   await tap('KeyT');
   assert((await advance(.5)).goAround);
   await tap('KeyK');
   const retry=await advance(.25);
   assert(retry.goAround);
   console.log('go-around / retry',retry.time,retry.goAround);
  }
  assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
 }finally{await b.close();}
}
