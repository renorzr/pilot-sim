import {storm as michoudStorm} from '../history/taca110/storm.js';
import {powerSignal,writePower,readPower} from './power-channel.js';
import {sampleWeather,updateRouteWeather} from '../sim/weather.js';
import {updateVisualReferences} from '../sim/systems.js';
import {landingSpeed} from '../aircraft/systems.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {resolveAircraft,aircraftIdentity} from '../aircraft/catalog.js';
import {readRecordedFrame} from '../sim/recorded-frame.js';
import {airportOf} from '../airports/registry.js';
// Session-only flight data. Never serialise this recorder into browser storage.
// 20 Hz samples are taken inside the physics loop, including accelerated flight.
export const RECORDING_HZ=20;
const sparseChannels=['ci605','routeEvents','radio','alerts','engines','qf32','envelope','approach','assessment'];
// Optional channel keeps the legacy packed stride. A camera change or
// paused seek needs the same surfaces, forces and instrument inputs.
const liftContinuous=['slatAngle','airData.cl','airData.cd','airData.lift','airData.drag',
 'guidance.pitch','guidance.roll','locDeviation','glideDeviation'];
const liftFlags=['plusF','guidance.limited'];
const liftFields=[...liftContinuous,...liftFlags,'highLiftLever','thrustMode'];
const liftParts=liftFields.map(k=>k.split('.'));
const safetyPaths=['damage.structure','damage.flaps','damage.gear','flapJam','gearJam'];
const safetyParts=safetyPaths.map(p=>p.split('.'));
const CHUNK=1024,precise=['time','x','y','z'];
const numeric=[
 'pitch','yaw','roll','speed','verticalSpeed','pitchRate','rollRate','yawRate',
 'gearPosition','flapPosition','throttle','thrust','stickPitch','stickRoll','weight','flaps',
 'selectedSpeed','selectedHeading','selectedAltitude','systems.jammedPosition',
 'controls.rudder','controls.rudderApplied','controls.rudderTrim','controls.pitchCommand','controls.rollCommand',
 'velocity.x','velocity.y','velocity.z','airData.tas','airData.ias','airData.groundSpeed','airData.alpha','airData.beta','airData.loadFactor',
 'ground.steering','weather.visibility','weather.overcast','weather.rain','weather.cloudBase','weather.ambientTurbulence',
 'weather.wind.speedKt','weather.wind.directionDeg','weather.wind.vertical',
 ...[0,1].flatMap(i=>['spool','n1','thrustN','command','health','lever','maxThrustN'].map(k=>`engines.${i}.${k}`)),
 'touchdown.time','touchdown.descent','touchdown.offset','touchdown.z','touchdown.speed','cabin.noseAt',
 'recordedInput.pitch','recordedInput.steer','recordedInput.throttle','recordedInput.rudder',
];
const leftHealth=numeric.indexOf("engines.0.health");
const booleans=['airborne','landed','gear','autoPilot','autoThrust','flightDirector','reverse','spoilersDeployed','spoilersArmed','brake','controls.rudderAssist','recordedInput.brake','recordedInput.precision','impact','goAround','noseWheelDown','autoThrustActive','systems.autoThrustAvailable','systems.apAvailable','systems.fdAvailable','systems.ils.localizer','systems.ils.glideSlope','systems.flapsJammed','systems.thrustLocked','systems.emergencyPower'];
const strings=['mode','phase','ground.stage','engines.0.status','engines.1.status','speedMode','autoBrake'];
// Optional event-only channel leaves the established packed trajectory layout
// and already exported review artifacts unchanged.
const historyNumeric=['water.damage','water.flooding','water.waterSpeed','water.supportN','water.dragN','water.evacuationSeconds','water.firstImpact.time','water.firstImpact.pitch','water.firstImpact.roll','water.firstImpact.alpha','water.firstImpact.ias','water.firstImpact.sinkMps','water.firstImpact.waterSpeed','historical.crew.birdAt','water.elapsed','water.firstImpact.waterBeta','water.firstImpact.massTonnes','historical.alternate.touchdown.time','historical.alternate.touchdown.ias','historical.alternate.touchdown.sinkMps','historical.alternate.touchdown.pitch','historical.alternate.touchdown.roll','qf32.triggeredAt','qf32.brakeTemp','qf32.stopRemaining','qf32.leftFuel','qf32.rightFuel','sichuan.brokenAt','sichuan.maskAt','sichuan.cabinAltitude','sichuan.hypoxia','sichuan.oxygenSeconds','sichuan.passengerOxygen','sichuan.terrainFloor','sichuan.routeIndex','sichuan.cabinTemperature','sichuan.coldStress','sichuan.frost','sichuan.blackouts','sichuan.discontinuity','sichuan.incapacitation.at','sichuan.incapacitation.elapsed','sichuan.incapacitation.duration','sichuan.incapacitation.fromTime','sichuan.incapacitation.toTime'];
const historyStrings=['historical.controlSource','historical.strategy','historical.node','historical.manualTarget','historical.alternate.airport','historical.alternate.runway','water.phase','water.firstImpact.part','qf32.stage','qf32.controlSource','sichuan.stage','sichuan.copilotState','sichuan.broken','sichuan.cracked','sichuan.maskFitted','sichuan.maskEffective','systems.reverseUnavailable','systems.autoBrakeUnavailable','sichuan.incapacitation.phase','sichuan.incapacitation.reason','sichuan.incapacitation.awaken'];
const historyBooleans=new Set(['sichuan.broken','sichuan.cracked','sichuan.maskFitted','sichuan.maskEffective','systems.reverseUnavailable','systems.autoBrakeUnavailable','sichuan.incapacitation.awaken']);
const historyPaths=[...historyNumeric,...historyStrings],historyParts=historyPaths.map(p=>p.split('.'));
// AF447 owns an optional channel so legacy packed frame/history strides remain unchanged.
const af447Numeric=['stallWarning.level','stallWarning.ratio','af447.stableSeconds','af447.minimumAltitude','af447.stallSeconds','af447.stallEntries','airDataSensors.age','airData.density','airData.gamma',...[0,1,2].flatMap(i=>['ias','mach'].map(k=>`airDataSensors.sources.${i}.${k}`))];
const af447Discrete=['stallWarning.active','stallWarning.available','af447.stage','af447.stallSeen','af447.recoverySeen','airData.stalled','airDataSensors.phase','airDataSensors.disagree',...[0,1,2].flatMap(i=>['valid','aoaValid','consistent'].map(k=>`airDataSensors.sources.${i}.${k}`))];
const af447Booleans=new Set(af447Discrete.filter(k=>!['af447.stage','airDataSensors.phase'].includes(k)));
const af447Paths=[...af447Numeric,...af447Discrete],af447Parts=af447Paths.map(p=>p.split('.'));
// Independent versioned channel keeps previous packed frame strides readable.
const cx780Numeric=['brakeTemp','remainingM','evacuation','smoke','impactDamage','usableExits','touchCount','speedBrakePosition'].map(k=>`cx780.${k}`).concat(
 [0,1].flatMap(i=>['meterTarget','meterPosition','fuelFlow','contamination','reversePosition'].map(k=>`engines.${i}.${k}`)),
 Array.from({length:8},(_,i)=>['pressure','temperature','plugTemperature','energyJ','loadN','wheelSpeed','forceN'].map(k=>`cx780.wheels.${i}.${k}`)).flat());
