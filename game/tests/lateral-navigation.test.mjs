import {arrivalMiss} from './crossing-fixture.mjs';
import {t} from '../src/i18n/index.js';
import {batchOutput, projectRoot} from '../../ops/qa/run.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {lateralFixture} from './lateral-fixture.mjs';
import {createFlight,advanceFlight,toggleAP,FT,KT} from '../src/flight.js';
import {crossingRestrictionDetail,airlineTarget,advanceAirlineNavigation,departureNavigation,arrivalNavigation} from '../src/missions/airline-navigation.js';
import {legContract,effectivePathPoints,sweptGate,CAPTURE} from '../src/missions/navigation-path.js';
import {navigationTurn} from '../src/missions/navigation-turns.js';
import {AIRPORTS,runwayOptions,airportRunwayId} from '../src/airports/registry.js';
import {pilotInput} from './pilot.mjs';
import {continuousTarget,startContinuousRoute} from '../src/missions/continuous-route.js';
import {syntheticArrivalPath} from '../src/missions/navigation-arrival.js';
import {refreshAirData} from '../src/sim/aerodynamics.js';
const reports=[];
async function saveReport(){if([...process.argv,...process.execArgv].some(a=>a.includes('test-name-pattern')))return;if(!process.env.PILOT_QA_RUN_DIR)return;const evidence=await batchOutput(projectRoot,'lateral-navigation');await mkdir(evidence,{recursive:true});await writeFile(evidence+'/physical-matrix.json',JSON.stringify({criteria:CAPTURE,reports},null,2));}
function runCapture(s,{targetIndex=1,limit=600,input=()=>({}),allowDeviations=false}={}){
 let stable=0,maxCross=0,stableCross=0,captured=null;const samples=[];
 for(let i=0;i<limit/.02&&!s.result;i++){
  advanceFlight(s,input(s),.02);const n=s.airline.navigation,t=airlineTarget(s);if(!t)break;
  maxCross=Math.max(maxCross,Math.abs(t.cross));
  if(i%50===0)samples.push({time:s.time,index:n.index,mode:t.mode,x:s.x,z:s.z,cross:t.cross,trackError:n.solution?.trackError,transition:!!n.transition,yaw:s.yaw,groundTrack:s.airData.groundTrack,targetTrack:t.track});
  if(n.index===targetIndex&&t.mode==='NAV'&&!n.transition&&Math.abs(t.cross)<=CAPTURE.cross&&n.solution.trackError<=CAPTURE.track){stable+=.02;stableCross=Math.max(stableCross,Math.abs(t.cross));captured??=s.time;}else{stable=0;stableCross=0;}
  if(stable>=CAPTURE.stableSeconds)break;
 }
 const n=s.airline.navigation,report={model:s.aircraft.model,time:s.time,maxCross,stableCross,captured,stable,events:n.events,samples,result:s.result};reports.push(report);
 assert(!s.result,JSON.stringify(report));assert(stable>=20,JSON.stringify({time:s.time,index:n.index,cross:n.crossTrack,events:n.events}));assert.equal(new Set(n.visited).size,n.visited.length);assert(n.captures.every((c,i)=>c.index===i));if(!allowDeviations)assert(!s.atc.violations.some(v=>v.type==='route'),JSON.stringify(s.atc.violations));assert(!s.routeProtection.warning);return report;
}
for(const model of ['a319','a320','a380'])for(const speed of [200,250])for(const angle of [-170,-120,-90,90,120,170])test(`${model} ${speed}kt ${angle}deg, crosswind: physical transition and stable NAV`,()=>{
 const s=lateralFixture({model,speed,angle,wind:angle<0?25:-25}),plan=navigationTurn(s,s.airline.navigation),deadline=5000/Math.max(s.airData.groundSpeed,30)+plan.seconds+140;
 assert(plan.feasible);const report=runCapture(s,{limit:deadline});report.case={model,speed,angle,wind:angle<0?25:-25};assert(report.captured<deadline);assert(s.airline.navigation.events.some(e=>e.type==='transition-started'));assert.equal(s.airline.navigation.captures[0].type,'fly-by');
});
for(const [angle,turn]of [[120,null],[-120,null],[90,'left'],[-90,'right']])test(`fly-over and specified ${turn||'short'} turn ${angle}: actual passage before outbound intercept`,()=>{
 const s=lateralFixture({angle,turn,flyOver:true,wind:20}),report=runCapture(s);report.case={angle,turn,flyOver:true,wind:20};if(turn==='left')assert(s.yaw< -Math.PI);if(turn==='right')assert(s.yaw>Math.PI);const n=s.airline.navigation;assert.equal(n.captures[0].type,'fly-over');assert(!n.events.some(e=>e.type==='transition-started'));assert(n.events.findIndex(e=>e.type==='waypoint-passed')<n.events.findIndex(e=>e.type==='leg-activated'&&e.index===1));
});
test('physical departure from NAV and recovery use the same clearance without duplicate visits',()=>{
 const s=lateralFixture({angle:90,wind:20});runCapture(s);const visits=[...s.airline.navigation.visited];toggleAP(s);
 for(let i=0;i<25/.02&&!s.result;i++)advanceFlight(s,{stick:{roll:.5,pitch:Math.max(-.5,Math.min(.5,(s.guidance.pitch-s.pitch)*8-s.pitchRate*3))}},.02);
 for(let i=0;i<10;i++)advanceFlight(s,{},.02);toggleAP(s);const report=runCapture(s,{limit:400,allowDeviations:true});assert.deepEqual(s.airline.navigation.visited,visits);assert(s.airline.navigation.events.some(e=>e.type==='reintercept'));report.case='manual-deviation-recapture';
});
test('legal heading in a strong crosswind has no fixed-track route penalty',()=>{
 const s=lateralFixture({wind:40}),n=s.airline.navigation;n.points=[{kind:'vector',name:'heading',headingTrue:s.weather.referenceHeading,distance:80000,x:0,z:-80000,alt:5000}];n.origin={x:s.x,z:s.z};
 for(let i=0;i<300/.02&&!s.result;i++)advanceFlight(s,{},.02);
 assert(!s.result);assert(s.x>4000,`actual drift ${s.x}`);assert.equal(airlineTarget(s).headingMode,true);assert.equal(n.crossTrack,0);assert(!s.atc.violations.some(v=>v.type==='route'));assert.equal(s.routeProtection.distance,0);reports.push({case:'HDG-legal-drift',x:s.x,routeDistance:s.routeProtection.distance});
});
test('all sixty runway frames expose explicit contracts; synthetic arrivals have no model-specific point deletion',()=>{
 for(const airport of AIRPORTS)for(const option of runwayOptions(airport.id)){
  const id=airportRunwayId(airport.id,option.id),n=departureNavigation(id,airport.id==='daxing'?'changi':'daxing');for(let i=0;i<n.points.length;i++){const c=legContract(n,i);assert(['HDG','TRACK','DIRECT'].includes(c.mode));assert(c.termination.kind);assert.equal(c.frame,'runway-true-radians');}
  const a=arrivalNavigation('daxing',id,{aircraft:{model:'a319'}}),b=arrivalNavigation('daxing',id,{aircraft:{model:'a380'}});for(const n of [a,b]){assert(n.pathPerformance.feasible);assert(n.pathPerformance.radius>1000);assert.deepEqual({x:n.points.at(-1).x,z:n.points.at(-1).z},{x:0,z:18500});assert(n.points.every(p=>p.simulated));}assert(a.points.every((p,i)=>Math.hypot(p.x-(i?a.points[i-1].x:a.origin.x),p.z-(i?a.points[i-1].z:a.origin.z))>1));
 }
});
test('repeated map/FD queries never mutate local or continuous navigation; DIRECT freezes actual activation origin',()=>{
 const s=lateralFixture({offset:1200});s.airline.navigation.points[0].pathMode='DIRECT';advanceAirlineNavigation(s,.02);const n=s.airline.navigation,before=structuredClone(n),origin={...n.runtime.origin};
 for(let i=0;i<20;i++){airlineTarget(s);effectivePathPoints(s,n);}assert.deepEqual(n,before);s.x+=100;assert.deepEqual(airlineTarget(s).a,origin);
 startContinuousRoute(s,arrivalNavigation('hongqiao','pudong'));const snapshot=structuredClone(s.airline.navigation);for(let i=0;i<20;i++)continuousTarget(s);assert.deepEqual(s.airline.navigation,snapshot);
});
test('swept forward gates interpolate high-speed crossings and reject reverse / abeam passage',()=>{
 const a={x:0,z:0},b={x:0,z:-1000};assert(sweptGate({x:20,z:-990},{x:20,z:-1030},a,b));assert.equal(sweptGate({x:600,z:-990},{x:600,z:-1030},a,b),null);assert.equal(sweptGate({x:0,z:-1010},{x:0,z:-990},a,b),null);
});
for(const runway of ['06','07'])test(`hgh-ctu runway ${runway}: real control-only departure, explicit intercept, ordered passage`,()=>{
 const s=createFlight(null,{randomEvents:false,levelId:'hgh-ctu',runways:{xiaoshan:runway}});let maxCross=0;const samples=[];
 for(let i=0;i<1800/.02&&!s.result&&!s.airline.continuous;i++){advanceFlight(s,pilotInput(s,{skip:false}),.02);const n=s.airline.navigation,t=airlineTarget(s);if(s.airborne&&t){maxCross=Math.max(maxCross,Math.abs(t.cross));if(i%100===0)samples.push({time:s.time,index:n.index,mode:t.mode,cross:t.cross,x:s.x,z:s.z,track:s.airData.groundTrack,heading:s.yaw});}}
 assert(s.airline.continuous,JSON.stringify({result:s.result,nav:s.airline.navigation}));const n=s.airline.departureRouteEvidence;assert.deepEqual(n.visited,n.points.map((_,i)=>i));assert(n.events.some(e=>e.type==='nav-captured'));assert(!s.atc.violations.some(v=>v.type==='route'));reports.push({case:`hgh-ctu-${runway}`,maxCross,events:n.events,captures:n.captures,samples});
});

