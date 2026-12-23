import {flapLabels} from '../../aircraft/registry.js';
import {stepScrape,firePenalty} from '../../sim/ground-scrape-heat.js';
import {FT,KT,clamp} from '../../sim/constants.js';
import {setMotion,trimAlpha,refreshAirData} from '../../sim/aerodynamics.js';
import {setEngineStatus,stepEngines} from '../../sim/engines.js';
import {startEngine,startApu} from '../../sim/restart.js';
import {stepAttitude,updateStick} from '../../sim/controls.js';
import {stepDynamics} from '../../sim/dynamics.js';
import {stepConfiguration} from '../../sim/configuration.js';
import {updateVisualReferences} from '../../sim/systems.js';
import {stepWaterDynamics,waterEntryQuality,sweptSurfaceContact} from '../../sim/water-contact.js';
import {updateRadio} from '../../comms/radio.js';
import {assignHistoricalCast,historicalRadioScript} from '../media.js';
import {activeOffField} from '../off-field-surface.js';
import {queueTacaDistress,tacaClip} from './media.js';
import {storm} from './storm.js';
import {layoutFor} from './layout.js';

function speak(s,key,index=0){
 const r=s.radio,[role,text,channel]=historicalRadioScript.zh[key][index];
 if(r.fired[key])return;
 r.fired[key]=true;
 r.pending.push({clip:'us1549-'+key+'-'+index,event:'taca-'+key,role,text,channel});
}
function failBoth(s){
 for(const i of [0,1])setEngineStatus(s,i,'off');
}
export function initializeTaca(s,{mode='guided',practice=null}={}){
 const h=s.taca110={mode,id:s.levelId,revision:1,heading:257,tracks:[],weatherSeed:110,stage:practice?'visual':'storm',practice,
  ignition:!!practice,peakOffset:0};
 delete s.arrival;
 assignHistoricalCast(s.radio,{towerVoice:tacaClip('taca110-ack').actor});
 s.radio.pending=[];s.radio.readyAt=0;
 s.weather.gust.seed=110;
 s.weather.wind.speedKt=0;
 const water=practice==='water',gear=!!practice&&!water,flaps=practice?flapLabels(s).indexOf('30'):0;
 Object.assign(s,{yaw:0,time:practice?46:0,x:water?-180:practice==='slope'?26:0,z:practice?540:10250,
  y:water?7:practice?22:595,speed:(water?122:practice?142:227)/KT,verticalSpeed:water?-1.5:practice?-3.6:-8,
  selectedHeading:h.heading,selectedSpeed:140,selectedAltitude:0,gear,gearPosition:Number(gear),flaps,flapPosition:flaps,autoThrust:false,autoThrustActive:false,
  throttle:0,apprArmed:false,locCaptured:false,gsCaptured:false,flightDirector:false,
  checkpointLabel:practice?'VISUAL':'HAIL',phase:'glide',gates:[],autoBrake:'MED',spoilersArmed:true});
 s.mission.practice=!!practice;
 Object.assign(s.systems,{apAvailable:false,autoThrustAvailable:false,reverseUnavailable:true});
 storm(s);
 setMotion(s);
 s.pitch=water?Math.PI/20:trimAlpha(s)+s.airData.gamma;
 refreshAirData(s);
 if(practice){
  Object.assign(s.systems.power,{apu:'ready',progress:1});
  failBoth(s);
  for(const e of s.engines){e.restartable=false;e.spool=0;}
 }
 stepEngines(s,0,0);
}
function crew(s,checkpoint){
 const h=s.taca110,t=s.time;
 if(h.stage==='storm'&&t>=5){
  failBoth(s);h.stage='flameout';
  queueTacaDistress(s);
  checkpoint(s,'DUAL FLAMEOUT');
 }else if(h.stage==='flameout'&&t>=6){
  h.stage='windmill';s.engines.forEach((_,i)=>startEngine(s,i));
  speak(s,'power');
 }else if(h.stage==='windmill'&&t>=16){
  h.stage='apu';startApu(s);checkpoint(s,'APU START');
 }else if(h.stage==='apu'&&s.systems.power.apu==='ready'){
  h.stage='starter';s.engines.forEach((_,i)=>startEngine(s,i));
 }else if(h.stage==='starter'&&s.engines.every(e=>e.start==='hung')){
  h.stage='hung';speak(s,'restart');
 }else if(h.stage==='hung'&&t>=41){
  h.stage='shutdown';failBoth(s);
  for(const e of s.engines)e.restartable=false;
 }else if(h.stage==='shutdown'&&t>=45){
  h.stage='visual';speak(s,'assess');checkpoint(s,'VISUAL');
 }
 if(h.stage==='visual'&&s.y<50&&!s.landed&&!s.water)speak(s,'brace');
}
export function scoreTaca(s,outcome){
 const h=s.taca110,f=s.offField,w=s.water;
 if(h.finished)return;
 h.finished=true;
 const afloat=outcome==='afloat',success=outcome==='stopped',safe=afloat||success&&f.damage<.85;
 const entry=w?waterEntryQuality(w.firstImpact).total:f?.zone==='crest'?1-f.damage:0;
 const direction=w?Math.max(0,1-Math.abs(w.firstImpact.waterBeta)*5):
  f?.zone==='crest'&&outcome!=='excursion'?clamp(1-(h.peakDeviation??h.peakOffset/16),0,1):0;
 const scores=[Math.round(30*entry),Math.round(20*direction),success||afloat?20:0,safe?30:0];
 const penalty=firePenalty(f);
 s.result={penalty,outcome,success:success&&safe,physicalSuccess:safe,levelCleared:success&&safe&&!s.mission.practice,
  title:w?'DITCHING · WHAT IF':outcome.toUpperCase(),scores,score:Math.max(0,scores.reduce((a,b)=>a+b)-penalty),safe};
}
export function advanceTaca(s,input,dt,checkpoint){
 const layout=layoutFor(s.airportId),{height,waterAt}=layout;
 const h=s.taca110;
 if(h.stopAt!=null){
  stepScrape(s,dt,s.time);
  const unsafe=s.offField.heat.unsafe;
  if(unsafe||s.time-h.stopAt>=12)scoreTaca(s,unsafe?'fire':'stopped');
  updateRadio(s);
  return;
 }
 storm(s);
 crew(s,(state,label)=>{
  checkpoint(state,label);
  // A partially consumed render batch belongs to the old attempt.
  state.checkpoint.clock.accumulator=0;
 });
 s.brake=!!input.brake;
 updateStick(s,input,dt);
 stepConfiguration(s,dt);
 stepEngines(s,0,dt);
 if(s.water){
  const previous={...s};
  stepWaterDynamics(s,dt);
  const bank=sweptSurfaceContact(previous,s,{waterAt,surfaceAt:height,ignoreWater:true});
  if(bank)s.water.fatal='BANK';
  if(s.water.fatal||s.water.phase==='evacuation'||s.water.elapsed>90)
   scoreTaca(s,s.water.fatal?'impact':s.water.phase==='evacuation'?'afloat':'unstable');
 }else{
  const field=activeOffField(s,layout,dt);
  stepAttitude(s,dt,undefined,field);
  stepDynamics(s,dt,field?layout:null);
  if(s.offField?.touchdown)h.peakOffset=Math.max(h.peakOffset,Math.abs(s.x));
  if(s.offField?.touchdown&&layout.deviation)
   h.peakDeviation=Math.max(h.peakDeviation??0,Math.abs(layout.deviation(s.x,s.z)));
  if(s.offField?.outcome==='stopped'&&s.offField.heat){
   h.stopAt=s.time;
   s.warning='EVACUATE';
  }else if(s.offField?.outcome)scoreTaca(s,s.offField.outcome);
  if(s.water?.fatal)scoreTaca(s,'impact');
 }
 s.terrain.clearanceFt=Math.max(0,s.y-height(s.x,s.z))*FT;
 s.thrustMode=s.systems.power.source==='GEN'?'IDLE':'ENG OUT';
 s.warning=s.landed?'TACA 110 · BRAKE':s.water?'WHAT IF · DITCHING':h.stage==='visual'?'TACA 110 · GLIDE':
  h.ignition?'LIGHT OFF · NO IDLE':h.stage==='storm'?'WX · RAIN / HAIL':'DUAL ENG OUT';
 updateVisualReferences(s);updateRadio(s);
}
