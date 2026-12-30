import {returnDuration} from './story.js';
import {siteUrl} from '../../urls.js';
import './story.css';

export function Opening({time,paused,onPause,onSkip}){
 return <section className="ci-opening">
  <div>
   <small>1993.11.04　/　HONG KONG　·　RWY 13</small>
   <h2>风雨启德 · 华航605</h2>
   <span>{time<5?'前机 MD-82 · 雨中进近':time<10?'前机落地 · 湿跑道滑跑':time<18?'稍后 · 前机左转脱离':'跑道已清空 · 接通香港塔台'}</span>
  </div>
  <div>
   <button onClick={onPause}>{paused?'继续':'暂停'}</button>
   <button onClick={onSkip} disabled={paused}>跳过开场</button>
  </div>
 </section>;
}

export function Holding({cut,paused,onPause,onSkip}){
 const u=cut.elapsed/returnDuration;
 return <section className="ci-hold" style={{backgroundImage:'linear-gradient(#071627be,#061421f5),url('+siteUrl('assets/brand/history/kai-tak-1993.webp')+')'}}>
  <div>
   <small>CAL 605　/　B-165　·　IGS 13</small>
   <h2>虚构分支 · 等待返场</h2>
   <svg aria-hidden="true" viewBox="0 0 340 92">
    <path d="M8 33H284a24 24 0 0 1 0 48H72a24 24 0 0 1 0-48H218" pathLength="1" stroke="#8eb1ca55"/>
    <path d="M8 33H284a24 24 0 0 1 0 48H72a24 24 0 0 1 0-48H218" pathLength="1" stroke="#93e3cf" strokeDasharray={u+' 1'}/>
    <text x="8" y="20">TOGA</text><text x="207" y="20">088°</text>
   </svg>
   <p>压缩等待 10 分钟 · 从转弯前约 2 分钟恢复</p>
   <b>FUEL　{Math.round(cut.before)} → {Math.round(cut.after)} kg</b>
   <div>
    <button onClick={onPause}>{paused?'继续':'暂停'}</button>
    <button onClick={onSkip} disabled={paused}>跳过过场</button>
   </div>
  </div>
 </section>;
}

export function PracticeGuide({state:s}){
 const {cross,distance}=s.kaiTak.nav;
 const offset=s.landed?s.x:cross;
 const shear=s.alerts?.items.some(a=>a.key==='windshear'&&a.level==='warning');
 if(s.ci605.taxi)return null;
 return <div className="ci-guide">
  <b>{Math.abs(offset)<3?'◆':offset>0?'◀':'▶'} {Math.round(Math.abs(offset))} m</b>
  {s.goAround?'TOGA':s.landed?s.autoBrakeDisarmed?'检查推力杆与刹车':'保持中线，刹车至完全停稳':
   shear?'WINDSHEAR · TOGA':s.y<16?'30 ft · IDLE':distance>1150&&s.kaiTak.visual?'↱ RWY 13':'153 kt · 3.1°'}
 </div>;
}

const metric=(label,value,max)=><div><span>{label}</span><b>{value} / {max}</b></div>;
const time=t=>t==null?'—':t.toFixed(2)+' s';
export function Debrief({state:s}){
 const r=s.result.report,q=r.scores,e=r.excursion;
 return <div className="ci-debrief">
  <div className="ci-grades">
   <section><strong>机长决策　{r.captain} / 45</strong>
    {metric('天气应对',q.weather,25)}
    {metric('决策',q.decision,20)}
   </section>
   <section><strong>飞行技术　{r.technique} / 55</strong>
    {metric('准备',q.preparation,10)}
    {metric('航迹速度',q.path,15)}
    {metric('着陆制动',q.landing,20)}
    {metric('安全状态',q.safety,10)}
   </section>
  </div>
  <b>IGS 13　× {s.kaiTak.round}　 /　TOGA　× {r.passes.filter(p=>p.toga!=null).length}　 /　{Math.round(s.ci605.story.fuel)} kg</b>
  {r.rolls.length===0&&<p>未接地</p>}
  {r.rolls.map(m=><section key={m.roll} className="ci-roll">
   <b>IGS {m.round} · TD {m.roll}　</b><span>接地地速</span> {m.speedKt.toFixed(1)} kt　<span>剩余跑道</span> {Math.round(m.remaining)} m
   <br/>{m.anomaly==='none'?'未触发推力误增':<>
    <span>处置耗时</span> {m.secondsToAction==null?'未处置':time(m.secondsToAction)}　<span>异常期间滑跑</span> {Math.round(m.abnormalDistance)} m
   </>}
  </section>)}
  {e&&<p><span>越界</span>　{time(e.time)} · {e.speedKt.toFixed(1)} kt · <span>剩余跑道</span> {Math.round(e.remaining)} m</p>}
  <details><summary>进近时间线</summary>
   {r.passes.map(p=><p key={p.round}>IGS {p.round}　{time(p.start)}　<span>手飞交接</span> {time(p.visual)}　WINDSHEAR {time(p.warning)}　TOGA {time(p.toga)}</p>)}
   {r.rolls.map(m=><p key={m.roll}>TD {m.roll}　{time(m.time)}</p>)}
   <p><span>{s.result.title}</span>　{time(r.end.time)}</p>
  </details>
  <details><summary>评分依据</summary>
   <p>仅按实测证据给分。缺项记零，复飞次数不扣分。</p>
   <p>天气应对按红色警告后五秒内复飞的轮次比例计分。无警告且完成末进近或安全脱险得满分。</p>
   <p>及时复飞</p><b>{r.responded} / {r.warnings}</b>
   <p>决策按目视手飞接地和有效减速各十分。误增推力后须在五秒内收至慢车并制动或建立反推。油量不足时复飞脱险得二十分。</p>
   <p>末次进近最后三千二百米，按航迹偏差小于六十米和空速偏差不超过十节的时间比例分别计八分和七分。末次采样起落架、襟翼、扰流板预位和检查单齐备得十分。</p>
   <p>接地下降率不超过三米每秒、偏差不超过十米各五分，制动停稳十分。无损入位十分，燃油不足脱险五分。</p>
  </details>
  <details><summary>史实与改编</summary>
   <p>史实 · 1993 年 11 月 4 日，华航 605 着陆后冲出跑道落海，296 人全部获救。</p>
   <p>模拟 · 通话和滑跑异常经过改编。复飞、备降受限、燃油安排及安全入位为虚构。</p>
  </details>
 </div>;
}
