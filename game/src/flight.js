import {is747,linkedLever,takeManualThrust} from './aircraft/b747-controls.js';
import {airExercise,aimAtGate} from './missions/basic-air.js';
import {stepRiver,evacuation,URAL,initUral,updateUralDamage,afterUral,height,settleUral,failDeparture,checkDeparturePavement} from './history/ural178/runtime.js';
import {tractors} from './traffic/tractors.js';
import {guideContact,tugContact} from './traffic/guide-contact.js';
import {clearIneligibleGuides,guideEligible} from './traffic/follow-me.js';
import {advanceTraffic} from './traffic/dispatch.js';
import {emergencyLanding} from './missions/airline-emergency.js';
import {readRecordedFrame} from './sim/recorded-frame.js';
import {prepareCruiseCut} from './missions/arrival-state.js';
import {approachDeviations,approachDeviationWarning,monitorApproach,ordinaryFinal,resetApproachMonitor} from './missions/approach-monitor.js';
import {initializeApproachWeather,startApproachWeather} from './missions/approach-weather.js';
import {initializeTaca,advanceTaca,scoreTaca} from './history/taca110/runtime.js';
import {CX780_ID,CX780_APPEARANCE,initializeCx780,advanceCx780,cx780Idle,cx780FlapLimit,updateCx780Relief} from './history/cx780/runtime.js';
import {layoutIdentity} from './airports/layout-identity.js';
import {geometryGroundContact,wheelSupportHeight,bodyGroundContact} from './aircraft/ground-contact.js';
import {initializeRunwayContact} from './sim/runway-contact.js';
import {assessAf447} from './history/af447/assessment.js';
import {initializeAf447,advanceAf447,af447Instruction} from './history/af447/runtime.js';
import {createFlightEnvelope,updateFlightEnvelope,flightLimits} from './sim/flight-envelope.js';
import {presetFlapPosition,departureLimit,flapsJammed} from './aircraft/flaps.js';
import {stepConfiguration,remainingFlapStroke,initializeHighLift,updateHighLift,configurationPosition,aerodynamicPosition} from './sim/configuration.js';
import {initializeSichuan,advanceSichuan,sichuanInstruction,sichuanGoAround}from'./history/sichuan/runtime.js';
import {initializeQf32,advanceQf32,qf32Instruction,qf32GoAround} from './history/qf32/runtime.js';
import {qf32Performance} from './history/qf32/performance.js';
import {updateFlightAlerts,acknowledgeAlerts,silenceConfiguration} from './sim/alerts.js';
import {resolveAircraft} from './aircraft/catalog.js';
import {aircraftSelectionAvailable,missionSupportsAircraft,airlineAircraftPreset,airlineAppearance,dispatchAvailability} from './missions/aircraft-selection.js';
import {aircraftDefinition,DEFAULT_DEFINITION,flapLabels,flapLimits,nominalThrust} from './aircraft/registry.js';
import {aircraftThrustDetent,detentLever,landingSpeed,managedApproachSpeed} from './aircraft/systems.js';
import {advanceAirlineEvents,assessAirlineEvents,eventInstruction} from './missions/airline-events.js';
import {airlineRetryOptions,initializeAirline,beforeAirlinePhysics,updateAirline,airlineInstruction,canSkipCruise,arrivalPreview} from './missions/airline.js';
import {applyTaxiScore} from './missions/taxi-speed.js';
import {initializeHistorical,advanceHistorical,historicalInstruction,historyReferenceSpeed,historicalApproach,isHistorical} from './history/us1549.js';
import {skipPushback,positionForTakeoff,departureOf,initializeDeparture,groundActive,groundFlapsLocked,groundFrozen,beforeGroundPhysics,afterGroundPhysics,groundInstruction} from './missions/ground.js';
import {arrivalNavigation,airlineNavigationActive,changeArrivalClearance} from './missions/airline-navigation.js';
import {towSteering} from './traffic/arrival-tow.js';
import {initializeTaxiIn,beforeTaxiInPhysics,afterTaxiInPhysics,taxiInActive} from './missions/taxi-in.js';
import {updateRouteProtection} from './missions/route-protection.js';
import {geoDistance} from './missions/route-geography.js';
import {continuousCoordinates,observeContinuousMotion} from './missions/continuous-route.js';
import {observeEmergency} from './comms/emergency.js';
import {runwayOf,airportOf,airportBaseId,airportRunwayId} from './airports/registry.js';
import {createStallWarning,updateStallWarning} from './sim/stall-warning.js';
import {requiresLanding,startRecovery,updateRecovery} from './missions/recovery.js';
// Fixed fictional training scenario. Performance values and tolerances are
// game presets, not aircraft operating data or a complete A320 flight model.
import {wrap,clamp,RUNWAY,KT,FT,NM,RAD,moveToward} from './sim/constants.js';
import {createWeather,setWeather} from './sim/weather.js';
import {refreshAirData,setMotion,trimAlpha,liftIntegrity} from './sim/aerodynamics.js';
import {createEngines,stepEngines} from './sim/engines.js';
import {createControls,centerControls,updateStick,stepAttitude} from './sim/controls.js';
import {activeOffField} from './history/off-field-surface.js';
import {stepDynamics} from './sim/dynamics.js';
import {beginStandTaxi,taxiCommands,assessTaxi} from './history/ci605/taxi.js';
import {startEscape,startInbound,startRollout,updateStory,endStory,consumeReturn,returnDuration} from './history/ci605/story.js';
import {beamPoint} from './history/kai-tak/path.js';
import {initializeKaiTak,updateKaiTakWeather,updateKaiTakPath,kaiTakInstruction,startKaiTakReturn,updateKaiTakReturn} from './history/kai-tak/approach.js';
import {approachFrame,approachAltitude,observeIls,resetIls} from './sim/ils.js';
import {archiveApproach} from './missions/arrival.js';
import {computeGuidance} from './sim/guidance.js';
import {createSystems,transferManualThrust,toggleAutoThrust,updateVisualReferences} from './sim/systems.js';
import {updateExpandedRoute,glideInfo} from './missions/expanded.js';
import {routeSpeed} from './missions/route.js';
import {setupPractice} from './history/ci605/practice.js';
import {observeApproach,observeBoundary,settleCi605} from './history/ci605/assessment.js';
import {measureRoll,startCi605Roll,tryCi605Advance,updateCi605Roll,finishCi605Roll} from './history/ci605/rollout.js';
import {createRadio,queueRadio,updateRadio,clearRadioEvents} from './comms/radio.js';
import {getLevel} from './missions/catalog.js';
import {sweptContact,terrainRadioAltitude} from './terrain/heightfield.js';
import {sweptCityContact}from './terrain/city-obstacles.js';
import {createTerrainAwareness,updateTerrainAwareness} from './terrain/awareness.js';
import {createATC,updateATC,clearanceFor} from './comms/atc.js';
import {initializeLevel,beforeLevelPhysics,afterLevelPhysics,levelGoAround,levelInstruction,holdConfiguration,acknowledgeLevel} from './missions/runtime.js';
export {clamp,RUNWAY,KT,FT,NM,RAD};
export {acknowledgeLevel,toggleAutoThrust};
export {setMotion} from './sim/aerodynamics.js';
export {setWeather} from './sim/weather.js';
export {setEngineStatus} from './sim/engines.js';
export const FLAPS=DEFAULT_DEFINITION.flaps.labels;
export const FLAP_LIMITS=DEFAULT_DEFINITION.flaps.limitsKt;
export const PHASES={'crew-decision':'副驾驶决策','manual-glide':'手动滑翔','water-contact':'首次水面接触','water-run':'水面减速',afloat:'稳定漂浮',evacuation:'撤离准备',complete:'历史任务完成','runway-exit':'脱离跑道','taxi-in':'到港滑行','tow-stop':'自动减速','tow-adjust':'低速调整','tow-dock':'牵引车对接','tow-in':'牵引入位','tow-release':'牵引车驶离',parking:'机位关车',parked:'机位停稳',gate:'停机位准备',leaving:'自动离位',taxi:'手动滑行',skip:'略过长滑行',holding:'跑道外等待',lineup:'进入与对正','takeoff-clearance':'等待起飞许可',intercept:'截获进近',configure:'减速与构型',final:'稳定末进近',flare:'拉平与接地',rollout:'着陆滑跑',goaround:'复飞爬升',ready:'起飞准备',enroute:'航路飞行',descent:'到港下降',climb:'离地爬升',departure:'一边 · 离场',crosswind:'二边 · 侧风边',downwind:'三边 · 下风边',base:'四边 · 基地边'};
export const radioAltitude=s=>s.taca110?terrainRadioAltitude(s)*FT:s.ural178?Math.max(0,height(s)*FT):Math.max(0,(s.y-(s.historical?0:aircraftDefinition(s).airframe.referenceHeight))*FT);
export const minimumSelectableSpeed=s=>{const o=aircraftDefinition(s).operations;return (s.vapp-o.minimumSpeedMarginKt+remainingFlapStroke(s,aerodynamicPosition(s))*o.minimumSpeedPerFlapKt)/Math.sqrt(liftIntegrity(s));};
export function targetSpeed(s){
 if(s.ural178)return s.airborne?168:166;
 if(s.qf32)return s.selectedSpeed||qf32Performance(s).targetSpeedKt;
  const o=aircraftDefinition(s).operations;
  if(isHistorical(s))return historyReferenceSpeed(s,{approach:historicalApproach(s)});
  if(s.mission?.kind==='autopilot'&&s.speedMode==='managed')return 200;
  if(s.goAround)return s.speedMode==='selected'?s.selectedSpeed:s.mission?.kind==='low-visibility'?155:o.goAroundSpeedKt;
  if(airlineNavigationActive(s)){
   const kind=s.airline.navigation.kind;
   if(s.speedMode==='selected')return s.selectedSpeed;
   if(kind==='arrival')return s.flaps>0?Math.min(o.arrivalSpeedKt,managedApproachSpeed(s)):o.arrivalSpeedKt;
   if(kind==='enroute')return (s.y-runwayOf(s).ground)*FT+airportOf(s).elevationM*FT<12000?240:270;
   return o.takeoffSpeedKt;
  }
  if(s.route?.active)return s.speedMode==='selected'?s.selectedSpeed:routeSpeed(s);
  if(s.mission?.kind==='dual-glide')return configurationPosition(s)>=.5?o.glideFlapSpeedKt:o.glideCleanSpeedKt;
  if(s.systems?.flapsJammed&&s.speedMode!=='selected')return s.vapp;
  if(s.mode==='takeoff')return s.speedMode==='selected'?s.selectedSpeed:o.takeoffSpeedKt;
  return s.speedMode==='selected'?s.selectedSpeed:managedApproachSpeed(s);
}
export const thrustDetent=aircraftThrustDetent;
export const aoaFor=trimAlpha;