const cx780Flags=['parkBrake','speedBrake','flapRelief','cabinReady','rescueReady','cooling','evacStarted'].map(k=>`cx780.${k}`).concat(
 [0,1].flatMap(i=>['master','reverseFault'].map(k=>`engines.${i}.${k}`)),
 Array.from({length:8},(_,i)=>`cx780.wheels.${i}.released`));
const cx780State=['cx780.stage','cx780.bodyContact','cx780.failure'];
const cx780Parts=[...cx780Numeric,...cx780Flags,...cx780State].map(k=>k.split('.'));
const routePaths=['airline.navigation.geo.longitude','airline.navigation.geo.latitude','airline.navigation.kind','airline.phase','airline.continuous','airline.arrivalMode'],routeParts=routePaths.map(p=>p.split('.'));
const paths=[...numeric,...booleans,...strings],parts=paths.map(p=>p.split('.'));
// Keep the existing twin-engine packed columns readable. Additional engines
// use an optional segment-local channel instead of changing old frame strides.
const extraEngineNumeric=['spool','n1','thrustN','command','health','lever','maxThrustN'];
const extraEngineFields=[...extraEngineNumeric,'status'];
const motionFields=['pitch','yaw','roll','gearPosition','airborne'].map(k=>[k,paths.indexOf(k)]);
const get=(s,path)=>{let v=s;for(const key of path)v=v?.[key];return v;};
function put(s,path,value){let o=s;for(let i=0;i<path.length-1;i++){const k=path[i];o=o[k]??=(/^\d+$/.test(path[i+1])?[]:{});}o[path.at(-1)]=value;}
const anglePaths=new Set(['pitch','yaw','roll','weather.wind.directionDeg']);
function mix(a,b,u,angle,degree=false){if(!Number.isFinite(a)||!Number.isFinite(b))return a;if(angle){const period=degree?360:Math.PI*2;return a+(((b-a+period/2)%period+period)%period-period/2)*u;}return a+(b-a)*u;}
function assessment(s){
 const {approachAttempts,landingAttempts,taxiAssessment}=s;
 return {approachAttempts,landingAttempts,taxiAssessment};
}
function baseState(s){return{landingConfig:s.landingConfig,vapp:s.vapp,operationsSeed:s.operationsSeed??0,timeOfDay:s.timeOfDay??'day',...structuredClone(assessment(s)),...(s.flightEnvelope?{flightEnvelope:structuredClone(s.flightEnvelope)}:{}),airportId:s.airportId||'training',...(s.airportLayout?{airportLayout:structuredClone(s.airportLayout)}:{}),levelId:s.levelId,...(s.trainingFlight?{trainingFlight:structuredClone(s.trainingFlight)}:{}),...(s.aircraft?{aircraft:resolveAircraft(s.aircraft)}:{}),...(s.airline?{airline:{timePlan:structuredClone(s.airline.timePlan),flight:structuredClone(s.airline.flight),eventPlan:structuredClone(s.airline.eventPlan),origin:s.airline.origin,destination:s.airline.destination,profile:structuredClone(s.airline.profile),navigation:{}}}:{}),...(s.cx780?{cx780:structuredClone(s.cx780)}:{}),...(s.af447?{af447:structuredClone(s.af447),airDataSensors:structuredClone(s.airDataSensors)}:{}),...(s.sichuan?{sichuan:structuredClone(s.sichuan)}:{}),...(s.qf32?{qf32:structuredClone(s.qf32),aerodynamics:structuredClone(s.aerodynamics)}:{}),...(s.historical?{historical:structuredClone(s.historical),aerodynamics:structuredClone(s.aerodynamics)}:{}),weather:structuredClone(s.weather),engines:structuredClone(s.engines||[{},{}]),controls:{},airData:{},velocity:{},systems:structuredClone(s.systems),radio:{language:s.radio?.language,pilotVoice:s.radio?.pilotVoice,towerVoice:s.radio?.towerVoice,copilotVoice:s.radio?.copilotVoice,towerVoices:structuredClone(s.radio?.towerVoices||{}),active:null,pending:[],history:[],fired:{}},callouts:[],calloutSequence:0,result:null};}
function signals(s){return{
 ci605Events:s.ci605?.timeline.length,
 flaps:s.flaps,plusF:s.plusF,flapJam:s.flightEnvelope?.flapJam,flapsJammed:s.systems?.flapsJammed,
 bus:s.systems?.power?.source,power:powerSignal(s),alternateGear:s.systems?.alternateGear,eventRevision:s.airline?.eventPlan?.revision,approach:s.weather?.approach,startedAt:s.weather?.approach?.startedAt,
 approaches:s.approachAttempts?.length,landings:s.landingAttempts?.length,penalty:s.taxiAssessment?.penalty,
 heatEvents:s.offField?.heat?.events.length||0,stopped:s.offField?.outcome==='stopped',
 discontinuity:s.sichuan?.discontinuity||0,aircraftKey:aircraftIdentity(s.aircraft),engineCount:s.engines?.length??0,time:s.time,x:s.x,y:s.y,z:s.z,airportId:s.airportId,airborne:s.airborne,landed:s.landed,goAround:s.goAround,roll:s.roll,phase:s.phase,water:s.water?.phase,faults:s.mission?.events?.length||0,turn:s.airline?.navigation?.index,gates:s.gates?.length||0,impact:!!s.impact,radio:radioIdentity(s),emergency:s.radio?.emergency?.event,alerts:s.alerts?.revision,envelope:s.flightEnvelope?.revision,engineCauses:engineCauses(s),qf32Triggered:!!s.qf32?.triggered,uralStage:s.ural178?.stage,cx780Stage:s.cx780?.stage,callout:s.calloutSequence||0,issuedAt:s.atc?.issuedAt};}
