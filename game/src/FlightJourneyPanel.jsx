import {configurationPosition} from './sim/configuration.js';
import {emergencyOptions,redirectFlight} from './missions/airline-emergency.js';
import {eventHint} from './missions/event-catalog.js';
import {Clearance,TaskGoals} from './TaskPanel.jsx';
import {airportOf,runwayOf} from './airports/registry.js';
import {canSkipCruise,cruiseConditions} from './missions/airline.js';
import {saveCheckpoint,selectArrivalClearance,KT} from './flight.js';
import {airlineTarget} from './missions/airline-navigation.js';
import {airlineSpeedRange} from './missions/aircraft-selection.js';
export function RouteActions({state:s,onAction,instruction}){
 if(!s.airline)return null;
 return <>
  {s.airline.diversion&&<p className="ground-hint">{s.airline.diversion.kind==='return'?'返航':'备降'} · {airportOf(s.airline.destination).iata} RWY {runwayOf(s.airline.destination).id}</p>}
  {s.airline.eventPlan?.events.filter(e=>e.status==='active'&&eventHint(e.type)!==instruction).map(e=><p className="ground-hint" key={e.id}>{eventHint(e.type)}</p>)}
  {emergencyOptions(s).map(({kind,airport})=><button data-menu-focus key={kind} data-redirect={kind} className="checklist-button" onClick={()=>onAction(f=>{
   if(redirectFlight(f,airport.id))saveCheckpoint(f,kind==='return'?'返航':'备降');
  })}>{kind==='return'?'返航':'备降'} · {airport.iata} RWY {airport.runway.id}</button>)}
 </>;
}
export function ArrivalClearance({state:s,onAction}){
 const c=s.airline?.approachClearance;
 if(!c||s.goAround||s.landed||s.route?.active||!['arrival','approach'].includes(s.airline.phase))return null;
 const offer=c.status==='offered'&&s.airline.phase==='arrival';
 return <div className="arrival-clearance" role="group" aria-label="空管进近许可">
  {(offer||!!c.revision)&&<>
   <p className="ground-hint">{offer?'模拟空管 · 可提供短进近':c.status==='short'?'空管短进近已许可':'空管延长进近已许可'}</p>
   <p className="ground-keys">RWY {c.runway} · {(c.joinDistance/1000).toFixed(1)} km · {c.altitude} ft AAL{(offer||s.atc?.clearance?.speedLimit!==c.speedLimit)&&<> · ≤ {c.speedLimit} kt</>}</p>
  </>}
  {offer&&<>
   <button data-menu-focus className="checklist-button" onClick={()=>onAction(f=>selectArrivalClearance(f,'short'))}>接受短进近</button>
   <button data-menu-focus className="checklist-button" onClick={()=>onAction(f=>selectArrivalClearance(f,'standard'))}>继续标准进近</button>
  </>}
  {c.status!=='extended'&&<button data-menu-focus className="checklist-button" onClick={()=>onAction(f=>selectArrivalClearance(f,'extended'))}>申请延长航迹</button>}
  {c.reason&&<p className="ground-hint" role="status">{c.reason}</p>}
 </div>;
}
export function FlightJourneyPanel({state:s,onAction,onSkipCruise,instruction}){
 const a=s.airline,to=airportOf(a.destination),ready=canSkipCruise(s),n=a.navigation;
 const arrival=n.kind==='arrival',enroute=n.kind==='enroute',target=airlineTarget(s);
 const [minimum,maximum]=airlineSpeedRange(s);
 const checks=arrival||enroute?[]:[
  {label:'正爬升后收轮并收起襟翼',ok:s.gearPosition<.02&&configurationPosition(s)<.02},
  {label:`空速 ${minimum}–${maximum} kt · 机翼平稳`,ok:s.speed*KT>=minimum&&s.speed*KT<=maximum&&Math.abs(s.roll)<.175},
  {label:'完成初始离场并建立航迹',ok:n.index===n.points.length-1&&n.visited?.length>=n.points.length-1&&target?.mode==='NAV'&&!n.transition&&Math.abs(n.crossTrack)<300},
  {label:'在离场目标高度稳定平飞',ok:cruiseConditions(s)},
  {label:'保持稳定 3 秒',ok:a.stableSeconds>=3},
 ];
 return <aside className="procedure-panel task-panel journey-panel" tabIndex={0} key={n.kind} aria-label="航班进度">
  <div className="procedure-heading"><span>{airportOf(a.origin).iata} → {to.iata} · {s.aircraft.model.toUpperCase()}</span><b>{arrival?'到港引导':enroute?(a.profile.short?'同城转场':a.phase==='enroute-descent'?'到港下降':'航路飞行'):'离场爬升'}</b></div>
  <Clearance state={s} target={target}/>
  <RouteActions state={s} onAction={onAction} instruction={instruction}/>
  {s.lateralControl?.windFeasible===false&&<p className="ground-hint">当前侧风超过可用空速 · 无法建立指定航迹</p>}
  {n.simulatedGuidance&&<p className="ground-hint">模拟雷达引导已替代部分程序 · 原航点限制继续有效</p>}
  {n.unflyable&&<p className="ground-hint">转弯空间不足 · 通过原航点后模拟引导截获</p>}
  {arrival?<ArrivalClearance state={s} onAction={onAction}/>:<button data-menu-focus className="checklist-button skip-cruise" disabled={!ready} onClick={onSkipCruise}>跳过剩余航程</button>}
  <TaskGoals items={checks}>
   <p className="ground-keys">{to.name}{n.procedure&&<> · {n.procedure.name}</>}</p>
   {arrival?<p className="ground-keys">A 可选辅助 · I 预位 APPR<br/>减速、构型与着陆检查由你完成</p>:enroute?
    <p className="ground-keys">A 可选辅助 · 按许可高度飞行<br/>临近目的机场后衔接到港与进近</p>:
    <p className="ground-keys">G 收轮 · ⇧F 收襟翼 · L 选择 CL<br/>按 ND / FD 执行离场 · A 可选辅助</p>}
   {!arrival&&<p className="journey-note">{`机场间距离约 ${Math.round(a.distanceKm)} km`}</p>}
  </TaskGoals>
 </aside>;
}
