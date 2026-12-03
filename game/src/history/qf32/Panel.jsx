import {qf32Question,chooseQf32,qf32AlternateGear,qf32TakeControl,qf32SetEngine,completeQf32Check,qf32Disembark,qf32GoAround,qf32Instruction}from'./runtime.js';
import {qf32Performance}from'./performance.js';
import {qf32Navigation,QF32_RUNWAY}from'./geometry.js';
import {KT}from'../../sim/constants.js';
import {altitudeMSLFt}from'../../sim/altitude.js';
import {X,ArrowCounterClockwise}from'@phosphor-icons/react';
export function Qf32Panel({state:s,onAction}){
 const q=s.qf32,p=qf32Performance(s),n=qf32Navigation(s),question=qf32Question(s),act=fn=>e=>{e.currentTarget.blur();onAction(fn);};
 return <aside className={`qf32-panel history-panel ${['approach','rollout'].includes(q.stage)?'qf32-manual':''}`} aria-label="澳航32机组协作">
  <header><strong>澳航32 · 受损返场</strong><small>{q.damageMode==='random'?'随机挑战 · 历史改编':'历史损伤'}</small></header>
  <p className="qf32-instruction" role="status">{qf32Instruction(s)}</p>
  <div className="history-metrics"><span>空速 <b>{Math.round(s.speed*KT)} kt</b></span><span>海拔 <b>{Math.round(altitudeMSLFt(s))} ft</b></span></div>
  <p className="qf32-control">{s.autoPilot?'AP保持飞行':'人工操纵'} · {q.crewThrust?'机组管理推力':'人工推力'}</p>
  {q.triggered&&<details className="qf32-capability" open={!['approach','rollout'].includes(q.stage)}><summary>剩余能力</summary><dl>
   <div><dt>发动机 1 / 2 / 3 / 4</dt><dd>{s.engines.map(e=>e.status==='running'?'ON':e.status==='failed'?'FAIL':'OFF').join(' / ')}</dd></div>
   {q.observed?<><div><dt>前缘缝翼</dt><dd>{q.damage.slats===0?'不可用':'部分可用'}</dd></div><div><dt>后缘襟翼</dt><dd>{q.damage.flapRate<.7?'慢速动作':'可用'} · CONF {s.flapPosition.toFixed(1)}</dd></div><div><dt>放轮方式</dt><dd>{q.damage.normalGear?'正常可用':'需备用放轮'}</dd></div><div><dt>制动 / 扰流板</dt><dd>能力下降</dd></div><div><dt>放油</dt><dd>不可用</dd></div></>:<p>损伤待评估 · 根据机组和仪表核对</p>}
   <div><dt>起落架实际位置</dt><dd>{s.gearPosition>.98?'DOWN':s.gearPosition<.02?'UP':`${Math.round(s.gearPosition*100)}%`}</dd></div>
  </dl></details>}
  {q.observed&&(q.mode==='guided'||q.planned)&&<div className="qf32-performance"><strong>着陆性能 · 估算</strong><div className="history-metrics"><span>目标 <b>{p.targetSpeedKt} kt</b></span><span>构型 <b>CONF {p.configuration}</b></span></div><p>{`所需 ${p.requiredM} m / 跑道 ${p.runwayM} m`}</p><p className={p.marginM<0?'qf32-caution':''}>{s.landed?`剩余跑道 ${p.remainingM} m`:`预计余量 ${p.marginM} m`}</p><small>按当前重量、可用反推和最大制动估算，接地偏晚会减少余量。</small></div>}
  {question&&<div className="history-question"><h3>{question.title}</h3>{question.options.map(o=><button key={o.id} data-qf32-option={o.id} onClick={act(f=>chooseQf32(f,o.id))}>{o.text}</button>)}</div>}
  {q.stage==='control-check'&&!q.checkCrew&&<><p>{`检查 ${Math.round(q.checkSeconds)} / 12 s · 左 ${q.checkLeft?'✓':'—'} · 右 ${q.checkRight?'✓':'—'}`}</p><button data-qf32-check-complete disabled={q.checkSeconds<12||!q.checkLeft||!q.checkRight} onClick={act(completeQf32Check)}>完成检查，重新接通AP</button></>}
  {q.triggered&&s.engines[3].status==='off'&&s.airborne&&<button data-qf32-restore4 onClick={act(f=>qf32SetEngine(f,3,true))}>核对后恢复四号发动机</button>}
  {s.airborne&&q.triggered&&<div className="qf32-actions">
   {!q.observed&&<button data-qf32-survey onClick={act(f=>{f.qf32.observed=true;f.qf32.message='剩余能力已确认，请重新核对着陆性能';})}>补充检查剩余能力</button>}
   {['return','approach'].includes(q.stage)&&<><button data-qf32-alternate-gear disabled={s.gearPosition>.98||s.speed*KT>250} onClick={act(qf32AlternateGear)}>备用放轮</button><button data-qf32-recalculate onClick={act(f=>{f.qf32.planned=true;f.qf32.plannedSpeed=qf32Performance(f).targetSpeedKt;f.qf32.message='已按当前重量重算着陆性能';})}>重新计算着陆性能</button><button data-qf32-goaround onClick={act(qf32GoAround)}>中止进近，重新安排</button></>}
   {s.autoPilot&&<button data-qf32-takeover onClick={act(qf32TakeControl)}>手动接管</button>}
  </div>}
  {s.landed&&<p>{`刹车温度估算 ${Math.round(q.brakeTemp)} °C`}</p>}
  {q.stage==='disembark-ready'&&<button className="primary-button" data-qf32-disembark onClick={act(qf32Disembark)}>由右侧指定出口受控下机</button>}
  {q.stage==='approach'&&<small>{`20C · 跑道头 ${(n.distance/1000).toFixed(1)} km · 侧偏 ${Math.round(Math.abs(n.cross))} m`}</small>}
  {q.damageMode==='random'&&<small className="qf32-seed">{`损伤编号 ${q.seed} · 阶段重试保持一致`}</small>}
 </aside>;
}
export function Qf32Briefing({state:s,onReset}){const q=s.qf32;return <>
 <div className="briefing-data"><span>机型 <b>A380</b></span><span>返场跑道 <b>20C</b></span><span>操纵 <b>机组协作与手动返场</b></span></div>
 <div className="briefing-config" role="group" aria-label="澳航32损伤设置">{[['historical','历史损伤'],['random','随机挑战']].map(([damageMode,label])=><button key={damageMode} data-qf32-damage={damageMode} className={q.damageMode===damageMode?'selected':''} onClick={()=>onReset(null,false,{qf32:{damageMode,mode:q.mode}})}>{label}</button>)}</div>
 <div className="briefing-config" role="group" aria-label="澳航32引导设置">{[['guided','引导'],['challenge','挑战']].map(([mode,label])=><button key={mode} data-qf32-mode={mode} className={q.mode===mode?'selected':''} onClick={()=>onReset(null,false,{qf32:{damageMode:q.damageMode,mode,seed:q.seed}})}>{label}</button>)}<button data-qf32-practice onClick={()=>onReset(null,false,{qf32:{damageMode:q.damageMode,mode:q.mode,seed:q.seed,finalApproach:true}})}>末进近练习 · 不计成绩</button></div>
 <p className="assist-note">{q.damageMode==='random'?'随机挑战基于历史事件改编；每次完整重开生成新损伤，阶段重试保留原损伤。':'历史损伤依据调查资料，性能系数为游戏估算。'}</p>
 </>;}
