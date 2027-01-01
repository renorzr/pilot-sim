import {Opening,Holding,PracticeGuide} from './history/ci605/Story.jsx';
import {finishCi605Return} from './flight.js';
import {rememberDispatch,recoverDispatch} from './missions/dispatch-recovery.js';
import {createRecorder} from './diagnostics/recorder.js';
import {DownloadSimple} from '@phosphor-icons/react';
import {skipUralRescue} from './history/ural178/rescue.js';
import {RadioCaption} from './comms/RadioCaption.jsx';
import {GameIcon} from './BrandMark.jsx';
import {flightInput} from './sim/input.js';
import {preloadTacaSpeech} from './history/taca110/media.js';
import {TacaPanel} from './history/taca110/Panel.jsx';
import {Cx780Panel} from './history/cx780/Panel.jsx';
import {toggleCx780Park,toggleCx780SpeedBrake} from './history/cx780/runtime.js';
import {selectEngineMaster} from './history/cx780/propulsion.js';
import {createCx780StopMedia} from './history/cx780/media.js';
import {Af447Panel} from './history/af447/Panel.jsx';
import {preloadAf447Speech} from './history/af447/media.js';
import{incapacityVisual}from'./history/sichuan/incapacitation.js';
import{SichuanWindshield}from'./history/sichuan/Windshield.jsx';
import{SichuanMaskTask}from'./history/sichuan/MaskTask.jsx';
import{pauseMask}from'./history/sichuan/oxygen.js';
import{sichuanSymptoms}from'./history/sichuan/environment.js';
import {SichuanPanel,SichuanVision}from'./history/sichuan/Panel.jsx';
import {sichuanMask,requestSichuanSkip,commitSichuanSkip,canSichuanAccelerate}from'./history/sichuan/runtime.js';
import {exteriorAllowed}from'./history/sichuan/oxygen.js';
import {preloadSichuanSpeech}from'./history/sichuan/media.js';
import {Qf32Panel}from'./history/qf32/Panel.jsx';
import {preloadQf32Speech}from'./history/qf32/media.js';
import {preloadHistoricalSpeech} from './history/media.js';
import {createHistoricalRescue,historicalPresentationVisual,historicalPresentationView,skipHistoricalPrelude} from './history/presentation.js';
import {advanceRescueMedia,preloadRescueAudio,switchRescueLanguage,rescueLine} from './history/rescue-media.js';
import {HistoricalPresentationOverlay} from './history/PresentationOverlay.jsx';
import {createFailurePrelude,advanceFailurePrelude,finishFailurePrelude,pauseFailurePrelude,failureStatus,failureKind,preloadFailureAudio,switchFailureLanguage} from './failure/presentation.js';
import {FailureOverlay} from './failure/FailureOverlay.jsx';
import {HistoryPanel} from './history/HistoryPanel.jsx';
import {loadHistoricalProgress,recordHistoricalResult,saveHistoricalProgress} from './history/progress.js';
import {prepareReplayScenery,revealReplayFrame} from './replay/replay-scenery.js';
import {FlightRecording} from './replay/flight-recording.js';
import {aircraftIdentity} from './aircraft/catalog.js';
import {aircraftSelectionAvailable} from './missions/aircraft-selection.js';
import {REPLAY_FADE_SECONDS,createReplay,replayOpacity,advanceReplay,changeReplayClip,replayStatus} from './replay/highlights.js';
import {ReplayControls} from './replay/ReplayControls.jsx';
import {createCloudQuality} from './views/dynamic-clouds.js';
import {createAirportWorldManager}from './views/airport-world-manager.js';
import {arrivalTimeOfDay} from './missions/arrival-state.js';
import {createDestinationPreview,canPrepareDestination}from './views/destination-preparation.js';
import {createCruiseTransition,advanceCruiseTransition,commitCruiseTransition,cruiseVisualFlight}from './views/cruise-transition.js';
import {LoadingProgress}from './LoadingProgress.jsx';
import {AutopilotStatus,ViewSelector,ExternalView} from './ExternalView.jsx';
import {FlightViews,setViewMode,orbitView,zoomView,resetView,resetCameraTransition} from './views/view-state.js';
import {activeView,onApron,createAirportPresentation,advanceAirportPresentation,finishAirportPresentation,airportPresentationActive}from './views/airport-presentation.js';
import {airlineRetryOptions,arrivalPreview,canSkipCruise} from './missions/airline.js';
import {Clearance} from './TaskPanel.jsx';
import {FlightJourneyPanel} from './FlightJourneyPanel.jsx';
import {GroundPanel,GroundPermission,PushbackPanel} from './GroundPanel.jsx';
import {groundActive,groundFrozen,airportIntro,skipAirportIntro} from './missions/ground.js';
import {useCallback,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {AirplaneLanding,AirplaneTakeoff,ArrowCounterClockwise,ArrowsOut,CheckCircle,Info,Keyboard,ListChecks,SquaresFour,Pause,Play,SpeakerHigh,SpeakerSlash,Warning,X} from '@phosphor-icons/react';
import {is747,linkedLever} from './aircraft/b747-controls.js';
import {setLever,skipUralDeparture,createFlight,adjustStick,centerStick,getInstruction,radioAltitude,stepFlaps,toggleGear,toggleAP,toggleApproach,setDetent,cycleAutoBrake,toggleReverse,confirmChecklist,restoreCheckpoint,acknowledgeLevel,confirmAction,toggleAutoThrust} from './flight.js';
import {createWorld} from './world.js';
import {EntryTransition} from './EntryTransition.jsx';
import {boardingSource} from './audio/boarding-announcement.js';
import {EngineAudio} from './audio.js';
import {CockpitInstruments} from './CockpitInstruments.jsx';
import {FCU,AircraftControls} from './aircraft/cockpits.jsx';
import {flapIndication} from './aircraft/flaps.js';
import {ProcedurePanel,Briefing,ConfigurationControls} from './CockpitPanels.jsx';
import kaiTakManifest from './history/kai-tak/manifest.json';
import {toggleWiper} from './history/kai-tak/approach.js';
import {CockpitFrame} from './views/CockpitFrame.jsx';
import {applyCockpitLighting} from './views/cockpit-lighting.js';
import {StickReadout,TouchStickReadout} from './StickReadout.jsx';
import {FastForwardButton} from './FastForwardButton.jsx';
import {advanceAtRate} from './sim/time-acceleration.js';
import {createFlightClock,watchFlightActivity} from './flight-activity.js';
import {createFrameLoop} from './sim/frame-loop.js';
import {sampleCabinMotion} from './sim/cabin-motion.js';
import {windReadout} from './sim/weather.js';
import {readLogbook,logStart,logResult} from './missions/logbook.js';
import {dispatchAvailability} from './missions/aircraft-selection.js';
import {HomeMenu} from './HomeMenu.jsx';
import {MenuButton,MenuDialog,PauseMenu} from './MenuComponents.jsx';
import {LevelResult} from './Levels.jsx';
import {trainingSelection,entryBrand} from './missions/menu-catalog.js';
import {playableLevel,flightLevel,nextLevel} from './missions/catalog.js';
import {loadProgress,saveProgress,recordResult,recommendedLevel,loadTrainingSelection,saveTrainingSelection} from './missions/progress.js';
import {useLanguage} from './i18n/hooks.js';
import {getLanguage,setLanguage,missingTranslations} from './i18n/index.js';
import {hasHistoricalRadio,isGatePreparation,matchesRadioPlayback,holdRadioForPlayback,setRadioLanguage} from './comms/radio.js';
import {siteUrl} from './urls.js';
import {runwayHeading,airportOf,airportBaseId} from './airports/registry.js';

const localStorageSafe=()=>{try{return window.localStorage;}catch{return null;}};
function AlertButton({state,act}){
 const visible=state.alerts?.items.filter(v=>!v.acknowledged||state.flightEnvelope?.conditions.some(c=>c.key===v.key))??[];
 if(!visible.length)return null;
 const config=visible.filter(v=>v.configuration),other=visible.filter(v=>!v.configuration);
 const quiet=config.length>0&&config.every(v=>v.silenced);
 const tone=config.find(v=>v.sound==='master'||v.sound?.endsWith('Horn'));
 const title=tone?.sound==='master'?(state.airborne?'ECAM · MASTER WARN · L/G':'ECAM · MASTER WARN · T.O CONFIG'):
  tone?.sound==='takeoffHorn'?'TAKEOFF CONFIG · 间歇喇叭':tone?'LANDING GEAR · 持续喇叭':'GPWS';
 const ack=()=>act(s=>{
  // A click on a disappearing configuration warning cannot acknowledge the next fault.
  if(s.alerts?.items.some(v=>!v.acknowledged&&(config.length?config:visible).some(c=>c.id===v.id)))confirmAction(s);
 });
 return <button key={visible.map(v=>v.id).join(',')} className={`aural-ack ${config.length?'configuration-warning ':''}${config.length||state.flightEnvelope?.conditions.some(v=>v.level==='warning')?'envelope-warning':''}`}
  onClick={ack} aria-label={config.length?'仅抑制当前构型告警重复声音':'确认并消除告警声音'}>
  {config.length>0&&<strong>{title} · {config.map(v=>v.label).join(' · ')}</strong>}
  {other.length>0&&<span>{other.map(v=>v.label).join(' · ')} · </span>}
  {quiet?'构型重复声音已抑制':config.length?'抑制重复声音 / C':'确认告警 / C'}
 </button>;
}

// Pointer activation has finished by click. Keep native pointer capture, Tab
// traversal and Enter activation intact until flight takes the keyboard back.
function releaseGameFocus(){
  const active=document.activeElement;
  if(active?.closest('.stage, .touch-controls'))active.blur();
}

// Only touch flight groups these overlays into independent scroll regions.
function FlightRegion({active,className,children}){
  return active?<div className={className}>{children}</div>:children;
}

export function App(){
  const airlineDraft=useRef(null);
  const language=useLanguage();
  const[touch,setTouch]=useState(()=>window.matchMedia('(pointer: coarse)').matches);
  const [touchPanel,setTouchPanel]=useState(null);
  const togglePanel=name=>setTouchPanel(current=>current===name?null:name);
  const scenery=useRef(null),flight=useRef(null),keys=useRef(new Set()),brakePointerId=useRef(null),running=useRef(false),sound=useRef(null),pointerStick=useRef(null),rate=useRef(1),rateOrigin=useRef(null),lastSpoken=useRef(0);
  const [clock]=useState(()=>createFlightClock());
  const [views]=useState(()=>new FlightViews());
  const viewMode=views.selected.mode,temporary=!!views.temporary;
  const displayedView=useCallback(()=>activeView(flight.current,views.current),[views]);
  const [externalInstruments,setExternalInstruments]=useState(true),cameraPointers=useRef(new Map());
  const[historyProgress,setHistoryProgress]=useState(()=>loadHistoricalProgress(localStorageSafe()));
  const catalogViews=useRef({saveTrainingSelection:id=>saveTrainingSelection(localStorageSafe(),id)});
  const [recovered]=useState(()=>recoverDispatch(createFlight,airlineDraft));
  const [firstMenu,setFirstMenu]=useState(!recovered);
  const [logbook,setLogbook]=useState(()=>readLogbook(localStorageSafe()));
  const [selectionError,setSelectionError]=useState('');
  const[progress,setProgress]=useState(()=>loadProgress(localStorageSafe())),[showLevels,setShowLevels]=useState(!recovered);
  if(!flight.current){
    const selected=trainingSelection(recommendedLevel(progress),{selected:loadTrainingSelection(localStorageSafe())});
    catalogViews.current.training={selected,detail:0};
    flight.current=recovered??createFlight(null,{levelId:selected});
  }
  const recording=useRef(null),replay=useRef(null),levelsVisible=useRef(showLevels);
  if(!recording.current){recording.current=new FlightRecording();if(!flight.current.historical&&!flight.current.qf32&&!flight.current.sichuan||flight.current.mission.practice)recording.current.observe(flight.current);}
  const[resultPanel,setResultPanel]=useState(true),[replayState,setReplayState]=useState(null);
  const cx780Stop=useRef(null),[cx780Caption,setCx780Caption]=useState(null);
  const clearCx780Stop=useCallback(()=>{if(!cx780Stop.current)return;cx780Stop.current=null;sound.current?.stopRescue();setCx780Caption(null);},[]);
  const failure=useRef(null),failureCounts=useRef(new Map()),[failureState,setFailureState]=useState(null);
  levelsVisible.current=showLevels;
  const worldManager=useRef(null),cruise=useRef(null),cutsceneOverlay=useRef(null);
  const [radioError,setRadioError]=useState(false);
  const[cruiseFrame,setCruiseFrame]=useState(null),[prefetchProgress,setPrefetchProgress]=useState(null);
  const presentation=useRef(undefined),startedRef=useRef(false);if(presentation.current===undefined)presentation.current=createAirportPresentation(flight.current);
  const[presenting,setPresenting]=useState(()=>!!presentation.current?.active);
  const[state,setState]=useState(()=>({...flight.current})),[playing,setPlaying]=useState(false),[started,setStarted]=useState(false),[loaded,setLoaded]=useState(false),[error,setError]=useState(recovered?'页面在载入期间重新打开，请重试此航班。':''),[muted,setMuted]=useState(false),[help,setHelp]=useState(false),[showProcedure,setShowProcedure]=useState(true),[timeScale,setTimeScale]=useState(1);
  const [diagnostics]=useState(()=>createRecorder(()=>({
    s:flight.current,rate:rate.current,seed:recording.current.seed,replay:replay.current,
    screen:levelsVisible.current?'menu':replay.current?'replay':running.current?'flight':startedRef.current?'pause':'briefing',
  })));
  useLayoutEffect(()=>diagnostics.listen(window),[diagnostics]);
  const exportDiagnostics=diagnostics.exportNow;
  useLayoutEffect(()=>{
    if(recovered)diagnostics.mark('interrupted',recovered.airportId);
  },[diagnostics,recovered]);
  useLayoutEffect(()=>{
    rememberDispatch(!showLevels&&!started?flight.current:null,airlineDraft.current?.dispatch?.settings);
    diagnostics.mark(showLevels?'menu':started?'start':'briefing',flight.current.airportId);
  },[diagnostics,showLevels,started,state.levelId,state.landingConfig]);
  const lastStart=useRef(null);
  useEffect(()=>{
    if(!started||lastStart.current===recording.current)return;
    lastStart.current=recording.current;
    setLogbook(logStart(localStorageSafe(),logbook,flight.current));
  });
  const paused=started&&!playing&&!state.result;
  const flightPaused=useCallback(()=>startedRef.current&&!running.current&&!flight.current.result,[]);
  const spaceHandled=useRef(false);
  const pressedButtons=useRef(new WeakSet());
  const [inputReset,setInputReset]=useState(0);
  const releaseInputs=useCallback(()=>{
    keys.current.clear();
    brakePointerId.current=null;
    pointerStick.current=null;
    cameraPointers.current.clear();
    if(!flight.current.result)centerStick(flight.current);
    pressedButtons.current=new WeakSet();
    // Detach native range inputs so a captured drag cannot follow us into a new session.
    setInputReset(n=>n+1);
  },[]);
  const releaseControls=useCallback(()=>{
    views.releaseExterior();
    releaseInputs();
  },[views,releaseInputs]);
  const[loadingProgress,setLoadingProgress]=useState({stage:'assets',percent:0});
  const[fastForwardReset,setFastForwardReset]=useState(0);
  const[cabinScale,setCabinScale]=useState(()=>{try{const v=localStorageSafe()?.getItem('pilot-sim.cabin-motion');if(v!==null&&v!==undefined&&[0,.35,1].includes(Number(v)))return Number(v);}catch{}return window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:1;}),cabinScaleRef=useRef(cabinScale),cockpitRig=useRef(null),cockpitTrim=useRef(null),lastMotion=useRef(null);
  const [cloudLimit,setCloudLimit]=useState(()=>{
    try{if(localStorageSafe()?.getItem('pilot-sim.cloud-quality')==='low')return 'low';}catch{}
    return 'medium';
  });
  const [cloudQuality]=useState(()=>createCloudQuality(cloudLimit));
  function cycleClouds(next=cloudLimit==='medium'?'low':'medium'){
    cloudQuality.setLimit(next);setCloudLimit(next);
    try{localStorageSafe()?.setItem('pilot-sim.cloud-quality',next);}catch{}
  }
  function cycleCabin(next=cabinScale===1?.35:cabinScale===.35?0:1){if(cruise.current?.active)return;cabinScaleRef.current=next;setCabinScale(next);try{localStorageSafe()?.setItem('pilot-sim.cabin-motion',String(next));}catch{}}
  const publish=useCallback(()=>setState({...flight.current}),[]);
  useEffect(()=>{
    setRadioLanguage(flight.current,language);
    if(cruise.current?.active)setRadioLanguage({radio:cruise.current.radio,time:cruise.current.source.time+cruise.current.elapsed},language);
    if(presentation.current?.visual)setRadioLanguage(presentation.current.visual,language);
    const rescue=cx780Stop.current??presentation.current;
    if(switchRescueLanguage(rescue,language,sound.current?.rescuePlaybackState())){
      sound.current?.prepareRescue(rescue);
      if(rescue.kind==='cx780-stop')setCx780Caption(rescueLine(rescue));
    }
    if(switchFailureLanguage(failure.current,language,sound.current?.failurePlaybackState())){
      sound.current?.prepareFailure(failure.current);
      setFailureState(failureStatus(failure.current));
    }
    publish();
  },[language,publish]);
  useEffect(()=>{preloadTacaSpeech(flight.current);preloadAf447Speech(flight.current);preloadHistoricalSpeech(flight.current);preloadQf32Speech(flight.current);preloadSichuanSpeech(flight.current);},[state.levelId,language]);
  useEffect(()=>{preloadRescueAudio(flight.current);},[state.levelId,language]);
  useEffect(()=>{if(!showLevels)preloadFailureAudio(flight.current);},[showLevels,state.levelId,language]);
  const resetRate=useCallback(()=>{rate.current=1;rateOrigin.current=null;setTimeScale(1);setFastForwardReset(n=>n+1);},[]);
  const handleAirportChange=useCallback(({continuous=false}={})=>{
    if(continuous){
      const worlds=worldManager.current,pose=worlds?.current()?.view.relativeCamera?.(),next=worlds?.useAirport(flight.current.airportId,{retainPrevious:true});
      next?.view.seedContinuousCamera?.(pose,flight.current,flight.current.airline.frameHandoff.angle,displayedView());setLoaded(worlds.ready());setError('');return;
    }
    resetCameraTransition(views.selected);setLoaded(false);setLoadingProgress({stage:'assets',percent:0});setError('');
    lastSpoken.current=0;resetRate();sound.current?.resetSpeech();
    releaseControls();
    worldManager.current?.useAirport(flight.current.airportId);
  },[resetRate,releaseControls,displayedView,views]);
  const beginCruise=useCallback((s=flight.current,options={})=>{
    if(!running.current||cruise.current?.active)return false;
    if(!canSkipCruise(s))return false;centerStick(s);
    const next=createCruiseTransition(s,options);if(!next)return false;
    cruise.current=next;scenery.current?.parentElement?.classList.add('cruise-active');resetRate();releaseControls();
    releaseGameFocus();sound.current?.resetSpeech();sound.current?.start().catch(()=>{});lastSpoken.current=s.calloutSequence;
    worldManager.current?.prefetch(s.airline.destination);
    setCruiseFrame({phase:next.phase,elapsed:0,opacity:0,committed:false,radio:null});publish();return true;
  },[resetRate,publish,releaseControls]);
  const setHeldRate=useCallback(value=>{
    if(cruise.current?.active)return;
    if(value!==1&&(!running.current||flight.current.historical||flight.current.af447||!canSichuanAccelerate(flight.current)))return;
    rate.current=[1,2,4,8].includes(value)?value:1;rateOrigin.current=rate.current>1?'hold':null;setTimeScale(rate.current);
  },[]);
  const updatePlaying=useCallback((next,background=false)=>{
    clock.reset(background);
    if(background)flight.current.clock.accumulator=0;
    running.current=next;setPlaying(next);releaseControls();
    if(!next){pauseMask(flight.current);if(failure.current?.active){pauseFailurePrelude(failure.current,sound.current?.failurePlaybackState());setFailureState(failureStatus(failure.current));}resetRate();setState({...flight.current});sound.current?.cancelSpeech();}
  },[clock,resetRate,releaseControls]);
  useLayoutEffect(()=>{
    if(!playing||state.result)return;
    return watchFlightActivity(window,()=>{
      if(running.current)updatePlaying(false,true);
    });
  },[playing,state.result,updatePlaying]);
  function resumeFlight(){
    if(document.hidden||!clock.suspended)return;
    updatePlaying(true);
    sound.current?.start().catch(()=>{});
  }
  // Closing a native dialog can restore its trigger during React cleanup.
  // Include retries that resume at a checkpoint without changing playing.
  useLayoutEffect(()=>{
    if(playing&&!showLevels&&!help)releaseGameFocus();
  },[playing,showLevels,help,inputReset]);
  useEffect(()=>{
    // A viewport can rotate independently of screen.orientation (split view),
    // and a 180-degree flip can leave the viewport aspect unchanged.
    const orientation=window.screen.orientation;
    const target=orientation??window,event=orientation?'change':'orientationchange';
    const coarse=window.matchMedia('(pointer: coarse)');
    const aspect=window.matchMedia('(orientation: portrait)');
    const release=()=>{
      releaseControls();
      if(rateOrigin.current==='hold')resetRate();
      setTouch(coarse.matches);
    };
    target.addEventListener(event,release);
    aspect.addEventListener('change',release);
    coarse.addEventListener('change',release);
    return()=>{
      target.removeEventListener(event,release);
      aspect.removeEventListener('change',release);
      coarse.removeEventListener('change',release);
    };
  },[releaseControls,resetRate]);
  const selectView=useCallback(mode=>{if(views.temporary||cruise.current?.active||flight.current.sichuan?.skipAt!=null||!!flight.current.sichuan?.incapacitation||flight.current.result||mode==='exterior'&&!exteriorAllowed(flight.current))return;if(!setViewMode(views.selected,mode))return;
    if(running.current)releaseControls();else cameraPointers.current.clear();
    publish();},[publish,releaseControls,views]);
  const act=useCallback(fn=>{
    const s=flight.current;
    if(flightPaused()||cruise.current?.active||s.sichuan?.skipAt!=null||s.sichuan?.incapacitation)return;
    if(s.ci605?.story?.cut||startedRef.current&&presentation.current?.active||s.result||arrivalPreview(s)&&fn!==skipAirportIntro)return;
    const airport=s.airportId,frozen=groundFrozen(s),source=s.historical?.controlSource;
    fn(s);
    recording.current.observe(s);
    if(airport!==s.airportId)handleAirportChange();
    else if(frozen!==groundFrozen(s)||source!==s.historical?.controlSource||s.sichuan?.skipAt!=null)releaseControls();
    publish();
  },[flightPaused,publish,handleAirportChange,releaseControls]);
  const boardingAudio=useRef(null);
  const stopBoarding=useCallback(()=>{
    boardingAudio.current?.stop();
    boardingAudio.current=null;
  },[]);
  useEffect(()=>stopBoarding,[stopBoarding]);
  useLayoutEffect(()=>{
    boardingAudio.current?.setMuted(muted);
  },[muted]);
  const start=useCallback(()=>{
    const s=flight.current;
    if(!startedRef.current&&s.airline&&!dispatchAvailability(playableLevel(s.levelId),s.aircraft.model,s).available)return;
    if(cruise.current?.active)return;if(!loaded||error||flight.current.result)return;
    stopBoarding();
    if(!startedRef.current){
      if(!worldManager.current?.ready())return;
      rememberDispatch(null);
      if(s.airline)airlineDraft.current=null;
      views.reset();
    }
    if(!presentation.current?.kind?.startsWith('history-')&&presentation.current?.kind!=='qf32-intro'&&presentation.current?.kind!=='sichuan-intro')recording.current.observe(flight.current);startedRef.current=true;setStarted(true);updatePlaying(true);sound.current?.start().catch(()=>{});},[loaded,error,updatePlaying,views,stopBoarding]);
  const pause=useCallback(()=>{if(cruise.current?.active)return;if(!started){start();return;}updatePlaying(!running.current);if(running.current)sound.current?.start().catch(()=>{});},[started,start,updatePlaying]);
  const skipFailure=useCallback(()=>{finishFailurePrelude(failure.current);sound.current?.stopFailure();setFailureState(failureStatus(failure.current));},[]);
  const pauseFailure=useCallback(()=>{const f=failure.current;if(!f?.active)return;if(f.paused){f.paused=false;sound.current?.start().catch(()=>{});}else{pauseFailurePrelude(f,sound.current?.failurePlaybackState());sound.current?.cancelSpeech();}setFailureState(failureStatus(f));},[]);
  const selection=useRef(0);
  const [entry,setEntry]=useState(null);
  const entering=useRef(false);
  const finishEntry=useCallback(()=>{
    entering.current=false;
    setEntry(null);
  },[]);
  const reset=useCallback(async(mode,autoStart=false,options={},entryRequest)=>{
    if(autoStart&&flightPaused())return;
    const request=entryRequest??++selection.current;
    const mission=playableLevel(options.levelId||flight.current.levelId);
    if(!mission)return;
    if(mission.recordedAirport){
      try{
        const {prepareRecordedAirport}=await import('./replay/recorded-airports.js');
        await prepareRecordedAirport({levelId:mission.id,airportId:mission.airportId});
      }catch(error){
        if(request!==selection.current)return;
        diagnostics.issue('resource','airport');
        if(entryRequest)throw error;
        if(levelsVisible.current)setSelectionError(error.message);
        else setError(error.message);
        return;
      }
      if(request!==selection.current||autoStart&&flightPaused())return;
    }
    if(cruise.current?.active)return;
    clearCx780Stop();sound.current?.stopRescue();sound.current?.stopFailure();failure.current=null;setFailureState(null);
    const levelId=options.levelId||flight.current.levelId;
    if(levelId!==flight.current.levelId)failureCounts.current.clear();
    // Settlement can advance directly to a briefing without mounting the strip.
    const selected=mission.optionalFor??levelId;
    if((mission.stage??'training')==='training'&&catalogViews.current.training.selected!==selected){
      catalogViews.current.training={selected,detail:0};
      catalogViews.current.saveTrainingSelection(selected);
    }
    const previousAirport=worldManager.current?.current()?.id;
    views.reset();
    const previous=flight.current,preserve=previous.levelId===levelId?{pilotVoice:previous.radio.pilotVoice,towerVoice:previous.radio.towerVoice,towerVoices:previous.radio.towerVoices,copilotVoice:previous.radio.copilotVoice}:{};
    const airlineOptions=previous.levelId===levelId&&options.randomEvents===undefined
      ?airlineRetryOptions(previous.airline):{randomEvents:options.randomEvents,timePlan:options.timePlan,eventSeed:options.eventSeed};
    flight.current=createFlight(mode,{levelId,
      ci605Practice:options.levelId||'ci605Practice' in options?options.ci605Practice:previous.ci605?.practice,
      operationsSeed:options.levelId?undefined:previous.operationsSeed,...preserve,...airlineOptions,timeOfDay:options.timeOfDay??(levelId===previous.levelId?previous.timeOfDay:undefined),arrivalStart:options.arrivalStart??(levelId===previous.levelId?previous.arrival?.start:undefined),runways:options.runways??previous.runways,runwayId:options.runwayId,aircraft:options.aircraft??(previous.levelId===levelId?previous.aircraft:undefined),taca110:options.taca110??(previous.taca110?{mode:previous.taca110.mode,practice:previous.taca110.practice}:undefined),ural178:options.ural178??previous.ural178,af447:options.af447??(previous.af447?{mode:previous.af447.mode}:undefined),sichuan:options.sichuan??(previous.sichuan?{mode:previous.sichuan.mode,damageMode:previous.sichuan.damageMode}:undefined),qf32:options.qf32??(previous.qf32?{mode:previous.qf32.mode,damageMode:previous.qf32.damageMode}:undefined),historical:options.historical?{...preserve,...options.historical}:previous.historical?{mode:previous.historical.mode,...preserve}:undefined,landingConfig:options.landingConfig??(mission.kind!=='flap-jam'&&levelId===previous.levelId&&(!options.aircraft||aircraftIdentity(options.aircraft)===aircraftIdentity(previous.aircraft))?previous.landingConfig:undefined)});
    if((mission.stage??'training')==='training'&&(options.practice||(!options.levelId&&!autoStart&&previous.mission.practice))){
      const source=options.practice&&previous.levelId===levelId?previous:flight.current;
      flight.current=restoreCheckpoint(source);
    }
    if(aircraftIdentity(previous.aircraft)!==aircraftIdentity(flight.current.aircraft)){setLoaded(false);setLoadingProgress({stage:'aircraft',percent:0});setError('');autoStart=false;}
    recording.current=new FlightRecording();if(!flight.current.historical&&!flight.current.qf32&&!flight.current.sichuan||flight.current.mission.practice)recording.current.observe(flight.current);replay.current?.director?.dispose?.();replay.current=null;setReplayState(null);setResultPanel(true);
    // Commit the selection before synchronous scene setup can interrupt this tab.
    if(!autoStart&&flight.current.airline)rememberDispatch(flight.current,airlineDraft.current?.dispatch?.settings);
    const sameDeparture=previousAirport===flight.current.airportId&&aircraftIdentity(previous.aircraft)===aircraftIdentity(flight.current.aircraft);
    worldManager.current?.retainDestination(sameDeparture&&arrivalTimeOfDay(previous)===arrivalTimeOfDay(flight.current)?flight.current.airline?.destination:null);
    setPrefetchProgress(null);
    if(previousAirport!==flight.current.airportId){handleAirportChange();autoStart=false;}
    else if(entryRequest&&worldManager.current?.current()?.error){
      setLoaded(false);setError('');worldManager.current.retry();
    }
    setRadioLanguage(flight.current,getLanguage());
    presentation.current=createAirportPresentation(flight.current);setPresenting(!!presentation.current?.active);startedRef.current=autoStart;
    setTouchPanel(null);setSelectionError('');setShowLevels(false);
    lastSpoken.current=0;sound.current?.resetSpeech();resetRate();setState({...flight.current});setStarted(autoStart);setHelp(false);updatePlaying(autoStart);if(autoStart)sound.current?.start().catch(()=>{});
  },[updatePlaying,resetRate,handleAirportChange,clearCx780Stop,flightPaused,views]);
  function retryAirport(){
    const worlds=worldManager.current;
    if(!worlds)return;
    diagnostics.mark('retry',flight.current.airportId);
    setError('');setLoaded(false);setLoadingProgress({stage:'assets',percent:0});
    if(worlds.current()?.error)worlds.retry();
    else worlds.useAirport(flight.current.airportId);
  }
  const retryStage=useCallback(()=>{
    if(flight.current.ci605?.story)return reset(null,true);
    if(flightPaused()||cruise.current?.active)return;
    clearCx780Stop();sound.current?.stopFailure();failure.current=null;setFailureState(null);
    views.reset();
    presentation.current=null;setPresenting(false);startedRef.current=true;
    flight.current=restoreCheckpoint(flight.current);setRadioLanguage(flight.current,getLanguage());pauseMask(flight.current);recording.current.retry(flight.current);replay.current?.director?.dispose?.();replay.current=null;setReplayState(null);setResultPanel(true);if(worldManager.current?.current()?.id!==flight.current.airportId)handleAirportChange();setRadioLanguage(flight.current,getLanguage());lastSpoken.current=flight.current.calloutSequence;sound.current?.resetSpeech();resetRate();setState({...flight.current});setStarted(true);setHelp(false);updatePlaying(true);sound.current?.start().catch(()=>{});
  },[reset,updatePlaying,resetRate,handleAirportChange,clearCx780Stop,flightPaused,views]);
  const skipIntro=useCallback(()=>{if(flightPaused()||cruise.current?.active)return;if(['history-intro','qf32-intro','sichuan-intro'].includes(presentation.current?.kind)){skipHistoricalPrelude(presentation.current);publish();return;}if(skipUralRescue(presentation.current,sound.current?.rescuePlaybackState())){
      if(!running.current)updatePlaying(true);
      publish();return;
    }
    if(finishAirportPresentation(presentation.current)){const kind=presentation.current.kind;setPresenting(false);releaseControls();if(kind==='history-rescue'){sound.current?.stopRescue();running.current=false;setPlaying(false);sound.current?.resetSpeech();}publish();}else act(skipAirportIntro);},[act,publish,updatePlaying,flightPaused,releaseControls]);
  const openLevels=useCallback(()=>{
    if(cruise.current?.active)return;
    rememberDispatch(null);
    diagnostics.mark(startedRef.current?'menu':'edit',flight.current.airportId);
    if(!startedRef.current){
      worldManager.current?.retainDestination(null);
      setPrefetchProgress(null);
    }
    stopBoarding();clearCx780Stop();skipFailure();updatePlaying(false);
    setHelp(false);setFirstMenu(false);setShowLevels(true);
  },[updatePlaying,skipFailure,clearCx780Stop,stopBoarding,diagnostics]);
  // The result object belongs to one attempt. Keep storage writes outside
  // React state updaters, which may be invoked twice in StrictMode.
  const savedResult=useRef(null);
  useEffect(()=>{
    if(!state.result||savedResult.current===state.result||state.ural178&&presenting)return;
    savedResult.current=state.result;
    const nextBook=logResult(localStorageSafe(),logbook,state);
    if(nextBook!==logbook)setLogbook(nextBook);
    if(!state.result.levelCleared)return;
    if(state.ci605||state.taca110||state.historical||state.qf32||state.sichuan||state.af447||state.ural178||state.cx780){
      const next=recordHistoricalResult(historyProgress,state);
      setHistoryProgress(next);saveHistoricalProgress(localStorageSafe(),next);
    }
    const updated=recordResult(progress,state);
    if(updated!==progress){setProgress(updated);saveProgress(localStorageSafe(),updated,state.levelId);}
  },[state.result,state.levelId,presenting]);
  const toggleResult=useCallback(()=>{
    if(flight.current.taca110&&failure.current?.active)return;
    setResultPanel(v=>!v);
  },[]);
  const pauseReplay=useCallback(()=>{const r=replay.current;if(!r)return;r.paused=!r.paused;if(r.paused&&!cx780Stop.current?.active)sound.current?.cancelSpeech();else sound.current?.start().catch(()=>{});setReplayState(prev=>({...prev,...replayStatus(r),opacity:replayOpacity(r)}));},[]);
  const seekReplay=elapsed=>{
    const r=replay.current;
    if(!r||r.loading||r.planning)return;
    r.elapsed=Math.min(elapsed,r.clips[r.index].recordedDuration);
    r.audioEpoch++;sound.current?.resetSpeech();
    setReplayState(prev=>({...prev,...replayStatus(r)}));
  };
  const stepReplay=useCallback(direction=>{if(!replay.current)return;changeReplayClip(replay.current,direction);if(!cx780Stop.current?.active)sound.current?.resetSpeech();setReplayState({...replayStatus(replay.current),opacity:replayOpacity(replay.current)});},[]);
  const toggleRate=useCallback(()=>{
    if(cruise.current?.active)return;
    if(!canSichuanAccelerate(flight.current)||flight.current.historical||flight.current.af447||!running.current||!loaded||error||rateOrigin.current==='hold'||(flight.current.ground?.stage!=='leaving'&&radioAltitude(flight.current)<=1000)||flight.current.goAround)return;
    rate.current=rate.current===1?2:1;rateOrigin.current=rate.current>1?'keyboard':null;setTimeScale(rate.current);
  },[loaded,error]);
  useEffect(()=>{
    const coarse=window.matchMedia('(pointer: coarse)');
    let alive=true,lastUi=0,lastPublished=-1,retryAt=0;
    setLoaded(false);setLoadingProgress({stage:'assets',percent:0});
    let lastProgress=0,lastStage='',lastPrefetch=0,lastPrefetchStage='',lastPrefetchId='';
    const reportProgress=value=>{if(!alive)return;const now=performance.now();if(value.percent===100||value.stage!==lastStage||now-lastProgress>=100){lastProgress=now;lastStage=value.stage;setLoadingProgress(value);}};
    sound.current??=new EngineAudio();sound.current.muted=muted;
    let radioNotice;
    setRadioError(false);
    sound.current.comms.onFlightError=sound.current.failure.onFlightError=()=>{
      if(!alive)return;
      diagnostics.issue('resource','radio');
      setRadioError(true);
      clearTimeout(radioNotice);
      radioNotice=setTimeout(()=>setRadioError(false),3500);
    };
    const worlds=createAirportWorldManager({
      host:scenery.current,createWorld,cloudQuality,mark:diagnostics.mark,
      aircraftForAirport:()=>flight.current.aircraft,
      onReady(){
        if(!alive)return;
        setLoaded(true);
        if(running.current&&!cruise.current?.active)sound.current?.start().catch(()=>{});
      },
      onError(message){
        if(!alive)return;
        diagnostics.issue('resource','world');
        setLoaded(false);
        setError(message);
      },
      onProgress:reportProgress,
      onPrefetch(value){
        if(!alive)return;
        const now=performance.now();
        if(value.error)retryAt=now+10000;
        if(value.percent===100||value.error||value.stage!==lastPrefetchStage||value.airportId!==lastPrefetchId||now-lastPrefetch>=150){
          lastPrefetch=now;lastPrefetchStage=value.stage;lastPrefetchId=value.airportId;
          setPrefetchProgress(value);
        }
      }
    });
    worldManager.current=worlds;
    // Avoid building an unrelated training airport behind the initial menu.
    // On recovery only the retry button may start another load.
    if(!levelsVisible.current&&!recovered)worlds.useAirport(flight.current.airportId);
    // A slow exterior render must not stretch the gap between the impacts
    // and the report. Supplement rAF with simulation/audio ticks, sharing
    // its timestamp. Leave the rupture itself for the next rendered frame.
    let introTimer;
    function bridgeIntroFrames(){
      const intro=presentation.current;
      if(!alive||intro?.kind!=='qf32-intro'||!intro.active||!running.current)return;
      const now=performance.now();
      if(intro.struck||intro.elapsed+(now-clock.last)/1000<intro.strikeAt)tick(now,true);
    }
    function tick(now,betweenFrames=false){
      clearTimeout(introTimer);
      const elapsed=clock.elapsed(now);
      if(!alive||elapsed===null)return;
      const intro=presentation.current;
      if(intro?.kind==='qf32-intro'&&intro.active&&running.current){
        introTimer=setTimeout(bridgeIntroFrames,80);
      }
      if(!flight.current.result&&!exteriorAllowed(flight.current)&&views.current.mode!=='cockpit'){setViewMode(views.selected,'cockpit');releaseControls();}
      if(running.current&&flight.current.sichuan?.skipAt!=null&&document.querySelector('[data-sichuan-skip="black"]')){commitSichuanSkip(flight.current);releaseControls();recording.current.observe(flight.current);publish();}
      const untilStrike=intro?.kind==='qf32-intro'&&!intro.struck?intro.strikeAt-intro.elapsed:Infinity;
      const dt=Math.min(elapsed,.5,Math.max(.01,untilStrike+.01));
      if(!running.current||!worlds.ready()||cruise.current?.active||presentation.current?.active)clock.pending=0;
      // While the menu is switching between stopped missions, let the
      // compositor finish the reveal before the first costly world frame
      // and destination prefetch. Resource downloads continue independently.
      if(entering.current&&!running.current&&!replay.current)return;
      let p=cruise.current;
      if(p?.active){
        const event=advanceCruiseTransition(p,dt,{ready:worlds.ready(),media:sound.current?.radioPlaybackState()});
        if(event==='commit')setCruiseFrame({phase:'black',elapsed:p.elapsed,opacity:1,committed:false,radio:p.radio.active});
        // Let React paint a fully opaque frame before replacing either world.
        const black=p.phase==='black'&&!p.committed&&cutsceneOverlay.current?.dataset.phase==='black';
        if(black&&commitCruiseTransition(p,flight.current)){recording.current.observe(flight.current);handleAirportChange();setState({...flight.current});}
        if(event==='done'){cruise.current=null;setCruiseFrame(null);releaseControls();}
        if(p.committed&&worlds.current()?.error&&now>=retryAt){retryAt=now+10000;setError('');setLoaded(false);worlds.retry();}
      }else if(advanceAirportPresentation(presentation.current,presentation.current?.kind==='ci605-intro'?elapsed:dt,running.current&&worlds.ready(),{media:sound.current?.rescuePlaybackState(),radioMedia:presentation.current?.active?sound.current?.radioPlaybackState():null,now,flight:flight.current,onStep:s=>recording.current.observe(s)})){
        if(!presentation.current.active){setPresenting(false);releaseControls();if(['history-intro','qf32-intro','sichuan-intro'].includes(presentation.current.kind)){recording.current.observe(flight.current);setViewMode(views.selected,'cockpit');resetCameraTransition(views.selected);}if(presentation.current.kind==='history-rescue'){running.current=false;setPlaying(false);}}
      }else if(running.current&&worlds.ready()){
        if(rate.current!==1&&!canSichuanAccelerate(flight.current))resetRate();
        if(rateOrigin.current==='keyboard'&&flight.current.ground?.stage!=='leaving'&&(radioAltitude(flight.current)<1000||flight.current.goAround))resetRate();
        const input=flightInput(keys.current,{brake:brakePointerId.current!==null},pointerStick.current);
        const wasIncapacitated=!!flight.current.sichuan?.incapacitation;
        const wasPushing=flight.current.ground?.stage==='leaving';
        const wasGroundFrozen=!!(groundFrozen(flight.current)||arrivalPreview(flight.current)),previousAirport=flight.current.airportId;
        const flightDt=clock.flightStep(elapsed);
        if(flight.current.radio?.active||flight.current.ci605?.roll){
          holdRadioForPlayback(flight.current,sound.current?.radioPlaybackState(),flightDt*rate.current,now);
        }
        const beforeCut=flight.current.ci605?.story?.cut;
        advanceAtRate(flight.current,input,flightDt,rate.current,{canEnterArrival:id=>worlds.prepared()?.id===id&&worlds.prepared()?.ready&&worlds.prepared()?.warmed,onStep:(s,input)=>recording.current.observe(s,input)});
        if(beforeCut!==flight.current.ci605?.story?.cut){
          clock.pending=0;releaseControls();resetRate();sound.current?.resetSpeech();
          setState({...flight.current});
        }
        if(wasIncapacitated!==!!flight.current.sichuan?.incapacitation)releaseControls();
        if(previousAirport!==flight.current.airportId){handleAirportChange({continuous:flight.current.airline?.arrivalMode==='continuous'});setState({...flight.current});}
        if(wasPushing&&flight.current.ground?.stage!=='leaving'){displayedView();setState({...flight.current});resetRate();}
        if(wasGroundFrozen!==!!(groundFrozen(flight.current)||arrivalPreview(flight.current)))releaseControls();
        if(rateOrigin.current==='keyboard'&&flight.current.ground?.stage!=='leaving'&&(radioAltitude(flight.current)<=1000||flight.current.goAround))resetRate();
        if(flight.current.result){const rescue=presentation.current?.kind!=='history-rescue'?createHistoricalRescue(flight.current):null;if(rescue){presentation.current=rescue;sound.current?.prepareRescue(rescue);setPresenting(true);}else{running.current=false;setPlaying(false);}resetRate();releaseControls();setState({...flight.current});}
      }
      if(flight.current.result&&!replay.current&&!(presentation.current?.active&&presentation.current.kind==='history-rescue')){
        const stop=flight.current.cx780&&createCx780StopMedia(flight.current);
        recording.current.observe(flight.current);replay.current=createReplay(recording.current,{airportId:worlds.current()?.id,background:true,preferFailure:!flight.current.result.success&&!stop});setResultPanel(true);setReplayState({...replayStatus(replay.current),opacity:replayOpacity(replay.current)});sound.current?.resetSpeech();
        if(stop){cx780Stop.current=stop;sound.current?.prepareRescue(stop);}
        const kind=!flight.current.ural178&&!stop&&failureKind(flight.current);
        if(kind){
          const key=flight.current.levelId+':'+kind,repeat=failureCounts.current.get(key)||0;
          failure.current=createFailurePrelude(flight.current,{repeat,seed:recording.current.seed});
          if(failure.current){
            failureCounts.current.set(key,repeat+1);
            sound.current?.prepareFailure(failure.current);
            setFailureState(failureStatus(failure.current));
          }
        }
        else failureCounts.current.clear();
      }
      const r=replay.current,replaying=!!r&&!levelsVisible.current;
      let replayVisual=null,waitingForPrelude=false;
      if(replaying){
        const oldAirport=worlds.current()?.id;
        const replayFailed=!!worlds.current()?.error;
        if(now>=retryAt){
          if(replayFailed){retryAt=now+10000;r.loading=true;worlds.retry();}
          else if(worlds.prepared()?.error){retryAt=now+10000;worlds.retainDestination(null);}
        }
        const f=failure.current;
        const historicalPrelude=f?.active&&hasHistoricalRadio(flight.current);
        if(f?.active){
          advanceFailurePrelude(f,dt,{replayReady:!r.planning&&!r.loading,replayFailed,media:sound.current?.failurePlaybackState()});
          sound.current?.updateFailure(f);
          // The handoff already reveals the first shot. Don't fade back to black.
          if(f.family==='taca110'&&f.revealElapsed>0&&!r.loading)r.fade=REPLAY_FADE_SECONDS;
        }
        // A historical failure owns the caption until its final report is
        // finished. Keep the replay cursor and sound together through the fade.
        waitingForPrelude=f?.active&&(historicalPrelude||f.paused||f.revealElapsed<=0);
        advanceReplay(r,historicalPrelude||waitingForPrelude?0:dt,{ready:worlds.ready(),mediaTime:sound.current?.replayTime(),radioMedia:flight.current.taca110?sound.current?.radioPlaybackState():null});
        // Recorded-time discontinuities are handled by the audio cursor; camera cuts do not reset speech.
        // Preserve the last live frame until the incident fade covers it.
        if(!f?.active||f.opacity===1||f.revealElapsed>0)replayVisual=prepareReplayScenery(worlds,r);
        if(oldAirport!==worlds.current()?.id){setError('');setLoaded(worlds.ready());}
      }
      p=cruise.current;
      // Wait for the departure before loading another world. Both live
      // handoffs still require the destination's settled, warmed scene.
      if(!r&&!p?.committed&&!levelsVisible.current&&worlds.ready()&&canPrepareDestination(flight.current.airline,coarse.matches)){
        const prepared=worlds.prepared();
        if(prepared?.error&&now>=retryAt){retryAt=now+10000;worlds.retainDestination(null);}
        worlds.prefetch(flight.current.airline.destination);
      }else if(!r&&flight.current.airline?.arrivalMode==='return'&&worlds.prepared()){
        worlds.retainDestination(null);
      }
      const prepared=worlds.prepared()||(p?.committed?worlds.current():null);
      if(!r&&prepared?.ready&&!prepared.error&&!prepared.warmed&&!prepared.warming){const preview=createDestinationPreview(prepared.id,flight.current);worlds.warmPrepared(preview,{cinematic:true,cinematicTime:0,view:views.selected,dt:0});}
      const motion=sampleCabinMotion(flight.current,cabinScaleRef.current);lastMotion.current=motion;
      if(cockpitRig.current)cockpitRig.current.style.transform=`translate(${motion.x*100}cqw,${motion.y*100}cqw) rotate(${motion.roll}rad) scale(var(--cockpit-overscan))`;
      const historyVisual=startedRef.current||['history-intro','qf32-intro','sichuan-intro'].includes(presentation.current?.kind)?historicalPresentationVisual(presentation.current):null,historyFrame=historyVisual?{kind:presentation.current.kind,index:presentation.current.index,elapsed:presentation.current.elapsed,duration:presentation.current.duration,strikeAt:presentation.current.strikeAt,view:historicalPresentationView(presentation.current)}:null,visual=cruiseVisualFlight(p)||historyVisual,renderState=replayVisual?.state||visual||flight.current,cinematic=!replayVisual&&!visual&&startedRef.current&&airportPresentationActive(flight.current,presentation.current),cinematicTime=presentation.current?.active?presentation.current.elapsed:null,renderView=replayVisual||visual?{...views.selected,mode:historyFrame?.view??'exterior'}:displayedView();
      const opaqueFailure=failure.current?.active&&failure.current.opacity>=.999;
      const measure=!betweenFrames&&!document.hidden&&worlds.ready()&&(!prepared?.warming||prepared.warmed)&&
        !visual&&!cinematic&&!opaqueFailure&&(r?replaying&&!r.paused&&!r.planning&&!r.loading&&!replayVisual?.committed:running.current);
      if(!measure&&!betweenFrames)cloudQuality.interrupt();
      if(!betweenFrames&&!r?.planning&&!r?.loading&&!replayVisual?.committed&&(!r||replaying&&worlds.current()?.id===renderState.airportId)&&!opaqueFailure)worlds.update(renderState,replayVisual?{}:motion,{cinematic,cinematicTime,history:historyFrame,cruise:visual&&!historyVisual?p:null,replay:replayVisual?{...replayVisual.shot,sampleState:time=>r.recording.sample(replayVisual.clip.segment,time)}:null,view:renderView,dt,render:!document.hidden,frameTime:measure?now:null});
      if(!betweenFrames)diagnostics.tick(replayVisual&&!r.loading&&!document.hidden&&!opaqueFailure
        ?worlds.current()?.view.displayedReplay?.():null);
      if(cockpitTrim.current)applyCockpitLighting(cockpitTrim.current,worlds.current()?.view.cockpitLight?.());
      const insidePresentation=historyFrame?.view==='cockpit',cameraStats=worlds.current()?.view.viewStats?.(),audible=(replayVisual?!r.paused&&!r.loading:historyVisual?running.current&&worlds.ready():visual?true:!p?.active&&running.current&&worlds.ready());
      const failureAudible=!waitingForPrelude;
      const rescueActive=!!historyVisual&&presentation.current.kind==='history-rescue';
      const stop=cx780Stop.current;
      if(stop?.active){
        advanceRescueMedia(stop,dt,sound.current?.rescuePlaybackState());
        stop.active=stop.elapsed<stop.duration;
        setCx780Caption(stop.active?rescueLine(stop):null);
      }
      const stopActive=!!stop?.active;
      sound.current?.update(renderState,audible&&failureAudible,r||p?.active?1:rate.current,{...(rescueActive||stopActive?{rescue:true,duck:.3}:{}),...(failure.current?.active?{duck:.25}:{}),replay:!!r,exterior:!insidePresentation&&(!!r||!!visual||!cinematic&&renderView.mode!=='cockpit'),radioExterior:!insidePresentation&&(!!visual||cinematic||renderView.mode!=='cockpit'),distance:cameraStats?.distance??renderView.distance,pan:Math.cos(renderView.azimuth)});
      // Time spent compiling the rupture frame preceded the actual audio onset.
      if(Number.isFinite(untilStrike)&&intro.struck)clock.last=performance.now();
      sound.current?.updateRescue(stopActive?stop:rescueActive?presentation.current:null,stopActive||audible&&rescueActive);
      if((replayVisual?.committed||now-lastUi>33)&&(r||running.current||p?.active||flight.current.time!==lastPublished)){lastUi=now;lastPublished=flight.current.time;if(!r)setState({...flight.current});else{setReplayState({...replayStatus(r),error:replayVisual?.error||worlds.current()?.error||'',opacity:replayVisual?.opacity??1,timeOfDay:replayVisual?.state.timeOfDay,stage:replayVisual?.state.taca110?.stage,flap:replayVisual?.state.systems?.power?flapIndication(replayVisual.state):null,power:r.loading?null:replayVisual?.state.systems?.power,engines:r.loading?null:replayVisual?.state.engines,radio:r.loading?null:replayVisual?.state.radio,incapacitation:r.loading?null:replayVisual?.state.sichuan?.incapacitation});setFailureState(failureStatus(failure.current));}if(p?.active)setCruiseFrame({phase:p.phase,elapsed:p.elapsed,opacity:p.opacity,committed:p.committed,radio:p.radio.active});}
    }
    const stopFrames=createFrameLoop(tick);
    window.__flightSim={frameStats:()=>({...worlds.current()?.view.frameStats?.(),previewReady:!!worlds.prepared()?.replayFrameKey}),failurePresentation:()=>failureStatus(failure.current),replayDirector:()=>replay.current?.director?.stats()??null,recording:()=>recording.current.stats(),replay:()=>replayStatus(replay.current),snapshot:()=>{const{checkpoint,...s}=flight.current;return{...s,playing:running.current,timeScale:rate.current};},airportPresentation:()=>presentation.current?{...presentation.current}:null,cruiseTransition:()=>cruise.current?{phase:cruise.current.phase,elapsed:cruise.current.elapsed,opacity:cruise.current.opacity,committed:cruise.current.committed}:null,prefetch:()=>{const p=worlds.prepared();return p?{airportId:p.id,ready:p.ready&&p.warmed,dataReady:p.ready,error:p.error,progress:p.progress,warmed:p.warmed}:null;},stats:()=>worlds.current()?.view.stats?.(),viewStats:()=>({...worlds.current()?.view.viewStats?.(true),selection:{...views.selected},displayed:{...displayedView()}}),aircraftStats:()=>worlds.current()?.view.aircraftStats?.(),audioStats:()=>sound.current?.stats(),motionStats:()=>lastMotion.current,missingTranslations};
    return()=>{alive=false;clearTimeout(radioNotice);clearTimeout(introTimer);stopFrames();replay.current?.director?.dispose?.();sound.current?.stopFailure();sound.current?.stopRescue();worlds.dispose();worldManager.current=null;sound.current?.cancelSpeech();delete window.__flightSim;};
  },[clock,resetRate,releaseControls,handleAirportChange,beginCruise,cloudQuality,displayedView,views,diagnostics,recovered]);
  useEffect(()=>()=>{sound.current?.dispose();sound.current=null;},[]);
  useEffect(()=>{
    const last=state.callouts.at(-1);if(last&&last.id>lastSpoken.current){lastSpoken.current=last.id;if(playing)sound.current?.say(last.spoken);}
  },[state.calloutSequence,playing]);
  const openHelp=useCallback(()=>{updatePlaying(false);setHelp(true);},[updatePlaying]);
  useLayoutEffect(()=>{
    const controlled=new Set(['Digit1','Digit2','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyS','KeyG','KeyF','Space','KeyP','Escape','KeyH','ShiftLeft','ShiftRight','KeyA','KeyD','KeyU','KeyI','KeyB','KeyM','KeyV','KeyC','KeyZ','KeyL','KeyJ','KeyN','KeyY','KeyK','KeyX','KeyQ','KeyE','KeyO','KeyR']);
    function down(e){
      if(e.code==='Space'){
        if(e.repeat&&spaceHandled.current){e.preventDefault();return;}
        spaceHandled.current=false;
      }
      if(e.defaultPrevented||e.isComposing||help||showLevels||clock.suspended)return;
      // Briefings and pause retain native keyboard navigation. In flight and
      // replay, mode takes precedence over the focused control's default action.
      if(!running.current&&!flight.current.result&&!['Digit1','Digit2','KeyP','Escape','KeyH'].includes(e.code))return;
      if(e.code==='Space')spaceHandled.current=true;
      if(cruise.current?.active||flight.current.sichuan?.skipAt!=null||!!flight.current.sichuan?.incapacitation){if(controlled.has(e.code)||e.code==='Tab')e.preventDefault();return;}
      if(presentation.current?.active&&presentation.current.kind==='history-rescue'){if(controlled.has(e.code))e.preventDefault();if(e.repeat)return;if(e.code==='KeyP')pause();else if(e.code==='Escape')skipIntro();else if(e.code==='KeyK'&&flight.current.ural178)retryStage();return;}
      if(flight.current.result&&!showLevels){
        if(['Tab','Space','KeyP','ArrowLeft','ArrowRight','Escape','KeyK'].includes(e.code)){
          e.preventDefault();if(e.repeat)return;
          if(e.code==='Tab')toggleResult();else if(e.code==='Space'){if(failure.current?.active)skipFailure();else pauseReplay();}else if(e.code==='KeyP'){if(failure.current?.active)pauseFailure();else pauseReplay();}else if(e.code==='ArrowLeft'||e.code==='ArrowRight'){if(failure.current?.active)skipFailure();stepReplay(e.code==='ArrowLeft'?-1:1);}else if(e.code==='Escape')openLevels();else if(e.code==='KeyK')retryStage();
        }return;
      }
      if(e.code==='Tab'){
        const s=flight.current;
        if(!running.current||views.selected.mode!=='cockpit'||!exteriorAllowed(s)||
           airportPresentationActive(s,presentation.current)||groundFrozen(s)||arrivalPreview(s))return;
        e.preventDefault();
        if(views.holdExterior(e.repeat))releaseInputs();
        return;
      }
      if(!controlled.has(e.code)||e.code==='KeyR'&&!flight.current.kaiTak||(['KeyJ','KeyN','KeyY'].includes(e.code)&&!flight.current.cx780))return;
      e.preventDefault();
      // Continuous commands are sampled from keys each tick. Only a fresh
      // press can add one back after pause, view changes or focus loss.
      if(e.repeat)return;
      if(running.current&&['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyS'].includes(e.code))releaseGameFocus();
      if(['Digit1','Digit2'].includes(e.code)){selectView({Digit1:'cockpit',Digit2:'exterior'}[e.code]);return;}
      if(e.code==='Escape'&&!startedRef.current){openLevels();return;}
      if(e.code==='KeyP'||e.code==='Escape'){pause();return;}
      if(e.code==='KeyH'){openHelp();return;}
      if(!running.current||flight.current.result||presentation.current?.active)return;
      if(e.code==='KeyK'){retryStage();return;}
      if(flight.current.ci605?.story?.cut)return;
      const shifted=e.shiftKey||keys.current.has('ShiftLeft')||keys.current.has('ShiftRight');
      if(e.code==='KeyO'){act(s=>{if(!s.sichuan?.maskTask)sichuanMask(s);else{pauseMask(s);s.sichuan.maskTask=null;}});return;}
      if(flight.current.cx780){
        const emergency={KeyJ:s=>selectEngineMaster(s,0),KeyN:s=>selectEngineMaster(s,1),KeyY:toggleCx780Park,
          KeyX:toggleCx780SpeedBrake};
        if(emergency[e.code]){
          e.preventDefault();act(emergency[e.code]);return;
        }
      }
      // A tap can finish between physics ticks. Transfer ownership at keydown,
      // then let the normal held input move the lever at the simulator rate.
      if((e.code==='KeyW'||e.code==='KeyS')&&is747(flight.current)){
        act(s=>setLever(s,linkedLever(s)));
      }
      const actions={KeyR:toggleWiper,KeyG:toggleGear,KeyF:s=>stepFlaps(s,shifted?-1:1),KeyA:toggleAP,KeyI:toggleApproach,KeyD:s=>{if(!s.kaiTak?.visual&&s.systems.fdAvailable)s.flightDirector=!s.flightDirector;},KeyU:toggleAutoThrust,KeyB:s=>{s.spoilersArmed=!s.spoilersArmed;},KeyM:cycleAutoBrake,KeyV:toggleReverse,KeyC:confirmAction,KeyZ:s=>setDetent(s,'IDLE'),KeyL:s=>setDetent(s,'CL')};
      if(actions[e.code]){act(actions[e.code]);return;}if(e.code==='KeyX'){toggleRate();return;}
      const nudge={ArrowUp:[-.08,0],ArrowDown:[.08,0],ArrowRight:[0,.08],ArrowLeft:[0,-.08]}[e.code];if(nudge){adjustStick(flight.current,...nudge.map(v=>v*(shifted?.5:1)));publish();}
      keys.current.add(e.code);
    }
    function up(e){
      if(e.code==='Tab'&&views.releaseExterior())releaseInputs();
      keys.current.delete(e.code);
      // Some controls activate on keyup. Focus or mode may have changed
      // since keydown, including a pause while the brake was held.
      if(e.code==='Space'&&spaceHandled.current){
        e.preventDefault();
        spaceHandled.current=false;
      }
    }
    function blur(){
      diagnostics.reset();
      releaseControls();
      if(running.current){pauseMask(flight.current);resetRate();}
    }
    const visibility=()=>{if(document.hidden)blur();};
    // Native menu dialogs stop bubbling. Observe without consuming any game key.
    window.addEventListener('keydown',diagnostics.key,true);
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);document.addEventListener('visibilitychange',visibility);
    return()=>{window.removeEventListener('keydown',diagnostics.key,true);window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);};
  },[clock,pause,retryStage,openHelp,help,showLevels,resetRate,releaseControls,act,publish,toggleRate,selectView,toggleResult,pauseReplay,stepReplay,openLevels,skipIntro,skipFailure,pauseFailure,views,releaseInputs]);
  function fullscreen(){if(cruise.current?.active)return;if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});else document.documentElement.requestFullscreen?.().catch(()=>{});}
  function toggleSound(){if(cruise.current?.active)return;setMuted(v=>{sound.current.muted=!v;if(!v)sound.current.cancelSpeech();return!v;});sound.current?.start().catch(()=>{});}
  function releaseBrake(e){
    if(brakePointerId.current===e.pointerId)brakePointerId.current=null;
  }
  const brakePointer={
    disabled:paused,
    onPointerDown(e){
      if(!running.current||presentation.current?.active||cruise.current?.active||brakePointerId.current!==null)return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      brakePointerId.current=e.pointerId;
    },
    onPointerUp:releaseBrake,onPointerCancel:releaseBrake,onLostPointerCapture:releaseBrake,
  };
  function dragStick(e){
    const r=e.currentTarget.getBoundingClientRect();
    if(!r.width||!r.height){releaseStick(e);return;}
    const axis=fraction=>Math.max(-1,Math.min(1,fraction*2-1));
    pointerStick.current={pointerId:e.pointerId,pitch:axis((e.clientY-r.top)/r.height),roll:axis((e.clientX-r.left)/r.width)};
  }
  function releaseStick(e){
    if(pointerStick.current?.pointerId===e.pointerId)pointerStick.current=null;
  }
  const canStartStick=()=>running.current&&!presentation.current?.active&&!cruise.current?.active&&!pointerStick.current;
  const stickPointer={
    'aria-disabled':paused,
    onPointerDown(e){
      if(!canStartStick())return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStick(e);
    },
    onPointerMove(e){
      if(running.current&&pointerStick.current?.pointerId===e.pointerId)dragStick(e);
    },
    onPointerUp:releaseStick,onPointerCancel:releaseStick,onLostPointerCapture:releaseStick,
  };
  const orbitPointers={
    onPointerDown:e=>{if(pointerStick.current?.pointerId===e.pointerId||brakePointerId.current===e.pointerId||cruise.current?.active||displayedView().mode!=='exterior'||e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);cameraPointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});},
    onPointerMove:e=>{if(cruise.current?.active)return;const previous=cameraPointers.current.get(e.pointerId);if(!previous)return;const others=[...cameraPointers.current.entries()].filter(([id])=>id!==e.pointerId);if(others.length){const other=others[0][1],before=Math.hypot(previous.x-other.x,previous.y-other.y),after=Math.hypot(e.clientX-other.x,e.clientY-other.y);if(before>2&&after>2)zoomView(displayedView(),Math.log(before/after)/.0025);}else orbitView(displayedView(),e.clientX-previous.x,e.clientY-previous.y);cameraPointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});},
    onPointerUp:e=>{cameraPointers.current.delete(e.pointerId);},onPointerCancel:e=>{cameraPointers.current.delete(e.pointerId);},onLostPointerCapture:e=>{cameraPointers.current.delete(e.pointerId);},
    onDoubleClick:()=>{if(!cruise.current?.active)resetView(displayedView());},onContextMenu:e=>e.preventDefault(),
  };
  const rescuing=started&&!showLevels&&!help&&presenting&&presentation.current?.active&&presentation.current.kind==='history-rescue';
  const returnCut=state.ci605?.story?.cut;
  const pushing=started&&onApron(state);
  const intro=started&&!showLevels&&!help&&!state.result&&(airportIntro(state)||presenting);
  const historyCover=!started&&!showLevels&&!help&&presentation.current?.active&&['history-intro','qf32-intro','sichuan-intro'].includes(presentation.current.kind);
  useEffect(()=>{const el=scenery.current?.parentElement?.querySelector('.external-camera-input');if(!el)return;const wheel=e=>{e.preventDefault();if(cruise.current?.active)return;zoomView(displayedView(),e.deltaY);};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);},[viewMode,temporary,showLevels,help,intro,pushing,displayedView]);
  const displayRadio=cruiseFrame?cruise.current?.radio:replayState?.loading?null:replayState?.radio||historicalPresentationVisual(presentation.current)?.radio||state.radio;
  // The audio element may reach its end while a slow frame holds the
  // simulation clock. Clear only the matching caption, including on replay.
  const preparation=!replayState&&isGatePreparation(state,displayRadio?.active);
  const syncCaption=!!displayRadio?.active?.ci605Roll||!!displayRadio?.active?.flight||preparation||hasHistoricalRadio(state);
  const subscribeEnd=useCallback(listener=>syncCaption?sound.current?.subscribeRadioEnd(listener):undefined,[syncCaption]);
  const captionHidden=useSyncExternalStore(subscribeEnd,()=>{
    if(!syncCaption||!displayRadio?.active)return false;
    const media=sound.current?.radioPlaybackState();
    if(!matchesRadioPlayback(displayRadio,media))return false;
    if(displayRadio.active.flight&&media.failed)return true;
    if(media.bypass)return false;
    return media.ended||((preparation||state.taca110||displayRadio.active.ci605Roll||displayRadio.active.flight)&&media.loading);
  });
  const resultActive=!!state.result&&!showLevels&&!rescuing,cutsceneActive=!!cruiseFrame,callout=state.callouts.at(-1),showCard=!cutsceneActive&&!showLevels&&!started&&!state.result,level=flightLevel(state),wind=windReadout(state.airData.wind,runwayHeading(state));
  useLayoutEffect(()=>{
    if(showCard&&error)stopBoarding();
  },[showCard,error,stopBoarding]);
  function chooseMission(id,options,transition){
    if(entering.current||cruise.current?.active)return;
    const mission=playableLevel(id);
    if(!mission)return;
    diagnostics.mark('request',mission.airportId,{request:selection.current+1});
    const config={...options,levelId:id};
    if(!transition)return reset(null,false,config);
    const request=++selection.current;
    entering.current=true;
    setSelectionError('');
    setEntry({...transition,request,config,brand:entryBrand(mission)});
    // Unlock on the actual gesture. The card, language and loading updates
    // never own or restart this session.
    if(transition.boarding){
      boardingAudio.current=transition.boarding.play(boardingSource(mission),muted);
    }
  }
  function cancelEntry(){
    diagnostics.mark('cancel',flight.current.airportId);
    selection.current++;
    stopBoarding();
    finishEntry();
    if(!showLevels)openLevels();
    else entry.boarding?.select(boardingSource(playableLevel(entry.config.levelId)));
  }
  async function initializeEntry(){
    if(selection.current!==entry.request||!entering.current)return;
    try{
      await reset(null,false,entry.config,entry.request);
    }catch(reason){
      if(selection.current!==entry.request)return;
      setSelectionError(reason.message||String(reason));
      cancelEntry();
    }
  }
  const tacaPrelude=state.taca110&&failureState?.active;
  const replayUnavailable=state.taca110&&replayState?.loading&&(failureState?.replayUnavailable||replayState.error);
  const fadeOpacity=tacaPrelude?failureState.opacity:replayUnavailable ? .35 :
    Math.max(replayState?.opacity??1,failureState?.active?failureState.opacity:0);
  const displayViewMode=temporary?'exterior':pushing||intro||historyCover?historicalPresentationView(presentation.current)??'exterior':viewMode,cockpitIntro=intro&&presentation.current?.kind==='sichuan-intro'&&displayViewMode==='cockpit';
  const attributionAirport=resultActive?(replayState?.airportId??state.airportId):state.airportId;
  const attributionSource=airportBaseId(attributionAirport),attributionData=airportOf(attributionAirport).data,attributionLayout=attributionData?.layoutId;
  const ground=groundActive(state),destinationProgress=cruiseFrame?.committed?{...loadingProgress,airportId:state.airline?.destination,error}:prefetchProgress;
  const showTask=started&&!showLevels&&!help&&!state.result&&!pushing&&!intro&&!rescuing&&(showProcedure||state.cx780);
  const taskVisible=showTask&&!state.taca110&&!state.cx780&&!state.af447&&!state.sichuan&&!state.qf32&&!state.historical&&state.airline?.phase!=='arrival-preview';
  const atc=state.atc,protection=state.routeProtection;
  const instruction=getInstruction(state,taskVisible||(!ground&&!!atc?.clearance));
  const deviation=atc?.deviation&&(atc.seconds>=6||atc.terrainPriority)&&!instruction.includes(atc.deviation.text);
  const offRoute=protection?.warning&&!protection.suspended;
  const blockTransitionInput=e=>{if(cruise.current?.active||flight.current.sichuan?.incapacitation){e.preventDefault();e.stopPropagation();}};
  // A click can arrive after resume even when its pointer went down before
  // or during pause. Keep camera, menus and replay outside these groups.
  const flightControls={
    className:'flight-controls',disabled:paused||!!returnCut,
    onPointerDownCapture:e=>{
      const button=e.target.closest('button');
      if(button&&!flightPaused())pressedButtons.current.add(button);
    },
    onPointerCancelCapture:e=>pressedButtons.current.delete(e.target.closest('button')),
    onClickCapture:e=>{
      // Reading the checklist or taxi map is safe while its actions stay disabled.
      if(e.target.closest('.task-details > summary'))return;
      const button=e.target.closest('button');
      if(flightPaused()||button&&e.detail>0&&!pressedButtons.current.delete(button)){
        e.preventDefault();
        e.stopPropagation();
      }
    }
  };
  const touchFlight=touch&&started&&!temporary&&!showLevels&&!help&&!state.result&&!intro&&!rescuing&&!cutsceneActive;
  const yoke=is747(state)?'747':state.systems.power?'737':null;
  const exterior=displayViewMode==='exterior';
  const instrumentsOpen=touch?exterior&&touchPanel==='instruments':externalInstruments;
  useLayoutEffect(()=>setTouchPanel(null),[displayViewMode,touch]);
  const languageSwitch=<button data-menu-focus={showLevels||resultActive} className="language-switch" onClick={()=>setLanguage(language==='zh'?'en':'zh')} aria-label={language==='zh'?'切换至英语':'Switch to Chinese'} title={language==='zh'?'切换至英文界面和英语通话':'Chinese interface and radio'}>{language==='zh'?'EN':'ZH'}</button>;
  const statusLine=<div className={`instruction ${state.warning||state.flightEnvelope?.conditions.length||state.mission?.alert||state.terrain?.level||state.routeProtection?.warning||state.atc?.deviation&&(state.atc.seconds>=6||state.atc.terrainPriority)?'caution':''}`} role="status">{state.warning||state.flightEnvelope?.conditions.length?<Warning weight="fill"/>:<span className="status-dot"/>}<span>{instruction}</span></div>;
  const utilities=<>
    <MenuButton data-menu-focus={!playing} onClick={openHelp} aria-label="操作说明" title="操作说明 · H"><Info/></MenuButton>
    {playing&&<MenuButton data-menu-focus={false} className="diagnostics-export" onClick={exportDiagnostics} title="导出诊断包" aria-label="导出诊断包"><DownloadSimple/></MenuButton>}
    <MenuButton data-menu-focus={!playing} className="sound-button" onClick={toggleSound} aria-label={muted?'开启声音':'静音'}>{muted?<SpeakerSlash/>:<SpeakerHigh/>}</MenuButton>
    <MenuButton data-menu-focus={!playing} className="fullscreen-button" onClick={fullscreen} aria-label="全屏"><ArrowsOut/></MenuButton>
  </>;
  function finishActivation(e){
    if(e.detail>0&&running.current&&!e.target.closest('select'))releaseGameFocus();
  }
  return <main onClick={finishActivation} className="sim-shell" data-airport-layout={state.airportLayout?.layoutId}><div onClickCapture={blockTransitionInput} onPointerDownCapture={blockTransitionInput} data-cruise-transition={cruiseFrame?.phase} style={{'--result-opacity':tacaPrelude?1-failureState.opacity:1,'--hypoxia-blur':`${!resultActive&&state.sichuan?sichuanSymptoms(state).blur:0}px`,'--hypoxia-color':!resultActive&&state.sichuan?sichuanSymptoms(state).desaturation:1}} className={`stage ${touchFlight?'touch-flight':''} ${!resultActive&&state.sichuan?'sichuan-symptoms':''} ${!resultActive&&state.sichuan?.incapacitation?'sichuan-unconscious':''} ${resultActive?'result-active':''} ${cutsceneActive?'cruise-active':''} ${intro||rescuing||historyCover?'ground-cinematic':''} ${cockpitIntro?'cockpit-intro':''} ${displayViewMode!=='cockpit'?'view-exterior':''} ${(touchFlight||viewMode==='exterior')&&instrumentsOpen?'instruments-expanded':''}`} data-time-of-day={resultActive?replayState?.timeOfDay??state.timeOfDay:state.timeOfDay} data-active-view={displayViewMode} inert={showLevels}>
    {radioError&&<div className="radio-error" role="alert" translate="no">{language==='en'?'Radio audio unavailable. Transmission skipped.':'无线电语音加载失败，已跳过该句。'}</div>}
    {cutsceneActive&&<div ref={cutsceneOverlay} className="cruise-cutscene" role="status" aria-label="爬升至巡航高度 · 航程略过" data-phase={cruiseFrame.phase} style={{backgroundColor:`rgba(0,0,0,${cruiseFrame.opacity})`}}>
      {!cruiseFrame.committed&&!captionHidden&&cruiseFrame.radio&&<aside className="cruise-radio" style={{opacity:cruiseFrame.phase==='black'?1:1-cruiseFrame.opacity}}><small>{cruiseFrame.radio.role==='tower'?'空管':'飞行员'}</small><p>{cruiseFrame.radio.text}</p></aside>}
      <DestinationProgress progress={destinationProgress}/>
    </div>}
    {!cutsceneActive&&!temporary&&!showLevels&&state.airline&&!state.airline.arrivalReached&&prefetchProgress?.airportId===state.airline.destination&&<DestinationProgress progress={prefetchProgress}/>}
    {attributionLayout===kaiTakManifest.layoutId?!showLevels&&
      <a className="airport-attribution" href={siteUrl(kaiTakManifest.path)} target="_blank" rel="noreferrer">VHHH · Kai Tak 1993 · IGS 13</a>
      :!state.taca110&&!state.ural178&&attributionAirport!=='training'&&attributionAirport!=='af447'&&!showLevels&&<a className="airport-attribution" href={siteUrl(attributionLayout?airportOf(attributionAirport).data.manifestPath.replace('manifest.json','airport.json'):['xiaoshan','changi','jfk','kansai','daxing','shuangliu'].includes(attributionSource)?`assets/cities/${attributionSource}/sources-v${attributionSource==='xiaoshan'?2:1}.json`:`assets/maps/${attributionSource==='lax'?'lax-city':attributionSource}-source.json`)} target="_blank" rel="noreferrer">{attributionLayout?<>{airportOf(attributionAirport).ident} · {airportOf(attributionAirport).historicalLayout?'2010 双跑道':'现代 三跑道'} · CAD Hong Kong · USGS Landsat · SRTM{attributionData.sources.some(source=>source.id==='osm-modern')?' · © OpenStreetMap / ODbL':''}</>:<>{airportOf(attributionAirport).ident} · © OpenStreetMap contributors / ODbL · OurAirports · Mapzen / USGS{attributionSource==='lax'?' · USDA NAIP 2022':attributionSource==='xiaoshan'?' · Sentinel-2 · EAB':attributionSource==='changi'?' · Sentinel-2':['jfk','us1549'].includes(attributionSource)?' · USDA NAIP 2022':attributionSource==='kansai'?' · GSI · Microsoft':['daxing','shuangliu'].includes(attributionSource)?' · S2 · EAB':''}</>}</a>}
    {!temporary&&!showLevels&&!resultActive&&languageSwitch}
    <div className="scenery" ref={scenery}/>{resultActive&&replayState?.incapacitation&&<div className="sichuan-incapacitation" style={{background:`rgba(0,0,0,${incapacityVisual({sichuan:{incapacitation:replayState.incapacitation}}).opacity})`,pointerEvents:"none"}} aria-hidden="true"/>}<SichuanVision state={state} active={started&&!resultActive&&!showLevels&&!help&&!intro}/><SichuanMaskTask state={state} onAction={act} motionScale={cabinScale} active={started&&playing&&!resultActive&&!showLevels&&!help&&!intro&&displayViewMode==='cockpit'}/>
    {resultActive&&<div key={replayState?.revealId} className="replay-fade" aria-hidden="true"
      ref={replayState?.revealing&&!failureState?.active?revealReplayFrame:null}
      style={{opacity:fadeOpacity}}/>}
    {resultActive&&<div className="replay-utilities">
      {languageSwitch}
      <button data-menu-focus className="icon-button" onClick={toggleSound} aria-label={muted?'开启声音':'静音'}>{muted?<SpeakerSlash/>:<SpeakerHigh/>}</button>
      <button data-menu-focus className="icon-button diagnostics-export" onClick={exportDiagnostics} title="导出诊断包" aria-label="导出诊断包"><DownloadSimple/></button>
      <button data-menu-focus className="icon-button" onClick={fullscreen} aria-label="全屏"><ArrowsOut/></button>
    </div>}
    {!resultActive&&displayViewMode==='exterior'&&!showLevels&&!help&&!intro&&!rescuing&&<div className="external-camera-input" {...orbitPointers} aria-label="机外镜头操作区"/>}
    {!temporary&&<>
    <fieldset {...flightControls}>
    {!resultActive&&displayViewMode==='cockpit'&&<CockpitInstruments
      key={touchFlight?'mobile':'standard'} state={state} yoke={yoke} rig={cockpitRig} touch={touch}
      interactive={playing&&!showLevels&&!help&&!cutsceneActive&&!intro&&(!touch||touchFlight)}
      onAction={act} inputReset={inputReset}>
      {!showLevels&&<CockpitFrame state={state} frameRef={cockpitTrim}/>}<SichuanWindshield state={state}/>
      {!touch&&<AircraftControls key={inputReset} state={state} onAction={act} brakePointer={brakePointer}/>}
    </CockpitInstruments>}
    {!resultActive&&(touchFlight||!touch&&viewMode!=='cockpit'&&!pushing)&&!showLevels&&!help&&!intro&&!rescuing&&<ExternalView touch={touch} inputReset={inputReset} state={state} onAction={act} instrumentActive={playing&&!cutsceneActive} brakePointer={brakePointer} expanded={instrumentsOpen} stick={!touch&&<StickReadout yoke={yoke} ground={ground} pitch={state.stickPitch} roll={state.stickRoll} pointer={stickPointer}/>}/>}
    {!touch&&!resultActive&&viewMode==='cockpit'&&!showLevels&&!help&&!pushing&&!intro&&!rescuing&&<div className="cockpit-stick-panel"><StickReadout yoke={yoke} ground={ground} pitch={state.stickPitch} roll={state.stickRoll} pointer={stickPointer}/></div>}
    {touchFlight&&exterior&&touchPanel==='ap'&&<section className="touch-autopilot" aria-label="自动驾驶面板">
      <FCU touch state={state} onAction={act}/>
    </section>}
    {touchFlight&&!pushing&&<aside className="touch-controls" aria-label="触屏操纵">
      <TouchStickReadout key={`stick-${inputReset}`} pitch={state.stickPitch} roll={state.stickRoll} ground={ground}
        stick={pointerStick} canStart={canStartStick} paused={paused}/>
      <button {...brakePointer} aria-pressed={state.brake}>刹车</button>
      <AircraftControls touch key={inputReset} state={state} onAction={act}/>
    </aside>}
    </fieldset>
    {!resultActive&&!rescuing&&<header className="toolbar">
      {!showLevels&&!help&&!pushing&&!intro&&<ViewSelector exteriorLocked={!exteriorAllowed(state)} mode={viewMode} onSelect={selectView} expanded={instrumentsOpen} onToggle={()=>touch?togglePanel('instruments'):setExternalInstruments(v=>!v)}/>}
      {touchFlight&&pushing&&<button className="external-instruments-toggle" aria-pressed={instrumentsOpen} onClick={()=>togglePanel('instruments')}>仪表</button>}
      {touchFlight?<AutopilotStatus state={state} open={touchPanel==='ap'} onToggle={exterior?()=>togglePanel('ap'):null}/>:<div className="level-toolbar">
        <MenuButton data-menu-focus={!playing} className="level-menu-button" onClick={openLevels} aria-label="选择关卡" title="选择关卡"><SquaresFour weight="fill"/></MenuButton>
        <span className="current-level-title">{state.trainingFlight&&<>{state.trainingFlight.number} · </>}{level.optionalFor?'可选挑战':state.airline?.flight?.number??String(level.order).padStart(2,'0')} · {level.title}{state.mission?.practice&&<small> · 阶段练习</small>}</span>
      </div>}
      {!touchFlight&&statusLine}
      <div className="toolbar-actions">
        {state.kaiTak&&<button className="kt-wiper" aria-label="雨刷 R" aria-pressed={state.kaiTak.wiper} onClick={()=>act(toggleWiper)}>WIPER</button>}
        <MenuButton data-menu-focus={!playing} aria-pressed={!!(showProcedure||state.cx780)} disabled={!!state.cx780} onClick={()=>setShowProcedure(v=>!v)} aria-label="显示或隐藏飞行流程" title="飞行流程"><ListChecks/></MenuButton>
        {!touchFlight&&utilities}
        <MenuButton data-menu-focus={!playing} primary className="pause-button" onClick={pause} disabled={!loaded||!!error||!!state.result} aria-label={playing?'暂停':'继续飞行'}>{playing?<Pause weight="fill"/>:<Play weight="fill"/>}</MenuButton>
      </div>
    </header>}
    <fieldset {...flightControls}>
    <FlightRegion active={touchFlight} className="flight-task">
    {touchFlight&&statusLine}
    {showTask&&(state.taca110?<TacaPanel state={state} onRetry={retryStage}/>:state.cx780?<Cx780Panel key={inputReset} state={state} onAction={act} onRetry={retryStage}/>:state.af447?<Af447Panel state={state}/>:state.sichuan?<SichuanPanel state={state} onAction={act} onSkip={()=>act(f=>{resetRate();requestSichuanSkip(f);})}/>:state.qf32?<Qf32Panel state={state} onAction={act}/>:state.historical?<HistoryPanel state={state} onAction={act}/>:ground?<GroundPanel state={state} onAction={act} onRetry={retryStage}/>:['climb','cruise-ready','enroute','enroute-descent','arrival'].includes(state.airline?.phase)?<FlightJourneyPanel instruction={instruction} state={state} onAction={act} onSkipCruise={()=>beginCruise()}/>:state.airline?.phase==='arrival-preview'?null:<ProcedurePanel instruction={instruction} state={state} onAction={act} onRetry={retryStage}/>)}
    </FlightRegion>
    <FlightRegion active={touchFlight} className="flight-alerts">
    {started&&!showLevels&&!help&&!state.result&&!intro&&!rescuing&&<AlertButton state={state} act={act}/>}
    {!state.result&&!showLevels&&started&&callout&&!state.terrain?.level&&state.time-callout.time<5&&!help&&<div className={`callout-banner ${callout.kind}`} aria-live="polite">{callout.text}</div>}
    {started&&!showLevels&&!help&&!state.result&&state.stallWarning?.active&&<div className="stall-alert" role="alert"><strong>STALL · 失速警告</strong>{!state.af447&&!state.cx780&&<span>前推侧杆降低迎角 · 检查速度与推力</span>}</div>}
    {started&&!showLevels&&!help&&!state.result&&state.terrain?.level>0&&<div className={`terrain-alert severity-${state.terrain.level}`} role="alert"><strong>{state.terrain.level===2?'PULL UP':'TERRAIN AHEAD'}</strong><span>{state.terrain.level===2?'地形危险 · 立即避让':'前方地形升高'}</span></div>}
    </FlightRegion>
    </fieldset>
    <FlightRegion active={touchFlight} className="flight-comms">
    {!cutsceneActive&&!showLevels&&started&&displayRadio?.active&&!captionHidden&&!cx780Caption&&!help&&!rescuing&&(!state.result||!failureState?.active)&&<RadioCaption state={state} radio={displayRadio} language={language}/>}
    {started&&!showLevels&&!help&&!state.result&&!intro&&!rescuing&&ground&&!pushing&&!showTask&&
      <div className="atc-stack"><GroundPermission state={state}/></div>}
    {started&&!showLevels&&!help&&!state.result&&!intro&&!rescuing&&!ground&&!state.sichuan&&atc?.clearance&&(!taskVisible||deviation||offRoute||atc.terrainPriority)&&<div className="atc-stack">
      {(deviation||offRoute||atc.terrainPriority)&&<aside className={`atc-advisory ${atc.terrainPriority?'danger':''}`} role="alert">
        {atc.terrainPriority&&<strong>避障优先</strong>}
        {deviation&&<div>{atc.deviation.text}</div>}
        {offRoute&&<div>{`航路偏离 ${(protection.distance/1000).toFixed(1)} km`}{protection.remaining!=null?` · 持续偏离将失败，剩余 ${Math.ceil(protection.remaining)} 秒`:''}</div>}
      </aside>}
      {!taskVisible&&<Clearance state={state} standalone/>}
    </div>}
    </FlightRegion>
    <fieldset {...flightControls}>
    {pushing&&!intro&&!showLevels&&!help&&!showCard&&!state.result&&<div className="apron-controls"><ConfigurationControls state={state} onAction={act} apron/></div>}
    {(state.ground?.stage==='leaving'||state.ural178&&state.ground?.stage==='gate'&&!intro)&&started&&!showLevels&&!help&&!state.result&&<PushbackPanel onRetry={retryStage} onAction={act} state={state}/>}
    </fieldset>
    </>}
    {started&&!resultActive&&!rescuing&&!showLevels&&!help&&!returnCut&&state.ci605?.practice?.guide&&<PracticeGuide state={state}/>}
    {intro&&state.kaiTak&&<Opening time={presentation.current.elapsed} paused={paused} onPause={pause} onSkip={skipIntro}/>}
    {returnCut&&started&&!showLevels&&!help&&!resultActive&&<Holding cut={returnCut} paused={paused} onPause={pause} onSkip={()=>{
      const s=flight.current;
      if(!running.current||!finishCi605Return(s,returnCut))return;
      releaseControls();sound.current?.resetSpeech();recording.current.observe(s);publish();
    }}/>}
    {intro&&!state.kaiTak&&!state.historical&&!state.qf32&&!state.sichuan&&<div className="airport-intro"><p>{airportOf(state).english} · {airportOf(state).ident}</p><h2>{airportOf(state).name}</h2><span>{state.airline?.phase==='arrival-preview'||presenting?'目的机场 · 进近前展示':`${state.ground?.stand} 机位 · 自动离位准备`}</span><button className="text-button skip-intro" disabled={paused} onClick={skipIntro}>跳过机场展示</button></div>}
    {(intro&&(state.historical||state.qf32||state.sichuan||state.af447)||rescuing)&&<HistoricalPresentationOverlay presentation={presentation.current} playing={playing} onSkip={skipIntro} onPause={pause}/>}
    {!resultActive&&started&&!loaded&&!showLevels&&!showCard&&<div className="ground-transition"><div className="airport-loading-card"><GameIcon/>{error?<><p role="alert">{error}</p><button className="primary-button" onClick={retryAirport}>重新加载</button></>:<><h2>正在准备目标机场…</h2><LoadingProgress progress={loadingProgress}/></>}</div></div>}
    {started&&!showLevels&&!help&&!state.result&&state.ground?.stage==='skip'&&<div className="ground-transition"><span>{getInstruction(state)}</span></div>}
    {paused&&!clock.suspended&&!showLevels&&!help&&!intro&&!returnCut&&!rescuing&&!cutsceneActive&&loaded&&!error&&
      <PauseMenu onExport={exportDiagnostics} onResume={pause} onHelp={openHelp} onMenu={openLevels}/>}
    {showCard&&<Briefing onRetry={retryAirport} onEditRoute={openLevels} state={state} onReset={reset} onStart={start} onRunway={()=>{act(skipUralDeparture);start();}} onHelp={openHelp} loaded={loaded} error={error} loadingProgress={loadingProgress}/>}
    {!showLevels&&state.result&&resultPanel&&(!tacaPrelude||failureState.revealing)&&!help&&!rescuing&&<LevelResult prelude={failureState?.active} cx780Caption={cx780Caption} onPractice={()=>reset(null,false,{historical:{mode:state.historical?.mode,practice:true,finalApproach:true}})} onClose={toggleResult} state={state} onRetry={retryStage} onRestart={()=>reset(state.mode,true)} onNext={()=>reset(null,false,{levelId:nextLevel(state.levelId,aircraftSelectionAvailable(level)?state.aircraft.model:undefined,{runways:state.runways}).id,...(aircraftSelectionAvailable(level)?{aircraft:state.aircraft}:{})})} onMenu={openLevels}/>}
    {!temporary&&!resultActive&&!rescuing&&<footer className="cockpit-footer">{touchFlight&&<>
      <button className="more-toggle" aria-label="更多操作" aria-expanded={touchPanel==='more'} onClick={()=>togglePanel('more')}>•••</button>
      {touchPanel==='more'&&<div className="touch-utilities" onClick={()=>setTouchPanel(null)}>
        <MenuButton data-menu-focus={!playing} onClick={openLevels} aria-label="选择关卡"><SquaresFour weight="fill"/></MenuButton>
        {utilities}
        <fieldset {...flightControls}><button className="retry-button" onClick={()=>reset(state.mode,true)} disabled={!loaded||!!error} title="从头重试"><ArrowCounterClockwise/></button></fieldset>
      </div>}
    </>}<span className="flight-label"><span className="status-dot"/>{state.ci605?.story?<b>CAL 605 · {state.kaiTak.round} / FUEL {Math.round(state.ci605.story.fuel)} kg</b>:<>{state.weight.toFixed(1)} t · 风 {Math.round(wind.directionDeg)}° / {Math.round(wind.speedKt)} kt</>}</span><div className="keyboard-legend"><Keyboard/><span><kbd>↑↓←→</kbd>{yoke?'YOKE':'侧杆'}</span>{state.sichuan&&<span><kbd>O</kbd>面罩</span>}<span><kbd>F / ⇧F</kbd>襟翼</span><span><kbd>G</kbd>起落架</span><span><kbd>Z</kbd>怠速</span><span><kbd>W/S</kbd>推力杆</span><span><kbd>空格</kbd>刹车</span></div>{!state.historical&&!state.af447&&<FastForwardButton scale={timeScale} onChange={setHeldRate} cancelKey={fastForwardReset} disabled={!playing||!loaded||showLevels||help||!!error||!!state.result||!canSichuanAccelerate(state)}/>}{!touchFlight&&<fieldset {...flightControls}><button className="retry-button" onClick={()=>reset(state.mode,true)} disabled={!loaded||!!error} title="从头重试"><ArrowCounterClockwise/></button></fieldset>}</footer>}
    {resultActive&&<FailureOverlay status={failureState}/>}
    {resultActive&&replayState?.power&&!resultPanel&&<output className="classic-replay">
     {replayState.stage?.toUpperCase()} BUS {replayState.power.source} · APU {replayState.power.apu.toUpperCase()}
     {replayState.flap&&<span> · SEL {replayState.flap.selected} TE {replayState.flap.actual} {replayState.flap.status}</span>}
     {replayState.engines.map((e,i)=><span key={i}> · {i+1} {e.start.toUpperCase()} N1 {Math.round(e.n1)}% {Math.round(e.thrustN/1000)} kN</span>)}
    </output>}
    {resultActive&&<ReplayControls flight={state.airline?.flight??state.trainingFlight} kaiTak={!!state.ci605?.story} practice={state.ci605?.practice} onSeek={state.taca110||state.ci605?.story?seekReplay:null} prelude={failureState} onSkipPrelude={skipFailure} onPausePrelude={pauseFailure} status={replayState} panel={resultPanel} onPanel={toggleResult} onPause={pauseReplay} onStep={stepReplay} onMenu={openLevels} onRestart={()=>reset(state.mode,true)}/>}
  </div>
    {clock.suspended&&<MenuDialog name="resume" title="飞行已暂停">
      <MenuButton primary onClick={resumeFlight}><Play weight="fill"/>继续飞行</MenuButton>
    </MenuDialog>}
    {showLevels&&<HomeMenu {...{catalogViews,airlineDraft,firstMenu,state,started,progress,historyProgress,languageSwitch,logbook,selectionError}}
      settings={{onExport:exportDiagnostics,muted,toggleSound,cloudLimit,changeClouds:cycleClouds,cabinScale,changeCabin:cycleCabin}}
      onHelp={()=>setHelp(true)}
      onNavigate={()=>{selection.current++;setSelectionError('');}}
      onChoose={chooseMission}
      onResume={()=>{diagnostics.mark('resume',flight.current.airportId);setShowLevels(false);updatePlaying(true);sound.current?.start().catch(()=>{});}}
      onClose={()=>{selection.current++;setTouchPanel(null);setSelectionError('');setShowLevels(false);}}/>}
    {entry&&<EntryTransition key={entry.request} origin={entry.origin} brand={entry.brand} ready={showCard} onCovered={initializeEntry}
      onCancel={cancelEntry} onFinish={finishEntry}/>}
    {help&&<MenuDialog name="help" title="操作说明" onClose={()=>setHelp(false)}><p className="help-level-note">当前：{level.title} · {level.keys}</p><div className="help-grid">{[['1 / 2','驾驶舱 / 机外'],['↑ / ↓','前推压头 / 后拉抬头'],['← / →','滚入 / 反向改平'],['Shift','按住精细操纵'],['W / S','增减推力杆'],['F / ⇧F','襟翼放 / 收一档'],['G','起落架'],['Q / E','方向舵左 / 右（默认辅助）'],['I / A','APPR 预位 / AP1'],['D / U','FD / 自动推力'],['B / M','扰流板预位 / 自动刹车'],['Z / L','IDLE / CL 档'],['V','反推'],['空格','手动刹车'],...(state.sichuan?[['O','佩戴氧气面罩']]:[])].filter(([key])=>!state.historical&&!state.sichuan&&!state.af447||!['I / A','D / U','B / M','Z / L','V'].includes(key)).map(([key,label])=><div key={key}><kbd>{key}</kbd><span>{label}</span></div>)}</div>{state.af447?null:state.sichuan?<p className="help-tip"><strong>保持飞机，权衡供氧与下降时机。</strong><br/>按O打开或放下面罩。按住操纵区稳住飞机，再松手完成释放、拉近、贴合固定与供氧检查。失误需要重来；按住操纵区不能同时操作面罩。暂停会松开操作，飞机不会自动代飞。有效供氧前不能切机外视角；低温影响独立累积，沿安全航路下降后逐步缓解。副驾驶始终无法协助操纵；第二机长只协助导航、通信和检查，全程由你手飞。手动推力W / S，接地Z收怠速并按空格人工制动，自动刹车和反推不可用。</p>:state.qf32?<p className="help-tip"><strong>先稳定，再评估剩余能力。</strong><br/>处置阶段可使用AP并由机组管理推力。按实际重量与受损构型准备返场，备用放轮需要时间。手动接管后用W / S控速，接地后收推力、反推和人工制动。T或流程面板可中止进近并重新安排，损伤与燃油状态继续保留。停稳后核对消防报告与安全出口。</p>:state.historical?<p className="help-tip"><strong>决策阶段由副驾驶操纵，确认水上迫降后由你手飞。</strong><br/>保持收轮，按能量逐级选择 CONF 2。用姿态管理空速，顺河对正，保持机翼平稳并轻柔拉平。入水后由水阻减速，等待漂浮稳定与撤离。提前接管和末进近均为练习，不计正式成绩。<br/>手动阶段可选择自由操纵、河面或具体跑道导航。空速稳定仍在消耗高度；为放轮、襟翼和制动保留余量。</p>:<p className="help-tip"><strong>松键回杆，飞机保留已有姿态；反向操纵逐步改平。</strong><br/>完整进近：I 预位，按指引减速放襟翼、放轮并完成着陆检查。AP1 可辅助截获与跟踪，200 英尺以下手动接管。30 英尺附近拉平，Z 收到 IDLE，接地后反推与制动。不稳定时点击复飞或将推力杆推至 TOGA；着陆关卡随后按 ND 继续返场，最终落地停稳才通关。</p>}{!showLevels&&<button data-menu-focus className="text-button rudder-assist-toggle" disabled={paused} aria-pressed={state.controls.rudderAssist} onClick={()=>act(f=>{f.controls.rudderAssist=!f.controls.rudderAssist;})}>方向舵辅助：{state.controls.rudderAssist?'开启':'关闭'} · Q / E 手动修正</button>}<button data-menu-focus className="text-button cloud-quality-toggle" onClick={()=>cycleClouds()}>{cloudLimit==='low'?'云层画质上限 · 低':'云层画质上限 · 中'}</button><button data-menu-focus className="text-button cabin-motion-toggle" onClick={()=>cycleCabin()}>驾驶舱颠簸：{cabinScale===1?'标准':cabinScale===.35?'减弱':'关闭'}</button>{!showLevels&&<button data-menu-focus className="primary-button" onClick={()=>{setHelp(false);if(!state.result)pause();}} disabled={!loaded||!!error}><Play weight="fill"/>{started?'继续飞行':'明白，开始飞行'}</button>}<p className="help-tip">机外方向键始终按飞机自身方向操纵。机外视角默认从机尾跟随；拖动画面空白处环绕，滚轮或双指缩放，双击回到机尾。暂停时仍可观察。</p>{!state.historical&&!state.af447&&<p className="help-tip">底部快进：按住 2×，上拖 4×，长距离上拖 8×，松开恢复正常速度。</p>}<p className="help-shortcuts">{state.historical||state.af447?'P 暂停 · 杆位框可拖动':'P 暂停 · K 重试阶段 · X 高空 2× · 杆位框可拖动'}</p></MenuDialog>}
  </main>;
}

function DestinationProgress({progress}){
  if(!progress?.airportId)return null;
  const percent=progress.percent??0;
  return <div className="destination-prefetch" role="progressbar" aria-label="目的机场加载进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span>{progress.error?'目的机场载入失败，正在重试…':percent===100?'目的机场已准备就绪':'目的机场准备中'}</span> · {airportOf(progress.airportId).iata} · {percent}%</div>;
}
