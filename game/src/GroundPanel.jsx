import {standProgress,standInstruction} from './missions/stand-guidance.js';
import {guiding} from './traffic/follow-me.js';
import {taxiRange} from './missions/taxi-speed.js';
import {playerPush} from './traffic/service.js';
import {ArrowCounterClockwise} from '@phosphor-icons/react';
import {KT,PHASES,getInstruction,skipPushback} from './flight.js';
import {runwayHeading} from './airports/registry.js';
import {escortComplete,departureOf,taxiPoints,entryPoints,groundTarget,remainingTaxiDistance,skipTaxi} from './missions/ground.js';
import {canSkipTaxiIn,skipTaxiIn,canSkipTow,skipTow,retryTow} from './missions/taxi-in.js';

function TaxiHint({state}){
 return <>{'建议滑行'} {taxiRange} · {guiding(state)?'保持车距，转弯减速':'沿标线滑行，转弯减速'}</>;
}

export function GroundPermission({state:s}){
 const g=s.ground;
 if(g.arrival){
  if(canSkipTow(s)||['parking','parked'].includes(g.stage))return null;
  return <div className={`ground-permission ${g.runwayVacated?'cleared':''}`}>ATC · {g.runwayVacated?'跑道已脱离 · 已获滑行许可':'按指定出口脱离跑道'}</div>;
 }
 return <div className={`ground-permission ${g.entryCleared?'cleared':''}`}>ATC · {g.entryCleared?'已获进入许可 · 尚无起飞许可':g.stage==='holding'?'尚无进入许可':'跑道外等待 · 尚无进入许可'}</div>;
}

function TaxiDetails({heading,children,onRetry}){
 return <details className="task-details">
  <summary>滑行图与操作</summary>
  {children}
  {heading!=null&&<p className="ground-keys">机位目标航向 {heading}°T</p>}
  <p className="ground-keys">W / S 推力 · ← / → 前轮转向<br/>空格刹车 · 松键转向回中</p>
  {onRetry&&<button data-menu-focus className="stage-retry" onClick={onRetry}><ArrowCounterClockwise/>重试本阶段</button>}
 </details>;
}

