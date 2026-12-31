// Native UI/media check: actual tab switches, no simulated visibility or poses.
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {connect} from './cdp.mjs';
import {chooseAirportPractice} from './airport-selection.mjs';
const directory=await evidenceDirectory('check-background-audio', 'background-audio', {output:process.env.PILOT_BACKGROUND_AUDIO_REPORT}),url=process.argv[2]||'https://flight.awsdev.renorzr.top/';
await mkdir(directory,{recursive:true});
const b=await connect(url,960,600);let other=null;const report={url,actualTabSwitches:true};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const sample=()=>b.evaluate(`(()=>{const s=window.__flightSim.snapshot(),p=window.__flightSim.airportPresentation();return{hidden:document.hidden,focused:document.hasFocus(),time:s.time,playing:s.playing,rate:s.timeScale,result:s.result,radio:s.radio?.active?{id:s.radio.active.id,clip:s.radio.active.clip}:null,presentation:p?{active:p.active,elapsed:p.elapsed}:null,audio:window.__flightSim.audioStats()};})()`);
async function hide(){await other.send('Page.bringToFront');await b.waitFor('document.hidden===true',10000);}
async function foreground(){await b.send('Page.bringToFront');await b.waitFor('document.hidden===false',10000);}

function audible(s){assert.equal(s.audio.contextState,'running');assert.equal(s.audio.soundscape.audible,true);assert(s.audio.soundscape.engineGain>.001);assert(s.audio.soundscape.outputRms>.00001);}
async function switchTabs(name,{manual=false}={}){
 const entry=report[name]={before:await sample()};
 await hide();
 const hidden=entry.hidden=await sample();
 assert(hidden.hidden&&!hidden.playing&&!hidden.result);
 assert.equal(hidden.rate,1);
 await wait(1600);
 entry.later=await sample();
 await foreground();
 entry.returned=await sample();
 for(const current of [hidden,entry.later,entry.returned]){
  assert(!current.playing&&!current.audio.soundscape.audible&&current.audio.radioPaused);
  assert.equal(current.time,hidden.time);
  assert.equal(current.presentation?.elapsed,hidden.presentation?.elapsed);
  if(hidden.radio&&current.audio.radioSrc===hidden.audio.radioSrc)
   assert(Math.abs(current.audio.radioTime-hidden.audio.radioTime)<.05);
 }
 const resume=manual?'.pause-menu .menu-primary':'.resume-panel .menu-primary';
 await b.waitFor('!!document.querySelector('+JSON.stringify(resume)+')');
 await b.click(resume);
 await b.waitFor('window.__flightSim.snapshot().playing');
}
try{
 await b.send('Network.enable');await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',120000);
 await chooseAirportPractice(b,'hongqiao-landing');await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',180000);
 await b.send('Emulation.setFocusEmulationEnabled',{enabled:false});other=await connect('about:blank',1000,700);await foreground();
 await b.click('.flight-card .primary-button');await b.waitFor('window.__flightSim.airportPresentation()?.active&&window.__flightSim.airportPresentation().elapsed>.2&&window.__flightSim.audioStats()?.soundscape?.audible',30000);
 await switchTabs('intro');
 if(await b.evaluate('!!document.querySelector(".skip-intro")'))await b.click('.skip-intro');await b.waitFor('window.__flightSim.snapshot().time>.2');
 await b.key('KeyA','a');await b.key('KeyA','a','keyUp');await b.key('KeyI','i');await b.key('KeyI','i','keyUp');
 await b.waitFor('window.__flightSim.audioStats()?.soundscape?.audible&&window.__flightSim.audioStats().soundscape.engineGain>.001',30000);
 audible(await sample());
 await switchTabs('flight');
 await b.waitFor('window.__flightSim.snapshot().time>'+report.flight.hidden.time+'&&window.__flightSim.audioStats().soundscape.outputRms>.00001');
 await b.click('.pause-button');await b.waitFor('!window.__flightSim.snapshot().playing');
 await switchTabs('manual',{manual:true});
 await b.click('.sound-button');await b.waitFor('document.querySelector(".sound-button")?.getAttribute("aria-label")==="开启声音"');
 await switchTabs('muted');
 assert(await b.evaluate('document.querySelector(".sound-button")?.getAttribute("aria-label")==="开启声音"'));
 await b.click('.sound-button');await b.waitFor('window.__flightSim.audioStats()?.soundscape?.audible&&window.__flightSim.audioStats().soundscape.outputRms>.00001');
 report.unmuted=await sample();audible(report.unmuted);
 // Arrival practice can legitimately have no ATC exchange at this point.
 // Use the departure dialogue to check a real in-progress transmission.
 await b.click('.level-menu-button');await chooseAirportPractice(b,'hongqiao-takeoff');await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',120000);
 await b.click('.flight-card .primary-button');
 await b.waitFor(`(()=>{const a=window.__flightSim.audioStats();return !a.radioPaused&&a.radioReadyState>=2&&a.radioTime>.1&&a.radioSignalRms>.00001;})()`,45000);
 await switchTabs('radio');
 const held=report.radio.hidden;
 assert(held.radio&&held.audio.radioSrc);
 await b.waitFor('!window.__flightSim.audioStats().radioPaused&&window.__flightSim.audioStats().radioTime>'+held.audio.radioTime);
 report.resumed=await sample();
 assert.equal(report.resumed.radio?.id,held.radio.id);
 assert.equal(report.resumed.audio.radioSrc,held.audio.radioSrc);
 await b.click('.pause-button');await b.screenshot(directory+'/native-game.png');report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(report.errors,[]);console.log('PASS: hidden-tab pause, confirmed intro/engine/radio resume, manual pause and mute');
}catch(error){report.failure=error.message;report.last=await sample().catch(()=>null);report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');await b.screenshot(directory+'/failure.png').catch(()=>{});throw error;}finally{await writeEvidence(directory+'/report.json',JSON.stringify(report,null,2));if(other)await other.close().catch(()=>{});await b.close();}
