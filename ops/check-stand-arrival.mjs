// Reuse the escort scene with a force-integrated checkpoint before the
// withdrawal. No browser API sets position, speed or dispatch decisions.
import assert from 'node:assert/strict';
import {mkdir,writeFile,appendFile} from 'node:fs/promises';
import {connect} from './cdp.mjs';
const [scenario,airport='sha',url='http://127.0.0.1:18083/']=process.argv.slice(2);
const root='qa/escort',lax=airport==='lax',hgh=airport==='hgh'||airport==='stopped';
assert(['sha','lax','hgh','stopped'].includes(airport));
if(scenario==='prepare'){
 assert.notEqual(airport,'stopped','Use a recorded stopped practice checkpoint');
 const {createFlight,advanceFlight,toggleGear,stepFlaps,KT}=await import('../game/src/flight.js');
 const {pilotInput}=await import('../game/tests/pilot.mjs');
 const {selectedAircraftPilot}=await import('../game/tests/helpers/selected-aircraft-pilot.mjs');
 const {groundPilot}=await import('../game/tests/ground-pilot.mjs');
 const {standProgress}=await import('../game/src/missions/stand-guidance.js');
 const s=createFlight(null,{levelId:hgh?'pvg-hgh':lax?'jfk-lax':'pkx-sha',pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g',
  aircraft:{model:lax?'a380':'a320'},runways:hgh?{xiaoshan:'24'}:{hongqiao:'18L'},randomEvents:false,operationsSeed:12});
 for(let i=0;i<155000&&!s.result;i++){
  if(s.ground?.arrival&&standProgress(s).route<(hgh?90:140))break;
  if(hgh&&s.airline.phase==='approach'&&!s.landed&&!s.flaps&&s.z<19500&&s.speed*KT<228)stepFlaps(s);
  // The A380 needs more time to slow before the first speed gate.
  if(lax&&s.mode==='landing'&&s.airborne&&s.airline.phase==='approach'&&s.z<16000&&!s.gear)toggleGear(s);
  advanceFlight(s,s.ground?.arrival?groundPilot(s):lax?selectedAircraftPilot(s):pilotInput(s),.02);
  if(i%10000===0)console.log(i,s.time,s.phase,s.airportId,s.ground?.exit);
 }
 console.log(s.airportId,s.time,s.z,s.result?.title,s.ground?.exit,s.ground?.stand,s.aircraft.model,s.airData.groundSpeed);
 console.log('Landing',s.landed,s.touchdown?.checklistConfirmed,s.gates.map(g=>[g.passed,g.preset,g.issues]));
 assert(s.landed&&!s.result&&s.touchdown.checklistConfirmed&&s.gates.every(g=>g.passed&&!g.preset));
 assert.equal(s.ground.stand,hgh?'251':lax?'86B':'410');
 if(!lax)assert.equal(s.ground.exit,hgh?'C4':'H4');
 if(hgh)assert.equal(s.airline.flight.number,'YJ1115');
 assert.equal(s.ground.stage,'taxi-in');
 assert(s.ground.tow?.bay&&s.traffic.guide&&!s.ground.skipped);
 const {checkpoint,...seed}=s;
 await mkdir(root+'/site',{recursive:true});
 await writeFile(root+'/site/'+airport+'.json',JSON.stringify(seed));
}
else{
 const width=lax?960:800,height=lax?540:500;
 // Long software-rendered reviews can reuse a loaded scene across
 // driver processes. Each case starts again from the original checkpoint.
 const b=await connect(url+'?stand='+airport,width,height,process.env.STAND_REVIEW_TARGET);
 if(process.env.STAND_REVIEW_KEEP)console.log('Target',b.target.id);
 try{
  for(const mode of scenario.split(','))await run(mode);
 }finally{
  if(process.env.STAND_REVIEW_KEEP)b.disconnect();
  else await b.close();
 }
 async function run(mode){
  assert(['normal','deviation','overrun','staging','heading','traffic','capture'].includes(mode));
  const output=root+'/'+airport+'-'+mode;
  await mkdir(output,{recursive:true});
  const start=performance.now(),seconds=()=>+((performance.now()-start)/1000).toFixed(2);
  let s,brake=false,first,frames=0,previous='',last=-10,stopped,switched=false;
  const stages=new Set();
  let handoff,held=false;
  const samples=output+'/samples.jsonl';
  const save=async()=>{
   const draw=await b.evaluate('escortReview.draw()');
   const {data}=await b.send('Page.captureScreenshot',{format:'jpeg',quality:93,captureBeyondViewport:false});
   await writeFile(output+'/'+frames+'.jpg',Buffer.from(data,'base64'));
   console.log(seconds(),frames,s.stage,s.guide?.state,s.mode,s.depth.toFixed(1),s.side.toFixed(2),s.speed.toFixed(2),s.hint);
   Object.assign(s,{frame:frames++,draw});
   last=s.elapsed;
  };
  try{
   await b.waitFor('!!window.escortReview',120000);
   console.log('Loaded',seconds());
   s=await b.evaluate('escortReview.start("exterior")');
   await b.evaluate('document.fonts.ready.then(()=>true)');
   console.log('Ready',seconds());
   first=s.tug;
   await writeFile(samples,'');
   for(let i=0;i<500;i++){
    stages.add(s.stage);
    if(s.stage.startsWith('tow-'))handoff??=s;
    if(s.blocked)held=true;
    const state=[s.stage,s.guide?.state,s.near,s.passed,s.tug.state,s.hint,s.mode,s.reverse].join('/');
    if(s.stage==='taxi-in'||s.stage==='tow-stop')assert(Math.hypot(first.x-s.tug.x,first.z-s.tug.z)<.001);
    if(s.stage==='tow-stop'&&s.speed<.001||s.stage==='tow-dock')stopped??=s.depth;
    const boundary=s.route<=53&&s.route>49&&s.elapsed-last>.3&&s.stage==='taxi-in';
    if(state!==previous||boundary||s.elapsed-last>=(s.stage.startsWith('tow-')?(hgh?2:1):3)-1e-6)await save();
    await appendFile(samples,JSON.stringify(s)+'\n');
    previous=state;
    if(s.failed)throw Error(s.hint);
    if(mode==='overrun'&&s.stage==='taxi-in'&&s.speed<.001&&s.depth<0)throw Error('Outside capture envelope');
    if(mode==='staging'&&s.route<=47||s.stage==='parked')break;
    if(!lax&&!hgh&&mode==='normal'&&!switched&&s.stage==='tow-dock'&&s.elapsed-last<.01&&Math.hypot(first.x-s.tug.x,first.z-s.tug.z)>8){
     for(let k=0;k<2;k++){
      await b.key('KeyC','c');await b.key('KeyC','c','keyUp');
      s=await b.evaluate('escortReview.advance()');
      assert.equal(s.mode,k?'exterior':'cockpit');
      await save();await appendFile(samples,JSON.stringify(s)+'\n');
     }
     switched=true;
    }
    let {roll,lever,brake:braking}=s.control;
    if(hgh&&mode==='normal'&&s.stage==='taxi-in'){
     // Enter the speed envelope on the straight portion of the lead.
     braking=s.depth<23;
     lever=braking?0:.18;
     if(s.depth<42)roll=Math.max(-.93,Math.min(.93,-3*s.heading-.16*s.side));
    }else if(hgh&&s.stage==='taxi-in'&&s.route<75&&mode!=='normal'&&mode!=='capture'){
     // Vary turn timing and steering through the public pointer input.
     const target=mode==='traffic'?11:mode==='deviation'?6:0;
     const angle=mode==='heading'&&s.depth<55?-.46:Math.atan2(target-s.side,Math.max(8,s.depth-30));
     roll=Math.max(-.95,Math.min(.95,3*(angle-s.heading)));
    }else if(mode==='deviation'&&s.depth<84&&s.stage==='taxi-in'){
     roll=Math.max(-.75,Math.min(.75,.1*(6-s.side)-2.5*s.heading));
    }
    if(mode==='overrun'&&s.stage==='taxi-in'){
     lever=s.depth<0?0:Math.max(0,Math.min(.18,.08+.14*(7.2-s.speed)));
     braking=brake||s.depth<=-14+s.speed**2/12;
     if(s.depth<24)roll=Math.max(-.7,Math.min(.7,-2*s.heading-.09*s.side));
    }
    await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:width*(1+roll)/2,y:Math.min(height-1,height*(1-lever/.18))});
    if(!!braking!==brake){
     brake=!!braking;
     await b.key('Space',' ',brake?'keyDown':'keyUp');
    }
    s=await b.evaluate('escortReview.advance()');
   }
   if(mode==='staging'){
    assert(s.route<=47);
    assert.equal(s.tug.state,'standby');
   }
   else{
    assert.equal(s.stage,'parked');
    assert(s.success&&!s.skipped&&s.parkedCalls===1&&s.remaining<.01&&Math.abs(s.heading)<.001);
    for(const stage of ['tow-dock','tow-in','tow-release','parking'])assert(stages.has(stage),stage);
    assert(handoff&&handoff.throttle===0&&stopped!=null);
    if(hgh){
     assert.equal(s.cleared,!s.practice);
     assert.equal(s.practice,airport==='stopped');
     console.log('Handoff',handoff.routeIndex,handoff.depth,handoff.side,handoff.heading*180/Math.PI,handoff.speed,held);
     if(mode==='capture')assert(Math.round(handoff.depth)===10&&Math.abs(handoff.side)>=4&&Math.abs(handoff.heading)>=Math.PI/9);
     if(mode==='normal')assert(Math.abs(handoff.side)<2&&Math.abs(handoff.heading)<Math.PI/18);
     if(mode==='heading')assert(Math.abs(handoff.heading)>=Math.PI/9);
     if(mode==='deviation')assert(Math.abs(handoff.side)>=4);
     if(mode==='traffic')assert(held);
    }
    if(mode==='overrun')assert(Math.abs(stopped+14)<1.5);
    else if(!lax&&!hgh&&mode==='normal')assert(switched);
   }
   assert(!b.events.some(e=>e.method==='Runtime.exceptionThrown'));
   console.log('Finished',seconds(),frames,stopped,s.steps,s.maxStep);
  }catch(error){
   console.error('Failure',seconds(),s,await b.evaluate('window.progress').catch(()=>null));
   console.error(b.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.params?.entry?.level==='error').slice(-4).map(e=>e.params.entry?.text??e.params.exceptionDetails?.exception?.description?.slice(0,500)));
   throw error;
  }
 }
}
