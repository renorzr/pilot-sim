import {rescueLine} from './rescue-media.js';
const roles={pa:'机长 · 撤离广播',responder:'现场救援组',tower:'纽约空管',police:'警方现场单位',dispatch:'应急调度',marine:'水上巡逻',copilot:'副驾驶 · 机内协作'};
export function HistoricalPresentationOverlay({presentation,playing,onSkip,onPause}){
 const ural=!!presentation.visual?.ural178;
 const sichuan=presentation.kind==='sichuan-intro',qf32=presentation.kind==='qf32-intro',intro=sichuan||qf32||presentation.kind==='history-intro',line=intro?null:rescueLine(presentation);
 return <><section className="historical-presentation" data-kind={presentation.kind} data-ural-rescue={ural||undefined} data-finishing={presentation.finishing} aria-label={intro?'历史事件开场演示':'随后 · 撤离与救援演出'}>
  <div><p>{intro?(sichuan?'14 MAY 2018 · SICHUAN':qf32?'04 NOV 2010 · SINGAPORE':'15 JAN 2009 · NEW YORK'):'随后 · 撤离与救援演出'}</p><h2>{intro?(sichuan?'川航8633':qf32?'澳航32':'全美航空 1549'):presentation.visual?.ci605?'模拟 · 维港水上救援':presentation.river?'莫斯科河救援 · 假设结局':ural?'U6 178 · 现场救援':'保持漂浮，等待救援'}</h2><span>{intro?(presentation.struck?(sichuan?'右风挡裂纹 · 准备应急处置':qf32?'二号发动机故障 · 即将进入驾驶舱':'鸟击 · 两秒后进入驾驶舱'):sichuan?'正常巡航 · 机组与空管通话':'开场演示 · 正常爬升与塔台通话'):'此段为时间压缩的演出 · 不代表真实救援耗时'}</span></div>
  <nav><button className="text-button history-presentation-pause" onClick={onPause}>{playing?'暂停':'继续'}</button>{!presentation.finishing&&!(intro&&presentation.struck)&&<button className="text-button skip-intro" onClick={onSkip}>{intro?'跳过开场':'跳过救援演出'}</button>}</nav>
 </section>{line&&<aside className={`radio-caption ${line.role}`} aria-label="自动无线电通话"><span>{roles[line.role]}<small>{line.profile==='intercom'?'机内通话':'应急无线电'}</small></span><p>{line.text}</p></aside>}</>;
}
