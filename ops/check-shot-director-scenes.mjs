// Independent render fixtures for camera/model inspection, never live flight
// state or assessed results. The actual mission UI is checked separately.
import {evidenceDirectory, writeEvidence} from './qa/run.mjs';
import assert from 'node:assert/strict';

import {connect} from './cdp.mjs';
const evidence = await evidenceDirectory('check-shot-director-scenes', 'check-shot-director-scenes');
const base=process.argv[2]||'http://127.0.0.1:18096/',b=await connect(base+'tests/fixtures/browser/shot-director.html',1000,625),report={fixtureOnly:true,shots:{}};
try{
 await b.waitFor('window.__fixtureReady||window.__fixtureError',90000);assert(!await b.evaluate('window.__fixtureError'));
 for(const name of['wheel','tail','terminal-follow','terminal-reverse','landmark']){
  report.shots[name]=await b.evaluate('window.__shotInspect.render('+JSON.stringify(name)+')');await b.screenshot(`${evidence}/director-`+name+'.png');const c=report.shots[name].camera;
  assert(!c.replayShot.fallback,name+' used a fallback');assert(c.position.every(Number.isFinite));assert(report.shots[name].aircraft.visible);
 }
 assert.equal(report.shots.wheel.camera.replayShot.part,'wheel');assert(report.shots.tail.camera.replayShot.rollAttached);assert.equal(report.shots['terminal-reverse'].camera.replayShot.phase,'setting-ground');assert(report.shots.landmark.camera.fov<=66);
 report.errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error'||e.method==='Log.entryAdded'&&e.params.entry.level==='error');assert.deepEqual(report.errors,[]);report.passed=true;console.log('All independent camera fixtures passed');
}catch(error){report.failure=error.stack;throw error;}
finally{await writeEvidence(`${evidence}/shot-director-scenes.json`,JSON.stringify(report,null,2));await b.close();}
