import {ThrustLever} from './ThrustLever.jsx';
import {airExercise} from './missions/basic-air.js';
import {highLiftStatus} from './sim/configuration.js';
import {FireStatus} from './history/FireStatus.jsx';
import {UralBriefing} from './history/ural178/Panel.jsx';
import {GameIcon} from './BrandMark.jsx';
import {Clearance,TaskGoals} from './TaskPanel.jsx';
import {ArrivalClearance,RouteActions} from './FlightJourneyPanel.jsx';
import {ilsStarts} from './missions/arrival.js';
import {TacaBriefing} from './history/taca110/Panel.jsx';
import {Cx780Briefing} from './history/cx780/Panel.jsx';
import {Af447Briefing} from './history/af447/Panel.jsx';
import {SichuanBriefing}from'./history/sichuan/Panel.jsx';
import {airbusFcu,fcuFamily,toggleFcuPower,stepVerticalSpeed} from './aircraft/airbus-fcu.js';
import {AirbusWindow} from './aircraft/AirbusWindow.jsx';
import {selectedAltitudeMSLFt} from './sim/altitude.js';
import {aircraftLiveries} from './aircraft/catalog.js';
import {DispatchWarning} from './DispatchWarning.jsx';
import {dispatchAvailability,aircraftSelectionAvailable,aircraftMissionBriefing} from './missions/aircraft-selection.js';
import {Qf32Briefing}from'./history/qf32/Panel.jsx';
import {flapIndication,flapsJammed,departureLimit,takeoffFlapsReady} from './aircraft/flaps.js';
import {aircraftDefinition,flapLabels} from './aircraft/registry.js';
import {LoadingProgress}from './LoadingProgress.jsx';
import {groundActive,groundFrozen,taxiAdvice} from './missions/ground.js';
import {cockpitLayoutFor} from './views/fcu-layout.js';
import {flightLevel} from './missions/catalog.js';
import {runwayOf,airportOf} from './airports/registry.js';
import {levelChecks,levelInstruction,holdConfiguration} from './missions/runtime.js';
import { AirplaneLanding, ArrowCounterClockwise, CheckCircle, Play, Warning } from '@phosphor-icons/react';
import {taxiRange} from './missions/taxi-speed.js';
import { clamp, KT, NM, PHASES, radioAltitude, thrustDetent, targetSpeed, landingChecks, flapSelectionLocked, stepFlaps, toggleGear, apInhibit, toggleAP, toggleApproach, approachAvailable, setDetent, setLever, cycleAutoBrake, toggleReverse, beginGoAround, confirmChecklist,toggleAutoThrust,confirmAction } from './flight.js';

function FCUTarget({value,onDecrease,onIncrease,decreaseLabel,increaseLabel,disabled=false}){
 return <div className="fcu-value-control"><output>{value}</output><div className="fcu-step-buttons"><button aria-label={increaseLabel} disabled={disabled} onClick={onIncrease}>+</button><button aria-label={decreaseLabel} disabled={disabled} onClick={onDecrease}>−</button></div></div>;
}

