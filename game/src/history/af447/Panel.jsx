import {FlightReport} from '../../FlightReport.jsx';
import {AF447_FACT,AF447_SOURCE} from './profile.js';
export function Af447Briefing({state:s,onReset}){return <>
 <div className="briefing-data"><span>机型 <b>A330-203 · F-GZCP</b></span><span>场景 <b>夜间大西洋 · 高空手飞</b></span><span>构型 <b>收轮 / 襟翼0</b></span></div>
 <div className="briefing-config" role="group" aria-label="法航447起始模式">{[['guided','引导 · 异常初发'],['challenge','挑战 · 恶化失速']].map(([mode,label])=><button key={mode} data-af447-mode={mode} className={s.af447.mode===mode?'selected':''} onClick={()=>onReset(null,false,{af447:{mode}})}>{label}</button>)}</div>
 <p className="assist-note">{s.af447.mode==='guided'?'引导起点：35000 ft，自动系统已断开，保持可控飞行可避免失速。':'挑战起点：约34859 ft，失速已明显恶化，机头上仰约19°、下降率约74 m/s。及时操作仍可改出，延误会消耗高度余量。'}</p>
 <p className="assist-note">↑ 前推降低机头，↓ 后拉抬头，← / → 控制坡度；W / S 移动推力杆接管人工推力。松键只回杆，不会自动改平。失速由迎角决定，俯仰不等于迎角。先降低迎角，允许明显损失高度并留出加速时间；发动机有响应延迟，只加推力不能解除失速。随后柔和改平，过早拉起会再次失速，过度俯冲会造成超速。</p>
 <p className="assist-note">本关两个模式全程空速测量持续失真，这是区别于历史暂时异常的玩法改编。用姿态、高度、下降率和发动机状态综合判断；告警静默不代表失速解除，测量重新有效也不代表准确。真实IAS或Mach超限仍会累积不可逆损伤，降低升力、操纵能力并扣分。完成需人工接管推力，并连续20秒保持真实安全空速、迎角、姿态、低垂直速度及足够余高；无需等待空速仪恢复。</p>
 <p className="history-disclaimer">{AF447_FACT}</p><p><a href={AF447_SOURCE} target="_blank" rel="noreferrer">资料：BEA最终调查报告（2012）</a></p><small>起点、性能和故障时间线为游戏校准。飞行中仅保留机载状态与告警，无教学对白。全程1×。</small>
 </>;}
export function Af447Panel(){return <aside className="history-panel af447-panel" aria-label="法航447机载状态"><header><strong>法航447 · 手动飞行</strong></header><div className="history-metrics"><span>AP <b>OFF</b></span><span>A/THR <b>OFF</b></span><span>F/CTL <b>ALTN LAW · PROT LOST</b></span></div><p>SPD UNRELIABLE</p></aside>;}
export function Af447Result({state:s,onRestart,onMenu,onClose}){return <FlightReport history success={s.result.success} onClose={onClose}>
  <p className="eyebrow">法航447 · {s.af447.mode==='guided'?'引导成绩':'挑战成绩'}{s.mission.practice?' · 练习不计分':''}</p><h1>{s.result.title}</h1><p>{s.result.detail}</p>{s.result.success&&<><strong className="score">{s.result.score} / 100</strong><p>改出高度损失 {Math.round(s.result.altitudeLossM)} m</p><small>改出必需的高度损失不扣分。</small></>}<p>{AF447_FACT}</p><a href={AF447_SOURCE} target="_blank" rel="noreferrer">资料：BEA最终调查报告（2012）</a><div className="card-actions"><button className="primary-button restart-level" onClick={onRestart}>重试完整关卡</button><button className="back-to-levels" onClick={onMenu}>返回关卡选择</button></div></FlightReport>;}
