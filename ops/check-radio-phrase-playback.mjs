// Media fixtures, separate from native-flight evidence. Exercise production
// playback/assembly with every airport, approved actor and both languages.
import assert from'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {resolve} from 'node:path';
import{fileURLToPath}from'node:url';
import{build}from'../game/node_modules/esbuild/lib/main.js';
import{connect}from'./cdp.mjs';
import {batchOutput, evidenceDirectory, projectRoot, writeEvidence} from './qa/run.mjs';
import {readLock, selected} from './asset-store.mjs';
import {AssetValidationContext} from './lib/asset-validation-context.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const directory=await evidenceDirectory('radio-phrase-playback','radio-playback');
const report=await batchOutput(projectRoot,process.env.PILOT_RADIO_QA_MEDIA_REPORT || directory+'/media.json');
const fixtures=[];
for(const airport of['lga','jfk','lax','daxing','xiaoshan','changi','kansai'])for(const language of['zh','en'])for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:[null])for(const role of['pilot','tower'])fixtures.push({airport,language,actor,role,clip:`${airport}-${role==='pilot'?'preparation-0':'takeoff-0'}`});
// Daxing's runway messages are in the shared ground/base pack.
for(const f of fixtures)if(f.airport==='daxing'&&f.role==='pilot')f.clip='ground-preparation-0';
if(process.env.PILOT_RADIO_QA_CONTINUE==='1'){fixtures.length=0;for(const language of ['zh','en'])for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:[null])for(const role of ['pilot','tower'])fixtures.push({airport:'lga',language,actor,role,clip:`airline-enroute-continue-${role==='tower'?0:1}`});}
if(process.env.PILOT_RADIO_QA_REVIEWED){fixtures.length=0;const round=process.env.PILOT_RADIO_QA_REVIEWED==='2'?'2':'1',snapshot=JSON.parse(await readFile(new URL(`assets/radio-reviewed/round-${round}.json`,import.meta.url),'utf8'));for(const {item,review}of snapshot.items)if(review.status==='approved')fixtures.push({airport:['training','ground','airline'].includes(item.group)?'daxing':item.group,language:item.language,actor:item.actor,role:item.role,clip:item.clip});}
if(process.env.PILOT_RADIO_QA_RUNWAYS==='1'){fixtures.length=0;for(const [airport,runway]of[['hongqiao@36R','36r'],['pudong@16L','16l'],['lax@6L','06l']])for(const language of['zh','en'])for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:[null])for(const role of['pilot','tower'])fixtures.push({airport,language,actor,role,clip:`rwy-${runway}-takeoff-${role==='tower'?0:1}`});}
if(process.env.PILOT_RADIO_QA_TAXI==='1'){
 fixtures.length=0;
 const {AIRPORTS}=await import('../game/src/airports/registry.js');
 const {createRadio,repeatRadio}=await import('../game/src/comms/radio.js');
 const {radioPhrasePlan}=await import('../game/src/comms/phrases.js');
 const {RADIO_VOICE_IDS}=await import('../game/src/comms/pilot-voices.js');
 const seen=new Set();
 for(const {id:airport} of AIRPORTS){
  const s={airportId:airport,ground:{},radio:createRadio(),time:0};
  assert(repeatRadio(s,'ground-speed'));
  for(const language of ['zh','en'])for(const actor of language==='zh'?RADIO_VOICE_IDS:[null]){
   for(const {role,clip} of s.radio.pending){
    const plan=radioPhrasePlan(clip,language,actor);
    const key=[language,actor,role,plan.source.sha256,...plan.parts].join('/');
    if(seen.has(key))continue;
    seen.add(key);
    fixtures.push({airport,language,actor,role,clip});
   }
  }
 }
}
if(process.env.PILOT_RADIO_QA_BOTH==='1')fixtures.push(...fixtures.map(f=>({...f,cold:true})));
const js=`import {PhraseAudioCache}from'${root}game/src/comms/phrase-audio.js';import {CommsPlayback} from '${root}game/src/comms/playback.js';import{radioPhrasePlan}from'${root}game/src/comms/phrases.js';
const fixtures=${JSON.stringify(fixtures)},p=new CommsPlayback();let context,s=null,sequence=0,running=true,muted=false,exterior=false;
const select=document.querySelector('#fixture');fixtures.forEach((f,i)=>{const o=document.createElement('option');o.value=i;o.textContent=[f.airport,f.language,f.actor||'English',f.role].join(' · ');select.append(o);});
document.querySelector('#start').onclick=async()=>{if(!context){context=new AudioContext();p.connect(context);}await context.resume();s=null;p.reset();const f=fixtures[Number(select.value)],other=f.actor==='e'?'h':'e';const next={airportId:f.airport,time:10,radio:{language:f.language,pilotVoice:f.role==='pilot'?f.actor:other,towerVoice:f.role==='tower'?f.actor:other,pending:[],active:{id:++sequence,clip:f.clip,role:f.role,started:10}}};const plan=radioPhrasePlan(f.clip,f.language,f.actor);if(f.cold){p.phrases.dispose();p.phrases=new PhraseAudioCache();}else if(plan?.parts.length)await p.phrases.prepare(plan);s=next;running=true;muted=false;p.update(s,running,muted,1,{exterior});};
document.querySelector('#view').onclick=()=>exterior=!exterior;document.querySelector('#pause').onclick=()=>running=!running;document.querySelector('#mute').onclick=()=>muted=!muted;document.querySelector('#reset').onclick=()=>{s=null;p.reset();};
setInterval(()=>{if(s)p.update(s,running,muted,1,{exterior});document.querySelector('#stats').textContent=JSON.stringify(p.stats(),null,2);},20);
window.__radioQA={fixtures,stats:()=>p.stats(),state:()=>s};`;
const compiled=await build({stdin:{contents:js,resolveDir:root,sourcefile:'radio-media-fixtures.js'},bundle:true,write:false,format:'esm',target:'es2022',define:process.env.PILOT_RADIO_QA_OSS==='1'?{'import.meta.env':JSON.stringify({PROD:true,BASE_URL:'/'})}:{},plugins:[{name:'strip-query',setup(b){b.onResolve({filter:/\?v=/},args=>({path:fileURLToPath(new URL(args.path.split('?')[0],`file://${args.resolveDir}/`))}));}}]});await writeEvidence(directory+'/player.js',compiled.outputFiles[0].contents);
await writeEvidence(directory+'/index.html','<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Media QA fixtures</title><label>Fixture <select id="fixture"></select></label><button id="start">Start fixture</button><button id="view">Camera audio treatment</button><button id="pause">Pause/resume</button><button id="mute">Mute/unmute</button><button id="reset">Reset</button><pre id="stats"></pre><script type="module" src="player.js"></script>');
if (!process.argv.includes('--prepare-only')) await checkPlayback();