const radioIdentity=s=>[s.radio?.active?.id,s.radio?.active?.clip,s.radio?.active?.started,JSON.stringify(s.radio?.active?.audioSource||null),s.radio?.language,s.radio?.pilotVoice,s.radio?.copilotVoice,s.radio?.towerVoice,JSON.stringify(s.radio?.towerVoices||{})].join('|');
const engineCauses=s=>(s.engines||[]).map(e=>e.damageCause||'').join('|');
function preceding(events,time){let lo=0,hi=events.length;while(lo<hi){const mid=(lo+hi)>>>1;if(events[mid].time<=time)lo=mid+1;else hi=mid;}return events[lo-1];}
export class FlightRecording{
 constructor(){this.seed=Math.floor(Math.random()*4294967296);this.segments=[];this.spans=[];this.events=[];this.timeline=[];this.attempt=1;this.sealed=false;this.dictionary=[null];this.words=new Map();this.previous=null;}
 startSegment(s,reason='start'){
  if(this.sealed)return null;
  const segment={id:this.segments.length,airportId:s.airportId||'training',attempt:this.attempt,reason,base:baseState(s),audio:Object.fromEntries(sparseChannels.map(k=>[k,[]])),chunks:[],count:0,start:s.time,end:s.time};
  this.departureOpen=!!s.airborne&&!s.landed;
  if(s.systems?.power)segment.powerChannelVersion=1;
  if(s.cx780)segment.cx780ChannelVersion=1;
  if(s.af447)segment.af447ChannelVersion=1;
  if(aircraftDefinition(s).geometry.runwayContact){segment.runwayContactChannelVersion=1;segment.runwayContactGroups=aircraftDefinition(s).geometry.runwayContact.groups.map(g=>g.id);}
  const d=aircraftDefinition(s);
  // Optional ground channel. Keep legacy twin and quad strides unchanged.
  if(d.operations.mainWheelBraking)segment.rolloutParts=[
   ['autoBrakeActive'],['autoBrakeDisarmed'],['splitThrust'],['wheelBrakeN'],['controls','noseSteering'],
   ...d.engines.map(e=>['engines',String(e.id),'reversePosition']),
   ...d.visual.rig.wheels.map(w=>['wheelRotation',w.contact]),
  ];
  segment.extraEngineParts=Array.from({length:Math.max(0,(s.engines?.length||0)-2)},(_,i)=>extraEngineFields.map(k=>['engines',String(i+2),k])).flat();
  this.segments.push(segment);this.spans.push({segment:segment.id,until:Infinity});this.previous=null;this.lastTurn=undefined;this.current=segment;this.write(s);return segment;
 }
 retry(s){
  // A stage retry replaces only the branch after its checkpoint. Earlier
  // completed stages still belong to this mission, regardless of attempt ID.
  // Keep all raw segments for a future full player; trim only the replay path.
  // The first recorded tick may follow the checkpoint by one sample.
  // Compare canonical frames so a migrated Hong Kong retry keeps its prefix.
  const airportId=airportOf(s).id;
  let cut=-1;
  for(let i=this.spans.length-1;i>=0;i--){
   const seg=this.segments[this.spans[i].segment];
   if(seg.start<=s.time+1/RECORDING_HZ+1e-6&&airportOf(seg.base).id===airportId){cut=i;break;}
  }
  if(cut>=0){
   this.spans=this.spans.slice(0,cut+1);this.spans[cut].until=Math.min(this.spans[cut].until,s.time);
   this.spans=this.spans.filter(span=>this.segments[span.segment].start<span.until);
  }else this.spans=[];
  this.sealed=false;this.attempt++;this.lastTurn=undefined;this.startSegment(s,'retry');
  // A retry during a transmission owns its very first frame too.
  if(s.taca110&&s.radio.active)this.observe(s);
 }
 replaySegments(){return this.spans.map(span=>{const seg=this.segments[span.segment];return{...seg,airportId:airportOf(seg.base).id,end:Math.min(seg.end,span.until)};}).filter(seg=>seg.end>seg.start);}