export function FCU({state:s,onAction,children,physical=false,touch=false,classic=false,jumbo=false,readout}){
  const FCU_STYLES=cockpitLayoutFor(s).styles,speedRange=aircraftDefinition(s).operations.selectedSpeedRangeKt;
  const boeing=classic||jumbo;
  const display=boeing?null:airbusFcu(s);
  const windowFor=id=>display?<AirbusWindow id={id} {...display[id]}/>:readout(id,{
    spd:Math.round(targetSpeed(s)),hdg:Math.round(s.selectedHeading)%360,alt:Math.round(selectedAltitudeMSLFt(s)),
  }[id]);
  const change=(key,delta,min,max)=>onAction(f=>{
    if(f.qf32){
      if(key==='selectedSpeed'){f.qf32.speedOverride=clamp((f.qf32.speedOverride??f.selectedSpeed)+delta,min,max);f.speedMode='selected';}
      else if(key==='selectedHeading')f.qf32.headingOverride=((f.qf32.headingOverride??f.selectedHeading)+delta+360)%360;
      else f.qf32.altitudeOverride=clamp((f.qf32.altitudeOverride??f.selectedAltitude)+delta,1000,12000);
      return;
    }
    const current=key==='selectedSpeed'&&f.speedMode==='managed'&&approachAvailable(f)?targetSpeed(f):f[key];
    f[key]=clamp(current+delta,min,max);
    if(key==='selectedSpeed')f.speedMode='selected';
    if(key==='selectedHeading')f.selectedHeading=(f.selectedHeading+360)%360;
  });
  const toggleSpeedMode=f=>{
    if(f.speedMode==='managed'&&approachAvailable(f)&&!f.qf32)f.selectedSpeed=targetSpeed(f);
    f.speedMode=f.speedMode==='managed'?'selected':'managed';
    if(f.qf32&&f.speedMode==='managed')f.qf32.speedOverride=null;
  };
  return <section className={`fcu-panel${jumbo?' b744-mcp':classic?' classic-mcp':' airbus-fcu'}${physical?' fcu-physical':''}`}
    data-family={display?fcuFamily[s.aircraft.model]:undefined} data-powered={display?.powered}
    style={physical?FCU_STYLES.panel:undefined} aria-label={jumbo?'747 MCP':classic?'737 MCP':'飞行控制面板 FCU'}>
    {/* Remount the size container when V/S switches between a readout and a selector. */}
    <div key={s.mission?.kind==='autopilot'?'vs-select':'vs-readout'} className="fcu-target-bank" style={physical?FCU_STYLES.targets:undefined}>
    <div className="fcu-selection"><button className="fcu-label" disabled={!!s.af447} onClick={()=>onAction(toggleSpeedMode)} title="切换管理 / 选择速度">SPD {jumbo?<small>{s.speedMode==='managed'?'AUTO':'SEL'}</small>:(classic||display.powered&&!s.af447)&&<small>{s.speedMode==='managed'?'管理':'选择'}</small>}</button><FCUTarget disabled={!!s.af447} value={windowFor('spd')} decreaseLabel="目标速度减少" increaseLabel="目标速度增加" onDecrease={()=>change('selectedSpeed',-5,...speedRange)} onIncrease={()=>change('selectedSpeed',5,...speedRange)}/></div>
    <div className="fcu-selection"><span className="fcu-label">HDG</span><FCUTarget value={windowFor('hdg')} decreaseLabel="目标航向减少" increaseLabel="目标航向增加" onDecrease={()=>change('selectedHeading',-5,-5,360)} onIncrease={()=>change('selectedHeading',5,-5,360)}/></div>
    <div className="fcu-selection altitude-selection"><span className="fcu-label">ALT <small>MSL</small></span><FCUTarget value={windowFor('alt')} decreaseLabel="目标高度减少" increaseLabel="目标高度增加" onDecrease={()=>change('selectedAltitude',-500,1000,6000)} onIncrease={()=>change('selectedAltitude',500,1000,6000)}/></div>
    {display&&<>
      <div className={s.mission?.kind==='autopilot'?'fcu-selection':'fcu-selection vs-selection'}><span className="fcu-label">V/S</span>
       {s.mission?.kind==='autopilot'?<FCUTarget value={windowFor('vs')} disabled={!display.powered} decreaseLabel="垂直速度减少" increaseLabel="垂直速度增加" onDecrease={()=>onAction(f=>stepVerticalSpeed(f,-1))} onIncrease={()=>onAction(f=>stepVerticalSpeed(f,1))}/>:<output>{windowFor('vs')}</output>}
      </div>
      <button className="fcu-power" title="FCU 面板电源" aria-label="FCU 面板电源" aria-pressed={display.powered} disabled={s.systems.emergencyPower} onClick={()=>onAction(toggleFcuPower)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 3v9M7 6a8.5 8.5 0 1 0 10 0"/></svg>
      </button>
    </>}
    </div><div className="fcu-mode-bank" style={physical?FCU_STYLES.modes:undefined}>
    <button className={`fcu-mode ${s.autoPilot?'on':''}`} disabled={touch?apInhibit(s)!==null:s.kaiTak?.visual||!!s.ural178||s.mission?.kind==='ils-loss'&&s.mission.triggered&&!s.goAround&&s.mode==='landing'||!s.systems.apAvailable||s.systems.power?.source==='BAT'} onClick={()=>onAction(toggleAP)} aria-pressed={s.autoPilot} aria-label={jumbo?'A/P CMD':'自动驾驶 AP1'}>{jumbo?'CMD':classic?'CMD A':'AP1'}<small>A</small></button>
    <button className={`fcu-mode ${s.flightDirector?'on':''}`} disabled={s.kaiTak?.visual||!s.systems.fdAvailable} onClick={()=>onAction(f=>{if(f.systems.fdAvailable)f.flightDirector=!f.flightDirector;})} aria-pressed={s.flightDirector} aria-label="飞行指引 FD">FD<small>D</small></button>
    <AutoThrustSwitch state={s} onAction={onAction} classic={classic} jumbo={jumbo}/>
    <button className={`fcu-mode ${s.apprArmed?'on':''}`} disabled={s.kaiTak?.visual||s.goAround||!approachAvailable(s)||!s.systems.ils.localizer||!s.systems.ils.glideSlope} onClick={()=>onAction(toggleApproach)} aria-pressed={s.apprArmed} aria-label="进近预位 APPR">{boeing?'APP':'APPR'}<small>I</small></button>
    </div>
    {children}
  </section>;
}
export function FlapControl({state:s,onAction}){
  const f=aircraftDefinition(s).flaps,disabled=flapSelectionLocked(s);
  const departure=f.manualDeparture&&!s.airborne&&!s.landed&&!s.ground?.arrival;
  const lift=f.confOne?highLiftStatus(s):null;
  const {selected,actual,status,leading,slats}=flapIndication(s);
  return <div className="cockpit-switch flaps-switch">
    <span>襟翼 <kbd>F / ⇧F</kbd></span>
    {f.leadingFlap?<strong className="flap-status classic-flaps" data-status={status}>
      <span>SEL {selected} · TE {actual}</span>
      <small>LE {leading} · SL {slats}</small>
    </strong>:lift?<strong className="flap-status">{lift.lever} <small>{lift.jam?'JAM':lift.relief?'F RELIEF':lift.moving?'移动中':lift.limited?'SLAT LIM':disabled?'保持构型':''}</small></strong>
    :<strong className="flap-status">{flapsJammed(s)?`${f.labels[Math.round(s.flapPosition)]} 卡阻`:selected}<small>{disabled&&!flapsJammed(s)?' 保持构型':s.cx780?.flapRelief?' F RELIEF':status==='TRANSIT'?' 移动中':''}</small></strong>}
    <div className="flap-buttons">
      <button disabled={disabled||s.flaps===0} onClick={()=>onAction(f=>stepFlaps(f,-1))} aria-label="襟翼收一档">−</button>
      <span>{lift?`CONF ${lift.conf}`:f.leadingFlap&&status?status:departure&&takeoffFlapsReady(s)?'T/O':'CONF'}</span>
      <button disabled={disabled||s.flaps===f.labels.length-1} onClick={()=>onAction(f=>stepFlaps(f,1))} aria-label="襟翼放一档">+</button>
    </div>
  </div>;
}
function AutoThrustSwitch({state:s,onAction,classic,jumbo}){
  return (
    <button className={`fcu-mode ${s.autoThrust?'on':''}`} disabled={!s.systems.autoThrustAvailable||classic&&s.systems.power.source!=='GEN'} onClick={()=>onAction(toggleAutoThrust)} aria-pressed={s.autoThrust} aria-label={jumbo?'A/T':'自动推力 A/THR'}>{(classic||jumbo)?'A/T':'A/THR'}<small>{s.systems.autoThrustAvailable?'U':'FAULT'}</small></button>
  );
}
export function ConfigurationControls({state:s,onAction,apron=false}){
  return <>
      <FlapControl state={s} onAction={onAction}/>
      <div className="systems-pair"><button className={`cockpit-switch ${s.spoilersArmed?'armed':''}`} onClick={()=>onAction(f=>{f.spoilersArmed=!f.spoilersArmed;})} aria-pressed={s.spoilersArmed} aria-label="扰流板预位 B"><span>扰流板</span><small>{s.spoilersDeployed?'已展开':s.spoilersArmed?'预位 ARM':'未预位'}</small></button><button className={`cockpit-switch ${s.autoBrake!=='OFF'?'armed':''}`} onClick={()=>onAction(cycleAutoBrake)} aria-label="自动刹车 M"><span>自动刹车</span><small>{s.autoBrakeActive?'制动中':s.autoBrake}</small></button></div>
      {apron&&<AutoThrustSwitch state={s} onAction={onAction} classic={!!s.systems.power}/>}
  </>;
}
export function AircraftControls({state:s,onAction,brakePointer,touch}){
  const definition=aircraftDefinition(s),gearLocked=holdConfiguration(s)||groundActive(s);
  const movingGear=Math.abs(s.gearPosition-(s.gear?1:0))>.02;
  return <section className={`controls ${definition.cockpit.controlsClass}`} aria-label="飞机构型与推力">
    <div className="throttle-control"><label htmlFor="throttle">推力杆</label><output>{groundActive(s)?`${Math.round(s.throttle*100)}%`:thrustDetent(s)}</output>
      <div className="throttle-track"><ThrustLever id="throttle" touch={touch} min="0" max={groundActive(s)?definition.thrust.taxiLeverMax*100:100} value={Math.round(s.throttle*100)} disabled={!!s.result||groundFrozen(s)} aria-label="推力杆位置" onSet={value=>onAction(f=>setLever(f,value))}/><span className="lever-mark cl-mark">{groundActive(s)?'TAXI':'CL'}</span></div>
      <div className="detent-buttons"><button disabled={groundActive(s)} onClick={()=>onAction(f=>setDetent(f,'CL'))} title="CL 档 · L" aria-label="推力杆 CL">CL</button><button onClick={()=>onAction(f=>setDetent(f,'IDLE'))} title="IDLE · Z" aria-label="推力杆 IDLE">IDLE</button></div>
    </div>
    <div className="switches">
      <button onClick={()=>onAction(toggleGear)} className={`cockpit-switch ${movingGear?'moving':''}`} disabled={!!s.result||gearLocked} aria-pressed={s.gear} aria-label="起落架 G"><span>起落架 <kbd>G</kbd></span><span className="gear-lights" aria-hidden="true">{Array.from({length:definition.gear.lights},(_,i)=>i).map(i=><i key={i} className={movingGear?'transit':s.gearPosition>.98?'on':''}/>)}</span><small>{movingGear?'移动中':s.gearPosition>.98?'已放下':'已收起'}</small></button>
      <ConfigurationControls state={s} onAction={onAction}/>
      <div className="systems-pair"><button className={`cockpit-switch ${s.reverse?'engaged':''}`} onClick={()=>onAction(toggleReverse)} aria-pressed={s.reverse} aria-label="反推 V"><span>反推</span><small>{s.cx780?(s.engines.some(e=>e.reversePosition>.95)?'REV':s.reverse?'SEL':'V'):s.reverse?'REV':'V'}</small></button>{brakePointer&&<button {...brakePointer} className={`cockpit-switch brake-switch ${s.brake?'engaged':''}`} aria-label="按住刹车" aria-pressed={s.brake}><span>刹车</span><small>空格</small></button>}</div>
    </div>
  </section>;
}
export function ProcedurePanel({state:s,onAction,onRetry,instruction}){
  const checks=landingChecks(s),ra=radioAltitude(s),ga=s.goAround,level=flightLevel(s),special=level&&(level.kind!=='landing'||level.id==='basic-landing'&&!ga)&&!s.airline;
  const returning=s.mission?.recovery?.stage==='return'&&!s.route?.inFinal;
  if(s.ci605?.taxi){
    const taxi=s.ci605.taxi;
    return <aside className="procedure-panel task-panel">
      <div className="procedure-heading"><b>{PHASES[s.phase]}</b><span>STAND {taxi.stand}</span></div>
      <p>{instruction}</p>
      <p>GS {(s.airData.groundSpeed*KT).toFixed(1)} kt　/　{Math.round(taxi.distance??0)} m</p>
      <button data-menu-focus className="stage-retry" onClick={onRetry}><ArrowCounterClockwise/>重试本阶段</button>
    </aside>;
  }
  const items=ga&&s.kaiTak?[
    {label:'TOGA / 爬升',ok:s.positiveClimbCalled},
    {label:'CMD / A/T',ok:s.autoPilot&&s.autoThrustActive},
    {label:'GEAR DOWN / FLAPS 30',ok:s.gearPosition>.98&&s.flapPosition===s.landingConfig},
  ]:returning?[{label:'重新建立构型、完成检查并着陆',ok:false}]:special?levelChecks(s):ga?[
    {label:'TOGA / 爬升',ok:s.verticalSpeed>1},
    {label:'起落架收起',ok:s.gearPosition<.02},
    {label:`襟翼收至 ${flapLabels(s)[departureLimit(s)]} 或以下`,ok:s.flapPosition<=departureLimit(s)+.05},
    {label:'空速至少 150 kt',ok:s.speed*KT>=150},
    {label:`爬升至 ${s.selectedAltitude} ft 附近`,ok:ra>=s.selectedAltitude-30},
  ]:s.mode==='takeoff'?[
    {label:'襟翼起飞档',ok:takeoffFlapsReady(s)&&s.flapPosition===s.flaps},
    {label:'推力 FLX / TOGA',ok:s.throttle>.87},
    {label:'离地并收起落架',ok:s.airborne&&s.gearPosition<.02},
  ]:checks.filter(c=>c.key!=='speed');
  const rejecting=s.mission?.kind==='rejected-takeoff';
  const takeoff=s.mode==='takeoff'&&!ga&&!s.airborne;
  const speedCheck=checks.find(c=>c.key==='speed');
  const phase=s.ural178?.stage==='strike'?'双发鸟击':s.ural178?.stage==='final'?'场外迫降':s.ural178&&s.airborne&&!s.water?'离地爬升':PHASES[s.phase];
  return <aside className="procedure-panel task-panel" tabIndex={0} key={ga?'goaround':s.mode} aria-label="飞行流程">
    <div className="procedure-heading">
      <b>{rejecting?'中断起飞':phase}</b>
      {s.ci605?.story?<span>FUEL {Math.round(s.ci605.story.fuel)} kg</span>:airExercise(s)?<span>IAS 200 kt</span>:<span>RWY {runwayOf(s).id}</span>}
      {rejecting?<span>{Math.max(0,Math.round(runwayOf(s).length+s.z))} m</span>:takeoff?<span>抬轮参考 {aircraftDefinition(s).operations.rotationSpeedKt} kt</span>:ga?<span>SRS / GA TRK</span>:
       s.mode==='landing'&&!s.ural178&&<span>VAPP {s.vapp} kt{!special&&speedCheck?.ok?' ✓':''}</span>}
    </div>
    {takeoff&&s.ground?.takeoffCleared&&<strong className="takeoff-cleared">已获起飞许可</strong>}
    {!rejecting&&<Clearance state={s}/>}
    <RouteActions state={s} onAction={onAction} instruction={instruction}/>
    {level?.requiresLanding&&s.mission?.recovery&&<p className="recovery-note">复飞已记录 · 继续返场，着陆停稳后才能通关</p>}
    {s.mission?.alert&&!instruction?.includes(s.mission.alert)&&<p className="mission-alert" role="alert">{s.mission.alert}</p>}
    {/* The terrain alert takes priority in the top bar during the glide. */}
    {level?.kind==='dual-glide'&&s.terrain?.level>0&&s.airborne&&s.z<=3000&&s.mission.acknowledged&&
      <p className="ground-hint glide-hint" role="status">{levelInstruction(s)}</p>}
    {s.ural178&&<FireStatus state={s}/>}
    {s.water&&s.ural178&&<div className="procedure-data"><span>损伤 {Math.round(s.water.damage*100)}%</span></div>}
    <TaskGoals items={items}>
      {s.mode==='landing'&&!ga&&<>
        {s.apprArmed&&<p className="recovery-note">APPR · LOC {s.locCaptured?'已截获':'预位'} / G/S {s.gsCaptured?'已截获':'预位'}</p>}
        {!special&&<div className="gate-history">{[1000,500].map(height=>{const gate=s.gates.find(g=>g.height===height);return <span key={height} className={gate?(gate.passed?'passed':'missed'):''}>{height} ft <b>{gate?(gate.preset?'预设完成':gate.passed?'稳定':'不稳定'):'待检查'}</b></span>;})}</div>}
        {s.landed&&s.engines.some(e=>e.status==='running')&&<p className="recovery-note">需要再次起飞时点击“触地复飞”，松开刹车后加速抬轮。</p>}
      </>}
      <button data-menu-focus className="stage-retry" onClick={onRetry}><ArrowCounterClockwise/>重试本阶段</button>
    </TaskGoals>
    {s.mode==='landing'&&!ga&&<>
      {s.apprArmed&&s.ilsCapture?.reason&&instruction!==s.ilsCapture.reason&&<p className="ground-hint" role="status">{s.ilsCapture.reason}</p>}
      <div className="landing-actions">
      {level?.kind!=='dual-glide'&&(!special||s.mission?.fault||s.route?.inFinal||s.arrival)&&<button data-menu-focus className={`checklist-button ${s.landingChecklistConfirmed?'complete':''}`} disabled={s.landingChecklistConfirmed} onClick={()=>onAction(confirmAction)}>{s.landingChecklistConfirmed?'着陆检查完成':'完成着陆检查 · C'}</button>}
      <button data-menu-focus className={`goaround-button ${s.warning.includes('不稳定')?'recommended':''}`} disabled={!!s.result||(!s.airborne&&!s.landed)||s.engines.every(e=>e.status!=='running')} onClick={()=>onAction(f=>beginGoAround(f,s.warning||'主动复飞'))}><AirplaneLanding/>{s.landed?'触地复飞':'复飞'} TOGA</button>
      </div>
      <ArrivalClearance state={s} onAction={onAction}/>
    </>}
    {!rejecting&&(s.mission?.kind==='engine-out'||s.mission?.fault)&&s.mission.triggered&&<button data-menu-focus className="checklist-button" disabled={s.mission.acknowledged} onClick={()=>onAction(confirmAction)}>{s.mission.acknowledged?'故障已确认 · 保持操纵':'确认故障提示 · C'}</button>}
    {ga&&<button data-menu-focus className="checklist-button" disabled={holdConfiguration(s)} onClick={()=>onAction(f=>setDetent(f,'CL'))}>{holdConfiguration(s)?'保持 TOGA · 等待脱离':'推力杆 CL · L'}</button>}
  </aside>;
}
function KaiTakOptions({state:s,onReset}){
 const config=s.ci605.practice;
 const select=ci605Practice=>onReset(null,false,{ci605Practice});
 return <>
  <div className="briefing-config ci-options" role="group" aria-label="挑战与练习">
   <button data-menu-focus aria-pressed={!config} onClick={()=>select(null)}>正式挑战</button>
   {[['igs','IGS 练习'],['turn','转弯前'],['final','接地前']].map(([start,label])=>
    <button key={start} data-menu-focus data-start={start} aria-pressed={config?.start===start}
     onClick={()=>select({shear:1,guide:true,...config,start})}>{label}</button>)}
  </div>
  {config&&<div className="briefing-config ci-options">
   <span>风切变</span>
   {[[0,'关闭'],[.5,'减弱'],[1,'原强度']].map(([shear,label])=>
    <button key={shear} data-menu-focus data-shear={shear} aria-pressed={config.shear===shear}
     onClick={()=>select({...config,shear})}>{label}</button>)}
   <button data-menu-focus aria-pressed={config.guide} onClick={()=>select({...config,guide:!config.guide})}>
    {config.guide?'辅助引导开':'辅助引导关'}
   </button>
  </div>}
 </>;
}

export function Briefing({state:s,onRetry,onEditRoute,onReset,onStart,onRunway,onHelp,loaded,error,loadingProgress}){
  const definition=aircraftDefinition(s),FLAPS=flapLabels(s);
  const level=flightLevel(s),departure=s.airline?.navigation?.procedure?s.airline.navigation:null;
  if(s.airline){
    const {flight,origin,destination,timePlan,eventPlan,distanceKm}=s.airline;
    const status=dispatchAvailability(level,definition.id,s);
    const paint=aircraftLiveries(s.aircraft).find(p=>p.id===s.aircraft.livery);
    const stop=(frame,time)=>{
      const ap=airportOf(frame);
      return <div><strong>{ap.iata}</strong><span>{ap.shortName}</span>
        <small>{ap.ident} · RWY {ap.runway.id} · {time==='night'?'夜间':'日间'}</small></div>;
    };
    return <section className="flight-card briefing-card dispatch-card" aria-label="航班简报">
      <header><h1>航班简报</h1><b>{flight.number} · FPL {flight.planId}</b></header>
      <div className="brief-route">
        {stop(origin,timePlan?.departure??s.timeOfDay)}
        <div><span>{Math.round(distanceKm)} km</span><b>✈</b><small>{level.duration}</small></div>
        {stop(destination,timePlan?.arrival??s.timeOfDay)}
      </div>
      <div className="brief-spec" data-briefing-model={definition.id}>
        <span>机型 <b>{definition.id.toUpperCase()} · {s.weight.toFixed(1)} t</b></span>
        <span>涂装 <b>{paint?.name??s.aircraft.livery}</b></span>
        <span>随机事件 <b>{eventPlan.enabled?'开启':'关闭'}</b></span>
      </div>
      <div className="brief-spec">
        <span>抬轮参考 <b>{definition.operations.rotationSpeedKt} kt</b></span>
        {departure&&<span>许可海拔 <b>{Math.round(departure.altitude+departure.elevationFt)} ft MSL</b></span>}
        <span>着陆构型 <b>CONF {FLAPS[s.landingConfig]}</b></span>
      </div>
      {definition.flaps.manualDeparture&&<div className="briefing-config"><span>着陆构型</span>{definition.flaps.landingConfigurations.map(c=><button data-menu-focus key={c} className={s.landingConfig===c?'selected':''} onClick={()=>onReset(s.mode,false,{landingConfig:c})}>CONF {FLAPS[c]}</button>)}</div>}
      <p className="level-brief-description">{aircraftMissionBriefing(s,level)}</p>
      <details><summary>任务目标</summary>
       <ul className="level-brief-objectives">{level.objectives.map(o=><li key={o}><CheckCircle/>{o}</li>)}</ul>
       <p>{level.keys}</p><p>按初始离场程序飞行，遵守海拔高度和转弯条件。</p>
      </details>
      {!loaded&&!error&&<LoadingProgress progress={loadingProgress}/>}
      {error&&<p role="alert">{error}</p>}
      <DispatchWarning status={status}/>
      <div className="card-actions">
        <button data-menu-focus className="text-button edit-route" onClick={onEditRoute}>返回修改</button>
        <button data-menu-focus className="text-button" onClick={onHelp}>操作说明</button>
        {error?<button data-menu-focus className="primary-button retry-airport" onClick={onRetry}>重新加载</button>:
          <button data-menu-focus className="primary-button" disabled={!loaded||!status.available} onClick={onStart}><Play weight="fill"/>{!loaded?'加载中':'开始飞行'}</button>}
      </div>
    </section>;
  }
  return <section className="flight-card briefing-card" aria-label={error?'加载失败':'进近简报'}>
    <p className="eyebrow">{s.mission?.practice&&<span>阶段练习 · 不计整关成绩</span>}{(!loaded||error)&&<GameIcon/>}{s.trainingFlight&&<strong>{s.trainingFlight.number} · </strong>}{s.airline?.flight&&<strong>{s.airline.flight.number} · FPL {s.airline.flight.planId} · </strong>}{level?.optionalFor?'可选挑战':level?`关卡 ${String(level.order).padStart(2,'0')} / ${level.category}`:definition.cockpit.title}</p>
    <h1>{error?'暂时无法起飞':!loaded?'正在准备驾驶舱':level?level.title:s.mode==='landing'?'准备进近跑道 27。':'完成一次客机起飞。'}</h1>
    {!loaded&&!error&&<LoadingProgress progress={loadingProgress}/>}
    {error?<><p role="alert" className="card-description">{error}</p><button data-menu-focus className="primary-button" onClick={onRetry}>重新加载</button></>:level?<>
      {aircraftSelectionAvailable(level)&&<p className="briefing-aircraft" data-briefing-model={definition.id}>{`机型 ${definition.id.toUpperCase()} · 任务重量 ${s.weight.toFixed(1)} t`}</p>}
      <p className="card-description level-brief-description">{aircraftSelectionAvailable(level)?aircraftMissionBriefing(s,level):level.description}</p>
      {s.levelId==='taxi'?<div className="briefing-data"><span>FOLLOW ME</span><span>GS <b>{taxiRange}</b></span><span>STOP <b>0–12 m</b></span></div>
       :airExercise(s)?<div className="briefing-data"><span>A320 · FD</span><span>IAS <b>200 kt</b></span><span>ALT <b>3,000 ft MSL</b></span></div>
       :s.kaiTak?<div className="briefing-data"><span>IGS 13 · 088° / 3.1°</span><span>153 kt · FLAPS 30</span><span>WET · MED</span></div>
       :s.taca110?<TacaBriefing state={s} onReset={onReset}/>:s.ural178?<UralBriefing state={s} onReset={onReset}/>:s.cx780?<Cx780Briefing/>:s.af447?<Af447Briefing state={s} onReset={onReset}/>:s.sichuan?<SichuanBriefing state={s} onReset={onReset}/>:s.qf32?<Qf32Briefing state={s} onReset={onReset}/>:level.kind==='autopilot'?<div className="briefing-data"><span>HDG <b>270°</b></span><span>ALT <b>3000 ft</b></span><span>SPD <b>200 kt</b></span></div>:s.historical?<div className="briefing-data"><span>起点 <b>{s.historical.finalPractice?'末进近练习 · 300 ft':'鸟击 · 双发失去推力'}</b></span><span>构型 <b>{s.historical.finalPractice?'收轮 / CONF 2':'收轮 / CONF 0'}</b></span><span>操纵 <b>{s.mission.practice?'你来操纵':'副驾驶 → 玩家'}</b></span></div>:<div className="briefing-data"><span>跑道 <b>{runwayOf(s).id} · {level.kind==='dual-glide'?'滑翔':s.mode==='landing'?'进近':'起飞'}</b></span><span>{s.mode==='landing'?'着陆目标速度':'抬轮参考'} <b>{s.mode==='landing'?s.vapp:definition.operations.rotationSpeedKt} kt</b></span><span>{departure?'许可海拔':level.targetAltitude?'目标高度':'复飞高度'} <b>{departure?`${Math.round(departure.altitude+departure.elevationFt)} ft MSL`:level.targetAltitude?`${level.targetAltitude} ft`:'3000 ft'}</b></span></div>}
      {s.airportId!=='training'&&!s.kaiTak&&!s.historical&&!s.qf32&&!s.sichuan&&!s.af447&&!s.taca110&&!s.ural178&&!s.cx780&&<p className="airport-scope-note">{airportOf(s).ident} / {airportOf(s).iata} · 真实地形与机场轮廓<br/>{departure?'按初始离场程序飞行，遵守海拔高度和转弯条件。':'本游戏采用真航向、海拔高度及简化飞行程序。'}</p>}
      {s.ci605?.story&&<KaiTakOptions state={s} onReset={onReset}/>}
      {s.historical&&<div className="briefing-config" role="group" aria-label="历史关卡模式">{[['guided','引导'],['challenge','挑战']].map(([mode,label])=><button data-menu-focus key={mode} className={s.historical.mode===mode&&!s.mission.practice?'selected':''} onClick={()=>onReset(null,false,{historical:{mode}})}>{label}</button>)}<button data-menu-focus className={s.mission.practice?'selected':''} onClick={()=>onReset(null,false,{historical:{mode:s.historical.mode,practice:true,finalApproach:true}})}>末进近练习 · 不计成绩</button></div>}{!s.kaiTak&&(level.kind==='landing'||level.kind==='airline'&&definition.flaps.manualDeparture)&&<div className="briefing-config"><span>着陆构型</span>{definition.flaps.landingConfigurations.map(c=><button data-menu-focus key={c} className={s.landingConfig===c?'selected':''} onClick={()=>onReset(s.mode,false,{landingConfig:c})}>CONF {FLAPS[c]}</button>)}</div>}
      {s.arrival?.start&&<div className="briefing-config" role="group" aria-label="ILS 进近起点">{Object.entries(ilsStarts).map(([id,start])=><button data-menu-focus key={id} aria-pressed={s.arrival.start===id} className={s.arrival.start===id?'selected':''} onClick={()=>onReset('landing',false,{arrivalStart:id})}>{start.label}</button>)}</div>}
      {s.arrival?.start==='high'&&<p className="arrival-start-note">提前降低 FCU 速度和高度目标，空速允许后先放轮，再逐级放襟翼。</p>}
      {s.arrival?.start==='late'&&<p className="arrival-start-note">留意航向道截获和下滑偏差。进近距离不足时点击复飞，按 ND 返场。</p>}
      {level.finalDistance&&<p className="arrival-start-note">ILS · {Math.round(s.arrival.altitude)} ft · {s.vapp} kt · GEAR DOWN · CONF {FLAPS[s.landingConfig]} · MED</p>}
      {s.arrival?.requiresPreparation&&!s.arrival.established&&<p className="arrival-start-note">起始 {s.arrival.altitude} ft · {s.arrival.speed} kt · 跑道侧方 {Math.abs(s.arrival.x)} m{s.arrival.start&&` · ${(s.arrival.z/1000).toFixed(1)} km`}<br/>{definition.flaps.manualDeparture?'GEAR UP / FLAPS UP':'起落架收起 / 襟翼 0'} · {level.kind==='dual-glide'?'应急构型待建立':'检查待完成'}<br/>{level.kind==='dual-glide'?'手飞转向跑道，按时机放轮 / 襟翼':'I 预位 · F / G 构型 · B / M 预位 · C 检查'}</p>}<ul className="level-brief-objectives">{level.objectives.map(o=><li key={o}><CheckCircle/>{o}</li>)}</ul>
      <p className="level-key-hint">{level.keys}{level.requiresLanding&&!s.cx780&&!s.kaiTak&&<><br/>本关需最终着陆停稳 · 复飞后按 ND 继续返场</>}</p>
    </>:s.mode==='landing'?<>
      <div className="scenario-choice" role="group" aria-label="进近任务"><button data-menu-focus className={s.scenario==='full'?'selected':''} onClick={()=>onReset('landing',false,{scenario:'full'})}>完整进近 <small>4–6 分钟</small></button><button data-menu-focus className={s.scenario==='short'?'selected':''} onClick={()=>onReset('landing',false,{scenario:'short'})}>短进近 <small>约 90 秒</small></button></div>
      <div className="briefing-data"><span>跑道 <b>27 · ILS 3°</b></span><span>目标速度 <b>{s.vapp} kt</b></span><span>复飞高度 <b>3000 ft</b></span></div>
      <div className="briefing-config"><span>着陆构型</span>{definition.flaps.landingConfigurations.map(c=><button data-menu-focus key={c} className={s.landingConfig===c?'selected':''} onClick={()=>onReset(s.mode,false,{landingConfig:c})}>CONF {FLAPS[c]}</button>)}<small>任务预设 · 64 t · 顶风 5 kt</small></div>
      <p className="card-description">{s.scenario==='full'?'从机场外开始，截获 ILS、减速放襟翼、完成检查，再决定落地或复飞。':'已对准 ILS 并完成着陆构型，专注末进近、拉平和接地减速。'}</p>
    </>:<p className="card-description">{!loaded?'正在加载机场素材…':'FLX / TOGA 加速，125 节后按 ↓ 后拉至约 12° 后松键，离地后收轮。'}</p>}
    <div className="card-actions">
      {error&&<button data-menu-focus className="text-button" onClick={onEditRoute}>选择关卡</button>}
      <button data-menu-focus className="primary-button" disabled={!loaded||!!error} onClick={onStart}><Play weight="fill"/>{error?'无法启动':!loaded?'加载中':level?'开始关卡':s.mode==='landing'?'开始进近':'开始起飞'}</button>{s.ural178&&s.ground&&<button data-menu-focus className="text-button" data-ural="runway" disabled={!loaded||!!error} onClick={onRunway}>直接进入起飞准备</button>}<button data-menu-focus className="text-button" onClick={onHelp}>操作说明</button></div>
    {s.kaiTak&&<p className="assist-note">复飞后稳定爬升，等待返场会消耗燃油。停稳后由副驾驶滑入 21 号机位。</p>}
    {!s.kaiTak&&!s.taca110&&!s.ural178&&!s.cx780&&<p className="assist-note">{s.levelId==='taxi'?taxiAdvice:s.levelId==='energy'?'手飞 + FD 指引 · 手动推力':s.levelId==='handling'?'手飞 + FD 指引 · A/THR 控速':s.af447?'全程手动操纵 · 人工推力 · 固定1×':s.sichuan?'恢复供氧、遵守地形 · 面罩 O · 人工推力':s.qf32?'按实际损伤评估与返场 · 等待段可快进':s.historical?'连续滑翔与水面物理 · 正式飞行固定 1×':level?.kind==='autopilot'?'自动驾驶入门':level?.kind==='dual-glide'?'手飞 + 滑翔 FD · 无推力 / 无自动驾驶':s.route?'F 设置起飞襟翼 · U 开启 A/THR · AP1 可选辅助':s.mode==='takeoff'?'手动推力 + FD 指引 · 方向舵辅助默认开启':'手飞 + FD 指引 + A/THR 控速 · AP1 可选辅助'} · 松键回杆</p>}
  </section>;
}
