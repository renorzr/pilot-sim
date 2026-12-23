import {FireStatus} from '../FireStatus.jsx';
import {getLanguage,t} from '../../i18n/index.js';
import {surfaceFor} from './surface.js';
import text from './text.json' with {type:'json'};
// Keep the levee-specific wording for terms shared with other missions.
const tr=zh=>getLanguage()==='en'?(text[zh]??t(zh)):zh;
const source='https://www.faa.gov/lessons_learned/transport_airplane/accidents/N75356';
export function TacaBriefing({state:s,onReset}){
 const h=s.taca110;
 return <>
  <div className="briefing-config">{['guided','challenge'].map(mode=><button key={mode} data-mode={mode} className={mode===h.mode?'selected':''} onClick={()=>onReset(null,false,{taca110:{mode}})}>{mode==='guided'?'引导':'挑战'}</button>)}</div>
  <p>{tr('下降遇暴雨冰雹。机组负责重启，你负责手飞。出云后向西沿水道右岸寻找浅绿堤顶。实际航班在草堤停稳，45 人无人受伤。')}</p>
  <small>{tr('末段练习 · 不计纪录')}</small>
  <div className="briefing-config">{[[null,tr('完整')],['crest',tr('草堤')],['slope',tr('堤坡')],['water',tr('假设 · 水上')]].map(([practice,label])=><button key={label} data-practice={practice||'full'} className={practice===h.practice?'selected':''} onClick={()=>onReset(null,false,{taca110:{mode:h.mode,practice}})}>{label}</button>)}</div>
  <p className="history-disclaimer"><a href={source} target="_blank" rel="noreferrer">FAA · N75356</a> · {tr('压缩高度和时间，堤宽、坡度、水位与建筑高度为估算，机组与管制通话为情景改编。水上迫降是假设分支。')}</p>
 </>;
}
const stages={
 storm:'雷暴 · 暴雨冰雹',flameout:'双发熄火',
 windmill:'风车重启',apu:'风车重启失败 · 启动 APU',
 starter:'APU 辅助启动',hung:'点火后未达慢车',
 shutdown:'关车 · 准备迫降',visual:'出云 · 目视选场'
};
export function TacaPanel({state:s,onRetry}){
 const h=s.taca110,p=s.systems.power,visual=h.stage==='visual',wet=s.water||surfaceFor(s.airportId).waterAt(s.x,s.z);
 const hint=h.stopAt!=null?tr('停稳 · 正在撤离'):s.water?tr('保持机翼水平，等待漂浮稳定'):s.landed?tr('保持方向 · 按住空格制动'):
  !visual?tr('保持航向 {hdg}°。机组先尝试风车重启，再使用 APU 辅助启动。').replace('{hdg}',h.heading??270):
  wet?tr('假设水上迫降 · 收轮，保持机翼水平'):
  tr('G 放轮，按限速逐级放襟翼。对正浅绿堤顶，约 140 kt、60 ft 开始拉平。');
 return <aside className="history-panel" data-stage={h.stage}>
  <header><strong>{s.water?tr('假设 · 水上迫降'):tr(stages[h.stage])}</strong><small>{p.source}</small></header>
  <div className="history-metrics"><span>AGL <b>{Math.round(s.terrain.clearanceFt)} ft</b></span><span>V/S <b>{s.velocity.y.toFixed(1)}</b></span><span>APU <b>{Math.round(p.progress*100)}%</b></span></div>
  <FireStatus state={s}/>
  {h.ignition&&<small>{tr('曾点火 · 双发无推力')}</small>}
  {h.mode==='guided'&&<p>{hint}{visual&&!wet&&<small> · ΔX {Math.round(s.x)} m</small>}</p>}
  <button className="stage-retry" style={{fontSize:13,minHeight:32}} onClick={onRetry}>重试本阶段</button>
 </aside>;
}
export function TacaResult({state:s,onRestart,onClose,onRetry,onMenu}){
 const r=s.result,f=s.offField,w=s.water;
 const reason={fire:tr('火势失控，撤离受阻'),stopped:tr('草堤滑停'),hard:tr('硬着陆'),obstacle:tr('撞击建筑'),structural:tr('结构损伤'),excursion:f?.hazard==='slope'?tr('触及堤坡'):tr('偏出草堤')};
 return <section className="flight-card result-card level-result history-result" role="dialog" data-outcome={r.outcome}>
  <button className="icon-button close-result" onClick={onClose}>×</button>
  <p className="eyebrow">TACA 110 · {s.taca110.mode.toUpperCase()} {s.mission.practice?' · PRACTICE':''}</p>
  <h1>{w?tr('假设分支 · 水上迫降'):reason[r.outcome]}</h1>
  <p>{w?.firstImpact.part||f?.touchdown?.part||f?.obstacleId} · {Math.abs(w?.firstImpact.sinkMps??f?.touchdown?.normalSpeed??0).toFixed(1)} m/s · {r.safe?tr('人员安全'):tr('人员安全未获保障')}</p>
  {w&&<p>{r.outcome==='afloat'?tr('漂浮稳定'):w.fatal==='BANK'?tr('撞击河岸'):r.outcome==='unstable'?tr('未能稳定漂浮'):tr('入水损伤过重')}</p>}
  <FireStatus state={s}/>
  <strong className="score">{r.score} / 100</strong>
  <p>{tr('接地 / 方向 / 滑停 / 安全')} · {r.scores.join(' / ')}</p>
  <div className="card-actions"><button className="primary-button" onClick={onRetry}>重试本阶段</button><button onClick={onRestart}>重试完整关卡</button><button onClick={onMenu}>返回关卡选择</button></div>
 </section>;
}
