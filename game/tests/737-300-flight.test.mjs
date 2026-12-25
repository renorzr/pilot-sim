import test from 'node:test';
import assert from 'node:assert/strict';
import {stepFlaps,setDetent,toggleAP,toggleGear,minimumSelectableSpeed,createFlight,advanceFlight,restoreCheckpoint,saveCheckpoint,setEngineStatus,KT,FT,radioAltitude} from '../src/flight.js';
import {altitudeMSLFt} from '../src/sim/altitude.js';
import {stepEngines,availableThrust} from '../src/sim/engines.js';
import {startApu,startEngine} from '../src/sim/restart.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
import {flySelectedAircraft} from './helpers/selected-aircraft-pilot.mjs';
import {sweptRunwayBody} from '../src/sim/runway-contact.js';
import {aircraftResources} from '../src/aircraft/catalog.js';
import {altitudeAngle,altitudeDrums,airspeedAngle,counterWheel,verticalAngle,radioAngle,fanAngle,thrustAngle,N1_LIMIT,hasMainPower,mcpDigits,segments} from '../src/aircraft/classic-scales.js';
import {radioIndication,decisionHeight,stepDecisionHeight} from '../src/aircraft/classic-radio-altimeter.js';
import {surfaceHeight,terrainRadioAltitude} from '../src/terrain/heightfield.js';
import {primary} from '../src/aircraft/classic-instruments.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {flapIndication,flapSurfaces,presetFlapPosition,takeoffFlapsReady} from '../src/aircraft/flaps.js';
import {stepConfiguration} from '../src/sim/configuration.js';
import {liftMaximum,configurationDrag,refreshAirData,setMotion} from '../src/sim/aerodynamics.js';
import {audibleAlert} from '../src/audio/alerts.js';
import {updateFlightAlerts} from '../src/sim/alerts.js';
import {flightLimits,flapDamageLimitKt,updateFlightEnvelope} from '../src/sim/flight-envelope.js';
import {readAirlineAppearance} from '../src/missions/aircraft-selection.js';
const aircraft={model:'737-300'};
const flight=levelId=>createFlight(null,{levelId,aircraft,randomEvents:false,operationsSeed:733});
const close=(x,y)=>assert(Math.abs(x-y)<.001, x+' vs '+y);

test('clean dual flameout, battery, APU, starter, thrust and seeks',()=>{
 const s=flight('pudong-landing'),r=new FlightRecording();
 assert.equal(s.aircraft.livery,'taca-n75356');
 assert.match(aircraftResources(s.aircraft,2048).paint.path,/taca-n75356/);
 assert(availableThrust(s)>150000);
 r.observe(s);const healthy=s.totalThrustN;
 advanceFlight(s,{},.02);
 for(const i of [0,1])setEngineStatus(s,i,'off');
 r.observe(s);
 const loss=s.time;
 assert.equal(s.systems.power.source,'BAT');assert(!startEngine(s,0));
 assert(startApu(s));
 const height=s.y;
 for(let i=0;i<610;i++){advanceFlight(s,{},.02);r.observe(s);}
 assert(s.y<height);assert(s.engines.every(e=>e.n1>0&&e.thrustN===0));
 assert.equal(s.systems.power.source,'APU');assert.equal(availableThrust(s),0);
 const ready=s.time;
 assert(startEngine(s,0));setEngineStatus(s,1,'failed');
 assert(!startEngine(s,1));
 for(let i=0;i<460;i++){
  advanceFlight(s,{},.02);r.observe(s);
  if(i===220)saveCheckpoint(s,'starter');
 }
 const retry=restoreCheckpoint(s);
 assert.equal(retry.engines[0].start,'cranking');assert.equal(retry.systems.power.source,'APU');
 assert.equal(s.systems.power.source,'GEN');assert(s.engines[0].thrustN>0);
 assert.equal(s.engines[1].thrustN,0);
 assert.equal(s.result,null);
 r.write(s);
 const at=t=>r.sample(0,t);
 close(at(s.time).totalThrustN,s.totalThrustN);
 assert.equal(at(ready+4).engines[0].start,'cranking');
 assert.equal(at(ready+4).totalThrustN,0);
 assert.equal(at(ready).systems.power.source,'APU');
 assert.equal(at(loss).systems.power.source,'BAT');
 close(at(loss-.001).totalThrustN,healthy);
 assert.equal(at(loss).totalThrustN,0);
 assert.equal(at(ready+4).engines[1].restartable,false);
});
test('a permanent airline failure cannot be repaired by the APU',()=>{
 const s=flight('pudong-landing');
 for(const i of [0,1])setEngineStatus(s,i,'failed');
 startApu(s);stepEngines(s,190/KT,13);
 assert.equal(s.systems.power.source,'APU');
 assert(!startEngine(s,0));assert(!startEngine(s,1));assert.equal(availableThrust(s),0);
});
test('runway support, slung nacelles and tail clearance',()=>{
 const s=createFlight('takeoff',{aircraft});
 assert(s.runwayContact.supported);assert(!sweptRunwayBody(s,s));
 for(const [pitch,roll,part] of [[0,0,'engine'],[.23,0,'tail'],[0,.14,'engine']]){
  const f={...s,y:5,pitch,roll};
  assert.equal(sweptRunwayBody(f,{...f,y:1}).part.split('-')[0],part);
 }
});
for(const id of ['pudong-takeoff','pudong-landing','pkx-hgh'])test(id+' integrated controls and recording',()=>{
 const s=flight(id),r=new FlightRecording();
 assert.equal(s.landingConfig,7);
 assert.equal(s.flaps,0);assert.equal(s.flapPosition,0);
 if(s.mode==='takeoff'){
  assert.equal(s.ground.stage,'gate');
  for(let i=0;i<3;i++)assert(stepFlaps(s));
 }
 let touch=null;
 if(id==='pkx-hgh')startApu(s);
 flySelectedAircraft(s,{onStep(f){
  r.observe(f);
  if(f.mode==='takeoff'&&!f.airborne){
   assert.equal(f.flaps,3);
   if(f.ground.takeoffCleared)assert(takeoffFlapsReady(f));
  }
  if(f.landed&&!touch)touch=[r.current.id,f.time];
 }});
 assert(s.result?.levelCleared,JSON.stringify(s.result)?.slice(0,450)??s.phase);
 assert.equal(s.aircraft.livery,'taca-n75356');
 if(id==='pkx-hgh'){assert(s.airline.cruiseSkipped);assert.equal(s.systems.power.source,'APU');assert.equal(s.totalThrustN,0);}
 if(id!=='pudong-takeoff'){
  assert(touch);const f=r.sample(...touch);
  assert.equal(f.landingConfig,7);close(f.flapPosition,7);
  assert(f.landed);assert.equal(f.aircraft.model,aircraft.model);assert(f.runwayContact);
 }
});