export function createFlight(mode,options){
 const s=initialFlight(mode,options);
 s.airborneSeconds=0;
 s.airborneMeters=0;
 if(s.airline)advanceTraffic(s,0);
 saveCheckpoint(s,s.checkpointLabel);
 return s;
}
function initialFlight(mode='landing',options={}){
  const level=getLevel(options.levelId);
  if(options.levelId!=null&&!level)throw new Error('Unknown mission: '+options.levelId);
  const appearance=aircraftSelectionAvailable(level)&&options.aircraft?airlineAppearance(options.aircraft):resolveAircraft(level?.fixedAppearance??(level?.scenario==='taca110'?{model:'737-300',livery:'taca-n75356'}:level?.id===URAL?{model:level.aircraftModel}:level?.id===CX780_ID?CX780_APPEARANCE:options.aircraft??(level?{model:level.aircraftModel??'a320'}:undefined))),definition=aircraftDefinition(appearance);
  if(aircraftSelectionAvailable(level)&&definition.airportCompatibility?.requireGroundClearance){
    const status=dispatchAvailability(level,definition.id,options);
    if(!status.available)throw new Error([status.iata,status.runway,status.reason].join(' '));
  }else if(level&&!missionSupportsAircraft(level,definition.id,definition.airportCompatibility?.requireConnectedGround?options:{}))throw new Error('Mission is not calibrated for aircraft '+definition.id);
  const baseAirportId=level?.airportId??options.airportId??'training',selectableRunway=level?level.stage==='airline':!!options.airportId,runways=selectableRunway?{...options.runways}:{},airportId=airportRunwayId(baseAirportId,selectableRunway?(options.runwayId??runways[baseAirportId]):undefined),runway=runwayOf(airportId);if(baseAirportId!=='training')runways[baseAirportId]=runway.id;const destinationId=level?.destination?airportRunwayId(level.destination,runways[level.destination]):undefined;
  if(level){mode=level.mode;options={...options,scenario:level.scenario,landingConfig:options.landingConfig??presetFlapPosition(definition.flaps,level.landingConfig)};}
  if(selectableRunway&&airportOf(airportId).scenery.departurePavement)throw new Error('Historical airport requires its mission');
  if(selectableRunway&&mode==='takeoff'&&!departureOf(airportId))throw new Error('No connected departure taxi route for '+airportId);
  const landing=mode==='landing',scenario=options.scenario||'short',full=landing&&scenario==='full';
  const landingConfig=definition.flaps.allowedLandingConfigurations.includes(options.landingConfig)?options.landingConfig:definition.flaps.defaultLandingConfiguration,vapp=landingSpeed(appearance,landingConfig);
  const initialFlaps=full?presetFlapPosition(definition.flaps,1):landing?landingConfig:0;
  const night=(level?.timeOfDay==='night'||selectableRunway&&options.timeOfDay==='night')&&airportOf(airportId).scenery.fixedNight&&(!destinationId||airportOf(destinationId).scenery.fixedNight);
  const s={mode,scenario,operationsSeed:options.operationsSeed??crypto.getRandomValues(new Uint32Array(1))[0],timeOfDay:night?'night':'day',airportId,...(layoutIdentity(airportOf(airportId))?{airportLayout:layoutIdentity(airportOf(airportId))}:{}),runwayId:runway.id,runways,aircraft:{...appearance},landingConfig,vapp,weight:options.weight??(aircraftSelectionAvailable(level)?airlineAircraftPreset(appearance)?.massTonnes:undefined)??level?.massTonnes??definition.operations.defaultMassTonnes,headwind:5,windDirection:runway.heading,
    flightEnvelope:createFlightEnvelope(),systems:createSystems(appearance),radio:createRadio({pilotVoice:options.pilotVoice,towerVoice:options.towerVoice,towerVoices:options.towerVoices,destinationTowerVoice:options.destinationTowerVoice,airportId,destinationId}),atc:createATC(),terrain:createTerrainAwareness(),impact:null,stallWarning:createStallWarning(),cabin:{noseAt:null},weather:createWeather({...options.weather,...level?.weather,referenceHeading:runway.heading,wind:{directionDeg:runway.heading,...options.weather?.wind}}),engines:createEngines(0,appearance),controls:createControls(),velocity:{x:0,y:0,z:0},yawRate:0,clock:{accumulator:0},
    x:full?180:0,y:full?definition.airframe.referenceHeight+3000/FT:landing?approachAltitude(2100,definition.airframe.referenceHeight,airportId):definition.airframe.referenceHeight,z:full?18000:landing?2100:-130,
    speed:landing?(full?190:vapp)/KT:0,verticalSpeed:landing&&!full?-3.8:0,
    pitch:0,roll:0,yaw:full?-.012:0,pitchRate:0,rollRate:0,stickPitch:0,stickRoll:0,
    throttle:landing?.78:0,thrust:landing?(full?.36:.43):0,
    gear:!full,gearPosition:!full?1:0,
    flaps:initialFlaps,flapPosition:initialFlaps,
    autoThrust:landing,autoThrustActive:landing,autoPilot:false,flightDirector:true,
    apprArmed:landing&&!full,locCaptured:landing&&!full,gsCaptured:landing&&!full,gsCaptureEligible:landing&&!full,
    speedMode:'managed',selectedSpeed:full?190:vapp,selectedHeading:Math.round(runway.heading),selectedAltitude:3000,
    spoilersArmed:landing&&!full,spoilersDeployed:false,autoBrake:landing&&!full?'MED':'OFF',autoBrakeActive:false,reverse:false,
    brake:false,airborne:landing,landed:false,noseWheelDown:!landing,time:0,result:null,touchdown:null,landingAttempts:[],touchAndGo:null,
    phase:full?'intercept':landing?'final':'ready',maxAltitude:0,warning:'',message:'',messageUntil:0,
    locDeviation:0,glideDeviation:0,guidance:{pitch:0,roll:0},thrustMode:landing?'SPEED':'MAN',
    gates:landing&&!full?[{height:1000,passed:true,issues:[],preset:true},{height:500,passed:true,issues:[],preset:true}]:[],
    previousRA:full?3000:landing?radioAltitude({y:approachAltitude(2100,definition.airframe.referenceHeight),aircraft:appearance}):0,
    unstableSeconds:0,landingChecklistConfirmed:landing&&!full,callouts:[],calloutSequence:0,spokenHeights:[],
    goAround:false,goAroundHeading:0,goAroundStartAltitude:0,goAroundReason:'',positiveClimbCalled:false,
    checkpoint:null,checkpointLabel:full?'进近起点':landing?'短进近起点':'跑道起点',
  };
  if(is747(s)){s.autoBrakeDisarmed=false;s.splitThrust=false;}
  if(level)initializeLevel(s,level,options);
  initializeApproachWeather(s,level);
  setWeather(s,{});
  if(level?.scenario==='kai-tak'){
    s.time=options.inbound?.time??0;
    initializeKaiTak(s,options.inbound?.round);
    setupPractice(s,options.ci605Practice,options.inbound);
    if(options.inbound){
      setMotion(s);
      const p=s.kaiTak.path;
      Object.assign(s,beamPoint(p,p.turn+120*s.airData.groundSpeed,-180));
      updateKaiTakWeather(s,0);
    }
  }
  setMotion(s);
  if(!s.airborne){s.velocity={x:0,y:0,z:0};refreshAirData(s);}
  s.pitch=s.airborne?aoaFor(s)+s.airData.gamma:0;
  refreshAirData(s);
  const trim=s.airborne?clamp((s.airData.drag+s.weight*1000*9.80665*Math.sin(s.airData.gamma))/(nominalThrust(s)*Math.pow(s.airData.density/1.225,definition.propulsion.densityExponent)),0,1):0;
  if(level?.kind==='energy')s.throttle=trim;
  s.engines=createEngines(trim,s);stepEngines(s,Math.max(targetSpeed(s),minimumSelectableSpeed(s))/KT,0);
  if(level?.id===URAL)initUral(s,options.ural178);
  initializeDeparture(s);if(level)initializeAirline(s,level,options);refreshAirData(s);
  if(level?.scenario==='taca110')initializeTaca(s,options.taca110);
  if(level?.kind==='historical')initializeHistorical(s,options.historical);
  if(level?.kind==='qf32')initializeQf32(s,options.qf32);
  if(level?.kind==='sichuan')initializeSichuan(s,options.sichuan);
  if(level?.id===CX780_ID)initializeCx780(s);
  if(level?.kind==='af447')initializeAf447(s,options.af447);
  initializeHighLift(s);
  if(!s.airborne)initializeRunwayContact(s);
  if(s.ural178&&options.ural178?.fromStand===false)skipUralDeparture(s);
  if(s.af447||s.taca110)s.guidance={pitch:0,roll:0,limited:false};else updateNavigation(s);s.atc.clearance=s.kaiTak||airExercise(s)||isHistorical(s)||s.af447||s.ural178||s.cx780||s.taca110?null:clearanceFor(s);s.terrain.clearanceFt=isHistorical(s)?s.y*FT:terrainRadioAltitude(s)*FT;return s;
}
// The explicit cruise cut changes the local airport frame and installs the
// destination leg's published game entry preset. It is not continuous cruise
// integration. Failures, mass, practice state and departure evidence survive.
export function skipCruise(s,{automatic=false,transitionRadio}={}){
 if(automatic||!canSkipCruise(s))return false;
 const {origin,destination,navigation}=s.airline;
 const approach=arrivalNavigation(origin,destination,{arrivalRadial:navigation.arrivalRadial,aircraft:s.aircraft});
 const entry=approach.entry;
 const remainingM=navigation.kind==='enroute'?navigation.remaining:
  geoDistance(continuousCoordinates(s),airportOf(destination).unproject(entry.x,entry.z));
 const {pilotVoice,towerVoice,towerVoices}=s.radio;
 const arrival=initialFlight('landing',{
  levelId:airportBaseId(destination)+'-landing',runwayId:runwayOf(destination).id,runways:s.runways,
  aircraft:s.aircraft,weight:s.weight,landingConfig:s.landingConfig,pilotVoice,towerVoice,towerVoices,
 });
 prepareCruiseCut(s,arrival,remainingM,transitionRadio);
 arrival.airline.navigation=approach;
 Object.assign(arrival,{x:entry.x,z:entry.z,y:aircraftDefinition(arrival).airframe.referenceHeight+entry.altitude/FT,yaw:entry.yaw,selectedAltitude:entry.altitude,previousRA:entry.altitude});
 arrival.arrival={...arrival.arrival,x:entry.x,z:entry.z,altitude:entry.altitude,heading:entry.yaw/RAD};
 setMotion(arrival);
 stepEngines(arrival,arrival.speed,0);
 queueRadio(arrival,'arrival-brief');
 saveCheckpoint(arrival,'目的机场 · 进近前展示');
 for(const key of Object.keys(s))delete s[key];Object.assign(s,arrival);return true;
}

