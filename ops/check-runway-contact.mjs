import {evidenceDirectory, previousEvidenceDirectory} from './qa/run.mjs';
// Real keyboard/pointer browser validation against a stable bundled QA scene.
// All motion uses production fixed-tick dynamics, controls, GLB rig and cameras.
// Pass a330-203:taxi or a330-342:taxi to run one isolated A330 ground roll.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {resolve,extname} from 'node:path';
import {build} from '../game/node_modules/esbuild/lib/main.js';
import {connect} from './cdp.mjs';
import {aircraftDefinition} from '../game/src/aircraft/registry.js';
const root=resolve(new URL('..',import.meta.url).pathname),out=await evidenceDirectory('runway-contact','runway-contact/browser',{resume:process.env.PILOT_QA_RESUME_RUN});
const previous=process.argv.includes('--resume')?await previousEvidenceDirectory(process.env.PILOT_QA_RESUME_RUN,'runway-contact/browser'):null;
const compiled=await build({entryPoints:[resolve(root,'ops/runway-contact-scene.js')],bundle:true,format:'esm',write:false,define:{'import.meta.env':'{"BASE_URL":"/","VITE_ASSET_ORIGIN":"","PROD":true}'}});
const sourceHash=createHash('sha256').update(compiled.outputFiles[0].contents).digest('hex');
await writeFile(out+'/contact.js',compiled.outputFiles[0].contents);
const html='<!doctype html><meta charset="utf-8"><title>Runway contact · isolated QA</title><style>body{background:#15212b;color:#fff;margin:0;font:14px monospace}#scene{width:1000px;height:600px}#status{position:absolute;top:8px;left:8px;background:#15212bbb;padding:8px}button,#stick{position:absolute;top:10px;right:8px}#side{top:40px}#stick{top:75px;width:80px;height:150px;background:#267787;touch-action:none}</style><div id="scene"></div><pre id="status">Loading actual GLB and KTX2…</pre><button id="start">Start legal initial fixture</button><button id="side" hidden>Opposite side</button><div id="stick">Pointer stick</div><script type="module" src="/contact.js"></script>';
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://qa').pathname;if(path==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}const file=path==='/contact.js'?out+path:path.startsWith('/assets/')?resolve(root,'public','.'+path):null;if(!file){res.writeHead(404).end();return;}res.setHeader('Content-Type',({'.js':'text/javascript','.json':'application/json','.glb':'model/gltf-binary','.ktx2':'image/ktx2','.wasm':'application/wasm'})[extname(file)]||'application/octet-stream');const stream=createReadStream(file);stream.on('error',()=>res.writeHead(404).end());stream.pipe(res);}catch(error){res.writeHead(500).end(error.message);}});
await new Promise(r=>server.listen(18127,'127.0.0.1',r));
const all=[...['a319','a320','a330-203','a380'].map((model,i)=>({model,airport:['training','daxing@35R','lax@6L','changi'][i],kind:'normal'})),...['a319','a320','a330-203','a380'].map(model=>({model,airport:'changi',kind:'excess'})),...['a319','a320','a330-203','a380'].map((model,i)=>({model,airport:i%2?'shuangliu':'changi',kind:'touch-and-go'}))];
const filter=process.argv.slice(2).find(a=>!a.startsWith('--'));
const taxis=['a330-203','a330-342'].map(model=>({model,airport:'training',kind:'taxi'}));
const cases=filter?.endsWith(':taxi')?taxis.filter(c=>filter===c.model+':taxi'):filter?all.filter(c=>(c.model+':'+c.kind).includes(filter)):all;
const report={sourceHash,rendering:true,localAssetsOnly:true,cases:[]};
assert(cases.length,'No browser cases matched '+filter);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let b;
async function checkTaxi(browser,model){
 const state=()=>browser.evaluate('window.__runwayQA.snapshot()');
 const wait=async condition=>{
  await browser.waitFor(`(()=>{const s=window.__runwayQA.snapshot(),t=s.taxi;return ${condition};})()`,30000);
  return state();
 };
 const start=await wait('s.frames>0');
 assert.equal(start.taxi.assetVersion,2);
 await browser.click('#start');
 await browser.key('KeyW','w');
 await wait('s.throttle>=.4');
 await browser.key('KeyW','w','keyUp');
 const straight=await wait('t.groundSpeed>=5');
 await browser.key('KeyZ','z');
 await browser.key('KeyZ','z','keyUp');
 await browser.screenshot(out+'/'+model+'-straight.png');
 assert(Math.abs(straight.taxi.yaw-start.taxi.yaw)<.01);
 assert(Math.hypot(straight.taxi.x-start.taxi.x,straight.taxi.z-start.taxi.z)>2);

 // The training runway has no taxi route. Rudder pedals steer the visual
 // nose gear and also feed the production on-ground yaw integration.
 await browser.key('KeyE','e');
 const turning=await wait(`Math.abs(t.yaw-${straight.taxi.yaw})>.035 && t.groundSpeed>1 && Math.abs(t.noseAngle)>.1`);
 await browser.screenshot(out+'/'+model+'-turning.png');
 await browser.click('#side');
 await wait(`s.frames>${turning.frames}+2`);
 await browser.screenshot(out+'/'+model+'-turning-other-side.png');
 await browser.key('KeyE','e','keyUp');
 await browser.key('Space',' ');
 const stop=await wait('t.groundSpeed===0 && t.brake && Math.abs(t.noseAngle)<.001');
 const stopped=await wait(`s.time>${stop.time}+.5 && t.groundSpeed===0`);
 await browser.key('Space',' ','keyUp');
 await browser.screenshot(out+'/'+model+'-stopped.png');
 for(const sample of [straight,turning,stopped]){
  assert(!sample.airborne && !sample.result);
  assert.equal(sample.taxi.camera.mode,'exterior');
  const [left,lf,lr,right,rf,rr]=sample.taxi.mainAngles;
  assert.equal(left,0);assert.equal(right,0);
  assert(lf!==0 && [lr,rf,rr].every(angle=>angle===lf));
 }
 assert.notEqual(straight.taxi.mainAngles[1],turning.taxi.mainAngles[1]);
 assert.deepEqual(stop.taxi.mainAngles,stopped.taxi.mainAngles);
 if(stopped.runwayContact){
  assert(stopped.maxModelError<.01, `Rendered/physical tyre clearance differs by ${stopped.maxModelError} m`);
  assert(!stopped.runwayContact.events.length);
 }
 return {
  start:start.taxi,straight:straight.taxi,turning:turning.taxi,stopped:stopped.taxi,
  simulationSeconds:stopped.time-start.time,frames:stopped.frames-start.frames,maxModelError:stopped.runwayContact?stopped.maxModelError:null
 };
}
try{for(const c of cases){
 if(process.argv.includes('--resume')){try{const prior=JSON.parse(await readFile(previous+'/'+c.model+'-'+c.kind+'.json'));if(prior.sourceHash===sourceHash&&Number.isFinite(prior.final?.maxSurfaceError)&&prior.final.maxSurfaceError<.01&&prior.final&&prior.case.model===c.model&&prior.case.kind===c.kind&&(c.kind==='excess'||!prior.final.runwayContact.events.length)){report.cases.push({case:c,passed:true,resumed:true,minGap:prior.final.minGap,maxModelError:prior.final.maxModelError,maxSurfaceError:prior.final.maxSurfaceError,liftoff:prior.final.liftoff,events:prior.final.runwayContact.events});continue;}}catch{}}
 b=await connect('about:blank',1150,650);await b.send('Network.enable');const url=`http://127.0.0.1:18127/?model=${c.model}&airport=${c.airport}&mode=${c.kind==='taxi'?'taxi':c.kind==='touch-and-go'?'landing':'takeoff'}`,started=Date.now();await b.send('Page.navigate',{url});
 try{await b.waitFor('window.__runwayQA?.snapshot().ready',30000);}catch(error){throw Error('Scene load: '+JSON.stringify({case:c,elapsed:Date.now()-started,requests:b.events.filter(e=>e.method==='Network.loadingFailed'||e.method==='Runtime.exceptionThrown').slice(-10)})+error.message);}
 if(c.kind==='taxi'){
  const taxi=await checkTaxi(b,c.model);
  const requests=b.events.filter(e=>e.method==='Network.responseReceived').map(e=>({url:e.params.response.url,status:e.params.response.status}));
  const def=aircraftDefinition(c.model),modelPath=def.visual.assetVersions[def.defaultAppearance.assetVersion].path;
  assert(requests.some(r=>new URL(r.url).pathname==='/'+modelPath&&r.status===200));
  assert(requests.some(r=>new URL(r.url).pathname.endsWith('.ktx2')&&r.status===200),JSON.stringify(requests));
  assert(requests.every(r=>new URL(r.url).origin===new URL(url).origin || r.url.startsWith('blob:')));
  assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'||e.method==='Network.loadingFailed'));
  report.cases.push({case:c,passed:true,elapsedMs:Date.now()-started,taxi,requests});
  console.log(JSON.stringify({case:c,passed:true,elapsedMs:Date.now()-started,...taxi}));
  await b.close();b=null;continue;
 }
 const snap=()=>b.evaluate('window.__runwayQA.snapshot()'),tap=async(code,key)=>{await b.key(code,key);await b.key(code,key,'keyUp');};
 let dragging=false;const pad=await b.evaluate('(()=>{const r=document.querySelector("#stick").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y,h:r.height};})()');const stick=async pitch=>{await b.send('Input.dispatchMouseEvent',{type:dragging?'mouseMoved':'mousePressed',x:pad.x,y:pad.y+(pitch+1)*pad.h/2,button:'left',buttons:1,clickCount:1});dragging=true;};
 await b.click('#start');let initial=await snap();assert(initial.frames>0);if(c.kind!=='touch-and-go'){await tap('KeyF','f');await tap('KeyT','t');}
 let rotated=false,released=false,touched=false,toga=false,complete=false,td=null;const deadline=Date.now()+140000;
 while(Date.now()<deadline){const s=await snap();if(s.result){assert(c.kind==='excess',JSON.stringify({case:c,result:s.result}));assert(s.runwayContact.events.length);complete=true;break;}
  if(c.kind==='touch-and-go'){
   if(s.landed&&s.touchdown&&!toga){td=s.touchdown;touched=true;await tap('KeyT','t');toga=true;}
   if(toga){await stick(Math.max(-.6,Math.min(.6,((c.model==='a330-203'?.13:.18)-s.pitch)*10-s.pitchRate*3)));if(s.airborne&&s.touchAndGo?.liftOffAt!==null&&s.touchAndGo?.liftOffAt>0){complete=true;break;}}
   else{const ra=(s.y-({a319:2.8,a320:2.8,'a330-203':5.2,a380:6}[c.model]))*3.28084,pitch=ra<30?Math.max(s.guidance.pitch,.1):s.guidance.pitch;await stick(Math.max(-.7,Math.min(.7,(pitch-s.pitch)*10-s.pitchRate*3)));if(ra<20&&s.throttle>0)await tap('KeyZ','z');}
  }else{
   const rotation=c.kind==='excess'?90:['a319','a320'].includes(c.model)?125:c.model==='a330-203'?155:145;
   if(!rotated&&s.speed*1.94384>=rotation){if(c.kind!=='normal'||c.model!=='a330-203')await b.key('ArrowDown','ArrowDown');rotated=true;}
   if(c.kind==='normal'&&c.model==='a330-203'&&rotated)await stick(Math.max(-.5,Math.min(.6,(.13-s.pitch)*10-s.pitchRate*3)));
   if(c.kind==='normal'&&rotated&&!released&&s.pitch>=.15){await b.key('ArrowDown','ArrowDown','keyUp');released=true;}
   if(c.kind==='normal'&&s.airborne&&s.y-initial.y>3){complete=true;break;}
   if(c.kind==='excess'&&s.runwayContact.events.length){complete=true;break;}
  }await sleep(60);
 }
 await b.key('ArrowDown','ArrowDown','keyUp');if(dragging)await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:1100,y:150,button:'left',buttons:0});const final=await snap(),logs=await b.evaluate('window.__runwayQA.logs()');
 assert(complete,JSON.stringify({case:c,final}));assert(final.frames>50);assert(final.minGap>=-.01,`${c.model}: ${final.minGap}`);assert(final.maxSurfaceError<.01,`${c.model}: rendered pavement/physical ${final.maxSurfaceError}`);assert(final.maxModelError<.01,`${c.model}: rendered/physical ${final.maxModelError}`);
 if(c.kind==='normal'){assert(final.nose&&final.liftoff);assert(Math.abs(final.liftoff.vyAfter-final.liftoff.vyBefore)<.2);assert(!final.runwayContact.events.length);}
 if(c.kind==='touch-and-go'){assert.equal(final.runwayContact.events.length,0);assert(touched&&td&&final.airborne&&final.touchAndGo.liftOffAt>td.time);}
 const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Network.loadingFailed');assert.equal(errors.length,0,JSON.stringify(errors));const external=b.events.filter(e=>e.method==='Network.requestWillBeSent'&&!e.params.request.url.startsWith('http://127.0.0.1:18127')&&!e.params.request.url.startsWith('blob:')&&!e.params.request.url.startsWith('data:'));assert.equal(external.length,0,JSON.stringify(external));
 const name=c.model+'-'+c.kind,milestones=await b.evaluate('window.__runwayQA.milestones()');for(const [part,data]of Object.entries(milestones))await writeFile(out+'/'+name+'-'+part+'.png',Buffer.from(data.split(',')[1],'base64'));await b.screenshot(out+'/'+name+'.png');await writeFile(out+'/'+name+'.json',JSON.stringify({sourceHash,case:c,initial,final,logs,elapsedMs:Date.now()-started},null,2));report.cases.push({case:c,passed:true,minGap:final.minGap,maxModelError:final.maxModelError,maxSurfaceError:final.maxSurfaceError,elapsedMs:Date.now()-started,touchdown:td,liftoff:final.liftoff,events:final.runwayContact.events});console.log(JSON.stringify(report.cases.at(-1)));await writeFile(out+'/report.json',JSON.stringify(report,null,2));await b.close();b=null;
 }}catch(error){report.error=error.stack;report.failed=await b?.evaluate('window.__runwayQA?.snapshot()').catch(()=>null);await b?.screenshot(out+'/failure.png').catch(()=>{});console.error(error);process.exitCode=1;}finally{await writeFile(out+'/report.json',JSON.stringify(report,null,2));if(b)await b.close();await new Promise(r=>server.close(r));}
