import {FlightReport} from '../../FlightReport.jsx';
import{incapacityVisual}from'./incapacitation.js';
import{terrainRadioAltitude}from'../../terrain/heightfield.js';
import{sichuanNavigation}from'./navigation.js';
import{msl,escapeRoute,SICHUAN_START_ALTITUDE}from'./geometry.js';
import{sichuanSymptoms}from'./environment.js';
import{maskOpacity,exteriorAllowed,oxygenEffective}from'./oxygen.js';
import{sichuanMask,sichuanCommunicate,sichuanChecks,sichuanInstruction,sichuanSkipConditions,sichuanReturnActive,skipSichuanGround}from'./runtime.js';
export function SichuanPanel({state:s,onAction,onSkip}){const q=s.sichuan,n=sichuanNavigation(s),skipConditions=sichuanSkipConditions(s),returnActive=sichuanReturnActive(s),skipReady=returnActive&&skipConditions.every(c=>c.met),act=fn=>e=>{e.currentTarget.blur();onAction(fn);};return <aside className="sichuan-panel history-panel" aria-label="川航8633机组协作">
 <header><strong>川航8633 · 高原失压</strong><small>{q.damageMode==='random'?'随机挑战 · 历史改编':'历史损伤'}</small></header><p role="status">{sichuanInstruction(s)}</p>
 <div className="history-metrics"><span>海拔 <b>{Math.round(msl(s))} m</b></span><span>离地高度 <b>{Math.round(terrainRadioAltitude(s))} m</b></span></div>
 {q.broken&&<p>{oxygenEffective(s)?'面罩供氧中':q.cabinAltitude<3000?'已下降至较低高度':'面罩尚未供氧'}</p>}
 {q.cracked&&!q.maskFitted&&!s.landed&&<button className="primary-button" data-sichuan-mask disabled={!!q.maskTask} onClick={act(sichuanMask)}>佩戴氧气面罩 · O</button>}
 {q.broken&&<small>副驾驶受伤，无法协助操纵</small>}
 {q.maskFitted&&<small>面罩已佩戴 · 供氧余量 <b>{Math.ceil(q.oxygenSeconds/60)} min</b></small>}
 {returnActive&&<details className="sichuan-return-skip" open><summary>返场跳过条件</summary><button data-sichuan-skip disabled={!skipReady} onClick={onSkip}>跳过返场航路，进入进近</button><ul className="sichuan-skip-conditions" aria-label="返场跳过条件">{skipConditions.map(c=><li key={c.id} data-sichuan-condition={c.id} data-met={c.met?'true':'false'}><span>{c.label}{c.value&&<small>{c.value}</small>}</span><b>{c.met?'✓ 已满足':'○ 未满足'}</b></li>)}</ul></details>}
 {q.broken&&s.airborne&&<><div className="sichuan-navigation"><p>下一目标 <b>{n.name}</b> · {(n.distance/1000).toFixed(1)} km</p><p>距双流02R <b>{(n.airportDistance/1000).toFixed(1)} km</b> · 参考海拔 <b>{Math.round(n.referenceAltitude)} m</b></p>{n.slantDistance>s.weather.visibility&&<small>机场仍在能见范围外，按仪表与高度指引继续飞行</small>}{q.stage==='approach'&&n.aboveApproachPath>300&&<small className="sichuan-caution">仍高于进近航迹，注意下降；必要时重新进近</small>}</div>{q.stage!=='approach'&&<div><p>前方地形参考高度 <b>{Math.round(q.terrainFloor)} m</b></p><small>参考高度覆盖前方较宽区域；可另选低山或鞍部通道</small></div>}<p>全程手动操纵 · 人工推力</p>
 <div className="sichuan-actions"><button data-sichuan-radio onClick={act(sichuanCommunicate)}>{q.contact?'重新报告紧急情况':'宣布Mayday并设置7700'}</button><button data-sichuan-checks disabled={q.checks||!q.secondJoined} onClick={act(sichuanChecks)}>{q.checks?'超重着陆检查完成':'核对超重着陆与剩余能力'}</button>
</div><small>{q.stage==='approach'?'双流02R · 手动进近':escapeRoute[Math.min(q.routeIndex,escapeRoute.length-1)].name}</small></>}
 {s.landed&&q.stage!=='rollout'&&<p role="status">机组正在自动联络救援、检查出口并组织下客</p>}
 {s.landed&&q.medical&&<button className="text-button" data-sichuan-ground-skip onClick={act(skipSichuanGround)}>跳过善后通话</button>}
 {q.broken&&!exteriorAllowed(s)&&<small>供氧恢复前锁定驾驶舱视角</small>}
 </aside>;}