export function adjustStick(s,pitchDelta=0,rollDelta=0){if(isHistorical(s)&&s.historical.controlSource==='copilot')return;if(!s.result&&!groundFrozen(s)&&!arrivalPreview(s)){s.stickPitch=clamp(s.stickPitch+pitchDelta,-1,1);s.stickRoll=clamp(s.stickRoll+rollDelta,-1,1);}}
export const centerStick=centerControls;
function emit(s,text,spoken='',kind='info'){
  s.callouts.push({id:++s.calloutSequence,text,spoken,kind,time:s.time});if(s.callouts.length>8)s.callouts.shift();
}
function message(s,text){s.message=text;s.messageUntil=s.time+5;}
export function saveCheckpoint(s,label){
  s.checkpointLabel=label;const{checkpoint,...snapshot}=s;s.checkpoint=structuredClone(snapshot);
}
export function restoreCheckpoint(s){
  if(!s.checkpoint)return createFlight(s.mode,{...airlineRetryOptions(s.airline),operationsSeed:s.operationsSeed,levelId:s.levelId,runways:s.runways,timeOfDay:s.timeOfDay,aircraft:s.aircraft,scenario:s.scenario,landingConfig:s.landingConfig});
  const restored=readRecordedFrame(structuredClone(s.checkpoint));
  clearIneligibleGuides(restored);
  // Older checkpoints may still face the default runway's taxi direction.
  const g=restored.ground;
  if(g?.stage==='taxi'&&!g.arrival&&!g.skipped&&g.distance===0&&g.routeIndex===1&&
     !restored.airborne&&restored.time===g.since&&restored.airData?.groundSpeed===0&&
     restored.velocity?.x===0&&restored.velocity.z===0){
    const handoff=departureOf(restored)?.handoff;
    if(handoff&&restored.x===handoff.x&&restored.z===handoff.z&&restored.yaw!==handoff.yaw){
      restored.yaw=handoff.yaw;
      refreshAirData(restored);
    }
  }
  if(restored.ural178){
    restored.clock.accumulator=0;
    const u=restored.ural178;
    if(['push','taxi'].includes(u.stage))u.stage='ground';
    delete u.assist;
    delete u.choice;
    delete u.skipPush;
  }
  restored.checkpoint=structuredClone(restored);restored.result=null;restored.aircraft=resolveAircraft(restored.aircraft??airportOf(restored).aircraft);if(restored.mission)restored.mission.practice=true;if(isHistorical(restored)&&s.historical?.earlyTakeover)restored.historical.earlyTakeover=true;centerStick(restored);return restored;
}
export function flapSelectionLocked(s){
  return !!s.result||arrivalPreview(s)||(isHistorical(s)&&s.historical.controlSource==='copilot')||
    groundFlapsLocked(s)||holdConfiguration(s)||flapsJammed(s);
}
export function stepFlaps(s,direction=1){
  if(!Number.isFinite(direction))return false;
  const rule=aircraftDefinition(s).flaps.confOne;
  if(rule&&direction!==1&&direction!==-1)return false;
  if(flapSelectionLocked(s)){
    if(groundFlapsLocked(s))message(s,'落地后构型由机组自动处理');
    else if(flapsJammed(s))message(s,'襟翼卡阻，保持实际构型并按新目标速度进近');
    else if(holdConfiguration(s))message(s,'切变中保持当前构型，脱离后再调整襟翼');
    return false;
  }
  const next=clamp(s.flaps+Math.sign(direction),0,flapLabels(s).length-1);
  if(next===s.flaps)return false;
  if(next>s.flaps&&!(s.cx780&&next===2)&&s.speed*KT>(s.cx780?cx780FlapLimit(s,next):flapLimits(s)[next])){message(s,`先减速至 ${flapLimits(s)[next]} kt 以下，再放 CONF ${flapLabels(s)[next]}`);return false;}
  initializeHighLift(s);
  s.flaps=next;updateHighLift(s,rule);message(s,`襟翼选择 CONF ${flapLabels(s)[next]} · 等待到位`);return true;
}
export function toggleGear(s){
  if(s.qf32?.gearEverAlternate&&s.gear){message(s,'备用放轮后保持起落架放下');return false;}
  if(s.qf32?.triggered&&!s.qf32.damage.normalGear&&!s.qf32.gearAlternate){s.gear=true;message(s,'正常放轮不可用，请使用备用放轮');return false;}
  if(isHistorical(s)&&s.historical.controlSource==='copilot')return false;
  if(s.result||arrivalPreview(s))return false;
  if(holdConfiguration(s)){message(s,'切变中保持当前构型，脱离后再调整起落架');return false;}
  if(s.gear&&!s.airborne){message(s,'地面保持起落架放下');return false;}
  if(!s.gear&&s.speed*KT>aircraftDefinition(s).gear.extensionLimitKt){message(s,'先减速至 250 kt 以下再放起落架');return false;}
  if(s.systems.gearFailure&&!s.gear&&s.mission?.goAroundCount>s.systems.gearFailedAttempt)s.systems.alternateGear=true;
  s.gear=!s.gear;
  const extending=is747(s)?'起落架放下中 · 等待五绿灯':'起落架放下中 · 等待三绿灯';
  message(s,s.gear?extending:'起落架收起中');return true;
}
export function selectArrivalClearance(s,type){
 const wasOnFinal=s.airline?.phase==='approach';
 if(!changeArrivalClearance(s,type))return false;
 if(wasOnFinal&&type==='extended'){
  archiveApproach(s,'申请延长进近航迹');
  s.gates=[];s.unstableSeconds=0;s.spokenHeights=[];
 }
 saveCheckpoint(s,type==='short'?'空管短进近许可':type==='extended'?'空管延长进近许可':'继续标准进近');
 return true;
}
export const approachAvailable=s=>s.mode==='landing'||s.airline?.phase==='arrival';
export function toggleApproach(s){
 if(s.kaiTak?.visual)return false;
 if(s.taca110)return false;
 if(s.af447)return false;
 if(s.sichuan){message(s,'按双流02R航迹参考手动进近');return false;}
 if(s.qf32){s.flightDirector=!s.flightDirector;message(s,'按樟宜20C返场航迹与下滑参考飞行');return true;}
  if(isHistorical(s)){message(s,'水面没有 ILS · 按实际河道目视迫降');return false;}
  if(s.result||arrivalPreview(s)||s.goAround&&!s.cx780||!approachAvailable(s))return;
  if(s.cx780&&s.airborne&&s.goAround){s.goAround=false;s.phase='final';}
  if(!s.systems.ils.localizer||!s.systems.ils.glideSlope){message(s,'ILS 信号失效，不能重新预位 APPR');return;}
  const arm=!s.apprArmed;
  resetIls(s);s.apprArmed=arm;
  message(s,s.apprArmed?'APPR 已预位 · 等待 LOC / G/S 截获':'进近引导已取消 · 恢复许可引导');
}
// Read-only eligibility for the touch annunciator and the command itself.
// Preserve silent rejections and the return value expected by each scenario.
export function apInhibit(s){
 if(s.kaiTak?.visual||s.ural178)return {result:false};
 if(isHistorical(s))return {result:false,message:'本关由副驾驶或玩家操纵 · 玩家接管后需手飞'};
 if(s.result||arrivalPreview(s))return {};
 if(s.mission?.kind==='ils-loss'&&s.mission.triggered&&!s.goAround&&s.mode==='landing')return {result:false};
 if(!s.systems.apAvailable||s.systems.power?.source==='BAT')return {message:'自动驾驶不可用，保持手飞'};
 if(!s.airborne)return {message:'离地后可接通自动驾驶'};
 if(!s.autoPilot&&holdConfiguration(s))return {message:'切变中保持手飞并跟随 FD，脱离后可接通 AP1'};
 if(!s.autoPilot&&radioAltitude(s)<aircraftDefinition(s).operations.apMinimumHeightFt&&!s.goAround)return {message:'200 英尺以下由你手动完成着陆'};
 return null;
}
export function toggleAP(s){
  const inhibit=apInhibit(s);
  if(inhibit){
    if(inhibit.message)message(s,inhibit.message);
    return inhibit.result;
  }
  s.autoPilot=!s.autoPilot;if(s.autoPilot)s.flightDirector=true;
  const mode=is747(s)?(s.autoPilot?'CMD 接通 · 跟随引导':'CMD 断开 · 手动操纵'):(s.autoPilot?'AP1 接通 · 跟随引导':'AP1 断开 · 手动操纵');
  emit(s,mode,s.autoPilot?'Autopilot on':'Autopilot off');
}
export function setDetent(s,detent){
 if(s.sichuan)s.sichuan.crewThrust=false;
  if(isHistorical(s)&&s.historical.controlSource==='copilot')return false;
  if(s.result||arrivalPreview(s))return;
  if(groundActive(s)&&detent!=='IDLE'){message(s,'等待起飞许可');return;}
  if(is747(s))takeManualThrust(s);
  s.throttle=detentLever(s,detent)??s.throttle;s.reverse=false;if(s.cx780)s.engines.forEach(e=>{e.lever=null;});transferManualThrust(s,s.throttle,true);
  if(detent==='TOGA'&&s.mode==='landing'&&(s.airborne||s.landed))beginGoAround(s);
}
export function setLever(s,value){
 if(s.sichuan)s.sichuan.crewThrust=false;
 if(s.qf32)s.qf32.crewThrust=false;
  if(isHistorical(s)&&s.historical.controlSource==='copilot')return false;
  if(s.result||groundFrozen(s)||arrivalPreview(s))return;
  if(is747(s))takeManualThrust(s);
  const moved=Math.abs(value-s.throttle)>.0001;s.throttle=clamp(value,0,groundActive(s)?aircraftDefinition(s).thrust.taxiLeverMax:1);s.reverse=false;if(s.cx780)s.engines.forEach(e=>{e.lever=null;});transferManualThrust(s,s.throttle,!!s.af447&&moved);
  if(!s.cx780&&s.throttle>aircraftDefinition(s).thrust.takeoverThreshold&&s.mode==='landing'&&(s.airborne||s.landed)&&!s.goAround)beginGoAround(s);
}
export function setEngineLever(s,index,value){
  if(!is747(s)||!s.engines[index]||!Number.isFinite(value)||s.result||groundFrozen(s)||arrivalPreview(s))return;
  if(!s.splitThrust)return setLever(s,value);
  const max=groundActive(s)?aircraftDefinition(s).thrust.taxiLeverMax:1;
  if(index===0&&s.ci605?.roll)s.ci605.roll.fromLink=false;
  s.engines[index].lever=clamp(value,0,max);
  s.reverse=false;
  // Once the last running engine has been taken out of the common group,
  // retain the last manual setting as the starting point for W/S.
  if(s.engines.every(e=>e.lever!=null||e.status!=='running')){
    s.throttle=s.engines[index].lever;
    s.autoThrust=s.autoThrustActive=false;
  }
}
export function cycleAutoBrake(s){if(s.systems.autoBrakeUnavailable){message(s,'自动刹车不可用，请使用人工制动');return false;}if(s.result)return;
  const modes=aircraftDefinition(s).operations.autoBrakeModes;
  s.autoBrake=modes[(modes.indexOf(s.autoBrake)+1)%modes.length];
  if(is747(s)){
    s.autoBrakeDisarmed=false;
    if(s.autoBrake==='OFF')s.autoBrakeActive=false;
  }
}
export function toggleReverse(s){
 if(s.systems.reverseUnavailable){message(s,'反推不可用，请使用人工制动');return false;}
  if(s.result||arrivalPreview(s))return;
  if(!s.landed){message(s,'反推仅可接地后使用');return;}
  if(s.engines.every(e=>e.status!=='running')){message(s,'没有可用反推，使用轮刹车减速');return;}
  const idle=aircraftDefinition(s).thrust.idleThreshold;
  if(s.cx780?!cx780Idle(s):is747(s)?s.engines.some(e=>(e.lever??s.throttle)>=idle):s.throttle>idle){message(s,'先将推力杆收到 IDLE，再选择反推');return;}
  s.reverse=!s.reverse;
}
export function beginGoAround(s,reason='主动复飞'){
 if(s.taca110)return false;
 if(s.af447){setDetent(s,'TOGA');return false;}
 if(s.sichuan)return sichuanGoAround(s);
 if(s.qf32)return qf32GoAround(s);
  if(s.cx780){
    if(s.result||s.cx780.parkBrake)return false;
    s.throttle=1;s.engines.forEach(e=>{e.lever=null;});s.reverse=false;
    resetApproachMonitor(s);s.warning='';
    s.goAround=true;s.goAroundHeading=s.airData.groundTrack;s.goAroundStartAltitude=radioAltitude(s);
    s.apprArmed=s.locCaptured=s.gsCaptured=false;
    s.selectedAltitude=3000;s.phase='goaround';return true;
  }
  if(taxiInActive(s)||s.ci605?.taxi)return false;
  if(s.result||arrivalPreview(s)||s.goAround)return false;
  if(!s.airborne&&!s.landed){message(s,'尚未开始着陆，起飞时选择 TOGA 推力');return false;}
  if(s.engines.every(e=>e.status!=='running')){message(s,s.landed?'无可用推力，使用轮刹车停稳':'无可用推力，保持滑翔并管理落点');return false;}
  if(s.landed){
    s.touchAndGo={active:true,started:s.time,liftOffAt:null,coastalTurn:false};
    if(s.touchdown){s.landingAttempts.push({...s.touchdown,abortedAt:s.time});if(s.landingAttempts.length>8)s.landingAttempts.shift();}
    s.spoilersDeployed=false;s.autoBrakeActive=false;s.autoPilot=false;
  }
  resetApproachMonitor(s);s.warning='';
  s.goAround=true;s.phase='goaround';s.goAroundHeading=s.airData.groundTrack;s.goAroundStartAltitude=radioAltitude(s);s.goAroundReason=reason;
  if(is747(s)){takeManualThrust(s);s.autoBrakeDisarmed=false;}
  s.throttle=1;transferManualThrust(s,s.throttle,true);s.reverse=false;archiveApproach(s);s.flightDirector=true;
  s.selectedAltitude=Math.max(s.mission?.kind==='low-visibility'?1200:3000,Math.ceil((radioAltitude(s)+600)/100)*100);s.positiveClimbCalled=false;
  if(s.ci605)finishCi605Roll(s,clearRadioEvents);
  levelGoAround(s);if(s.kaiTak){startKaiTakReturn(s);if(s.ci605?.story)startEscape(s);}else startRecovery(s);
  if(!s.kaiTak&&s.mission?.kind!=='low-visibility'&&!(s.mission?.kind==='windshear'&&s.mission.triggered))queueRadio(s,'goaround',!s.mission?.fault);
  emit(s,s.landed?'TOUCH AND GO · TOGA · 松开刹车，加速后抬轮':'GO AROUND · TOGA · 跟随指引爬升','Go around','action');if(s.levelId!=='goaround'||s.mission.triggered)saveCheckpoint(s,s.landed?'触地复飞 · 加速抬轮':'复飞起点');
  return true;
}
export function landingChecks(s){
  const {lateral,glide,speed}=approachDeviations(s);
  return[
    {key:'speed',label:`速度 ${s.vapp} kt`,ok:!speed},
    {key:'path',label:s.kaiTak?.visual?'目视航迹 / 下滑路径':s.route?.inFinal?'航线 / 下滑路径':!s.systems.ils.localizer?'目视航迹 / 下滑路径':'航向道 / 下滑道',ok:(s.kaiTak?.visual||s.route?.inFinal&&s.scenario!=='full'||!s.systems.ils.localizer||s.apprArmed&&s.locCaptured&&s.gsCaptured)&&!lateral&&!glide},
    {key:'gear',label:aircraftDefinition(s).gear.lights===5?'起落架五绿灯':'起落架三绿灯',ok:s.gearPosition>.98},
    {key:'flaps',label:`襟翼 CONF ${flapLabels(s)[s.landingConfig]}`,ok:Math.abs(configurationPosition(s)-s.landingConfig)<.05},
    {key:'descent',label:'下降率 / 坡度',ok:s.verticalSpeed<-.2&&s.verticalSpeed>-5.1&&Math.abs(s.roll)<(s.kaiTak?.visual?25:10)*RAD},
  ];
}
export function confirmAction(s){
 if(silenceConfiguration(s))return true;
 const silenced=acknowledgeAlerts(s);
 if(s.mission?.triggered&&(s.mission.fault||s.mission.kind==='engine-out')&&!s.mission.acknowledged)return acknowledgeLevel(s);
 return silenced||confirmChecklist(s);
}
export function confirmChecklist(s){
 if(s.af447)return false;
 if(s.qf32){s.landingChecklistConfirmed=s.gearPosition>.98&&s.flapPosition>=Math.min(3,s.qf32.damage.flapMax)-.05&&s.spoilersArmed;return s.landingChecklistConfirmed;}
  const missing=[];
  if(s.gearPosition<.98)missing.push('起落架');
  if(Math.abs(configurationPosition(s)-s.landingConfig)>.05&&!(s.airline&&s.systems.flapsJammed))missing.push('襟翼');
  if(!s.spoilersArmed)missing.push('扰流板预位');if(s.autoBrake==='OFF'&&!s.systems.autoBrakeUnavailable)missing.push('自动刹车');
  if(missing.length){message(s,`检查未完成：${missing.join('、')}`);return false;}
  s.landingChecklistConfirmed=true;emit(s,'着陆检查完成','Landing checklist complete');return true;
}
function updateNavigation(s){
  if(s.mission?.kind==='handling')aimAtGate(s);
  if(s.kaiTak)updateKaiTakPath(s,emit);
  const {cross,distance}=approachFrame(s);
  s.locDeviation=Math.atan2(cross,Math.max(distance+runwayOf(s).length,200))/(2.5*RAD);
  s.glideDeviation=Math.atan2(s.y-approachAltitude(distance,aircraftDefinition(s).airframe.referenceHeight,s),Math.max(distance+350,350))/(.7*RAD);
  if(s.kaiTak?.visual){s.guidance={pitch:0,roll:0,limited:false};s.lateralControl=null;return;}
  computeGuidance(s,z=>approachAltitude(z,aircraftDefinition(s).airframe.referenceHeight,s));
}
function fail(s,title,detail){s.result={success:false,title,detail};}
function scoreLanding(s){
  const td=s.touchdown;let score=100-td.descent*4-td.offset*.8-(s.runwayContact?.damage||0)*30-(s.runwayContact?.events.length||0)*5;
  if(td.z< -1000)score-=15;if(!s.landingChecklistConfirmed)score-=10;
  if(s.gates.some(g=>!g.passed))score=Math.min(score,55);
  if(s.unstableSeconds>4)score=Math.min(score,60);
  return Math.round(clamp(score,25,100));
}
function updateApproach(s,dt){
  const ra=radioAltitude(s),monitor=s.mission?.kind!=='dual-glide';
  observeIls(s,dt,emit);
  const oldPhase=s.phase;
  s.phase=s.landed?'rollout':ra<50?'flare':ra<1000?'final':s.locCaptured?'configure':'intercept';
  if(ordinaryFinal(s))monitorApproach(s,dt,approachDeviations(s),emit);
  else resetApproachMonitor(s);
  const deviations=s.approachMonitor?.issues??[];
  const checks=landingChecks(s),issues=[...checks.filter(c=>!c.ok).map(c=>c.label),...deviations];
  if(!s.landingChecklistConfirmed)issues.push('着陆检查');
  for(const height of monitor?[1000,500]:[]){
    if(s.previousRA>height&&ra<=height&&!s.gates.some(g=>g.height===height)){
      s.gates.push({height,passed:issues.length===0,issues:[...issues],deviations:[...deviations],time:s.time});
      emit(s,`${height} 英尺 · ${issues.length?'不稳定，建议复飞':'稳定'}`,`${height===1000?'One thousand':'Five hundred'}, ${issues.length?'unstable':'stable'}`,issues.length?'warning':'info');
    }
  }
  if(monitor&&ra>=50&&ra<500&&issues.length&&!s.landed)s.unstableSeconds+=dt;
  for(const height of [200,100,50,40,30,20,10]){
    if(s.previousRA>height&&ra<=height&&!s.spokenHeights.includes(height)){
      s.spokenHeights.push(height);
      const words={200:'Two hundred',100:'One hundred',50:'Fifty',40:'Forty',30:'Thirty',20:'Twenty, retard',10:'Ten'};
      emit(s,height===20?'20 英尺 · RETARD · 收到 IDLE':height===30?(is747(s)?'30 英尺 · 后拉驾驶盘开始拉平':'30 英尺 · 后拉侧杆开始拉平'):`${height} 英尺`,words[height],height<=30?'action':'info');
    }
  }
  if(s.autoPilot&&ra<aircraftDefinition(s).operations.apMinimumHeightFt){s.autoPilot=false;emit(s,is747(s)?'CMD 断开 · 接管驾驶盘完成着陆':'AP1 断开 · 接管侧杆完成着陆','Autopilot off','action');}
  s.previousRA=ra;
  if(s.landed){s.warning='';return;}
  const configurationIssue=!s.landingChecklistConfirmed||checks.some(c=>!['speed','path'].includes(c.key)&&!c.ok);
  s.warning=approachDeviationWarning(s)||(monitor&&ra>=50&&ra<500&&(s.weather.approach?configurationIssue:issues.length)?'进近不稳定 · 点击复飞':s.speed*KT<s.vapp-8?'速度偏低 · 检查推力':
    s.verticalSpeed< -6?'下降过快 · 轻按 ↓ 后拉抬头':ra<700&&s.gearPosition<.98?'起落架未到位 · G 放下':
    s.speed*KT>flightLimits(s).flapKt?'襟翼速度超限 · 减速':'');
  if(oldPhase!==s.phase&&['configure','final','flare'].includes(s.phase))saveCheckpoint(s,PHASES[s.phase]);
}