export function GroundPanel({state:s,onAction,onRetry}){
 if(s.ground.arrival)return <ArrivalGroundPanel state={s} onAction={onAction} onRetry={onRetry}/>;
 const DEPARTURE=departureOf(s),TAXI_POINTS=taxiPoints(s),ENTRY_POINTS=entryPoints(s),g=s.ground,entry=['lineup','takeoff-clearance'].includes(g.stage),points=entry?ENTRY_POINTS:TAXI_POINTS;
 const all=entry?ENTRY_POINTS:[...TAXI_POINTS,...ENTRY_POINTS],xs=all.map(p=>p.x),zs=all.map(p=>p.z),minX=Math.min(...xs)-40,minZ=Math.min(...zs)-40;
 const bounds={x:minX,z:minZ,w:Math.max(140,Math.max(...xs)-minX+50),h:Math.max(160,Math.max(...zs)-minZ+50)};
 const map=p=>({x:24+(p.x-bounds.x)/bounds.w*252,y:16+(p.z-bounds.z)/bounds.h*180});
 const path=ps=>ps.map(p=>{const v=map(p);return`${v.x},${v.y}`;}).join(' '),p=map(s),hold=map(DEPARTURE.hold),target=groundTarget(s),aim=map(target);
 const distance=remainingTaxiDistance(s);
 const gate=['gate','leaving','skip'].includes(g.stage);
 return <aside tabIndex={0} key={g.stage} className="procedure-panel task-panel ground-panel" aria-label="地面滑行导航">
  <div className="procedure-heading"><span>{DEPARTURE.routeReferences.join(' → ')}</span><b>{PHASES[g.stage]}</b></div>
  {s.levelId==='taxi'?<div className="ground-permission">
   {g.distance>=5?'✓ ':''}起步 · {escortComplete(s)?'✓ ':''}跟车 · {Math.floor(s.mission.stableSeconds)} / 3 s
  </div>:<GroundPermission state={s}/>}
  <div className="ground-data">
   {s.levelId==='taxi'&&<span>GS {(s.airData.groundSpeed*KT).toFixed(1)} kt</span>}
   {target.index<points.length-1&&<span>{target.name} · {Math.round(target.distance)} m</span>}
   <span>{entry?'对正目标':'等待点'} {Math.round(distance)} m</span>
  </div>
  {g.stage==='taxi'&&<p className="ground-hint">{s.levelId==='taxi'?getInstruction(s):<TaxiHint state={s}/>}</p>}
  {!!s.taxiAssessment?.penalty&&<p className="ground-hint" role="status">{`滑行超速累计扣 ${s.taxiAssessment.penalty} 分`}</p>}
  {g.stage==='taxi'&&s.levelId!=='taxi'&&<button data-menu-focus className="checklist-button skip-taxi" onClick={()=>onAction(skipTaxi)}>跳至跑道外等待点</button>}
  {!gate&&<TaxiDetails onRetry={onRetry}>
   <svg className="ground-map" viewBox="0 0 300 212" role="img" aria-label="滑行路线、等待点和飞机位置">
   <rect width="300" height="212" rx="6" fill="#10232d"/>
   <path d={`M ${map({x:0,z:bounds.z}).x} 5 V 207`} stroke="#52616a" strokeWidth={entry?40:13}/>
   <polyline points={path(points)} fill="none" stroke="#edc56a" strokeWidth="3" strokeLinejoin="round"/>
   <polyline points={path(ENTRY_POINTS)} fill="none" stroke={g.entryCleared?'#87dcaa':'#687783'} strokeWidth="2" strokeDasharray="4 4"/>
   <circle cx={aim.x} cy={aim.y} r="4" fill="#e8c873"/>
   <path d={`M ${hold.x} ${hold.y-7} V ${hold.y+7}`} stroke={g.entryCleared?'#87dcaa':'#ff8a78'} strokeWidth="4"/>
   <text x={hold.x-9} y={hold.y-10} textAnchor="end" fill="#dce9ed" fontSize="11">HOLD</text>
   <text x={map({x:0,z:0}).x+10} y="26" fill="#c5d6db" fontSize="12">{DEPARTURE.runwayId}</text>
   {!entry&&<><text x="30" y="175" fill="#c5d6db" fontSize="11">{DEPARTURE.routeReferences[1]}</text><text x="133" y="104" fill="#c5d6db" fontSize="11">{DEPARTURE.routeReferences[2]}</text></>}
   <g transform={`translate(${p.x} ${p.y}) rotate(${s.yaw*180/Math.PI})`}><path d="M 0 -9 L 6 7 L 0 4 L -6 7 Z" fill="#b7eeff" stroke="#10232d" strokeWidth="1"/></g>
   </svg>
  </TaxiDetails>}
  {gate&&<button data-menu-focus className="stage-retry" onClick={onRetry}><ArrowCounterClockwise/>重试本阶段</button>}
 </aside>;
}

