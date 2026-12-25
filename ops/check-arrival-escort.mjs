// Run from the project root with the standalone scene in game/scripts.
// The QA bundle, its checkpoint and all frame logs stay outside the app.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,appendFile,symlink,lstat} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connect} from './cdp.mjs';

const [mode,url='http://127.0.0.1:18083/']=process.argv.slice(2);
const root='qa/escort';
if(mode==='prepare'||mode==='bundle'){
 if(mode==='prepare'){
  const {createFlight,advanceFlight,toggleGear,stepFlaps}=await import('../game/src/flight.js');
  const {pilotInput}=await import('../game/tests/pilot.mjs');
  const s=createFlight(null,{levelId:'pkx-sha',pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g',randomEvents:false,operationsSeed:12});
  for(let i=0;i<85000&&!s.result&&!s.landed;i++){
   if(s.mode==='landing'&&s.airline.phase==='arrival'){
    if(s.z<12500&&!s.gear)toggleGear(s);
    if(s.z<8600&&s.flaps<s.landingConfig)stepFlaps(s,1);
   }
   advanceFlight(s,pilotInput(s),.02);
  }
  console.log(s.airportId,s.time,s.z,s.result?.title,s.gates,s.touchdown?.checklistConfirmed,s.airData.groundSpeed);
  assert(s.landed&&!s.result&&s.touchdown.checklistConfirmed&&s.gates.every(g=>g.passed&&!g.preset));
  const {checkpoint,...seed}=s;
  await mkdir(root+'/site',{recursive:true});
  await writeFile(root+'/site/touchdown.json',JSON.stringify(seed));
 }
 await writeFile(root+'/site/index.html','<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/scene.css"><script type="module" src="/scene.js"></script>');
 if(!await lstat(root+'/site/assets').catch(()=>null))await symlink('../../../public/assets',root+'/site/assets');
 execFileSync('game/node_modules/.bin/esbuild',['game/scripts/arrival-escort.jsx','--bundle','--format=esm','--splitting',
  '--target=esnext','--jsx=automatic','--jsx-import-source='+process.cwd()+'/game/src/i18n','--outdir='+root+'/site','--entry-names=scene','--minify',
  '--define:import.meta.env={"BASE_URL":"/","VITE_ASSET_ORIGIN":""}'],{stdio:'inherit',env:{...process.env,NODE_ENV:'production',GOMAXPROCS:'2'}});
}else{
 assert(['sample','cockpit','exterior','missed'].includes(mode));
 const output=root+'/'+mode;
 await mkdir(output,{recursive:true});
 const start=performance.now(),seconds=()=>((performance.now()-start)/1000).toFixed(2);
 const width=800,height=500;
 const b=await connect(url,width,height);
 let s,brake=false,first,exitAt,leadAt,changedAt,lastFrame=-Infinity,lastStage,frames=0,visible=0;
 try{
  await b.waitFor('!!window.escortReview',120000);
  console.log('Loaded',seconds());
  s=await b.evaluate('escortReview.start("'+(mode==='cockpit'?'cockpit':'exterior')+'")');
  console.log('Ready',seconds());
  // Keep rolling along the centreline, then brake for the first exit.
  await b.key('KeyM','m');await b.key('KeyM','m','keyUp');
  const samples=output+'/samples.jsonl';
  const saved=process.env.ESCORT_RESUME==='1'?
   (await readFile(samples,'utf8')).trim().split('\n').map(JSON.parse):[];
  if(!saved.length)await writeFile(samples,'');
  for(let i=0;i<5000;i++){
   first??=s.exit;
   if(s.exit&&s.exit!==first)changedAt??=s.elapsed;
   if(s.vacated)exitAt??=s.elapsed;
   if(s.guide?.state==='lead')leadAt??=s.elapsed;
   const missed=mode==='missed';
   const state=[s.stage,s.exit,s.guide?.state].join('/');
   // All control intervals remain in the log. Record densely through
   // rollout, turning, pickup and pull-off, time-lapse the long straights.
   const near=s.guide&&Math.hypot(s.x-s.guide.x,s.z-s.guide.z)<115;
   const closeup=missed?
    !changedAt&&s.exitAhead<40||changedAt&&(s.elapsed-changedAt<12||s.guide?.state==='join'||near):
    !exitAt||s.elapsed-exitAt<14||s.guide?.state==='withdraw';
   const interval=closeup ? .4 : 3;
   // Reapply identical controls up to the last completed interval. Reuse
   // frames only if the integrated path and traffic still match the log.
   if(i<saved.length){
    const old=saved[i];
    assert.equal(s.elapsed,old.elapsed);
    assert(Math.hypot(s.x-old.x,s.z-old.z)<1e-6&&s.guide?.id===old.guide?.id);
    if(s.guide)assert(Math.hypot(s.guide.x-old.guide.x,s.guide.z-old.guide.z)<1e-6);
    if(old.frame!=null){
     assert.equal(old.frame,frames++);
     lastFrame=s.elapsed;
     lastStage=state;
     if(s.guide&&old.vehicles)visible++;
    }
   }else if(s.elapsed-lastFrame>=interval-1e-6||lastStage!==state){
    const draw=await b.evaluate('escortReview.draw()');
    const {data}=await b.send('Page.captureScreenshot',{format:'jpeg',quality:93,captureBeyondViewport:false});
    await writeFile(output+'/'+frames+'.jpg',Buffer.from(data,'base64'));
    if(s.guide&&draw.playerVehicles)visible++;
    Object.assign(s,{frame:frames++,vehicles:draw.playerVehicles,triangles:draw.triangles});
    lastFrame=s.elapsed;
    if(lastStage!==state||frames%25===0)console.log(seconds(),frames,s.elapsed.toFixed(1),state,Math.round(s.x),Math.round(s.z),draw.playerVehicles);
    lastStage=state;
   }
   if(i>=saved.length)await appendFile(samples,JSON.stringify(s)+'\n');
   if(mode==='sample'&&frames===8)break;
   if(mode==='cockpit'&&leadAt&&s.elapsed-leadAt>12)break;
   if(missed&&changedAt&&leadAt&&s.elapsed-leadAt>10)break;
   if(s.stage==='parking')break;
   const {roll,lever}=s.control;
   if(s.exit){
    await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:width*(1+(missed&&!changedAt?0:roll))/2,y:Math.min(height-1,height*(1-lever/.18))});
   }
   const braking=s.exit?s.control.brake:s.z<=-1290;
   if(!!braking!==brake){
    brake=!!braking;
    await b.key('Space',' ',brake?'keyDown':'keyUp');
   }
   s=await b.evaluate('escortReview.advance()');
  }
  console.log('Finished',seconds(),frames,'visible',visible);
  if(mode!=='sample'){
   assert(visible&&first&&exitAt&&leadAt);
   if(mode==='missed')assert(changedAt);
   if(mode==='exterior')assert.equal(s.stage,'parking');
  }
  assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
 }catch(error){
  console.error('Failure',seconds(),s,await b.evaluate('window.progress').catch(()=>null));
  console.error(b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.params?.entry?.level==='error').slice(-4).map(e=>e.params.entry?.text??e.params.exceptionDetails?.exception?.description?.slice(0,500)));
  throw error;
 }finally{await b.close();}
}
