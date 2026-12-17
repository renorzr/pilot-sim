import {build} from '../game/node_modules/esbuild/lib/main.js';
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {extname} from 'node:path';
import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {cx780PilotInput} from '../game/tests/helpers/cx780-pilot.mjs';
import {cx780Heat} from '../game/src/history/cx780/profile.js';
import {evidenceDirectory,writeEvidence} from './qa/run.mjs';

export async function checkBrakes(outcome){
 assert.ok(['controlled','hot','fire'].includes(outcome));
 const output=await evidenceDirectory('cx780-brakes','cx780');
 const bundle=await build({entryPoints:[new URL('cx780-brake-scene.js',import.meta.url).pathname],
  bundle:true,format:'esm',write:false,define:{'import.meta.env':'{}'}});
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/')return res.end('<style>body{margin:0}button{position:absolute;left:410px;top:0;width:500px;height:500px}input{display:block;width:380px}</style><button>Stick</button><input type=range min=0 max=1000><script type=module src="/scene.js"></script>');
  res.setHeader('Content-Type',({'.js':'text/javascript','.wasm':'application/wasm'})[extname(path)]||'application/octet-stream');
  if(path==='/scene.js')return res.end(bundle.outputFiles[0].contents);
  if(!path.startsWith('/assets/aircraft/'))return res.writeHead(404).end();
  createReadStream(new URL('../public'+path,import.meta.url)).on('error',()=>res.writeHead(404).end()).pipe(res);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let b;
 const report={outcome,samples:[],seek:[]};
 try{
  b=await connect('http://127.0.0.1:'+server.address().port+'/',960,540);
  await b.waitFor('!!window.readBrakes',60000);
  const read=()=>b.evaluate('readBrakes()');
  const tap=async code=>{await b.key(code,code.slice(-1));await b.key(code,code.slice(-1),'keyUp')};
  const mouse=(type,x,y)=>b.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  const verify=s=>assert.equal(s.flames,4*s.temps.filter(t=>t>=cx780Heat.fire).length);
  let gear=false,idle=false,flaps=false,reverse=false,cut=false,rudder=0,touchdown;
  const delay=Number(process.env.CX780_REVERSE_DELAY??(outcome==='fire'?16:10));
  await tap('KeyU');await tap('KeyB');
  let s=await read();
  while(!s.result&&s.time<200){
   if(!gear&&s.z<10400){await tap('KeyG');gear=true;}
   if(!cut&&outcome==='controlled'&&s.z<7200){await tap('KeyM');await tap('KeyN');cut=true;}
   if(!idle&&s.z<1850){await tap('KeyZ');idle=true;}
   if(!flaps&&s.z<1400){await tap('KeyF');flaps=true;}
   if(s.landed&&touchdown===undefined){touchdown=s.time;await b.key('Space',' ');}
   if(s.landed&&!reverse&&s.time-touchdown>=delay){await tap('KeyV');reverse=true;}
   const input=cx780PilotInput(s);
   if(rudder!==input.rudder){rudder=input.rudder;await b.key('KeyQ','q',rudder?'keyDown':'keyUp');}
   const x=660+250*input.stick.roll,y=250+250*input.stick.pitch;
   await mouse('mousePressed',x,y);await mouse('mouseReleased',x,y);
   const next=await read();
   assert.ok(next.time>s.time);
   s=next;verify(s);
   if(s.landed)report.samples.push(s);
   if(Math.round(s.time*10)%150===0)console.log(s.time,s.z,Math.max(...s.temps));
  }
  report.result=s.result;
  console.log(s.time,s.result,s.temps);
  assert.equal(s.result?.thermalOutcome,outcome);
  await b.key('Space',' ','keyUp');
  const {x,y,w}=await b.evaluate('(()=>{const r=document.querySelector("input").getBoundingClientRect();return {x:r.x,y:r.y+r.height/2,w:r.width}})()');
  const capture=async label=>{
   const {data}=await b.send('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:400,height:225,scale:1}});
   await writeEvidence(output+'/'+label+'.png',Buffer.from(data,'base64'));
  };
  await mouse('mousePressed',x+w-2,y);
  for(const fraction of [1,.5,0,1]){
   await mouse('mouseMoved',x+w*fraction,y);
   const frame=await read();verify(frame);report.seek.push(frame);
   await capture('seek-'+report.seek.length);
  }
  await mouse('mouseReleased',x+w,y);
  assert.ok(report.seek[0].time>report.seek[1].time&&report.seek[1].time>report.seek[2].time);
  assert.equal(report.seek[2].particles,0);
  assert.deepEqual(report.seek[0],report.seek[3]);
  await tap('KeyK');
  report.retry=await read();
  await capture('retry');
  assert.ok(report.retry.practice&&!report.retry.result&&report.retry.particles===0);
  assert.deepEqual(b.events.filter(e=>e.method==='Runtime.exceptionThrown'),[]);
 }finally{
  await writeEvidence(output+'/'+outcome+'.json',JSON.stringify(report));
  await b?.close();server.close();
 }
}
