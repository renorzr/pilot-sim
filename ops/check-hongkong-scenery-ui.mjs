#!/usr/bin/env node
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
const output = await evidenceDirectory('check-hongkong-scenery-ui', 'hongkong');
// Fixed geographical review views; real production source/building/terrain
// loaders, WebGL and native controls. This is visual evidence, not flight input.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';
const url=new URL('hongkong-review.html',process.argv[2]||'http://127.0.0.1:18943/').href,b=await connect(url,1280,960),report={url,samples:[]};
await mkdir(`${output}/v2-visual`,{recursive:true});
const tap=async(code,key=code)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
async function select(selector,index){await b.click(selector);await tap('Home');for(let i=0;i<index;i++)await tap('ArrowDown');await tap('Enter');}
const bridges=process.argv.includes('--bridges');
const bridgeShots=["n24", "central", "north", "south", "nw", "sw", "satWest", "satEast", "midfield", "b7", "under", "link"];
const neighborhoods=process.env.PILOT_HK_NEIGHBORHOODS==='1';
try{
 await b.send('Network.enable');await b.send('Network.setBlockedURLs',{urls:['https://*']});
 const link=process.argv.includes('--link');
 const shots=bridges?bridgeShots:link?['approach','viaduct','departure','channel','scenic','island','port']:
  neighborhoods?['gate','taxi','town','cargo','climb','west']:['overview','terminal','gate','satellite','lantau','east','west'];
 for(const[edition,index]of [['modern',0],['2010',1],['modern-v1',2],['2010-v1',3]]){
  if((bridges||neighborhoods||link)&&index>1)continue;
  if(index)await select('#era',index);
  await b.waitFor(`window.__hongkongReview?.().ready&&window.__hongkongReview().edition===${JSON.stringify(edition)}`,60000);
  const options=await b.evaluate('Array.from(document.querySelector("#shot").options,o=>o.value)');
  for(const shot of shots){
   const shotIndex=options.indexOf(shot);assert(shotIndex>=0,shot);
   await select('#shot',shotIndex);await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
   if(neighborhoods&&!link&&!bridges){
    await b.waitFor(`window.__hongkongReview().shot===${JSON.stringify(shot)}&&window.__hongkongReview().sceneStats.blocks.ready&&window.__hongkongReview().sceneStats.blocks.nearCells${shot==='west'?'===0':shot==='climb'?'<=6':'>0'}`);
   }
   const state=await b.evaluate('window.__hongkongReview()');assert.equal(state.shot,shot);assert(state.ready&&!state.error);const path=`${edition}-${shot}.png`;await b.screenshot(`${output}/v2-visual/${path}`);report.samples.push({edition,shot,path,...state});
   if(shot==='lantau'&&!edition.endsWith('v1'))for(const[mode,modeIndex]of [['unlit',1],['wireframe',2]]){await select('#mode',modeIndex);await b.screenshot(`${output}/v2-visual/${edition}-${shot}-${mode}.png`);report.samples.push({edition,shot,path:`${edition}-${shot}-${mode}.png`,...await b.evaluate('window.__hongkongReview()')});}await select('#mode',0);
  }
 }
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error');assert.deepEqual(report.errors,[]);
 console.log(JSON.stringify({samples:report.samples.length,errors:report.errors.length}));
}catch(e){report.failure=e.message;report.events=b.events.slice(-50);await b.screenshot(`${output}/v2-visual/failure.png`).catch(()=>{});throw e;}finally{await writeEvidence(`${output}/v2-visual/report.json`,JSON.stringify(report,null,2));await b.close();}
