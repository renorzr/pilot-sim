import {FireStatus} from '../FireStatus.jsx';
import {t} from '../../i18n/index.js';
import {KT} from '../../sim/constants.js';
import {X} from '@phosphor-icons/react';

export function UralBriefing({state:s,onReset}){
 return <>
  <div className="briefing-config">{['guided','challenge'].map(mode=><button key={mode} className={s.ural178.mode===mode?'selected':''} data-ural={mode} onClick={()=>onReset(null,false,{ural178:{mode}})}>{mode==='guided'?'引导':'挑战'}</button>)}</div>
  <p className="card-description">{t('牵引车脱离后手动滑行。按 F 设置起飞襟翼。通话为改编录音，水上迫降为假设情境。')}</p>
 </>
}
export function UralResult({state:s,onRetry,onRestart,onClose}){
 const r=s.result,td=s.offField?.touchdown;
 const reason={fire:t('火势失控，撤离受阻'),'water-impact':t('接水冲击过大'),bank:t('撞击河岸'),unstable:t('未能稳定漂浮'),hard:t('接地冲击过大'),obstacle:t('撞击障碍物'),excursion:t('越界或入水'),runway:t('未能安全离场'),outside:t('未在场景内迫降'),structural:t('结构损伤')};
 return <section className={`flight-card result-card level-result history-result ${r.success?'success':''}`} role="dialog" aria-labelledby="result-title">
  <button className="icon-button close-result" aria-label="收起结算窗口" onClick={onClose}><X/></button>
  <p className="eyebrow">U6 178 · {r.alternate?t('假设结局'):t('史实情境')} · {s.mission.practice?t('练习'):s.ural178.mode.toUpperCase()}</p>
  <h2 id="result-title">{r.outcome==='river-afloat'?t('莫斯科河迫降 · 233 人获救'):r.success?t('233 人撤离'):reason[r.outcome]??t(r.title)} · {r.score}</h2>
  {r.outcome==='departure'?<p>{r.detail===r.title?t('未能安全离场'):t(r.detail)}</p>:<>
  <FireStatus state={s}/>
  <p>{t('史实中全员生还，有人员受伤。分数仅评估本次模拟。')}</p>
  {s.water&&<p>{t('接水')} · {s.water.firstImpact.sinkMps.toFixed(1)} m/s · {Math.round(s.water.firstImpact.waterSpeed*KT)} kt · {t('损伤')} {Math.round(s.water.damage*100)}%</p>}
  {td&&<p>{s.offField.strip.toUpperCase()} · {td.part} · {td.normalSpeed.toFixed(1)} m/s · {Math.round(td.speed*KT)} kt</p>}
  <div className="history-score-breakdown">{[[t('乘员安全'),'safety',50],[t('场地选择'),'site',25],[t('接地表现'),'contact',25]].map(([name,key,max])=><div key={key}><span>{name}</span><b>{r.scores[key]} / {max}</b></div>)}</div>
  </>}
  <div className="card-actions"><button className="primary-button" onClick={onRestart}>重试完整关卡</button><button className="text-button" onClick={onRetry}>{t('阶段重试')}</button></div>
 </section>;
}
