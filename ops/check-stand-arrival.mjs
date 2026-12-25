// Reuse the escort scene with a force-integrated checkpoint before the
// withdrawal. No browser API sets position, speed or dispatch decisions.
import assert from 'node:assert/strict';
import {mkdir,writeFile,appendFile} from 'node:fs/promises';
import {connect} from './cdp.mjs';
const [scenario,airport='sha',url='http://127.0.0.1:18083/']=process.argv.slice(2);
const root='qa/escort',lax=airport==='lax';
assert(['sha','lax'].includes(airport));
if(scenario==='prepare'){
 const {createFlight,advanceFlight,toggleGear}=await import('../game/src/flight.js');
 const {pilotInput}=await import('../game/tests/pilot.mjs');
 const {selectedAircraftPilot}=await import('../game/tests/helpers/selected-aircraft-pilot.mjs');
 const {groundPilot}=await import('../game/tests/ground-pilot.mjs');
 const {standProgress}=await import('../game/src/missions/stand-guidance.js');
 const s=createFlight(null,{levelId:lax?'jfk-lax':'pkx-sha',pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g',
  aircraft:{model:lax?'a380':'a320'},runways:{hongqiao:'18L'},randomEvents:false,operationsSeed:12});
 for(let i=0;i<155000&&!s.result;i++){
  if(s.ground?.arrival&&standProgress(s).route<140)break;
  // The A380 needs more time to slow before the first speed gate.
  if(lax&&s.mode==='landing'&&s.airborne&&s.airline.phase==='approach'&&s.z<16000&&!s.gear)toggleGear(s);
  advanceFlight(s,s.ground?.arrival?groundPilot(s):lax?selectedAircraftPilot(s):pilotInput(s),.02);
  if(i%10000===0)console.log(i,s.time,s.phase,s.airportId,s.ground?.exit);
 }
 console.log(s.airportId,s.time,s.z,s.result?.title,s.ground?.exit,s.ground?.stand,s.aircraft.model,s.airData.groundSpeed);
 console.log('Landing',s.landed,s.touchdown?.checklistConfirmed,s.gates.map(g=>[g.passed,g.preset,g.issues]));
 assert(s.landed&&!s.result&&s.touchdown.checklistConfirmed&&s.gates.every(g=>g.passed&&!g.preset));
 assert.equal(s.ground.stand,lax?'86B':'410');
 if(!lax)assert.equal(s.ground.exit,'H4');
 assert.equal(s.ground.stage,'taxi-in');
 assert(s.ground.tow?.bay&&s.traffic.guide&&!s.ground.skipped);
 const {checkpoint,...seed}=s;
 await mkdir(root+'/site',{recursive:true});
 await writeFile(root+'/site/'+airport+'.json',JSON.stringify(seed));
}
else{
 const width=lax?960:800,height=lax?540:500;
 const b=await connect(url+'?stand='+airport,width,height);
 try{
  for(const mode of scenario.split(','))await run(mode);
 }finally{await b.close();}
 async function run(mode){
  assert(['normal','deviation','overrun','staging'].includes(mode));
  const output=root+'/'+airport+'-'+mode;
  await mkdir(output,{recursive:true});
  const start=performance.now(),seconds=()=>+((performance.now()-start)/1000).toFixed(2);
  let s,brake=false,first,frames=0,previous='',last=-10,stopped,switched=false;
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
   console.log('Ready',seconds());
   first=s.tug;
   await writeFile(samples,'');
   for(let i=0;i<500;i++){
    const state=[s.stage,s.guide?.state,s.near,s.passed,s.tug.state,s.hint,s.mode].join('/');
    if(s.stage==='taxi-in'||s.stage==='tow-stop')assert(Math.hypot(first.x-s.tug.x,first.z-s.tug.z)<.001);
    if(s.stage==='tow-stop'&&s.speed<.001||s.stage==='tow-dock')stopped??=s.depth;
    const boundary=s.route<=53&&s.route>49&&s.elapsed-last>.3&&s.stage==='taxi-in';
    if(mode==='deviation'&&s.speed<.001||state!==previous||boundary||s.elapsed-last>=(s.stage.startsWith('tow-')?1:3)-1e-6)await save();
    await appendFile(samples,JSON.stringify(s)+'\n');
    previous=state;
    if(s.failed)throw Error(s.hint);
    if(mode==='overrun'&&s.stage==='taxi-in'&&s.speed<.001&&s.depth<0)throw Error('Outside capture envelope');
    if(mode==='staging'&&s.route<=47||s.stage==='parking'||mode==='deviation'&&s.speed<.001&&s.remaining<65)break;
    if(!lax&&mode==='normal'&&!switched&&s.stage==='tow-dock'&&s.elapsed-last<.01&&Math.hypot(first.x-s.tug.x,first.z-s.tug.z)>8){
     for(let k=0;k<2;k++){
      await b.key('KeyC','c');await b.key('KeyC','c','keyUp');
      s=await b.evaluate('escortReview.advance()');
      assert.equal(s.mode,k?'exterior':'cockpit');
      await save();await appendFile(samples,JSON.stringify(s)+'\n');
     }
     switched=true;
    }
    let {roll,lever,brake:braking}=s.control;
    if(mode==='deviation'&&s.depth<84){
     roll=s.depth>65?.43:0;
     braking=s.depth<56;lever=braking?0:.07;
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
   else if(mode==='deviation'){
    assert(s.speed<.001);
    assert.match(s.hint,/偏离|偏差/);
   }
   else{
    assert.equal(s.stage,'parking');
    if(mode==='overrun')assert(Math.abs(stopped+14)<1.5);
    else if(!lax)assert(switched);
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