export function SichuanBriefing({state:s,onReset}){const q=s.sichuan;return <><div className="briefing-data"><span>机型 <b>A319 · B-6419</b></span><span>备降 <b>成都双流02R</b></span><span>起始海拔 <b>{SICHUAN_START_ALTITUDE} m</b></span></div><div className="briefing-config">{[['historical','历史损伤'],['random','随机挑战']].map(([damageMode,label])=><button key={damageMode} data-sichuan-damage={damageMode} className={q.damageMode===damageMode?'selected':''} onClick={()=>onReset(null,false,{sichuan:{damageMode,mode:q.mode}})}>{label}</button>)}</div><div className="briefing-config">{[['guided','引导'],['challenge','挑战']].map(([mode,label])=><button key={mode} data-sichuan-mode={mode} className={q.mode===mode?'selected':''} onClick={()=>onReset(null,false,{sichuan:{damageMode:q.damageMode,mode,seed:q.seed}})}>{label}</button>)}<button data-sichuan-practice onClick={()=>onReset(null,false,{sichuan:{damageMode:q.damageMode,mode:q.mode,seed:q.seed,finalApproach:true}})}>末进近练习 · 不计成绩</button></div><p className="assist-note">开场位置与高度为玩法调整，非事故精确状态。先保持飞机，再安排机组协作。失压后优先恢复有效供氧，下降必须遵守地形限制。可以专心操纵并寻找安全下降通道，也可以冒险佩戴面罩。按O打开操作；按住操纵区稳住飞机，松手后完成释放、拉近、贴合固定与供氧检查。操作失误需重来，期间飞机继续飞行。缺氧随海拔变化，贴近地面本身不会缓解缺氧。</p></>;}
export function SichuanVision({state:s,active}){if(!active||!s.sichuan)return null;const q=s.sichuan,v=sichuanSymptoms(s),mask=maskOpacity(s),skip=q.skipAt!=null?Math.min(1,(s.time-q.skipAt)/.5):q.skipFadeOutAt!=null?Math.max(0,1-(s.time-q.skipFadeOutAt)/.7):0,incap=incapacityVisual(s);return <>
 <div className="sichuan-cold-tint" style={{opacity:v.cold}} aria-hidden="true"/>
 <div className="sichuan-breath-mist" style={{opacity:v.breath}} aria-hidden="true"/>
 <div className="sichuan-vision" style={{opacity:v.darkness}} aria-hidden="true"/>
 <div className="sichuan-blackout" data-sichuan-skip={q.skipAt!=null&&skip===1?'black':null} style={{opacity:Math.max(mask,skip),pointerEvents:mask>0||skip>0?'auto':'none'}} aria-hidden="true"/>
 {q.incapacitation&&<div className="sichuan-incapacitation" data-sichuan-incapacitation={q.incapacitation.phase} style={{background:`rgba(0,0,0,${incap.opacity})`}} aria-hidden="true"/>}
 {q.maskFitted&&<div className="sichuan-mask-edge" aria-hidden="true"/>}</>;}
export function SichuanResult({state:s,onRestart,onRetry,onMenu,onClose}){const r=s.result,q=s.sichuan;return <FlightReport history success={s.result.success} onClose={onClose}>
  <p className="eyebrow">川航8633 · {s.mission.practice?'练习反馈 · 不计正式成绩':q.damageMode==='random'?'随机挑战 · 历史改编':'历史损伤'}</p><h1>{r.title}</h1><p>{r.detail}</p>{r.success&&<strong className="score">{r.score} / 100</strong>}{r.scores&&<div className="history-score-breakdown">{[['response','稳定与应急处置',25],['terrain','地形与下降',30],['crew','机组协作',15],['landing','进近与停稳',20],['ground','地面安全',10]].map(([k,label,max])=><div key={k}><span>{label}</span><b>{r.scores[k]} / {max}</b></div>)}</div>}<div className="card-actions"><button className="primary-button restart-level" onClick={onRestart}>重试完整关卡</button><button onClick={onRetry}>重试本阶段 · 保留状态</button></div><button className="text-button back-to-levels" onClick={onMenu}>返回关卡选择</button></FlightReport>;}