test('missing a mandatory gate creates an explicit upstream recovery without completing or changing that fix',()=>{
 const s=lateralFixture({angle:90}),n=s.airline.navigation,fix=structuredClone(n.points[0]);s.x=1500;s.z=fix.z-300;advanceAirlineNavigation(s,.02);
 assert(n.runtime.recovery);assert.equal(n.index,0);assert.deepEqual(n.visited,[]);assert.deepEqual(n.points[0],fix);assert(n.events.some(e=>e.clearance==='simulated-reintercept-mandatory-fix'));
 const report=runCapture(s,{limit:650});assert(n.captures[0]);assert.equal(n.captures[0].index,0);assert.equal(n.captures.length,1);report.case='missed-mandatory-gate-recovery';
});


test('loss of roll authority rechecks an executing transition and preserves its mandatory fix during recovery',()=>{
 const s=lateralFixture({angle:90,wind:20}),n=s.airline.navigation,fix=structuredClone(n.points[0]);
 for(let i=0;i<100/.02&&!n.transition;i++)advanceFlight(s,{},.02);assert(n.transition);s.systems.rollEffectiveness=.45;
 for(let i=0;i<30/.02&&!n.runtime.recovery&&!s.result;i++)advanceFlight(s,{},.02);
 assert(n.events.some(e=>e.type==='transition-abandoned'));assert(n.runtime.recovery);assert.deepEqual(n.points[0],fix);assert.deepEqual(n.visited,[]);
 const recovery=n.runtime.recovery,minimumGround=Math.max(30,s.airData.horizontal-Math.hypot(s.airData.wind.x,s.airData.wind.z)),deadline=(recovery.performance.length+recovery.returnDistance)/minimumGround+240,started=s.time;
 const report=runCapture(s,{limit:deadline});report.case='roll-authority-loss-recovery';assert(report.captured-started<deadline);assert.equal(n.captures[0].index,0);
});


