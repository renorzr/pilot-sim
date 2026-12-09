import {AF447_FACT,AF447_SOURCE} from './profile.js';
import {af447Instruction} from './runtime.js';
import {indicatedAirspeed,indicatedSpeedValid} from '../../sim/air-data-sensors.js';
import {KT,RAD} from '../../sim/constants.js';
const hint='↑ 前推降低机头 · ↓ 后拉抬头 · ← / → 坡度 · W / S 人工推力';
export function Af447Briefing({state:s,onReset}){return <>
 <div className="briefing-data"><span>机型 <b>A330-203 · F-GZCP</b></span><span>场景 <b>夜间大西洋 · 高空手飞</b></span><span>构型 <b>收轮 / 襟翼0</b></span></div>
 <div className="briefing-config" role="group" aria-label="法航447起始模式">{[['guided','引导 · 异常初发'],['challenge','挑战 · 已进入失速']].map(([mode,label])=><button key={mode} data-af447-mode={mode} className={s.af447.mode===mode?'selected':''} onClick={()=>onReset(null,false,{af447:{mode}})}>{label}</button>)}</div>
 <p className="assist-note">{s.af447.mode==='guided'?'引导起点：35000 ft，空速测量暂时异常。自动系统已断开，保持可控飞行可避免失速。显示明确标注的教学迎角辅助。':'挑战起点：37000 ft，已经超过升力峰值并下降。没有迎角教学读数，需要识别失速并实际改出。'}</p>
 <p className="assist-note">失速由迎角决定，俯仰角不等于迎角。先降低迎角，允许损失高度；留出加速时间，避免过早拉起再次失速。W / S 接管人工推力。空速恢复不会恢复自动驾驶或迎角保护。松键只回杆，不会自动改平。</p>
 <p className="history-disclaimer">{AF447_FACT}</p><p><a href={AF447_SOURCE} target="_blank" rel="noreferrer">资料：BEA最终调查报告（2012）</a></p><small>起点、性能和故障时间线为游戏校准。机组对白为原创演绎，非真实录音或逐字复现。全程1×。</small>
 </>;}
export function Af447Panel({state:s}){const q=s.af447;return <aside className="history-panel af447-panel" aria-label="法航447机组协作">
 <header><strong>法航447 · 手动飞行</strong><small>{q.mode==='guided'?'引导 · 异常初发':'挑战 · 已进入失速'}</small></header><p role="status">{af447Instruction(s)}</p>
 <div className="history-metrics"><span>AP <b>OFF</b></span><span>A/THR <b>OFF</b></span><span>F/CTL <b>ALTN LAW · PROT LOST</b></span></div>
 <p>{s.airDataSensors.disagree?'ADR DISAGREE · 空速不一致':'空速来源恢复 · 继续手飞'}</p>
 <div className="history-metrics">{s.airDataSensors.sources.map((a,i)=><span key={i}>ADR {i+1}<b>{a.valid?Math.round(a.ias*KT)+' kt':'SPD INVALID'}</b></span>)}</div>
 {q.mode==='guided'&&<p className="af447-teaching">教学辅助 · 迎角 { (s.airData.alpha/RAD).toFixed(1)}° · {s.airData.stalled?'已超过升力峰值':'保持迎角裕量'}<small>游戏辅助，非原机仪表</small></p>}
 <p>稳定确认 <b>{Math.min(20,Math.floor(q.stableSeconds))} / 20 s</b></p><small>{q.mode==='guided'?'需持续保持安全空速、迎角、姿态和低垂直速度，越界重新计时。':'告警静默不代表失速已解除。'}</small><p>{hint}</p>
 </aside>;}
export function Af447Result({state:s,onRestart,onMenu,onClose}){return <section className="flight-card result-card level-result history-result" role="dialog" aria-label="法航447飞行结果"><button className="icon-button close-result" onClick={onClose} aria-label="收起结算窗口">×</button><p className="eyebrow">法航447 · {s.af447.mode==='guided'?'引导成绩':'挑战成绩'}{s.mission.practice?' · 练习不计分':''}</p><h1>{s.result.title}</h1><p>{s.result.detail}</p>{s.result.success&&<><strong className="score">{s.result.score} / 100</strong><p>改出高度损失 {Math.round(s.result.altitudeLossM)} m</p><small>改出必需的高度损失不扣分。</small></>}<p>{AF447_FACT}</p><a href={AF447_SOURCE} target="_blank" rel="noreferrer">资料：BEA最终调查报告（2012）</a><div className="card-actions"><button className="primary-button restart-level" onClick={onRestart}>重试完整关卡</button><button className="back-to-levels" onClick={onMenu}>返回关卡选择</button></div></section>;}