export function Qf32Result({state:s,onRestart,onRetry,onMenu,onClose}){const q=s.qf32,r=s.result;return <section className={`flight-card result-card level-result history-result ${r.success?'success':''}`} role="dialog" aria-modal="false" aria-labelledby="result-title">
 <button className="icon-button close-result" onClick={onClose} aria-label="收起结算窗口"><X/></button><p className="eyebrow">{q.damageMode==='random'?'澳航32 · 随机挑战':'澳航32 · 历史损伤'} · {s.mission.practice?'练习反馈 · 不计正式成绩':q.mode==='guided'?'引导':'挑战'}</p><h1 id="result-title">{r.title}</h1><p className="card-description">{r.detail}</p>
 {r.success&&<strong className="score">{r.score} / 100</strong>}{r.scores&&<div className="history-score-breakdown">{[['decision','稳定与处置',20],['preparation','返场准备',20],['landing','进近与停稳',40],['ground','地面安全',20]].map(([key,label,max])=><div key={key}><span>{label}</span><b>{r.scores[key]} / {max}</b></div>)}</div>}
 {s.touchdown&&<div className="result-metrics"><span>接地空速<b>{Math.round(s.touchdown.speed*KT)} kt</b></span><span>接地下降率<b>{s.touchdown.descent.toFixed(1)} m/s</b></span><span>停止后剩余跑道<b>{Math.round(q.stopRemaining??0)} m</b></span></div>}
 <div className="card-actions"><button className="primary-button restart-level" onClick={onRestart}><ArrowCounterClockwise/>重试完整关卡</button><button className="text-button" onClick={onRetry}>重试本阶段 · 保留损伤</button></div><button className="text-button back-to-levels" onClick={onMenu}>返回关卡选择</button></section>;}