 word(value){if(value===undefined||value===null)return 0;const key=String(value);if(!this.words.has(key)){this.words.set(key,this.dictionary.length);this.dictionary.push(key);}return this.words.get(key);}
 write(s,input){
  const seg=this.current;if(!seg)return;
  const same=seg.count&&Math.abs(seg.end-s.time)<1e-8,row=(same?seg.count-1:seg.count)%CHUNK;
  // Forced event samples replace an identical timestamp instead of duplicating it.
  if(!same&&!row)seg.chunks.push({precise:new Float64Array(CHUNK*precise.length),values:new Float32Array(CHUNK*paths.length)});
  const chunk=seg.chunks.at(-1),source={...s,recordedInput:s.historical?s.recordedInput:input||s.recordedInput};
  if(s.kaiTak){
   // Optional per-frame channel. Keep the seed profile once per pass,
   // and the swept water film for exact seeks with a parked wiper.
   const {path,nav,bands,...controls}=s.kaiTak;
   seg.igs??={path,storms:{}};
   if(seg.igs.storms[controls.round]?.escape!==s.weather.storm.escape||!seg.igs.storms[controls.round])seg.igs.storms[controls.round]={...s.weather.storm};
   if(s.ci605?.story){
    const marks=seg.igs.marks??={};
    const distance=nav?.distance;
    if(!s.goAround&&s.airborne){
     if(distance<=3200&&distance>2600)marks.roof??=s.time;
     if(distance<=2170&&distance>1350)marks.hill??=s.time;
     if(distance<=250&&distance>=0)marks.threshold??=s.time;
    }
    if(s.landed)marks.touchdown??=s.touchdown?.time;
    if(s.goAround)marks.toga??=s.time;
    seg.igs.practice??=structuredClone(s.ci605.practice??false);
    if(s.ci605.excursion)seg.igs.excursion??={...s.ci605.excursion};
    if(s.result)seg.igs.end={time:s.time,result:structuredClone(s.result)};
   }
   chunk.igs??=[];
   chunk.igs[row]={fuel:s.ci605?.story?.fuel,stage:s.ci605?.story?.stage,...controls,nav:{...nav},bands:Uint8Array.from(bands,v=>Math.round(255*v)),
    apprArmed:s.apprArmed,locCaptured:s.locCaptured,gsCaptured:s.gsCaptured,goAroundHeading:s.goAroundHeading};
  }
  if(seg.rolloutParts){
   const stride=seg.rolloutParts.length;
   chunk.rollout??=new Float32Array(CHUNK*stride);
   seg.rolloutParts.forEach((path,i)=>{chunk.rollout[row*stride+i]=get(s,path)??0;});
  }
  if(s.slatAngle!=null){
   const stride=liftFields.length;
   chunk.highLift??=new Float32Array(CHUNK*stride).fill(NaN);
   liftParts.forEach((path,i)=>{
    const value=get(s,path);
    chunk.highLift[row*stride+i]=liftFields[i]==='thrustMode'?this.word(value):value??NaN;
   });
  }
  // Optional apron channel. Keep job endpoints and clocks, never the
  // sampled track or the full checkpoint. AI grants change at 10 Hz.
  const ground=s.ground,t=s.traffic;
  // The analytic trajectories are immutable between grants and vacation.
  // Share rows until membership or clocks change, including airborne samples.
  const movements=t?.airport===s.airportId&&t.runways;
  if(movements?.length){
   chunk.runways??=[];
   const last=chunk.runways[row-1];
   const same=(m,i)=>last?.[i]?.id===m.id&&last[i].start===m.start&&last[i].cleared===m.cleared;
   chunk.runways[row]=last?.length===movements.length&&movements.every(same)?last:
    movements.map((m,i)=>same(m,i)?last[i]:{...m});
  }else if(chunk.runways)delete chunk.runways[row];
  const recordGround=ground&&!s.airborne&&(ground.tractor||ground.tow||ground.arrival);
  // UUBW keeps dispatching the through aircraft and road fleet beyond
  // takeoff clearance and liftoff, independently of the player's tug.
  const recordTraffic=t&&(s.ural178||(recordGround&&!ground.takeoffCleared));
  if(recordGround||recordTraffic){
   chunk.apron??=[];
   const frame=chunk.apron[row]={};
   if(recordGround){
    const {since,stand,standReleased,arrival,tractor,tow,coupling,skipped}=ground;
    Object.assign(frame,{since,stand,standReleased,arrival,tractor,skipped,
     tow:tow&&{...tow},coupling:coupling&&{...coupling}});
   }
   if(recordTraffic){
    const last=chunk.apron[row-1]?.traffic;
    const traffic=last?.ticks===t.ticks?last:{airport:t.airport,ticks:t.ticks,delays:{...t.delays},blocks:{}};
    if(traffic!==last)for(const [id,b] of Object.entries(t.blocks)){
     if(!b.owner&&!b.queued)continue;
     const {owner,action,distance,route,trip,hold,queued,tractor,wait}=b;
     traffic.blocks[id]={owner,action,distance,route,trip,hold,queued,tractor,wait};
    }
    // Road interpolation advances between grants. Share only the tick data.
    frame.traffic=s.ural178?{...traffic,elapsed:t.elapsed}:traffic;
    if(ground?.arrival&&(t.guide||t.parkedGuides)){
     const {points,reservation,...guide}=t.guide??{};
     frame.traffic={...frame.traffic,guide:t.guide&&guide,parkedGuides:t.parkedGuides?.map(car=>({...car}))};
    }
   }
  }
  // Keep this channel optional so older recordings retain their exact stride.
  if(s.taca110){
   seg.tacaVersion=1;
   seg.base.landingConfig??=s.landingConfig;
   chunk.taca??=[];
   const {tracks,...taca110}=s.taca110;
   if(tracks){
    seg.tacaTracks??=[];
    while(seg.tacaTracks.length<tracks.length)seg.tacaTracks.push({...tracks[seg.tacaTracks.length]});
   }
   chunk.taca[row]=structuredClone({taca110,water:s.water,result:s.result,
    gust:s.weather.gust,warning:s.warning});
  }
  if(s.ural178){
   if(s.mission)seg.base.mission??=structuredClone(s.mission);
   const {track,pendingContact,...state}=s.ural178;
   seg.trail??=[];
   while(seg.trail.length<track.length)seg.trail.push({...track[seg.trail.length]});
   chunk.ural??=[];
   // The packed ground stage alone cannot recover the tug clock after a
   // push skip, or the runway clearance after a gate-start recording.
   const g=s.ground;
   const departure=g&&{since:g.since,standReleased:g.standReleased,entryCleared:g.entryCleared,
    lineupComplete:g.lineupComplete,takeoffCleared:g.takeoffCleared,skipped:g.skipped};
   chunk.ural[row]={...state,count:track.length,departure,river:s.water&&structuredClone(s.water)};
   if(s.result)seg.offFieldResult={time:s.time,result:structuredClone(s.result)};
  }
  if(s.offField){
   seg.offFieldVersion=1;
   chunk.offField??=[];
   chunk.offField[row]=structuredClone(s.offField);
   if(s.result)seg.offFieldResult={time:s.time,result:structuredClone(s.result)};
  }
  if(seg.powerChannelVersion)writePower(chunk,row,CHUNK,s,v=>this.word(v));
  if(s.runwayContact){
   const groups=seg.runwayContactGroups,stride=groups.length+5,c=s.runwayContact,values=[...groups.map(id=>c.compression[id]||0),c.supportN||0,c.damage||0,Number(!!c.supported),c.bodySupportN||0,Number(!!c.bodySupported)];
   chunk.runwayContact??=new Float32Array(CHUNK*stride).fill(NaN);chunk.runwayContact.set(values,row*stride);
   seg.runwayContactEvents??=[];seg.runwayContactEventIndex??=new Map();
   for(const event of c.events){const key=event.time+'|'+event.part,index=seg.runwayContactEventIndex.get(key);if(index===undefined){seg.runwayContactEventIndex.set(key,seg.runwayContactEvents.length);seg.runwayContactEvents.push(structuredClone(event));}else seg.runwayContactEvents[index]=structuredClone(event);}
  }
  if(s.cx780){
   const stride=cx780Parts.length;
   chunk.cx780??=new Float32Array(CHUNK*stride);
   cx780Parts.forEach((path,i)=>{
    const value=get(s,path);
    chunk.cx780[row*stride+i]=i<cx780Numeric.length?value??NaN:
     i<cx780Numeric.length+cx780Flags.length?Number(value):this.word(value);
   });
  }
  if(s.af447||s.airline&&s.airDataSensors){chunk.af447??=new Float32Array(CHUNK*af447Paths.length);af447Parts.forEach((path,i)=>{const v=get(source,path);chunk.af447[row*af447Paths.length+i]=i<af447Numeric.length?v??NaN:this.word(v);});}
  // The Hudson channel stores scalar history only. Keep the fixed contact
  // point once per attempt without changing the stride of saved recordings.
  if(s.historical&&s.water?.firstImpact?.point)seg.waterPoint??={...s.water.firstImpact.point};
  if(s.historical||s.qf32||s.sichuan){chunk.history??=new Float32Array(CHUNK*historyPaths.length);historyPaths.forEach((k,i)=>{const v=get(source,historyParts[i]);chunk.history[row*historyPaths.length+i]=i>=historyNumeric.length?this.word(v):v??NaN;});}
  if(s.sichuan){chunk.sichuanCrackAt??=new Float32Array(CHUNK);chunk.sichuanCrackAt[row]=s.sichuan.crackAt;}
  if(s.flightEnvelope){chunk.safety??=new Float32Array(CHUNK*safetyPaths.length);safetyParts.forEach((path,i)=>{chunk.safety[row*safetyPaths.length+i]=get(s.flightEnvelope,path)??NaN;});}
  if(s.airline){chunk.route??=new Float64Array(CHUNK*routePaths.length);routeParts.forEach((path,i)=>{const v=get(source,path);chunk.route[row*routePaths.length+i]=i<2?v??NaN:i===4?Number(!!v):this.word(v);});}
  if(seg.extraEngineParts?.length){
   const stride=seg.extraEngineParts.length;chunk.extraEngines??=new Float32Array(CHUNK*stride);
   seg.extraEngineParts.forEach((path,i)=>{const v=get(source,path);chunk.extraEngines[row*stride+i]=path[2]==='status'?this.word(v):v??NaN;});
  }
  precise.forEach((k,i)=>{chunk.precise[row*precise.length+i]=s[k];});
  paths.forEach((k,i)=>{const value=get(source,parts[i]);chunk.values[row*paths.length+i]=i>=numeric.length+booleans.length?this.word(value):i>=numeric.length?Number(!!value):value===undefined||value===null?NaN:value;});
  if(!same)seg.count++;seg.end=s.time;
 }
 event(type,s,eventId){this.events.push({type,...(eventId?{eventId}:{}),segment:this.current.id,attempt:this.attempt,time:s.time});}
 observe(s,input){
  if(this.sealed)return;
  let p=this.previous;
  const jumped=p&&((s.sichuan?.discontinuity||0)!==p.discontinuity||aircraftIdentity(s.aircraft)!==p.aircraftKey||(s.engines?.length??0)!==p.engineCount||s.airportId!==p.airportId||s.time<p.time-1e-6||s.time-p.time>1||Math.hypot(s.x-p.x,s.y-p.y,s.z-p.z)>Math.max(200,(s.time-p.time)*500));
  if(!this.current||jumped){this.startSegment(s,jumped?'skip':'start');p=null;}
  // Sparse context accompanies the numeric trajectory for a future full player.
  // Clip planning deliberately ignores radio/callout metadata.
  const metadata=(type,data)=>{const e={type,segment:this.current.id,attempt:this.attempt,time:s.time,data:structuredClone(data)};this.timeline.push(e);this.current.audio?.[type]?.push(e);};
  const rolloutChanged=s.ci605&&s.ci605.timeline.length!==(p?.ci605Events??0);
  if(rolloutChanged){
   for(const point of s.ci605.timeline.slice(p?.ci605Events??0)){
    metadata('ci605',point);
    // A pilot can cancel the line on the first tick after the media event.
    // Preserve the actual onset even if the next snapshot is already silent.
    if(point.action==='audio-start'){
     const line=this.current.audio.radio.at(-1)?.data.line;
     if(line?.ci605Roll===point.roll&&line.clip===point.clip&&point.time>=line.started)
      line.audioSource??={onset:point.time,language:point.language};
    }
   }
  }
  const plan=s.airline?.eventPlan;
  const routeChanged=plan&&(p?.eventRevision??this.current.base.airline?.eventPlan?.revision)!==plan.revision;
  if(plan&&(routeChanged||!p||s.result||p.alternateGear!==s.systems.alternateGear)){
   const {heldCommands,autoBrakeUnavailable,gearFailure,gearFailedAttempt,alternateGear,hydraulicFailure,brakeEffectiveness,spoilerEffectiveness,thrustLimit}=s.systems;
   metadata('routeEvents',{plan,gust:s.weather.routeGust,cells:s.weather.routeCells,base:s.weather.routeBase,
    friction:s.weather.runwayFriction,vapp:s.vapp,arrivalReached:s.airline.arrivalReached,cruiseSkipped:s.airline.cruiseSkipped,
    destination:s.airline.destination,diversion:s.airline.diversion,result:s.result,
    systems:{heldCommands,autoBrakeUnavailable,gearFailure,gearFailedAttempt,alternateGear,hydraulicFailure,brakeEffectiveness,spoilerEffectiveness,thrustLimit}});
  }
  if(p&&(p.approach!==s.weather?.approach||p.startedAt!==s.weather?.approach?.startedAt))
   metadata('approach',s.weather?.approach??null);
  if(p&&(p.approaches!==s.approachAttempts?.length||p.landings!==s.landingAttempts?.length||p.penalty!==s.taxiAssessment?.penalty))
   metadata('assessment',assessment(s));
  if(radioIdentity(s)!==p?.radio||s.radio?.emergency?.event!==p?.emergency){
   // Backfill the cold-load interval when the live clock reports its onset
   // or when a failed download removes the line in the same simulation tick.
   const previous=this.current.audio.radio.at(-1)?.data.line;
   if(previous?.flight){
    const live=[s.radio?.active,s.radio?.history?.at(-1)].find(line=>line?.id===previous.id&&
     line.started===previous.started&&line.audioSource?.version===previous.audioSource?.version);
    if(live)previous.audioSource={...live.audioSource};
   }
   metadata('radio',{emergency:s.radio?.emergency,line:s.radio?.active??null,language:s.radio?.language,pilotVoice:s.radio?.pilotVoice,towerVoice:s.radio?.towerVoice,copilotVoice:s.radio?.copilotVoice,towerVoices:s.radio?.towerVoices||{}});
  }
  if(s.alerts?.revision!==p?.alerts)metadata('alerts',s.alerts??null);
  if(s.flightEnvelope&&s.flightEnvelope.revision!==p?.envelope)metadata('envelope',{revision:s.flightEnvelope.revision,conditions:s.flightEnvelope.conditions,damageIncreasing:!!s.flightEnvelope.damageIncreasing});
  if(!p||engineCauses(s)!==p.engineCauses)metadata('engines',(s.engines||[]).map(e=>({damageCause:e.damageCause})));
  if((s.calloutSequence||0)>(p?.callout||0))metadata('callouts',s.callouts.filter(c=>c.id>(p?.callout||0)));
  if((s.mission?.events?.length||0)>(p?.faults||0))metadata('mission',s.mission.events.slice(p?.faults||0));
  if(s.qf32&&p?.qf32Triggered!==!!s.qf32.triggered)metadata('qf32',{launch:s.qf32.launch,triggered:s.qf32.triggered,aerodynamics:structuredClone(s.aerodynamics)});
  if(s.atc?.issuedAt!==p?.issuedAt)metadata('clearance',s.atc?.clearance??null);
  if(s.result)metadata('result',s.result);
  const events=[];
  if(p){
   const heat=s.offField?.heat;
   if(heat){
    for(const event of heat.events.slice(p.heatEvents))events.push(event.type);
    if(!p.stopped&&s.offField.outcome==='stopped')events.push('fireWatch');
    if(s.result&&s.offField.outcome==='stopped')events.push(s.result.physicalSuccess?'evacuated':'evacuationFailed');
   }
   if(p.bus==='GEN'&&s.systems?.power?.source==='BAT'&&!routeChanged)events.push('fault');
   if(s.water?.phase&&!p.water)events.push('water-contact');
   if(s.water?.phase==='evacuation'&&p.water!=='evacuation')events.push('afloat');
   if(s.airborne&&!s.landed&&(!p.airborne||p.landed)&&!this.departureOpen){events.push('takeoff');this.departureOpen=true;}
   if(!p.landed&&s.landed){events.push('touchdown');this.departureOpen=false;}
   if(!p.goAround&&s.goAround)events.push('goaround');
   if((s.mission?.events?.length||0)>p.faults)events.push('fault');
   // Acknowledgement or a diversion may revise the plan again while paused.
   if(routeChanged&&p.time<s.time)for(const e of plan.events)if(e.firedAt===s.time)this.event('fault',s,e.id);
   if(Math.abs(s.roll)>.14&&Math.abs(p.roll)<=.14&&s.airborne&&s.time-(this.lastTurn??-100)>20){events.push('turn');this.lastTurn=s.time;}
   // The Ural takeoff stage starts at clearance. Only liftoff above emits the replay event.
   if(s.ural178&&!s.water&&!s.result&&s.ural178.stage!==p.uralStage&&s.ural178.stage!=='takeoff')
    events.push(s.ural178.stage==='stopped'?'parked':s.ural178.stage);
   if(s.cx780?.stage!==p.cx780Stage){
    if(s.cx780?.stage==='stopped')events.push('parked');
    if(s.cx780?.stage==='evacuation')events.push('evacuation');
   }
   if(p.y>155&&s.y<=155&&s.airborne&&!s.goAround)events.push('final');
   if(s.ground?.stage==='parked'&&p.ground!=='parked')events.push('parked');
  }
  if(s.result)events.push(s.result.success?'complete':'failure');
  if(p?.flaps!==s.flaps||p?.plusF!==s.plusF||p?.flapJam!==s.flightEnvelope?.flapJam||p?.flapsJammed!==s.systems?.flapsJammed||p?.power!==powerSignal(s)||routeChanged||rolloutChanged||events.length||s.time-this.current.end>=1/RECORDING_HZ-1e-8)this.write(s,input);
  for(const type of events)this.event(type,s);
  this.previous=signals(s);
  if(s.result)this.sealed=true;
 }
 sample(segmentId,time){
  const seg=this.segments[segmentId];if(!seg?.count)return null;
  const at=(i,k)=>seg.chunks[Math.floor(i/CHUNK)].precise[i%CHUNK*precise.length+k];
  const value=(i,k)=>seg.chunks[Math.floor(i/CHUNK)].values[i%CHUNK*paths.length+k];
  let lo=0,hi=seg.count-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(at(mid,0)<=time)lo=mid;else hi=mid-1;}
  const a=lo,b=Math.min(a+1,seg.count-1),u=Math.max(0,Math.min(1,(time-at(a,0))/(at(b,0)-at(a,0)||1))),s=structuredClone(seg.base);
  s.timeOfDay??='day';
  // A segment can start with an override. Missing numeric samples mean
  // 'linked' after takeover, not the initial lever stored in the base state.
  if(seg.rolloutParts)for(const e of s.engines)e.lever=null;
  precise.forEach((k,i)=>{s[k]=mix(at(a,i),at(b,i),u,false);});
  // Do not blend a step loss of thrust into the preceding healthy samples.
  const change=seg.base.airline&&preceding(seg.audio?.routeEvents||[],at(b,0));
  const step=seg.trail&&value(a,leftHealth)!==value(b,leftHealth)||change&&change.time>at(a,0)&&change.data.plan.events.some(e=>e.firedAt===change.time);
  const changed=seg.powerChannelVersion===1&&readPower(seg,CHUNK,s,a,b,u,this.dictionary);
  paths.forEach((k,i)=>{
   let v=value(a,i);
   const hold=k==='flaps'||changed&&(k==='thrust'?changed.some(Boolean):k.startsWith('engines.')&&changed[parts[i][1]]);
   if(i>=numeric.length+booleans.length)v=this.dictionary[v]??null;
   else if(i>=numeric.length)v=!!v;
   else v=mix(v,value(b,i),hold||step&&(k.startsWith('engines.')||seg.trail&&k==='thrust')?0:u,anglePaths.has(k),k==='weather.wind.directionDeg');
   if(v!==null&&(typeof v!=='number'||Number.isFinite(v)))put(s,parts[i],v);
  });
  const highLift=(index,i)=>seg.chunks[Math.floor(index/CHUNK)].highLift?.[index%CHUNK*liftFields.length+i];
  if(Number.isFinite(highLift(a,0))){
   liftParts.forEach((path,i)=>{
    const v=highLift(a,i),next=highLift(b,i);
    if(!Number.isFinite(v))return;
    if(i<liftContinuous.length)put(s,path,mix(v,next,u,false));
    else if(liftFlags.includes(liftFields[i]))put(s,path,!!v);
    else put(s,path,liftFields[i]==='thrustMode'?this.dictionary[v]:v);
   });
  }else{
   delete s.slatAngle;delete s.plusF;delete s.highLiftLever;
  }
  const apron=i=>seg.chunks[Math.floor(i/CHUNK)].apron?.[i%CHUNK];
  if(apron(a)){
   const {traffic,...ground}=apron(a),next=apron(b);
   if(s.ground)Object.assign(s.ground,structuredClone(ground));
   if(traffic)s.traffic=structuredClone(traffic);
   if(next&&next.since===ground.since){
    if(ground.tow?.start&&next.tow?.start)for(const k of ['left','elapsed']){
     if(ground.tow[k]!=null)s.ground.tow[k]=mix(ground.tow[k],next.tow[k],u);
    }
    if(ground.coupling&&next.coupling)for(const key of ['lift','angle','spin'])
     s.ground.coupling[key]=mix(ground.coupling[key],next.coupling[key],u);
   }
  }
  const movements=seg.chunks[Math.floor(a/CHUNK)].runways?.[a%CHUNK];
  if(movements)s.recordedRunways=structuredClone(movements);
  if(seg.base.historical||seg.base.qf32||seg.base.sichuan){for(let i=0;i<historyPaths.length;i++){const channel=index=>seg.chunks[Math.floor(index/CHUNK)].history?.[index%CHUNK*historyPaths.length+i];let v=channel(a);v=i>=historyNumeric.length?this.dictionary[v]??null:mix(v,channel(b),u,false);if(v!==null&&historyBooleans.has(historyPaths[i]))v=v==='true';if(v!==null&&v!==undefined&&(typeof v!=='number'||Number.isFinite(v)))put(s,historyParts[i],v);}}
  if(seg.cx780ChannelVersion===1&&seg.chunks[Math.floor(a/CHUNK)].cx780){
   const stride=cx780Parts.length;
   cx780Parts.forEach((path,i)=>{
    const read=index=>seg.chunks[Math.floor(index/CHUNK)].cx780?.[index%CHUNK*stride+i];
    const value=i<cx780Numeric.length?mix(read(a),read(b),u,false):
     i<cx780Numeric.length+cx780Flags.length?!!read(a):this.dictionary[read(a)];
    put(s,path,typeof value==='number'&&!Number.isFinite(value)?null:value);
   });
  }
  if(seg.base.af447||seg.base.airline&&seg.chunks[Math.floor(a/CHUNK)].af447?.[a%CHUNK*af447Paths.length+af447Paths.indexOf('airDataSensors.phase')]){s.airDataSensors={...s.airDataSensors,sources:[]};af447Parts.forEach((path,i)=>{
   if(!seg.base.af447&&path[0]!=='airDataSensors')return;
   const read=index=>seg.chunks[Math.floor(index/CHUNK)].af447?.[index%CHUNK*af447Paths.length+i];
   let v=i<af447Numeric.length?mix(read(a),read(b),u,false):this.dictionary[read(a)]??null;
   if(af447Booleans.has(af447Paths[i])&&v!==null)v=v==='true';
   if(v!==null&&v!==undefined&&(typeof v!=='number'||Number.isFinite(v)))put(s,path,v);
  });}
  if(seg.base.airline){routeParts.forEach((path,i)=>{const read=index=>seg.chunks[Math.floor(index/CHUNK)].route?.[index%CHUNK*routePaths.length+i];let v=i<2?mix(read(a),read(b),u,false):i===4?!!read(a):this.dictionary[read(a)]??null;if(v!==null&&v!==undefined&&(typeof v!=='number'||Number.isFinite(v)))put(s,path,v);});}
  if(seg.extraEngineParts?.length){
   const stride=seg.extraEngineParts.length;
   seg.extraEngineParts.forEach((path,i)=>{const read=index=>seg.chunks[Math.floor(index/CHUNK)].extraEngines?.[index%CHUNK*stride+i],v=path[2]==='status'?this.dictionary[read(a)]??null:mix(read(a),read(b),step?0:u,false);if(v!==null&&v!==undefined&&(typeof v!=='number'||Number.isFinite(v)))put(s,path,v);});
  }
  if(seg.rolloutParts){
   const stride=seg.rolloutParts.length;
   seg.rolloutParts.forEach((path,i)=>{
    const read=k=>seg.chunks[Math.floor(k/CHUNK)].rollout[k%CHUNK*stride+i];
    put(s,path,['autoBrakeActive','autoBrakeDisarmed','splitThrust'].includes(path[0])?!!read(a):mix(read(a),read(b),u,false));
   });
   s.totalThrustN=s.engines.reduce((sum,e)=>sum+e.thrustN,0);
  }
  if(seg.runwayContactChannelVersion===1){
   const groups=seg.runwayContactGroups,stride=groups.length+5,read=(i,k)=>seg.chunks[Math.floor(i/CHUNK)].runwayContact?.[i%CHUNK*stride+k];
   if(Number.isFinite(read(a,0))){
    const n=groups.length;s.runwayContact={version:1,compression:{},supportN:mix(read(a,n),read(b,n),u,false),damage:mix(read(a,n+1),read(b,n+1),u,false),supported:!!read(a,n+2),bodySupportN:mix(read(a,n+3),read(b,n+3),u,false),bodySupported:!!read(a,n+4),events:(seg.runwayContactEvents||[]).filter(e=>e.time<=s.time).map(e=>{const event=structuredClone(e);if(event.lastAt>event.time)event.slideDistance*=Math.max(0,Math.min(1,(s.time-event.time)/(event.lastAt-event.time)));return event;})};
    groups.forEach((id,i)=>{s.runwayContact.compression[id]=mix(read(a,i),read(b,i),u,false);});
   }
  }
  if(seg.tacaVersion===1){
   const {gust,...state}=structuredClone(seg.chunks[Math.floor(a/CHUNK)].taca[a%CHUNK]);
   Object.assign(s,state);
   s.weather.gust=gust;
   s.landingConfig??=aircraftDefinition(s).flaps.defaultLandingConfiguration;
   s.vapp=landingSpeed(s,s.landingConfig);
   if(seg.tacaTracks){
    s.taca110.tracks=seg.tacaTracks.filter(p=>p.time<=s.time).map(p=>({...p}));
    michoudStorm(s);
   }
   s.airData.wind=sampleWeather(s.weather,s,s.time).wind;
  }
  if(seg.trail){
   const {count,river,departure,...state}=seg.chunks[Math.floor(a/CHUNK)].ural[a%CHUNK];
   if(departure)Object.assign(s.ground,departure);
   if(river)s.water=structuredClone(river);
   // Probe transitions can lie between recorder ticks. Untimed legacy
   // samples retain their original frame count.
   let end=count;
   while(end<seg.trail.length&&seg.trail[end].time<=s.time)end++;
   while(end>0&&seg.trail[end-1].time>s.time)end--;
   s.ural178={...state,track:structuredClone(seg.trail.slice(0,end))};
   s.totalThrustN=s.engines.reduce((sum,e)=>sum+e.thrustN,0);
   if(state.encounter&&state.strikeAt!=null&&s.mission){
    s.mission.triggered=true;
    s.mission.triggerTime=state.strikeAt;
    if(!s.mission.events.some(e=>e.type==='birds'))
     s.mission.events.push({type:'birds',time:state.strikeAt,...state.encounter});
   }
   if(seg.offFieldResult?.time<=time)s.result=structuredClone(seg.offFieldResult.result);
  }
  if(seg.offFieldVersion===1){
   const state=seg.chunks[Math.floor(a/CHUNK)].offField?.[a%CHUNK];
   if(state){
    s.offField=structuredClone(state);
    if(state.impact)s.impact={...state.impact};
   }
   if(seg.offFieldResult?.time<=time)s.result=structuredClone(seg.offFieldResult.result);
  }
  if(!s.touchdown?.time&&s.touchdown?.time!==0)delete s.touchdown;
  if(!s.water?.phase)delete s.water;
  else if(seg.waterPoint&&s.water.firstImpact)s.water.firstImpact.point={...seg.waterPoint};
  for(const type of sparseChannels){
   // Older exported sessions have only the sparse timeline. Cache its index once.
   seg.audio??=Object.fromEntries(sparseChannels.map(k=>[k,this.timeline.filter(e=>e.segment===seg.id&&e.type===k)]));
   const e=preceding(seg.audio[type]||[],s.time);if(!e)continue;
   if(type==='ci605'){
    s.ci605={timeline:seg.audio.ci605.filter(point=>point.time<=s.time).map(point=>({...point.data}))};
   }
   else if(type==='routeEvents'){
    s.airline.eventPlan=structuredClone(e.data.plan);
    if(e.data.systems){
     Object.assign(s.systems,structuredClone(e.data.systems));
     s.vapp=e.data.vapp;
     s.airline.arrivalReached=e.data.arrivalReached;s.airline.cruiseSkipped=e.data.cruiseSkipped;
     s.airline.destination=e.data.destination;s.airline.diversion=structuredClone(e.data.diversion);
     s.result=structuredClone(e.data.result);
     s.weather.runwayFriction=e.data.friction;
     s.weather.routeCells=structuredClone(e.data.cells);s.weather.routeBase=structuredClone(e.data.base);
     updateRouteWeather(s.weather,s.time);
    }
    if(e.data.heldCommands)s.systems.heldCommands=[...e.data.heldCommands];
    if(e.data.gust)s.weather.routeGust={...e.data.gust};
    else delete s.weather.routeGust;
   }
   else if(type==='approach'){
    if(e.data)(s.weather??={}).approach=structuredClone(e.data);
    else if(s.weather)delete s.weather.approach;
   }
   else if(type==='assessment')Object.assign(s,structuredClone(e.data));
   else if(type==='radio'){
    const {line,...cast}=structuredClone(e.data),audio=line?.audioSource;
    const silent=line?.ci605Roll||line?.storyRound?!audio||s.time<audio.onset:line?.flight&&(audio?.failed||audio?.onset!=null&&(s.time<audio.onset||s.time>=audio.onset+line.duration));
    s.radio={...s.radio,...cast,active:silent?null:line};
   }
   else if(type==='alerts')s.alerts=structuredClone(e.data);
   else if(type==='envelope')Object.assign(s.flightEnvelope??={},structuredClone(e.data),{damageIncreasing:!!e.data.damageIncreasing});
   else if(type==='qf32'){if(s.qf32)Object.assign(s.qf32,{triggered:e.data.triggered,launch:e.data.launch});s.aerodynamics=structuredClone(e.data.aerodynamics);}
   else e.data.forEach((v,i)=>Object.assign(s.engines[i],v));
  }
  if(s.flightEnvelope&&seg.chunks[Math.floor(a/CHUNK)].safety){safetyParts.forEach((path,i)=>{const read=index=>seg.chunks[Math.floor(index/CHUNK)].safety?.[index%CHUNK*safetyPaths.length+i],v=i<3?mix(read(a),read(b),u,false):read(a);put(s.flightEnvelope,path,Number.isFinite(v)?v:i<3?0:null);});}
  if(s.sichuan){const crackAt=seg.chunks[Math.floor(a/CHUNK)].sichuanCrackAt?.[a%CHUNK];if(Number.isFinite(crackAt))s.sichuan.crackAt=crackAt;}
  if(s.sichuan){const phaseIndex=historyPaths.indexOf('sichuan.incapacitation.phase'),phaseWord=seg.chunks[Math.floor(a/CHUNK)].history?.[a%CHUNK*historyPaths.length+phaseIndex];if(!this.dictionary[phaseWord])s.sichuan.incapacitation=null;}
  if(seg.igs){
   const {fuel,stage,apprArmed,locCaptured,gsCaptured,goAroundHeading,bands,...controls}=seg.chunks[Math.floor(a/CHUNK)].igs[a%CHUNK];
   Object.assign(s,{apprArmed,locCaptured,gsCaptured,goAroundHeading});
   s.kaiTak={...structuredClone(controls),path:{...seg.igs.path},bands:Array.from(bands,v=>v/255)};
   const igs=seg.igs;
   if(igs.marks){
    s.mission={practice:!!igs.practice};
    s.ci605={timeline:[],...s.ci605,practice:structuredClone(igs.practice),story:{fuel,stage}};
    if(igs.excursion?.time<=s.time)s.ci605.excursion={...igs.excursion};
    if(igs.end?.time<=s.time){
     s.result=structuredClone(igs.end.result);
     s.impact=s.result.report?.impact;
     s.ci605.entry=s.result.report?.entry;
    }
   }
   s.weather.storm={...igs.storms[controls.round]};
   Object.assign(s.airData,sampleWeather(s.weather,s,s.time));
   updateVisualReferences(s);
  }
  if(s.airline?.eventPlan?.version===2){
   s.airData.wind=sampleWeather(s.weather,s,s.time).wind;
   updateVisualReferences(s);
  }
  if(s.slatAngle!=null){
   s.airData.wind??=sampleWeather(s.weather,s,s.time).wind;
   s.airData.groundTrack=Math.atan2(s.velocity.x,-s.velocity.z);
  }
  s.replayAudio={segment:seg.id,attempt:seg.attempt};
  return readRecordedFrame(s);
 }
 // Low-cost trajectory traversal for whole-flight discovery. It never clones
 // full visual/control state and never joins separate skip/retry domains.
 *positionSamples(segmentId,interval=1,{start=-Infinity,end=Infinity,motion=false}={}){
  const seg=this.segments[segmentId];if(!seg)return;let next=-Infinity,last=null;
  for(let i=0;i<seg.count;i++){const chunk=seg.chunks[Math.floor(i/CHUNK)],c=chunk.precise,k=i%CHUNK*precise.length,time=c[k];if(time<start)continue;if(time>end)break;last={time,x:c[k+1],y:c[k+2],z:c[k+3]};if(motion)for(const[name,index]of motionFields){const v=chunk.values[i%CHUNK*paths.length+index];last[name]=name==='airborne'?!!v:Number.isFinite(v)?v:0;}if(time+1e-6>=next){yield last;next=time+interval;last=null;}}
  if(last)yield last;
 }
 stats(){return{hz:RECORDING_HZ,frames:this.segments.reduce((n,s)=>n+s.count,0),bytes:this.segments.reduce((n,s)=>n+s.chunks.reduce((m,c)=>m+c.precise.byteLength+c.values.byteLength+(c.highLift?.byteLength||0)+(c.cx780?.byteLength||0)+(c.af447?.byteLength||0)+(c.history?.byteLength||0)+(c.rollout?.byteLength||0)+(c.extraEngines?.byteLength||0)+(c.route?.byteLength||0)+(c.safety?.byteLength||0)+(c.sichuanCrackAt?.byteLength||0)+(c.runwayContact?.byteLength||0)+(c.offField?JSON.stringify(c.offField).length*2:0),0)+(s.runwayContactEvents?JSON.stringify(s.runwayContactEvents).length*2:0),0),duration:this.segments.reduce((n,s)=>n+s.end-s.start,0),attempts:this.attempt,sealed:this.sealed,replaySpans:this.spans.map(s=>({segment:s.segment,until:Number.isFinite(s.until)?s.until:null})),timelineEvents:this.timeline.length,segments:this.segments.map(({id,airportId,attempt,reason,count,start,end})=>({id,airportId,attempt,reason,count,start,end})),events:this.events.map(e=>({...e}))};}
}
