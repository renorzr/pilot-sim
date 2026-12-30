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

export function Debrief({state:s}){
 return <div className="ci-debrief">
  <p>史实 · 1993 年 11 月 4 日，华航 605 着陆后冲出跑道落海，296 人全部获救。</p>
  <p>模拟 · 通话和滑跑异常经过改编。复飞、备降受限、燃油安排及安全入位为虚构。</p>
  <b>IGS 13　× {s.kaiTak.round}　 /　TOGA　× {s.approachAttempts?.length??0}　 /　{Math.round(s.ci605.story.fuel)} kg</b>
 </div>;
}
