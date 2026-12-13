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
try{
 await b.send('Network.enable');await b.waitFor('!!window.__flightSim&&!!document.querySelector(".stage-tabs")',120000);
 await chooseAirportPractice(b,'hongqiao-landing');await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',180000);
 await b.send('Emulation.setFocusEmulationEnabled',{enabled:false});other=await connect('about:blank',1000,700);await foreground();
 await b.click('.flight-card .primary-button');await b.waitFor('window.__flightSim.airportPresentation()?.active&&window.__flightSim.airportPresentation().elapsed>.2&&window.__flightSim.audioStats()?.soundscape?.audible',30000);
 report.introBefore=await sample();await hide();await wait(2200);report.introHidden=await sample();assert(report.introHidden.hidden);audible(report.introHidden);assert(report.introHidden.presentation.elapsed>report.introBefore.presentation.elapsed+1);await foreground();
 if(await b.evaluate('!!document.querySelector(".skip-intro")'))await b.click('.skip-intro');await b.waitFor('window.__flightSim.snapshot().time>.2');
 await b.key('KeyA','a');await b.key('KeyA','a','keyUp');await b.key('KeyI','i');await b.key('KeyI','i','keyUp');
 await b.waitFor('window.__flightSim.audioStats()?.soundscape?.audible&&window.__flightSim.audioStats().soundscape.engineGain>.001',30000);
 report.flightBefore=await sample();audible(report.flightBefore);await hide();await wait(1600);report.flightHidden=await sample();audible(report.flightHidden);assert(report.flightHidden.hidden&&report.flightHidden.playing&&!report.flightHidden.result);assert(report.flightHidden.time>report.flightBefore.time+1);await foreground();report.returned=await sample();audible(report.returned);
 await b.click('.pause-button');await b.waitFor('!window.__flightSim.snapshot().playing');report.pausedBefore=await sample();await hide();await wait(1100);report.pausedHidden=await sample();assert.equal(report.pausedHidden.playing,false);assert.equal(report.pausedHidden.audio.soundscape.audible,false);assert.equal(report.pausedHidden.audio.radioPaused,true);assert(Math.abs(report.pausedHidden.time-report.pausedBefore.time)<.02);await foreground();await b.click('.pause-button');await b.waitFor('window.__flightSim.snapshot().playing');
 await b.click('.sound-button');await b.waitFor('document.querySelector(".sound-button")?.getAttribute("aria-label")==="开启声音"');report.mutedBefore=await sample();await hide();await wait(1100);report.mutedHidden=await sample();assert(report.mutedHidden.hidden&&report.mutedHidden.playing);assert.equal(report.mutedHidden.audio.soundscape.audible,false);assert.equal(report.mutedHidden.audio.radioPaused,true);assert(report.mutedHidden.time>report.mutedBefore.time+.7);await foreground();assert(await b.evaluate('document.querySelector(".sound-button")?.getAttribute("aria-label")==="开启声音"'));await b.click('.sound-button');await b.waitFor('window.__flightSim.audioStats()?.soundscape?.audible&&window.__flightSim.audioStats().soundscape.outputRms>.00001');report.unmuted=await sample();audible(report.unmuted);
 // Arrival practice can legitimately have no ATC exchange at this point.
 // Use the real departure/pushback dialogue for the native radio cursor check.
 await b.click('.level-menu-button');await chooseAirportPractice(b,'hongqiao-takeoff');await b.waitFor('!!document.querySelector(".flight-card .primary-button")&&!document.querySelector(".flight-card .primary-button").disabled',120000);
 // Observe native media in the page while real UI input changes tabs. This is
 // read-only instrumentation; it never sets visibility, motion or completion.
 const radioProbe=b.evaluate(`(async()=>{const samples=[],end=performance.now()+45000;while(performance.now()<end){const s=window.__flightSim.snapshot(),a=window.__flightSim.audioStats();if(document.hidden&&s.playing&&s.radio?.active&&a.radioReadyState>=2&&!a.radioPaused){const next={hidden:document.hidden,id:s.radio.active.id,src:a.radioSrc,time:a.radioTime,rms:a.radioSignalRms,context:a.contextState},previous=samples.find(p=>p.id===next.id&&p.src===next.src&&next.time>p.time+.3);samples.push(next);if(previous&&samples.some(p=>p.rms>.00001))return samples;}await new Promise(r=>setTimeout(r,100));}throw Error('No advancing native radio while truly hidden');})()`).then(value=>({value}),error=>({error:error.message}));
 await b.click('.flight-card .primary-button');await hide();const observed=await radioProbe;assert(!observed.error,observed.error);report.radioSamples=observed.value;assert(report.radioSamples.length>=2);assert(report.radioSamples.every(p=>p.hidden&&p.context==='running'));await foreground();report.radioReturned=await sample();const last=report.radioSamples.at(-1);if(report.radioReturned.radio?.id===last.id)assert(report.radioReturned.audio.radioTime>=last.time);
 await b.click('.pause-button');await b.screenshot(directory+'/native-game.png');report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(report.errors,[]);console.log('PASS: true hidden-tab intro/engine/radio playback, cursor continuity, manual pause and mute');
}catch(error){report.failure=error.message;report.last=await sample().catch(()=>null);report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');await b.screenshot(directory+'/failure.png').catch(()=>{});throw error;}finally{await writeEvidence(directory+'/report.json',JSON.stringify(report,null,2));if(other)await other.close().catch(()=>{});await b.close();}