const groundCheckpoint=(state,label)=>{
 refreshAirData(state);saveCheckpoint(state,label);
};
export function skipUralDeparture(s){
 if(!positionForTakeoff(s))return false;
 s.ural178.stage='ground';
 refreshAirData(s);stepEngines(s,0,0);updateNavigation(s);
 saveCheckpoint(s,'12 已对正 · 等待起飞许可');
 return true;
}
export {skipPushback};

// A labelled time cut installs a trimmed entry preset. Preserve flight-wide
// evidence, the recording clock and the crew, never an outgoing control input.
export function finishCi605Return(s,cut){
 if(!consumeReturn(s,cut))return false;
 delete s.ci605.excursion;
 const round=s.kaiTak.round+1;
 const entry=initialFlight(null,{levelId:s.levelId,operationsSeed:s.operationsSeed,
  ci605Practice:s.ci605.practice,landingConfig:s.landingConfig,inbound:{round,time:s.time}});
 entry.kaiTak.wiper=s.kaiTak.wiper;
 Object.assign(s.kaiTak,entry.kaiTak);
 entry.mission.goAroundCount=round-1;
 Object.assign(entry.radio,{language:s.radio.language,sequence:s.radio.sequence});
 for(const key of ['kaiTak','ci605','approachAttempts','landingAttempts','calloutSequence',
    'airborneSeconds','airborneMeters','flightEnvelope','maxAltitude'])entry[key]=s[key];
 for(const key of Object.keys(s))if(!(key in entry))delete s[key];
 Object.assign(s,entry);
 startInbound(s);
 saveCheckpoint(s,'IGS 13 · 088°');
 return true;
}
export function advanceFlight(s,input,dt,options){
 if(s.result||dt<=0)return;
 const cut=s.ci605?.story?.cut;
 if(cut){
  cut.elapsed=Math.min(returnDuration,cut.elapsed+dt);
  if(cut.elapsed>=returnDuration-1e-8)finishCi605Return(s,cut);
  return;
 }
 let dispatched=false;
 const dispatch=()=>{advanceTraffic(s,Math.min(dt,.05));dispatched=true;};
 const result=advanceFlightStep(s,input,dt,options,dispatch);
 if(!dispatched)dispatch();
 if(s.result&&s.ground?.arrival)clearIneligibleGuides(s);
 if(!s.presentationKind&&!arrivalPreview(s)&&!s.sichuan?.incapacitation)updateStallWarning(s,clamp(dt,0,.05),emit);
 updateFlightEnvelope(s,clamp(dt,0,.05),{suspended:arrivalPreview(s)});if(s.af447&&!s.result){assessAf447(s,clamp(dt,0,.05));s.warning=s.stallWarning?.active?'STALL · 失速警告':'';}
 if(s.ural178&&s.result&&!s.result.scores){
   if(s.ural178.strikeAt)settleUral(s,false,s.result.reason);
   else failDeparture(s,s.result.title??'未能安全离场',s.result.detail);
 }
 if(s.airline)assessAirlineEvents(s);
 if(s.taca110&&s.result?.reason==='structural')scoreTaca(s,'structural');
 if(s.ci605&&s.result)finishCi605Roll(s,clearRadioEvents);
 if(s.ci605?.story){
  observeApproach(s);
  if(s.result){endStory(s);settleCi605(s);}
 }
 updateFlightAlerts(s,{suspended:arrivalPreview(s)});applyTaxiScore(s);return result;
}
function advanceFlightStep(s,input,dt,options,dispatch){
  let RUNWAY=runwayOf(s);
  if(s.result||dt<=0)return;dt=clamp(dt,0,.05);s.time+=dt;
  if(s.ural178&&s.water){
   updateStick(s,input,dt);stepEngines(s,0,dt);stepRiver(s,dt);updateVisualReferences(s);return;
  }
  if(s.taca110)return advanceTaca(s,input,dt,saveCheckpoint);
  if(s.ural178&&evacuation(s,dt))return;
  if(s.af447){advanceAf447(s,input,dt);return;}
  if(s.sichuan){advanceSichuan(s,input,dt,{emit,checkpoint:saveCheckpoint});updateTerrainAwareness(s,dt,emit);return;}
  if(s.qf32){advanceQf32(s,input,dt,{emit,checkpoint:saveCheckpoint});updateTerrainAwareness(s,dt,emit);return;}
  if(isHistorical(s))return advanceHistorical(s,input,dt,{emit});
  if(s.kaiTak)updateKaiTakWeather(s,dt);
  refreshAirData(s);
  if(beforeAirlinePhysics(s,{checkpoint:groundCheckpoint,dt,canEnterArrival:options?.canEnterArrival})){updateRadio(s);return;}
  RUNWAY=runwayOf(s);startApproachWeather(s);refreshAirData(s);
  if(beforeTaxiInPhysics(s,dt)){stepConfiguration(s,dt);stepEngines(s,0,dt);refreshAirData(s);updateRadio(s);updateAirline(s,dt,{checkpoint:groundCheckpoint});return;}
  if(s.ground?.stage==='tow-stop'){
   input={brake:true,stick:{pitch:0,roll:towSteering(s)}};
  }else if(s.ground?.stage==='tow-adjust')input={brake:s.brake,stick:{pitch:0,roll:0}};
  if(beforeGroundPhysics(s,dt,{checkpoint:groundCheckpoint})){stepEngines(s,0,dt);refreshAirData(s);updateNavigation(s);updateRadio(s);return;}
  if(!s.kaiTak&&s.mission?.kind!=='autopilot'&&!airExercise(s)&&!s.ural178&&!s.cx780&&!groundActive(s)&&!s.airline?.arrivalReached&&!s.airline?.cruiseSkipped&&!s.radio.fired.takeoff&&!s.radio.fired.approach&&!s.radio.fired['circuit-takeoff'])queueRadio(s,s.airborne?'approach':s.route?'circuit-takeoff':'takeoff');
  if(s.airline)advanceAirlineEvents(s,radioAltitude(s));
  if(s.ural178)updateUralDamage(s);
  else beforeLevelPhysics(s,{emit,checkpoint:saveCheckpoint,dt});
  if(s.ci605?.taxi)input=taxiCommands(s,input.brake);
  if(input.throttle)setLever(s,(is747(s)?linkedLever(s):s.throttle)+input.throttle*dt*.22);
  s.brake=Boolean(input.brake);updateStick(s,input,dt);
  if(s.cx780)updateCx780Relief(s);
  stepConfiguration(s,dt);
  updateNavigation(s);
  if(s.autoPilot&&(Math.abs(s.stickPitch)>.16||Math.abs(s.stickRoll)>.16||Math.abs(s.controls.rudder)>.16)){
    s.autoPilot=false;emit(s,is747(s)?'手动输入 · CMD 已断开':'手动输入 · AP1 已断开','Autopilot off','action');
  }
  if(s.ci605)tryCi605Advance(s);
  stepEngines(s,Math.max(targetSpeed(s),minimumSelectableSpeed(s))/KT,dt);
  const detent=thrustDetent(s);
  s.thrustMode=s.systems.thrustLocked?'THR LK':s.autoThrustActive?(s.throttle<.71?'SPEED LMT':'SPEED'):detent==='TOGA'?'MAN TOGA':detent==='FLX'?'MAN FLX':detent==='IDLE'?'IDLE':'MAN THR';
  const previous={x:s.x,y:s.y,z:s.z,pitch:s.pitch,roll:s.roll,yaw:s.yaw};
  if(groundActive(s)){
    s.stickPitch=0;
    if(s.ground.arrival){s.spoilersArmed=false;s.autoBrake='OFF';}
  }
  const layout=s.ural178?airportOf(s).scenery.landing:s.mission?.kind==='off-field'?getLevel(s.levelId)?.offField:null;
  const field=(!s.ural178||s.ural178.strikeAt!=null)&&activeOffField(s,layout,dt);
  stepAttitude(s,dt,undefined,field);stepDynamics(s,dt,field?layout:null);observeContinuousMotion(s,previous);
  if(s.ci605?.story){
    measureRoll(s);
    observeBoundary(s,previous);
    if(s.result){updateCi605Roll(s,clearRadioEvents);return;}
  }
  if(s.ural178){
    if(s.ground&&!s.ground.takeoffCleared){
     checkDeparturePavement(s,dt);
     if(s.result)return;
     afterGroundPhysics(s,previous,dt,{checkpoint:groundCheckpoint});
     updateRadio(s);return;
    }
    if(s.airborne&&s.ground)s.ground.stage='departure';
    updateVisualReferences(s);s.terrain.clearanceFt=radioAltitude(s);afterUral(s,saveCheckpoint,previous,dt);return;
  }
  if(field){
    updateVisualReferences(s);updateRadio(s);
    return;
  }
  if(guideEligible(s)){
    // Snapshot only this physical step. Never sweep across a presentation
    // cut, checkpoint restore, or a dispatcher/airport replacement.
    const traffic=s.traffic,car=traffic?.guide,from=car&&{...car};
    dispatch();
    const current=s.traffic;
    if(current&&current===traffic&&current.airport===s.airportId){
      const tow=s.ground.arrival&&s.ground.tow;
      if(tow?.bay&&tugContact(previous,s,tow.bay,tow.bay,tractors[tow.tractor])){
        s.throttle=0;s.autoPilot=false;
        fail(s,'撞上等候的牵引车','偏离机位引导线，请重试本阶段。');
        return;
      }
      const hit=car&&guideContact(previous,s,from,car)||
        current.parkedGuides?.some(v=>guideContact(previous,s,v,v));
      if(hit){
        s.throttle=0;s.autoPilot=false;
        fail(s,'撞上 FOLLOW ME 引导车','飞机与引导车发生接触。滑行时请保持安全间隔，提前减速。');
        return;
      }
    }
  }
  afterGroundPhysics(s,previous,dt,{checkpoint:groundCheckpoint});
  afterTaxiInPhysics(s,previous,dt,{checkpoint:groundCheckpoint});
  if(s.result||arrivalPreview(s))return;
  if(s.ci605?.taxi){
    assessTaxi(s);updateStory(s,dt);updateRadio(s);return;
  }
  if(s.runwayContact?.lastBodyContact?.time>=s.time-dt){const tail=s.runwayContact.lastBodyContact.part.startsWith('tail');emit(s,tail?'机尾擦地 · 减小后拉':'机体触地','','warning');}

  const terrainImpact=s.airborne&&(!s.ci605?.excursion||s.goAround)?sweptContact(previous,s):null,buildingImpact=s.airborne?sweptCityContact(previous,s):null;
  const impact=buildingImpact&&(!terrainImpact||Math.hypot(buildingImpact.x-previous.x,buildingImpact.y-previous.y,buildingImpact.z-previous.z)<=Math.hypot(terrainImpact.x-previous.x,terrainImpact.y-previous.y,terrainImpact.z-previous.z))?buildingImpact:terrainImpact;
  if(impact){
    if(s.cx780)s.cx780.failure=impact.type;
    s.x=impact.x;s.y=impact.type==='building'?impact.y:Math.max(impact.y,impact.surface+RUNWAY.ground);s.z=impact.z;s.autoPilot=false;s.impact={...impact,time:s.time};
    fail(s,impact.obstacleKind==='vehicle'?'撞击车辆':impact.obstacleKind==='bridge'?'撞击高架道路':impact.obstacleKind==='tree'?'撞击树木':impact.type==='building'?'撞击建筑':impact.type==='water'?'撞击水面':'撞击地形',impact.obstacleKind==='vehicle'?'飞机已在车辆接触位置停止。注意地面道路，保持安全间隔。':impact.obstacleKind==='bridge'?'飞机已在高架道路接触位置停止。注意前方障碍，保持安全高度并提前响应 TERRAIN / PULL UP。':impact.obstacleKind==='tree'?'飞机已在树木接触位置停止。注意前方障碍，保持安全高度并提前响应 TERRAIN / PULL UP。':impact.type==='building'?'飞机已在建筑接触位置停止。注意前方障碍，保持安全高度并提前响应 TERRAIN / PULL UP。':s.airportId!=='training'?'飞机已在接触位置停止。提前响应 TERRAIN / PULL UP，按导航航线飞行；脱离地形前，避障优先于恢复许可高度。':'飞机已在接触位置停止。提前响应 TERRAIN / PULL UP，按海侧航线飞行；脱离地形前，避障优先于恢复许可高度。');return;
  }
  updateVisualReferences(s);
  updateExpandedRoute(s,{emit,checkpoint:saveCheckpoint});
  updateNavigation(s);
  if(s.mode==='takeoff'&&s.airborne&&!s.landed)s.phase=s.airline?.navigation.kind==='enroute'?(s.airline.descentStarted?'descent':'enroute'):'climb';
  s.maxAltitude=Math.max(s.maxAltitude,s.y-RUNWAY.ground);
  if(s.cx780){
    advanceCx780(s,dt,{checkpoint:saveCheckpoint,emit});
    if(s.airborne)updateTerrainAwareness(s,dt,emit);
    updateRadio(s);return;
  }
  const geometric=geometryGroundContact(s),contactHeight=geometric?wheelSupportHeight(s):RUNWAY.ground;
  if(geometric&&!groundActive(s)&&bodyGroundContact(s)&&Math.abs(s.x)<RUNWAY.width/2&&s.z<=5&&s.z>=-RUNWAY.length){fail(s,'机体擦地','减小俯仰和坡度，确认起落架放下；机体、短舱和翼尖必须保持净空。');return;}
  // A rotating geometry-v1 aircraft may still be supported by its tyres.
  if(geometric&&s.mode==='takeoff'&&!s.landed&&s.airborne&&s.y<=contactHeight&&s.velocity.y>=0&&s.forces.y>0&&s.gearPosition>.98){s.y=contactHeight;s.airborne=false;s.velocity.y=0;}
  const geometricTouchdown=geometric&&s.airborne&&s.y<=contactHeight&&Math.abs(s.x)<RUNWAY.width/2&&s.z<=5&&s.z>=-RUNWAY.length;
  if((s.runwayContact?.touchdown||geometricTouchdown)&&!s.result){
    if(geometricTouchdown)s.y=contactHeight;
    const contact=s.runwayContact?.touchdown??{time:s.time,descent:Math.abs(s.verticalSpeed),surface:{}};
    const onRunway=Math.abs(s.x)<RUNWAY.width/2&&s.z<=5&&s.z>=-RUNWAY.length;
    s.touchdown={manual:!s.autoPilot,time:contact.time,descent:contact.descent,part:contact.part,position:contact.position,normal:contact.surface.normal,impulse:contact.impulse,offset:Math.abs(s.x),z:s.z,speed:s.speed,pitch:s.pitch,gearPosition:s.gearPosition,flapPosition:s.flapPosition,configurationPosition:configurationPosition(s),checklistConfirmed:s.landingChecklistConfirmed,visualReferences:s.systems.visualReferences};
    if(!onRunway)fail(s,'偏离跑道','按航向道修正方向，在跑道范围内接地；无法稳定时选择复飞。');
    else if((s.levelId&&Math.abs(Math.atan2(Math.sin(s.yaw),Math.cos(s.yaw)))>20*RAD)||(s.levelId&&Math.abs(s.airData.beta)>15*RAD))fail(s,'接地方向偏差过大','拉平时小幅修正机头方向和侧滑，在跑道方向接地。');
    else if(s.gearPosition<.98)fail(s,'起落架未到位',is747(s)?'提前放下起落架，确认五绿灯后再着陆。':'提前放下起落架，确认三绿灯后再着陆。');
    else if(contact.descent>6.5||Math.abs(s.roll)>.23)fail(s,'接地过重','在 30 英尺附近轻按 ↓ 后拉拉平，控制下降率和坡度。');
    else if(geometric&&s.pitch>.23)fail(s,'抬头过大','拉平时使用小幅后拉，避免机尾擦地。');
    else{s.airborne=false;s.landed=true;s.phase='rollout';if(geometric){s.verticalSpeed=0;s.velocity.y=0;}s.autoPilot=false;refreshAirData(s);
      if(s.ci605?.story)startRollout(s);
      if(s.ci605)startCi605Roll(s);
      if(!s.kaiTak)queueRadio(s,'touchdown');
      emit(s,s.mission?.kind==='dual-glide'?'主轮接地 · 保持方向，按住空格制动':'主轮接地 · IDLE · 反推与刹车','Touchdown');}
    // A rejected wheel contact still has measured touchdown evidence.
    if(s.ci605?.story&&s.result)startCi605Roll(s);
  }
  if(!s.ci605?.story&&!groundActive(s)&&!s.airborne&&s.airData.groundSpeed>3&&Math.abs(s.x)>RUNWAY.width/2)fail(s,'滑出跑道','小幅操纵方向保持中心线，使用刹车减速。');
  if(!s.ci605?.story&&!groundActive(s)&&!s.airborne&&s.z< -RUNWAY.length&&s.airData.groundSpeed>8)fail(s,'冲出跑道','及时收至 IDLE，确认扰流板、自动刹车或反推工作。');
  if(s.landed&&!s.ci605?.excursion&&!s.goAround&&!s.result&&!taxiInActive(s)&&!emergencyLanding(s)){
    if(s.airline?.arrivalReached||s.airline?.cruiseSkipped){
      if(initializeTaxiIn(s,scoreLanding(s))){
        dispatch();
        groundCheckpoint(s,'着陆完成 · 手动脱离跑道');
      }
    }
    else if(s.airData.groundSpeed<.6){s.velocity.x=s.velocity.z=0;refreshAirData(s);s.result={success:true,title:'平安落地',detail:s.gates.some(g=>!g.passed)?'已停稳。下次在稳定检查点前完成构型与速度调整。':'从进近、构型检查到接地停稳，你完成了整段飞行。',score:scoreLanding(s)};}
  }
  if(s.mode!=='landing'||s.route?.active&&!s.route.inFinal||s.landed||s.result)resetApproachMonitor(s);
  if(s.goAround&&!s.result){
    s.phase='goaround';s.warning='';
    if(s.verticalSpeed>.5&&!s.positiveClimbCalled&&!holdConfiguration(s)){s.positiveClimbCalled=true;emit(s,s.kaiTak?'正爬升 · A 接通 CMD，U 接通自动油门':'正爬升 · G 收起落架','Positive climb','action');}
    const targetRA=s.selectedAltitude-30;
    if(!requiresLanding(s)&&(!s.levelId||s.mission.kind==='landing')&&radioAltitude(s)>=targetRA&&s.verticalSpeed>-.5&&s.gearPosition<.02&&s.flapPosition<=departureLimit(s)+.05&&s.speed*KT>=150){
      s.result={success:true,title:'复飞成功',detail:'你选择了重新建立进近，完成爬升、收轮和构型调整。',score:s.gates.some(g=>!g.passed)?100:95};
    }
  }else if(s.mode==='landing'&&!s.result&&(!s.route?.active||s.route.inFinal))updateApproach(s,dt);
  else if(s.mode==='takeoff'&&s.airborne&&!s.result){
    s.warning=s.speed*KT<120?'速度偏低 · 增加推力':'';
    if(!s.levelId&&radioAltitude(s)>500)s.result={success:true,title:'起飞成功',detail:s.gearPosition>.02?'已稳定爬升。下次离地后收起起落架。':'客机已建立爬升，起落架已收起。',score:s.gearPosition>.02?85:100};
  }
  if(s.landed&&s.noseWheelDown&&s.cabin.noseAt===null)s.cabin.noseAt=s.time;
  if(s.kaiTak&&!s.ci605?.story&&s.goAround&&!s.result)updateKaiTakReturn(s,saveCheckpoint);
  updateRecovery(s,dt,{emit,checkpoint:saveCheckpoint});
  afterLevelPhysics(s,dt,previous,saveCheckpoint,emit);updateAirline(s,dt,{checkpoint:saveCheckpoint});
  updateTerrainAwareness(s,dt,emit);if(!s.kaiTak&&!airExercise(s))updateATC(s,dt);updateRouteProtection(s,dt);
  if(s.ci605)updateCi605Roll(s,clearRadioEvents);
  if(s.ci605?.story){
    if(s.result?.physicalSuccess){
      const score=s.result;s.result=null;
      beginStandTaxi(s,score);
      if(s.ci605.taxi)saveCheckpoint(s,'脱离跑道');
    }
    updateStory(s,dt);
  }
  updateRadio(s);
  if(!s.kaiTak)observeEmergency(s,dt,queueRadio);
  if(s.stallWarning.active)s.warning='STALL · 失速警告 · 前推侧杆降低迎角';else if(s.warning.startsWith('STALL'))s.warning='';
}
export function getInstruction(s,taskVisible=false){
 if(s.ci605?.taxi&&!s.result)return '副驾驶滑行至 21 号机位 · 空格制动，松开继续';
 if(s.taca110)return s.stallWarning?.active?'STALL':s.warning||'TACA 110 · MANUAL';
 if(s.cx780)return s.result?.title||s.warning||'VHHH · RWY 07L';
 if(!s.result&&s.flightEnvelope?.conditions.length&&!s.stallWarning?.active&&!s.terrain?.level)return s.flightEnvelope.conditions[0].label;
 if(s.af447)return af447Instruction(s);
 if(s.sichuan)return sichuanInstruction(s);
 if(s.qf32)return qf32Instruction(s);
  if(s.result)return s.result.title;
  if(isHistorical(s))return historicalInstruction(s);
  const groundHint=groundInstruction(s,taskVisible);if(groundHint)return groundHint;
  if(s.stallWarning?.active)return 'STALL · 失速警告 · 前推侧杆降低迎角';
  if(s.kaiTak&&!s.goAround&&s.airborne&&(s.terrain?.level!==2||s.alerts?.items.some(a=>a.sound==='windshear')))return kaiTakInstruction(s);
  if(s.terrain?.level===2)return s.engines.every(e=>e.status!=='running')?'PULL UP · 前方地形，无动力转向可达低地':'PULL UP · 地形危险，推至 TOGA、↓ 后拉爬升并避开山体';
  if(s.terrain?.level===1)return 'TERRAIN AHEAD · 前方地形升高，检查航线与净空';
  if(s.stallWarning?.level===1)return '迎角接近上限 · 减小后拉，注意速度';
  if(s.cx780)return s.warning||'VHHH · RWY 07L';
  if(s.ural178)return s.warning||(s.messageUntil>s.time?s.message:'U6 178 · '+s.ural178.stage.toUpperCase());
  const eventHint=eventInstruction(s);if(eventHint)return eventHint;
  if(s.routeProtection?.warning&&!s.routeProtection.suspended)return taskVisible?'按 ND 修正航迹':`航路偏离 ${(s.routeProtection.distance/1000).toFixed(1)} km · 按 ND 修正航迹`;
  if(s.kaiTak&&s.goAround)return kaiTakInstruction(s);
  if(s.atc?.deviation&&s.atc.seconds>=6)return '空管提醒 · '+s.atc.deviation.text;
  const airlineHint=airlineInstruction(s,taskVisible);if(airlineHint)return airlineHint;
  const missionHint=levelInstruction(s);if(missionHint)return missionHint;
  if(s.warning)return s.warning;
  if(s.messageUntil>s.time)return s.message;
  if(s.goAround){
    if(s.landed){if(s.brake)return '触地复飞 · 松开空格 / 刹车按钮，保持跑道方向';if(s.speed*KT<aircraftDefinition(s).operations.rotationSpeedKt)return `触地复飞 · TOGA 加速，保持中线，${aircraftDefinition(s).operations.rotationSpeedKt} kt 后再抬轮`;return s.pitch>.19?'保持约 12° 姿态，等待离地 · 正爬升后再收轮':'触地复飞 · ↓ 后拉抬轮，离地正爬升后 G 收轮';}
    if(s.verticalSpeed<1)return 'TOGA · 后拉侧杆，跟随 SRS 爬升指引';
    if(s.gear)return '正爬升 · G 收起落架';
    if(s.flaps>departureLimit(s)&&!flapsJammed(s))return 'Shift + F 逐档收襟翼，保持爬升';
    if(thrustDetent(s)==='TOGA'&&radioAltitude(s)>s.goAroundStartAltitude+300)return '选择 CL 档 · A/THR 控速，继续爬升';
    if(s.touchAndGo?.active&&s.touchAndGo.coastalTurn)return s.airportId!=='training'?`触地复飞 · 按 FD 左转，继续爬升至 ${s.selectedAltitude} ft`:`触地复飞 · 按 FD 左转海侧，继续爬升至 ${s.selectedAltitude} ft`;
    return `保持复飞航向，继续爬升至 ${s.selectedAltitude} ft`;
  }
  if(s.ci605&&s.landed)return '保持中线，刹车至完全停稳';
  if(s.landed){if(s.throttle>aircraftDefinition(s).thrust.idleThreshold)return '接地 · 推力杆收到 IDLE';if(!s.spoilersDeployed)return 'B 预位扰流板 · 空格刹车';if(!s.reverse&&s.speed*KT>70&&s.engines.some(e=>e.status==='running'))return 'V 开启反推，保持跑道中心';return s.speed*KT<70&&s.reverse?'低于 70 kt · V 收反推，继续制动':'保持中线，刹车至完全停稳';}
  if(taskVisible&&s.mode==='takeoff'&&!s.airborne&&!s.flaps&&s.throttle<.87&&!flapsJammed(s))return '按 F 设置起飞襟翼，再加推力';
  if(s.mode==='takeoff'){if(s.airborne)return s.gear?'正爬升 · G 收起落架':'松键回杆，保持爬升';return s.speed*KT<aircraftDefinition(s).operations.rotationSpeedKt?'推力杆 FLX / TOGA · 保持跑道中心':s.pitch>(aircraftDefinition(s).operations.rotationPitchRad??.19)?(aircraftDefinition(s).operations.rotationPitchRad?'松键保持当前姿态 · 等待离地':'松键保持约 12° 姿态 · 等待离地'):`达到起飞速度 · 按 ↓ 后拉至约 ${Math.round((aircraftDefinition(s).operations.rotationPitchRad??(12*RAD))/RAD)}°`;}
  const ra=radioAltitude(s),nm=s.z/NM;
  if(ra<30)return s.throttle>aircraftDefinition(s).thrust.idleThreshold?'轻按 ↓ 拉平 · 推力收到 IDLE':'保持拉平姿态，准备主轮接地';
  if(ra<200)return '手动操纵 · 跟随指引，30 英尺开始拉平';
  if(s.airline&&!s.systems.ils.localizer)return 'ILS 已丢失 · 目视手飞对正；无法稳定时点击复飞';
  if(s.levelId==='ils-approach'){
    if(s.gates.some(g=>!g.passed))return '稳定检查未通过 · 点击复飞后重新进近';
    if(s.landingChecklistConfirmed&&s.locCaptured&&s.gsCaptured)return ra>1000?'保持 LOC / G/S · 准备 1000 ft 稳定检查':ra>500?'保持稳定 · 准备 500 ft 检查':'双门通过 · 200 ft 手动接管';
  }
  if(!s.apprArmed)return 'I / APPR 预位进近 · 按指引截获 ILS';
  if(s.levelId==='ils-approach'&&s.arrival?.start==='late'&&!s.mission.recovery&&!s.locCaptured)return '切入过晚，距离不足 · 点击复飞再进近';
  if(!s.locCaptured)return s.ilsCapture?.reason||'跟随横向指引，截获航向道';
  if(!s.gsCaptured&&s.glideDeviation>.14)return s.ilsCapture?.reason||'高于下滑道 · 延长航迹或复飞';
  const steps=aircraftDefinition(s).flaps.approachSteps;
  if(steps&&!flapsJammed(s)){
    const target=Math.min(s.landingConfig,nm<4?s.landingConfig:nm<5?steps[1]:nm<8?steps[0]:0);
    if(s.flaps<target)return `F 放襟翼 CONF ${flapLabels(s)[target]}`;
  }
  if(!steps&&nm<8&&!s.systems.flapsJammed&&s.flaps<2)return 'F 放襟翼 CONF 2 · 自动推力按构型减速';
  if(nm<6&&!s.gear)return is747(s)?'G 放下起落架 · 等待五绿灯':'G 放下起落架 · 等待三绿灯';
  if(!steps&&nm<5&&!s.systems.flapsJammed&&s.flaps<3)return 'F 放襟翼 CONF 3';
  if(!steps&&nm<4&&!s.systems.flapsJammed&&s.flaps<s.landingConfig)return `F 放襟翼 CONF ${flapLabels(s)[s.landingConfig]}`;
  if(nm<4&&!s.spoilersArmed)return 'B 预位地面扰流板';
  if(nm<4&&s.autoBrake==='OFF'&&!s.systems.autoBrakeUnavailable)return 'M 选择自动刹车 LOW / MED';
  if(nm<4&&!s.landingChecklistConfirmed)return '确认构型到位，完成着陆检查';
  return s.gsCaptured?'ILS 已建立 · 保持航迹与目标速度':'保持高度，从下方截获下滑道';
}

// Browser time is accumulated into fixed 100 Hz simulation ticks. The remainder
// is checkpointed along with physics, so replay does not depend on render FPS.
export function advanceSimulation(s,input,elapsed,options){
  if(s.result||!Number.isFinite(elapsed)||elapsed<=0)return;
  s.clock.accumulator+=Math.min(elapsed,.5);
  const airport=s.airportId;
  const cut=s.ci605?.story?.cut;
  while(s.clock.accumulator>=.01-1e-10&&!s.result){
    s.clock.accumulator-=.01;
    const event=advanceFlight(s,input,.01,options);
    options?.onStep?.(s,input);
    // Don't carry an accelerated frame or its controls across a cut.
    if(event==='cruise-transition'||cut!==s.ci605?.story?.cut){
      s.clock.accumulator=0;
      return event==='cruise-transition'?event:'ci605-transition';
    }
    if(s.airportId!==airport)return 'airport-handoff';
  }
  if(s.result)s.clock.accumulator=0;
}