test('an infeasible synthetic arc recovers direct to its unchanged mandatory endpoint rather than repeatedly requesting the old arc',()=>{
 const s=lateralFixture(),n=s.airline.navigation,start={x:s.x,z:s.z},plan=syntheticArrivalPath(start,{x:s.x+20000,z:s.z-20000},{heading:0,endHeading:Math.PI/2,aircraft:s.aircraft,altitude:5000,windSpeed:0,airspeed:s.airData.horizontal});
 n.origin={...start,alt:5000};n.points=plan.points.map(p=>({...p,alt:5000}));const fix=structuredClone(n.points[0]);assert(fix.arc);s.systems.rollEffectiveness=.45;
 for(let i=0;i<15/.02&&!n.runtime?.recovery&&!s.result;i++)advanceFlight(s,{},.02);assert(n.runtime.recovery);assert.deepEqual(n.points[0],fix);assert.equal(n.captures.length,0);
 const recovery=n.runtime.recovery,minimumGround=Math.max(30,s.airData.horizontal-Math.hypot(s.airData.wind.x,s.airData.wind.z)),deadline=(recovery.performance.length+recovery.returnDistance)/minimumGround+240;
 const report=runCapture(s,{limit:deadline});report.case='fixed-arc-authority-loss';assert.equal(n.captures[0].clearanceSource,'simulated-direct');assert(n.simulatedGuidance);assert.equal(n.events.filter(e=>e.type==='arc-replanned').length,1);
});