test('GLB matches plan dimensions, steering, partial retraction and suspension travel',async()=>{
 const THREE=await import('three');
 const {readFile}=await import('node:fs/promises');
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const {createAircraftVisual}=await import('../src/aircraft/visual.js');
 const {aircraftDefinition}=await import('../src/aircraft/registry.js');
 const {gearAxle}=await import('../src/sim/runway-contact.js');
 const d=aircraftDefinition(aircraft);
 const file=await readFile(new URL('../../public/'+d.visual.assetVersions[d.defaultAppearance.assetVersion].path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
 const view=createAircraftVisual({THREE,scene,appearance:aircraft});
 try{
  const s=createFlight('takeoff',{aircraft});
  view.update(s,0);
  for(const p of [0,.5,1,2,3,3.5,4,5,6,7,8,0]){
   s.flapPosition=p;view.update(s,0);
   const surfaces=flapSurfaces(d.flaps,p);
   for(const side of ['L','R']){
    const joint=name=>view.group.getObjectByName(name+'_'+side);
    close(joint('Krueger').rotation.x,-.78*surfaces.leadingFlap);
    close(joint('Slat').position.z,-.31*surfaces.slatFraction);
    close(joint('Flap').rotation.x,surfaces.flapAngle);
    close(joint('OuterFlap').position.z,.36*surfaces.flapTravel);
   }
  }
  const box=new THREE.Box3().setFromObject(view.group,true);
  close(box.max.x-box.min.x,28.88);close(box.max.z-box.min.z,33.4);
  close(-10.65-box.min.z,4.01);
  assert(box.max.y-box.min.y>=11.07&&box.max.y-box.min.y<=11.15);
  for(const extension of [1,.55,.05]){
   s.gearPosition=extension;s.controls.rudderApplied=.7;
   for(const g of d.geometry.runwayContact.groups)s.runwayContact.compression[g.id]=.09;
   view.update(s,0);
   for(const g of d.geometry.runwayContact.groups){
    const center=view.group.getObjectByName(g.wheelNode).getWorldPosition(new THREE.Vector3());
    const axles=g.axles.map(p=>gearAxle(s,g,p,.09));
    for(const k of ['x','y','z'])close(center[k],(axles[0][k]+axles[1][k])/2);
    if(g.kind==='nose')close(view.group.getObjectByName('Steering').rotation.y,.7*g.steeringAngle);
   }
  }
 }finally{view.dispose();}
});

test('seek across liftoff with the runway fixture and no discontinuity',async()=>{
 const {runwayFixture}=await import('./helpers/runway-fixture.mjs');
 const {selectedAircraftPilot}=await import('./helpers/selected-aircraft-pilot.mjs');
 const s=runwayFixture({model:aircraft.model,airportId:'pudong',mode:'takeoff'});
 const r=new FlightRecording();
 r.observe(s);
 for(let i=0;i<3500&&!s.airborne&&!s.result;i++){
  const input=selectedAircraftPilot(s);
  advanceFlight(s,input,.01);r.observe(s,input);
 }
 assert(s.airborne);
 const after=r.sample(0,s.time),before=r.sample(0,s.time-.01);
 assert(after.airborne&&!before.airborne);
 assert.equal(before.aircraft.livery,after.aircraft.livery);
 assert.equal(after.systems.power.source,'GEN');
 assert(Math.abs(before.y-after.y)<.1);
});

test('Classic dial landmarks, units and two directions of travel',()=>{
 for(const [kt,angle] of [[0,0],[60,0],[80,30],[120,90],[140,120],[200,181],[300,250],[400,317]])close(airspeedAngle(kt),angle);
 for(const [rate,arc] of [[0,0],[500,30],[1000,60],[2000,107],[4000,137],[6000,180],[8000,180]]){
  close(verticalAngle(rate),-90+arc);
  close(verticalAngle(-rate),-90-arc);
 }
 for(const [ft,angle] of [[0,-150],[100,-60],[200,0],[300,30],[500,60],[1000,100],[2500,150]])close(radioAngle(ft),angle);
 close(fanAngle(60),180);close(fanAngle(N1_LIMIT),283.5);
 assert(thrustAngle(-30)<thrustAngle(0)&&thrustAngle(0)<thrustAngle(89));
});

test('Classic paired 20 ft drum carries and reverses without hysteresis',()=>{
 const digits=feet=>altitudeDrums(feet).map(w=>w.current).join('');
 assert.equal(digits(9980),'09980');assert.equal(digits(10000),'10000');assert.equal(digits(10020),'10020');
 assert.equal(digits(-120),'00120');
 for(const ft of [9980,9985,9990,9999.99,10000,10000.01,10020,10000,9999.99,9990,9985,9980]){
  const drums=altitudeDrums(ft);
  if(ft<10000){
   assert.equal(drums.map(w=>w.next).join(''),'10000');
   for(const w of drums)close(w.travel,(ft-9980)/20);
  }else for(const w of drums.slice(0,3))close(w.travel,0);
  close(altitudeAngle(ft)-altitudeAngle(10000),(ft-10000)*.36);
 }
 for(const [ft,expected] of [[50,[0,0,0,.5]],[90,[0,0,.5,.5]],[990,[0,.5,.5,.5]],[10010,[0,0,0,.5]]])
  altitudeDrums(ft).forEach((w,i)=>close(w.travel,expected[i]));
 for(const place of [100,10,1])close(counterWheel(199.5,place).travel,.5);
 assert.equal(counterWheel(199.5,1).next,'0');
});

function dialFace(label,draw){
 const calls=[];
 const c=new Proxy({createLinearGradient:()=>({addColorStop(i,color){calls.push(['stop',color]);}})},{
  get:(target,key)=>target[key]??((...args)=>calls.push([key,...args])),
  set(target,key,value){
   if(key.startsWith('shadow'))calls.push([key,value]);
   target[key]=value;
   return true;
  }
 });
 draw(c);
 const width={KNOTS:43,ALT:70}[label];
 const start=label==='RA FT'?calls.findIndex(([op,x,y])=>op==='translate'&&x===81&&y===237):calls.findIndex(([op,x,y,w])=>op==='roundRect'&&w===width+3);
 const end=calls.findIndex(([op,x,y,r],i)=>i>start&&op==='arc'&&r===70);
 assert(start>=0&&end>start,label);
 const face=calls.slice(start,end);
 const hub=face.filter(([op,x,y,r])=>op==='arc'&&x===0&&y===0&&r===6);
 assert.equal(hub.length,1);
 return face;
}

function checkCounter(face,angle,drums){
 const frame=face.filter(([op])=>op==='roundRect')[1];
 const [,left,top,width,height]=frame;
 const clips=face.filter(([op])=>op==='clip');
 assert.equal(clips.length,drums.length);
 let edge=left;
 for(const [i,clip] of clips.entries()){
  const index=face.indexOf(clip);
  assert(index>face.indexOf(frame));
  assert.deepEqual(clip,['clip']);
  const [op,x,y,w,h]=face[index-1];
  assert.equal(op,'rect');
  assert(x>=edge&&x+w<=left+width&&y>=top&&y+h<=top+height);
  edge=x+w;
  const {current,next,travel}=drums[i];
  const rows=face.slice(index+1,index+3);
  for(const [j,[method,text,cx,cy,maxWidth]] of rows.entries()){
   assert.equal(method,'fillText');
   assert.equal(text,j?next:current);
   close(cx,x+w/2);assert(maxWidth<=w);
   close(cy,y+h/2+.6+(travel-j)*h);
  }
 }
 const turn=face.findLastIndex(([op])=>op==='rotate');
 assert(turn>face.findLastIndex(([op])=>op==='fillText'||op==='clip'));
 close(face[turn][1]*180/Math.PI,angle);
 const hand=face.slice(turn,face.findIndex(([op])=>op==='arc')-1);
 assert.deepEqual(hand.filter(([op])=>op.startsWith('shadow')),[
  ['shadowColor','#000'],['shadowBlur',3],['shadowOffsetY',2]
 ]);
 assert.deepEqual(hand.slice(hand.findIndex(([op])=>op==='beginPath')),[
  ['beginPath'],['moveTo',-2,6],['lineTo',-1.3,-55],['lineTo',-3.5,-55],
  ['lineTo',0,-67],['lineTo',3.5,-55],['lineTo',1.3,-55],['lineTo',2,6],
  ['closePath'],['stroke'],['fill'],['restore']
 ]);
 let depth=0;
 for(const [op] of face.slice(0,turn))depth+=Number(op==='save')-Number(op==='restore');
 assert.equal(depth,1); // Only the hand's own save remains open.
}

test('Classic hands cross the counters above the drums and below the hub',()=>{
 const s=flight('pkx-hgh'),datum=altitudeMSLFt(s)-s.y*FT;
 for(const kt of [130.25,198.75,299.5]){
  s.speed=kt/KT;
  const face=dialFace('KNOTS',c=>primary(c,s));
  checkCounter(face,airspeedAngle(kt),[100,10,1].map(place=>counterWheel(kt,place)));
 }
 for(const ft of [11740.5,11999.5,12000.25,12260.5]){
  s.y=(ft-datum)/FT;
  checkCounter(dialFace('ALT',c=>primary(c,s)),altitudeAngle(ft),altitudeDrums(ft));
 }
});

test('Classic RA prints the non-linear scale through the last tick',()=>{
 const face=dialFace('RA FT',c=>primary(c,flight('history-taca110')));
 const ticks=face.filter(([op,x,y])=>op==='fillRect'&&y===-67);
 const heights=[...Array.from({length:20},(_,i)=>10*i),
  200,250,300,350,400,450,500,600,700,800,900,1000,1250,1500,1750,2000,2250,2500];
 assert.equal(ticks.length,heights.length);
 ticks.forEach((tick,i)=>{
  const turn=face[face.indexOf(tick)-1];
  assert.equal(turn[0],'rotate');
  close(turn[1]*180/Math.PI,radioAngle(heights[i]));
 });
 assert.deepEqual(face.filter(([op])=>op==='strokeText').map(row=>row[1]),
  [0,50,100,150,200,300,500,1000,1500,2500]);
});

// Check the actual foreground after the printed scale, not just a mode enum.
function checkRadio(s,reading,flag,light,test=false){
 const indication=radioIndication(s,test);
 assert.equal(indication.flag,flag);
 assert.equal(indication.light,light);
 if(reading===null)assert.equal(indication.reading,null);
 else close(indication.reading,reading);
 const face=dialFace('RA FT',c=>primary(c,s,test));
 assert(!face.some(([op])=>op==='rect'||op==='clip'));
 // Only the two case plates and, if set, the red OFF flag are rectangular.
 assert.deepEqual(face.filter(([op])=>op==='roundRect').map(row=>row[3]),flag?[154,152,40]:[154,152]);
 assert.equal(face.some(([op,text])=>op==='fillText'&&text==='OFF'),flag);
 assert.equal(face.some(([op,color])=>op==='stop'&&color==='#ffb000'),light);
 assert(face.some(([op,x,y,r])=>op==='arc'&&x<0&&y<0&&r===10));
 const foreground=face.slice(face.findLastIndex(([op])=>op==='strokeText'));
 const turns=foreground.filter(([op])=>op==='rotate');
 assert.equal(turns.length,reading===null?1:2);
 close(turns[0][1]*180/Math.PI,radioAngle(decisionHeight(s)));
 const tip=foreground.findIndex(([op,x,y])=>op==='lineTo'&&x===0&&y===-67);
 assert.equal(tip>=0,reading!==null);
 if(reading!==null){
  close(turns[1][1]*180/Math.PI,radioAngle(reading));
  assert(tip<foreground.findIndex(([op,x,y,r])=>op==='arc'&&r===6));
 }
}

for(const id of ['pkx-hgh','history-taca110'])test('Classic RA terrain, mask, DH, test and recovery · '+id,()=>{
 const s=flight(id);
 const ground=surfaceHeight(s.x,s.z,s)+(s.taca110?0:aircraftDefinition(s).airframe.referenceHeight);
 const setFt=ft=>{s.y=ground+ft/FT;};
 assert.equal(decisionHeight(s),200);
 for(const ft of [3100,2500.01,2500,2499.99,201,199,0,199,201,2499.99,2500,2500.01]){
  setFt(ft);
  checkRadio(s,ft>2500?null:ft,false,ft<200);
 }
 s.systems.radioAltitudeValid=false;
 checkRadio(s,null,false,false);
 s.systems.power.source='BAT';
 checkRadio(s,null,true,false,true);
 s.systems.power.source='APU';
 checkRadio(s,null,false,false);
 setFt(150);
 const physical=radioAltitude(s),sequence=s.calloutSequence;
 checkRadio(s,null,true,false);
 s.systems.radioAltitudeValid=true;
 checkRadio(s,150,false,true);
 for(let i=0;i<9;i++)stepDecisionHeight(s,-1);
 for(const dh of [110,100,90]){
  assert.equal(decisionHeight(s),dh);
  checkRadio(s,100,true,dh>=100,true);
  checkRadio(s,150,false,false);
  stepDecisionHeight(s,-1);
 }
 assert.equal(radioAltitude(s),physical);assert.equal(s.calloutSequence,sequence);
 saveCheckpoint(s,'DH');
 for(let i=0;i<10;i++)stepDecisionHeight(s,-1);
 assert.equal(decisionHeight(s),0);
 for(let i=0;i<251;i++)stepDecisionHeight(s,1);
 assert.equal(decisionHeight(s),2500);
 assert.equal(decisionHeight(restoreCheckpoint(s)),80);
 s.systems.power.source='BAT';
 checkRadio(s,null,true,false);
 setFt(124.5);
 s.systems.power.source='GEN';
 checkRadio(s,124.5,false,true);
 setFt(NaN);
 checkRadio(s,null,true,false);
 setFt(3000);
 checkRadio(s,100,true,true,true);
 checkRadio(s,null,false,false);
});

test('Classic RA at airline approach reads terrain independently of runway callouts',()=>{
 const s=flight('pudong-landing');
 s.y=500/FT+aircraftDefinition(s).airframe.referenceHeight;
 const ft=terrainRadioAltitude(s)*FT;
 assert(Math.abs(radioAltitude(s)-ft)>1);
 checkRadio(s,ft,false,false);
 close(radioAltitude(s),500);
});

test('Classic MCP formatting, individual segments and bus transfer',()=>{
 assert.equal(flight('pkx-hgh').systems.power.source,'EXT');
 for(const source of ['EXT','GEN','BAT','APU','GEN']){
  const on=hasMainPower(source);
  assert.equal(on,source!=='BAT');
  assert.equal(mcpDigits('spd',95,on),on?' 95':'   ');
  assert.equal(mcpDigits('hdg',4,on),on?'004':'   ');
  assert.equal(mcpDigits('alt',3017,on),on?'03017':'     ');
 }
 assert.equal(mcpDigits('hdg',360,true),'000');
 assert.equal(mcpDigits('hdg',-5,true),'355');
 assert.equal(mcpDigits('spd',NaN,true),'   ');
 assert.equal(mcpDigits('alt',-1,true),'     ');
 assert.equal(new Set(segments).size,10);
 assert.equal(segments.map(v=>v.length).join(''),'6255456376');
});

test('nine detents, aerodynamic calibration and IAS boundaries in both directions',()=>{
 const s=createFlight('takeoff',{aircraft}),d=aircraftDefinition(s);
 assert.equal(readAirlineAppearance(null,aircraft.model).definitionVersion,2);
 assert.equal(s.flaps,0);assert.equal(s.flapPosition,0);assert(!stepFlaps(s,-1));
 assert.equal(d.flaps.labels.join('/'),'UP/1/2/5/10/15/25/30/40');
 assert.equal(d.flaps.limitsKt.join('/'),'340/230/230/225/210/195/190/185/158');
 let last=[0,0,-1];
 s.airborne=true;s.gearPosition=0;s.gear=false;s.y=1000;
 for(const [i,limit] of d.flaps.limitsKt.entries()){
  if(i){
   s.speed=(limit+.01)/KT;assert(!stepFlaps(s));assert.equal(s.flaps,i-1);
   s.speed=limit/KT;assert(stepFlaps(s));assert.equal(s.flaps,i);
   stepConfiguration(s,5);
  }
  close(s.flapPosition,i);
  assert.equal(flightLimits(s).maxKt,limit);
  assert.equal(takeoffFlapsReady(s),[1,3,5].includes(i));
  setMotion(s,{speed:limit/KT});updateFlightEnvelope(s,.4);
  assert(!s.flightEnvelope.conditions.some(c=>c.key==='envelope-overspeed'));
  setMotion(s,{speed:(limit+4)/KT});updateFlightEnvelope(s,.4);
  assert(s.flightEnvelope.conditions.some(c=>c.key==='envelope-overspeed'));
  setMotion(s,{speed:150/KT});updateFlightEnvelope(s,1);
  const {lift}=refreshAirData(s);
  const now=[lift,liftMaximum(i,null,d),configurationDrag(s)];
  assert(now.every((v,j)=>v>last[j]));last=now;
  close(minimumSelectableSpeed(s),[165,162,160.5,157.5,153.75,150,142.5,135,127.5][i]);
  const a=flapIndication(s);
  assert.equal(a.actual,d.flaps.labels[i]);assert.equal(a.leading,i?'EXT':'UP');
  assert.equal(a.slats,i===0?'UP':i<=3?'EXT':'FULL');
 }
 assert(!stepFlaps(s));
 for(let i=7;i>=0;i--){assert(stepFlaps(s,-1));stepConfiguration(s,5);assert.equal(s.flaps,i);close(s.flapPosition,i);}
 assert(!stepFlaps(s,-1));
});

test('Flaps 30 to 40 at 180 kt: protected selection and physical travel have separate limits',t=>{
 const s=createFlight('landing',{aircraft,landingConfig:7});
 assert.equal(s.aircraft.definitionVersion,2);
 setMotion(s,{speed:180/KT,verticalSpeed:0});
 assert(!stepFlaps(s));assert.match(s.message,/158 kt/);
 assert.equal(s.flaps,7);assert.equal(s.flapPosition,7);
 // Controlled actuator fixture bypasses only the lever interlock.
 s.flaps=8;s.airData.loadFactor=1;
 const trace=[];
 for(let i=1;i<=1500;i++){
  stepConfiguration(s,.01);s.time=i/100;
  const f=updateFlightEnvelope(s,.01);
  trace.push({time:s.time,position:s.flapPosition,limit:flapDamageLimitKt(s),
   warningLimit:flightLimits(s).flapKt,exposure:f.exposure.flaps[2],damage:f.damage.flaps});
  if(f.damage.flaps>0)break;
 }
 const arrival=trace.find(x=>x.position===8),start=trace.find(x=>180>x.limit*1.10);
 assert(arrival&&start&&start.time<arrival.time);
 assert.equal(arrival.limit,158);assert.equal(arrival.damage,0);
 assert(trace.some(x=>x.warningLimit===158&&x.limit>180));
 for(const x of trace){
  close(x.limit,185-27*(x.position-7));
  close(x.exposure,Math.min(8,Math.max(0,x.time-start.time+.01)));
  if(x.time<start.time+8-1e-8)assert.equal(x.damage,0);
 }
 assert(trace.at(-1).damage>0);close(trace.at(-1).time,start.time+8);
 t.diagnostic(`10% band from ${start.time}s, arrival ${arrival.time}s, first damage ${trace.at(-1).time}s`);
});

test('Flaps 40 at 160.9 kt warns promptly above 158 kt without damage for 60 seconds',()=>{
 const s=createFlight('landing',{aircraft,landingConfig:8});
 setMotion(s,{speed:160.9/KT,verticalSpeed:0});s.airData.loadFactor=1;
 assert.equal(flightLimits(s).maxKt,158);assert.equal(flapDamageLimitKt(s),158);
 for(let i=1;i<=6000;i++){
  s.time=i/100;stepConfiguration(s,.01);updateFlightEnvelope(s,.01);updateFlightAlerts(s);
  if(i===29)assert.equal(audibleAlert(s),null);
  if(i===30)assert.equal(audibleAlert(s)?.item.key,'envelope-overspeed');
  assert(!s.flightEnvelope.damageIncreasing);
 }
 assert(s.alerts.items.some(a=>a.key==='envelope-overspeed'));
 assert.deepEqual(s.flightEnvelope.damage,{structure:0,flaps:0,gear:0});
 assert(s.flightEnvelope.exposure.flaps.every(x=>x===0));
});

test('737 go-around with Flaps 40: live airspeed, warning, damage and replay stay in order',t=>{
 const s=createFlight('landing',{aircraft,landingConfig:7,weather:{seed:23}});
 assert(stepFlaps(s));setDetent(s,'TOGA');toggleAP(s);
 const recording=new FlightRecording();
 let warning,damage;
 for(let i=0;i<4500&&!s.result;i++){
  if(s.gear&&s.verticalSpeed>1)toggleGear(s);
  advanceFlight(s,{},.01);recording.observe(s);
  if(!warning&&audibleAlert(s)?.item.key==='envelope-overspeed'){
   warning=s.time;
   const kt=s.speed*KT;
   assert(kt>158);assert.equal(s.flightEnvelope.damage.flaps,0);
   checkCounter(dialFace('KNOTS',c=>primary(c,s)),airspeedAngle(kt),[100,10,1].map(place=>counterWheel(kt,place)));
  }
  if(s.flightEnvelope.damage.flaps>0)damage??=s.time;
  // The 20 Hz numeric channel needs the next sample to bracket onset.
  if(damage&&recording.current.end>=damage)break;
 }
 assert(!s.result);assert(warning&&damage>warning+1);
 assert.equal(s.flapPosition,8);
 const atWarning=recording.sample(0,warning),atDamage=recording.sample(0,damage);
 assert(atWarning.alerts.items.some(a=>a.key==='envelope-overspeed'));
 assert.equal(atWarning.flightEnvelope.damage.flaps,0);
 assert(atDamage.flightEnvelope.damage.flaps>0);
 close(recording.sample(0,s.time).flightEnvelope.damage.flaps,s.flightEnvelope.damage.flaps);
 t.diagnostic(`737 go-around warning ${warning.toFixed(2)}s, damage ${damage.toFixed(2)}s`);
});

test('pinned five-detent records and catalog migration preserve physical positions',()=>{
 const current=aircraftDefinition(aircraft),legacy={...aircraft,definitionVersion:1};
 const f=current.flaps;
 for(const [i,target] of [0,3,5,6,7].entries()){
  assert.equal(presetFlapPosition(f,i),target);
  const s=createFlight('takeoff',{aircraft:legacy}),r=new FlightRecording();
  s.flaps=s.flapPosition=i;r.observe(s);saveCheckpoint(s,'old');
  for(const frame of [restoreCheckpoint(s),r.sample(0,0)]){
   assert.equal(frame.aircraft.assetVersion,1);assert.equal(frame.flaps,i);
   assert.equal(flapIndication(frame).actual,['0','5','15','25','30'][i]);
   assert.equal(frame.flapPosition,i);
  }
 }
 const s=createFlight('takeoff',{aircraft:legacy}),r=new FlightRecording();
 s.flaps=4;s.flapPosition=3.5;saveCheckpoint(s,'old moving');r.observe(s);
 for(const frame of [restoreCheckpoint(s),r.sample(0,0)]){
  assert.equal(frame.flapPosition,3.5);assert.equal(flapIndication(frame).selected,'30');
 }
 assert.equal(presetFlapPosition(f,3.5),6.5);
 assert.equal(createFlight('landing',{aircraft,landingConfig:8}).vapp,135);
 const other=createFlight('takeoff');assert.equal(other.flaps,0);assert.equal(other.flapPosition,0);
 assert(stepFlaps(other));assert.equal(other.flaps,1);
 assert(stepFlaps(other));stepConfiguration(other,10);assert.equal(other.flapPosition,2);
});

test('handle steps are discrete on seek, actual surfaces interpolate and freeze at damage',()=>{
 const s=createFlight('takeoff',{aircraft,landingConfig:8}),r=new FlightRecording();
 const record=dt=>{s.time+=dt;stepConfiguration(s,dt);r.observe(s);};
 r.observe(s);
 for(let i=1;i<=8;i++){
  s.time+=.01;assert(stepFlaps(s));r.observe(s);
  const t=s.time;
  record(.1);saveCheckpoint(s,'moving');
  const mid=r.sample(0,t+.05),restored=restoreCheckpoint(s);
  assert.equal(r.sample(0,t-.001).flaps,i-1);assert.equal(mid.flaps,i);
  assert.equal(restored.flaps,i);close(restored.flapPosition,s.flapPosition);
  close(mid.flapPosition,(s.flapPosition+i-1)/2);
  if(i===1||i===4)assert.equal(flapIndication(mid).slats,'MOV');
  if(i===4){
   const jam=restoreCheckpoint(s),tape=new FlightRecording();
   tape.observe(jam);jam.time+=.01;jam.flightEnvelope.flapJam=jam.flapPosition;tape.observe(jam);
   saveCheckpoint(jam,'jam');assert(!stepFlaps(jam,-1));stepConfiguration(jam,5);
   for(const frame of [restoreCheckpoint(jam),tape.sample(0,jam.time)]){
    assert.equal(flapIndication(frame).status,'JAM');close(frame.flapPosition,s.flapPosition);assert.equal(frame.flaps,4);
   }
   assert.equal(flapIndication(tape.sample(0,jam.time-.001)).status,'TRANSIT');
  }
  for(let j=0;j<10;j++)record(.5);
  saveCheckpoint(s,'set');
  for(const frame of [restoreCheckpoint(s),r.sample(0,s.time)]){
   assert.equal(frame.flaps,i);assert.equal(frame.flapPosition,i);assert.equal(frame.landingConfig,8);
  }
  close(r.sample(0,t+.05).flapPosition,mid.flapPosition);
 }
});

test('manual stand choice survives pushback, taxi skip and retry without a default detent',async()=>{
 const {skipPushback,skipTaxi}=await import('../src/missions/ground.js');
 const s=flight('pudong-takeoff');
 const until=stage=>{
  for(let i=0;i<1800&&s.ground.stage!==stage&&!s.result;i++)advanceFlight(s,{},.05);
  assert.equal(s.ground.stage,stage);
 };
 until('leaving');assert.equal(s.flaps,0);assert.equal(s.flapPosition,0);
 assert(stepFlaps(s));assert(skipPushback(s));advanceFlight(s,{},.05);
 assert(s.flapPosition>0&&s.flapPosition<1);
 until('taxi');assert.equal(s.flaps,1);assert(skipTaxi(s));
 until('holding');assert.equal(s.flaps,1);assert.equal(restoreCheckpoint(s).flaps,1);
 assert(stepFlaps(s,-1));assert.equal(s.flaps,0);
 const a320=createFlight(null,{levelId:'pudong-takeoff'});
 assert.equal(a320.flaps,0);assert.equal(a320.flapPosition,0);
 assert(stepFlaps(a320));assert.equal(a320.flaps,1);
});

test('landing choices, speed schedule and return guidance name physical detents',async()=>{
 const {routeSpeed}=await import('../src/missions/route.js');
 const {recoveryInstruction}=await import('../src/missions/recovery.js');
 const {targetSpeed}=await import('../src/flight.js');
 const s=flight('pudong-landing');
 for(const [i,kt] of [210,190,180,170,160,150,145,140,135].entries()){
  s.flaps=i;assert.equal(targetSpeed(s),kt);
 }
 for(const [landingConfig,kt] of [[5,155],[6,145],[7,140],[8,135]]){
  const frame=createFlight('landing',{aircraft,landingConfig});
  assert.equal(frame.vapp,kt);assert.equal(targetSpeed(frame),kt);
  assert.equal(frame.flapPosition,landingConfig);
 }
 s.route={active:true,index:2};s.mission.recovery={stage:'return'};s.flaps=3;
 assert.equal(routeSpeed(s),175);assert.match(recoveryInstruction(s),/CONF 15/);
 s.flaps=5;assert.equal(routeSpeed(s),160);s.route.index=3;
 assert.equal(routeSpeed(s),160);s.flaps=6;assert.equal(routeSpeed(s),140);
});

test('737-300 keeps model and window paint paired across missions, checkpoints and replay',()=>{
 for(const levelId of ['pvg-pkx','history-taca110']){
  const s=flight(levelId);
  assert.equal(s.aircraft.assetVersion,2);
  assert.equal(s.aircraft.liveryVersion,2);
 }
 for(const version of [1,2]){
  const spec={...aircraft,assetVersion:version,livery:'taca-n75356'};
  assert.throws(()=>aircraftResources({...spec,liveryVersion:3-version}),/Incompatible/);
  const s=createFlight(null,{levelId:'pvg-pkx',aircraft:spec,operationsSeed:733,randomEvents:false});
  saveCheckpoint(s,'appearance');
  const recording=new FlightRecording();
  recording.observe(s);
  for(const state of [s,restoreCheckpoint(s),recording.sample(0,s.time)]){
   assert.equal(state.aircraft.liveryVersion,version);
   for(const size of [2048,4096]){
    const {asset,paint}=aircraftResources(state.aircraft,size);
    assert.equal(asset.path,`assets/aircraft/737-300-v${version}.glb`);
    assert.equal(paint.path,`assets/aircraft/liveries/taca-n75356/v${version}/paint-${size}.ktx2`);
    assert(paint.url.endsWith('?v='+paint.sha256.slice(0,16)));
   }
  }
 }
});
