// With the project CDP browser and a static local game. Only use the tour
// controls. Both views sample the same physical approach and simulation clock.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';
import {batchOutput,projectRoot} from './qa/run.mjs';

const url=new URL(process.argv[2]??'http://127.0.0.1:18083/');
url.searchParams.set('history','kai-tak-1993');
const stages=process.argv.slice(3);
if(!stages.length)stages.push('exterior','cockpit','ground');
const target='kai-tak';
await mkdir(await batchOutput(projectRoot,target),{recursive:true});
const start=Date.now(),page=await connect(url.href,960,600);
const {evaluate,send,waitFor}=page;
const root='document.querySelector(".kai-tak")';
const select='document.querySelector(".kai-tak select")';
const position=()=>evaluate('parseFloat(document.querySelector(".kai-tak output").textContent)');
const output=(...items)=>console.log((Date.now()-start)/1000,...items);
const bounds=selector=>evaluate(`(()=>{const {x,y,width,height}=document.querySelector('${selector}').getBoundingClientRect();return{x,y,width,height}})()`);
async function key(code,letter,windowsVirtualKeyCode){
 for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,key:letter,windowsVirtualKeyCode});
}
async function view(name){
 const offset=await evaluate(`[...${select}.options].findIndex(o=>o.value==='${name}')`);
 assert.ok(offset>=0);
 const current=await evaluate(select+'.selectedIndex');
 if(current===offset)return;
 // Navigate the native list using its keyboard search.
 await page.click('.kai-tak select');
 await key('Home','Home',36);
 for(let i=0;i<offset;i++)await key('ArrowDown','ArrowDown',40);
 await key('Enter','Enter',13);
 await waitFor(`${root}.dataset.station==='${name}'`,30000);
}
async function shot(name){
 if(name.startsWith('cockpit-'))await waitFor('document.querySelectorAll(".kt-instruments canvas").length===3',5000);
 await page.screenshot(target+'/'+name+'.png');
 output(name,await position(),await evaluate(root+'.dataset.frame'));
}
async function seek(t){
 const {x,y,width,height}=await bounds('.kai-tak input');
 const duration=await evaluate('Number(document.querySelector(".kai-tak input").max)');
 for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{
  type,x:x+8+(width-16)*t/duration,y:y+height/2,button:'left',clickCount:1
 });
 assert.ok(Math.abs(await position()-t)<.6);
}
try{
 await waitFor(root+'?.dataset.frame',90000);
 output('ready');
 for(const stage of stages){
  if(stage==='smoke'){
   await shot('start');
   await seek(25);await shot('turn');
   await key('ArrowRight','ArrowRight',39);await shot('turn-next');
  }else if(stage==='instruments'){
   await view('cockpit');
   for(const t of [0,25,60]){
    await seek(t);
    await shot('cockpit-'+t);
   }
  }else if(stage==='ground'){
   for(const name of ['harbour','hill','roofs','lights','apron','stands','tower','taxi','threshold','seawall','channel','island']){
    await view(name);await shot(name);
   }
  }else{
   assert.ok(['cockpit','exterior'].includes(stage));
   await view(stage);
   for(const t of [0,18,25,32,40,48,55,60]){
    await seek(t);await shot(stage+'-'+t);
    if(t===25||t===48){
     const before=await position();
     await key('ArrowRight','ArrowRight',39);await shot(stage+'-'+t+'-a');
     await key('ArrowRight','ArrowRight',39);await shot(stage+'-'+t+'-b');
     assert.ok(await position()>before);
    }
   }
  }
 }
 assert.equal(page.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error').length,0);
}finally{await page.close();}