test('an oblique terminal crossing retains passage evidence but requires a new physical aligned entry',()=>{
 const s=lateralFixture(),n=s.airline.navigation,fix={x:0,z:18500,alt:5000,name:'terminal',simulated:true};
 n.origin={x:0,z:19500,alt:5000};n.points=[fix];s.x=-90;s.z=18600;s.yaw=Math.PI/4;s.autoPilot=false;s.velocity.x=s.speed/Math.sqrt(2);s.velocity.z=-s.speed/Math.sqrt(2);refreshAirData(s);
 for(let i=0;i<5/.02&&!n.runtime?.recovery;i++)advanceFlight(s,{},.02);
 assert(n.runtime.recovery);assert.equal(n.complete,false);assert.equal(n.captures.length,1);assert(n.events.some(e=>e.reason==='final-entry-not-aligned'));s.autoPilot=true;
 const r=n.runtime.recovery,deadline=(r.performance.length+r.returnDistance)/Math.max(30,s.airData.horizontal)+240;
 for(let i=0;i<deadline/.02&&!n.complete&&!s.result;i++)advanceFlight(s,{},.02);
 assert(!s.result,JSON.stringify(s.result));assert(n.complete);assert.equal(n.captures.length,1);assert(Math.abs(s.airData.groundTrack)<30*Math.PI/180);
});

test('an actual overspeed gate crossing fails there and cannot be repaired by slowing down afterwards',()=>{
 const s=lateralFixture(),n=s.airline.navigation;n.origin={x:0,z:19500,alt:5000};n.points=[{x:0,z:18500,alt:5000,name:'speed-gate',speedLimit:150}];s.x=0;s.z=18510;s.autoPilot=false;
 for(let i=0;i<3/.02&&!s.result;i++)advanceFlight(s,{},.02);
 assert(s.result);assert(n.restrictionMissed.speedKt>160);assert.equal(n.restrictionMissed.speedLimit,150);assert.deepEqual(n.visited,[]);assert.equal(n.captures.length,0);
 const evidence=structuredClone(n.restrictionMissed);s.speed=140/KT;advanceAirlineNavigation(s,.02);assert.deepEqual(n.restrictionMissed,evidence);assert.deepEqual(n.visited,[]);
});

test.after(saveReport);

test('arrival restriction details use interpolated gate evidence with and without a speed limit',()=>{
 for(const [limits,zh,en] of [
  [{minMSL:5200},'过点不低于海拔 5200 ft','Cross at or above 5200 ft MSL'],
  [{maxMSL:4800},'过点不高于海拔 4800 ft','Cross at or below 4800 ft MSL'],
  [{minMSL:4000,maxMSL:4800,speedLimit:200},'过点海拔 4000–4800 ft','Cross at 4000–4800 ft MSL'],
 ]){
  const s=arrivalMiss(limits),e=s.result.restrictionMissed,speed=limits.speedLimit?' · 220 kt / 200 kt':'';
  assert.equal(s.result.title,'未满足到港过点限制');
  assert.equal(Math.round(s.speed*KT),222);
  assert.equal(crossingRestrictionDetail(e,x=>t(x,'zh')),`FIX01 · ${zh} · 实际海拔 5000 ft${speed}`);
  assert.equal(crossingRestrictionDetail(e,x=>t(x,'en')),`FIX01 · ${en} · Actual 5000 ft MSL${speed}`);
 }
});
