#!/usr/bin/env node
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
const output = await evidenceDirectory('check-hongkong-scenery-ui', 'hongkong');
// Fixed geographical review views; real production source/building/terrain
// loaders, WebGL and native controls. This is visual evidence, not flight input.
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {galleryViews,editions} from '../game/src/airports/hongkong-review-views.js';
import {sha256,sceneFingerprint} from './lib/hongkong-fingerprint.mjs';
import {projectRoot} from './qa/run.mjs';
import {connect} from './cdp.mjs';
const reference=process.argv.includes('--region')&&['pudong.png','hongqiao.png'].includes(process.env.PILOT_HK_REGION_FROM)
 ?process.env.PILOT_HK_REGION_FROM.split('.')[0]:null;
const url=new URL('hongkong-review.html'+(reference?'?era='+reference+'&shot=town':''),process.argv[2]||'http://127.0.0.1:18943/').href,b=await connect(url,1280,960),report={url,samples:[]};

const tap=async(code,key=code)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
async function select(selector,index){await b.click(selector);await tap('Home');for(let i=0;i<index;i++)await tap('ArrowDown');await tap('Enter');}
const bridges=process.argv.includes('--bridges');
const bridgeShots=["n24", "central", "north", "south", "nw", "sw", "satWest", "satEast", "midfield", "b7", "under", "link"];
const neighborhoods=process.env.PILOT_HK_NEIGHBORHOODS==='1';
const link=process.argv.includes('--link');
const region=process.argv.includes('--region');
const kind=region?'region':bridges?'bridges':link?'link':neighborhoods?'neighborhoods':'gallery';
const directory=`${output}/${kind}`;
await mkdir(directory,{recursive:true});
const fingerprint=sceneFingerprint(projectRoot);
Object.assign(report,{kind,capturedAt:new Date().toISOString(),browser:(await b.send('Browser.getVersion')).product});
try{
 await b.send('Network.enable');await b.send('Network.setBlockedURLs',{urls:['https://*']});
 const shots=region?['approach','departure','eastFinal','westClimb','channel','cargo','town']:bridges?bridgeShots:link?['approach','viaduct','departure','channel','scenic','island','port']:
  ['gate','taxi','town','cargo','climb','west'];
 const plan=kind==='gallery'?galleryViews:(region?['modern','baseline']:editions.slice(0,2)).flatMap(edition=>
  shots.map(shot=>({edition,shot,mode:'lit',file:`${edition}-${shot}.png`})));
 if(region)for(const edition of ['pudong','hongqiao'])plan.push({edition,shot:'town',mode:'lit',file:edition+'.png'});
 const resume=process.env.PILOT_HK_REGION_FROM;
 if(region&&resume){
  const index=plan.findIndex(s=>s.file===resume);
  assert(index>=0);
  plan.splice(0,index);
 }
 let previous;
 for(const {edition,shot,mode,file} of plan){
  if(previous?.edition!==edition){
   if(!previous&&!reference&&edition!=='modern')await b.waitFor('window.__hongkongReview?.().ready',60000);
   if(previous||!reference&&edition!=='modern')await select('#era',[...editions,'baseline','pudong','hongqiao'].indexOf(edition));
   await b.waitFor(`window.__hongkongReview?.().ready&&window.__hongkongReview().edition===${JSON.stringify(edition)}`,60000);
  }
  if(previous?.shot!==shot&&!(reference&&!previous)){
   const options=await b.evaluate('Array.from(document.querySelector("#shot").options,o=>o.value)');
   assert(options.includes(shot),shot);
   await select('#shot',options.indexOf(shot));
  }
  if((previous?.mode||'lit')!==mode)await select('#mode',['lit','unlit','wireframe'].indexOf(mode));
  await b.evaluate('window.__hongkongReviewSettled()');
  const state=await b.evaluate('window.__hongkongReview()');
  assert.deepEqual([state.edition,state.shot,state.mode],[edition,shot,mode],file);
  assert(state.ready&&!state.error&&state.triangles>0,file);
  if(!['pudong','hongqiao'].includes(edition))assert(state.sceneStats.active&&state.sceneStats.blocks.ready,file);
  if(region&&edition==='modern'){
   const r=state.sceneStats.region;
   assert.equal(r.errors,0);
   assert.equal(r.wanted,r.resident);
   assert(r.resident<=10&&state.sceneStats.gpuBytes<64*1024*1024);
  }
  if(edition==='baseline'){
   assert(!state.sceneStats.region);
   const other=report.samples.find(s=>s.shot===shot);
   if(other)assert.deepEqual(state.camera,other.camera);
  }
  assert.equal(state.sceneFingerprint,fingerprint,file+' stale page, rebuild with npm --prefix game run review:hongkong');
  if(kind==='neighborhoods'){
   const n=state.sceneStats.blocks.nearCells;
   assert(shot==='west'?n===0:shot==='climb'?n<=6:n>0,file);
  }
  await b.screenshot(`${directory}/${file}`);
  const bytes=await readFile(`${directory}/${file}`);
  report.samples.push({...state,file,bytes:bytes.length,sha256:sha256(bytes)});
  console.log(file,bytes.length,'bytes',Math.round(state.sceneStats.timings?.readyMs||0),'ms load');
  await writeEvidence(directory+'/report.json',JSON.stringify(report,null,2));
  previous=state;
 }
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error');assert.deepEqual(report.errors,[]);
 console.log(JSON.stringify({samples:report.samples.length,errors:report.errors.length}));
}catch(e){report.failure=e.message;report.status=await b.evaluate('document.querySelector("#status")?.textContent').catch(()=>null);console.error(report.status);report.events=b.events.slice(-50);await b.screenshot(`${directory}/failure.png`).catch(()=>{});throw e;}finally{await writeEvidence(`${directory}/report.json`,JSON.stringify(report,null,2));await b.close();}