function ArrivalGroundPanel({state:s,onAction,onRetry}){
 const towing=canSkipTow(s);
 const g=s.ground,ps=g.points,progress=standProgress(s),parking=['parking','parked'].includes(g.stage),standHeading=Math.round((runwayHeading(s)+g.stop.yaw*180/Math.PI+360)%360);
 // The standalone arrival review has no action handlers or instruction bar.
 const hint=parking?null:standInstruction(s,progress);
 const xs=ps.map(p=>p.x),zs=ps.map(p=>p.z),minX=Math.min(...xs)-60,minZ=Math.min(...zs)-60,w=Math.max(150,Math.max(...xs)-minX+60),h=Math.max(150,Math.max(...zs)-minZ+60);
 const map=p=>({x:20+(p.x-minX)/w*260,y:15+(p.z-minZ)/h*180}),plane=map(s),stand=map(g.stop),next=groundTarget(s),target=map(next);
 return <aside tabIndex={0} key={g.stage} className="procedure-panel task-panel ground-panel arrival-ground-panel" aria-label="到港滑行导航">
  <div className="procedure-heading"><span>{`出口 ${g.exit} · 机位 ${g.stand}`}</span><b>{PHASES[g.stage]}</b></div>
  {!parking&&<>
   <GroundPermission state={s}/>
   <div className="ground-data">
    {!towing&&next.index<ps.length-1&&<span>{next.name} · {Math.round(next.distance)} m</span>}
    <span>{g.stage==='tow-in'?<>牵引剩余 {Math.ceil(g.tow.left)} m</>:<>{progress.passed?'已滑过':'剩余'} {Math.round(progress.distance)} m</>}</span>
   </div>
   {hint&&(!onAction||hint!==getInstruction(s,true))&&<p className="ground-hint">{hint}</p>}
   {!hint&&g.runwayVacated&&<p className="ground-hint"><TaxiHint state={s}/></p>}
  </>}
  {!!s.taxiAssessment?.penalty&&<p className="ground-hint" role="status">{`滑行超速累计扣 ${s.taxiAssessment.penalty} 分`}</p>}
  {!parking&&!towing&&<TaxiDetails heading={standHeading} onRetry={onRetry}>
   <svg className="ground-map" viewBox="0 0 300 212" role="img" aria-label="到港滑行路线与停机位">
   <rect width="300" height="212" rx="6" fill="#10232d"/>
   <polyline points={ps.map(p=>{const v=map(p);return`${v.x},${v.y}`;}).join(' ')} fill="none" stroke="#edc56a" strokeWidth="3" strokeLinejoin="round"/>
   <circle cx={target.x} cy={target.y} r="4" fill="#87dcaa"/>
   <rect x={stand.x-5} y={stand.y-5} width="10" height="10" fill="none" stroke="#87dcaa" strokeWidth="2"/>
   <g transform={`translate(${stand.x} ${stand.y}) rotate(${g.stop.yaw*180/Math.PI})`}><path d="M 0 13 V -13 M -4 -8 L 0 -13 L 4 -8" fill="none" stroke="#87dcaa" strokeWidth="2"/></g>
   <text x={stand.x+8} y={stand.y} fill="#dce9ed" fontSize="11">{g.stand}</text>
   <g transform={`translate(${plane.x} ${plane.y}) rotate(${s.yaw*180/Math.PI})`}><path d="M 0 -9 L 6 7 L 0 4 L -6 7 Z" fill="#b7eeff"/></g>
   </svg>
  </TaxiDetails>}
  {towing&&g.towRetry&&<button data-menu-focus className="checklist-button retry-tow" onClick={()=>onAction(retryTow)}>{g.towRetry==='adjust'?'低速前移并重试':'重新规划对接'}</button>}
  {towing&&<button data-menu-focus className="checklist-button skip-tow" onClick={()=>onAction(skipTow)}>跳过牵引入位</button>}
  {!parking&&!towing&&<>
   <button data-menu-focus className="checklist-button skip-arrival-taxi" disabled={!canSkipTaxiIn(s)} onClick={()=>onAction(skipTaxiIn)}>跳过剩余滑行 · 停靠机位</button>
  </>}
  {!parking&&towing&&g.towRetry&&<button data-menu-focus className="stage-retry" onClick={onRetry}><ArrowCounterClockwise/>重试本阶段</button>}
 </aside>;
}

export function PushbackPanel({onAction,state,onRetry}){
 const elapsed=state.time-state.ground.since,profile=playerPush(state);
 return <div className="pushback-panel">
  {state.ground.stage==='gate'?<span>U6 178 · {state.ground.stand}</span>:<>
  <span>{profile.parameter(elapsed)<5?'牵引后退':elapsed<profile.stop?'牵引转弯':'停稳 · 牵引车脱离'}</span>
  <button className="text-button skip-pushback" disabled={state.ground.pushSkipped} onClick={()=>onAction(skipPushback)}>跳过推出</button></>}
  {state.ural178&&<button className="text-button" onClick={onRetry}>重试本阶段</button>}
 </div>;
}