async function checkPlayback() {
 const media = new Map(selected(await readLock()).filter(({pack})=>pack.prefix.startsWith('assets/radio/'))
   .map(({pack,file})=>['/'+pack.prefix+file.path,file]));
 const verification = new AssetValidationContext();
 const mime = new Map([['.wav','audio/wav'],['.mp3','audio/mpeg'],['.ogg','audio/ogg']]);
 const server = createServer(async (request,response)=>{
  try {
   const path=decodeURIComponent(new URL(request.url,'http://127.0.0.1').pathname);
   if (request.method!=='GET') return response.writeHead(405).end();
   if (path==='/' || path==='/player.js') {
    const file=path==='/' ? 'index.html' : 'player.js';
    const data=await readFile(resolve(directory,file));
    return response.writeHead(200,{'Content-Type':path==='/'?'text/html':'text/javascript'}).end(data);
   }
   const record=media.get(path), type=mime.get(path.slice(path.lastIndexOf('.')));
   if (!record || !type) return response.writeHead(404).end();
   const file=resolve(root,'public','.'+path);
   await verification.verify(file,record);
   const data=await readFile(file);
   return response.writeHead(200,{'Content-Type':type}).end(data);
  } catch {
   response.writeHead(404).end();
  }
 });
 const target=process.argv[2];
 let b;
 const results=[];
 try {
  if (!target) {
   server.listen(0,'127.0.0.1');
   await once(server,'listening');
  }
  b=await connect(target||'http://127.0.0.1:'+server.address().port+'/',1100,720);
 await b.waitFor('window.__radioQA');
 for(let i=0;i<fixtures.length;i++){
  await b.evaluate(`document.querySelector('#fixture').value=${JSON.stringify(String(i))}`);await b.click('#start');await b.waitFor(`window.__radioQA.state()?.radio.active.id===${i+1}&&window.__radioQA.stats().radioTime>.12&&!window.__radioQA.stats().radioPaused`,30000);
  let peak=0;for(let n=0;n<5;n++){peak=Math.max(peak,await b.evaluate('window.__radioQA.stats().radioSignalRms'));await new Promise(r=>setTimeout(r,65));}
  const stats=await b.evaluate('window.__radioQA.stats()');assert(peak>.0001,JSON.stringify(fixtures[i]));assert.equal(stats.radioPlaybackRate,1);assert.equal(stats.blocked,false);assert.equal(stats.radioPhraseCache.failures,0);assert(stats.radioPhraseCache.pcmBytes<=16*1024*1024);assert(stats.radioPhraseCache.joinedBytes<=16*1024*1024);
  assert(['phrases','phrases-file','shared-whole'].includes(stats.radioAssembly));if(fixtures[i].cold){assert.equal(stats.radioAssembly,'phrases-file');assert.equal((await b.evaluate('window.__radioQA.state().radio.active.audioSource')).kind,'whole');}if(stats.radioAssembly==='phrases')assert(stats.radioSrc.startsWith('blob:'));
  results.push({...fixtures[i],assembly:stats.radioAssembly,time:stats.radioTime,duration:stats.radioDuration,rms:peak,cache:stats.radioPhraseCache});
  if(i%12===0){
   const src=stats.radioSrc,time=stats.radioTime;await b.click('#view');await new Promise(r=>setTimeout(r,100));let next=await b.evaluate('window.__radioQA.stats()');assert.equal(next.radioSrc,src);assert(next.radioTime>time);await b.click('#view');
   await b.click('#pause');await new Promise(r=>setTimeout(r,70));next=await b.evaluate('window.__radioQA.stats()');assert(next.radioPaused);assert.equal(next.carrierGain,0);await b.click('#pause');await b.waitFor('!window.__radioQA.stats().radioPaused');
   await b.click('#mute');await new Promise(r=>setTimeout(r,70));assert((await b.evaluate('window.__radioQA.stats()')).radioPaused);await b.click('#mute');
  }
 }
 await b.click('#reset');await new Promise(r=>setTimeout(r,150));assert((await b.evaluate('window.__radioQA.stats()')).radioPaused);assert.equal((await b.evaluate('window.__radioQA.stats()')).carrierGain,0);
 const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.equal(errors.length,0,JSON.stringify(errors));await writeEvidence(report,JSON.stringify({fixtureEvidence:true,results,errors},null,2));console.log('PASS',results.length,'native media playbacks: approved Chinese voices, English, live DSP, pause/mute and bounded caches');
 } finally {
  try {
   if (b) await b.close();
  } finally {
   if (server.listening) await new Promise(done=>server.close(done));
  }
 }
}
