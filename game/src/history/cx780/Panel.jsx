import {ArrowCounterClockwise,X} from '@phosphor-icons/react';
import {KT} from '../../sim/constants.js';
import {selectEngineMaster} from './propulsion.js';
import {requestCx780Evacuation,selectCx780Lever,toggleCx780Park,toggleCx780SpeedBrake} from './runtime.js';

export function Cx780Briefing(){
 return <>
  <div className="briefing-data"><span>飞机 <b>A330-342 / B-HLL</b></span><span>跑道 <b>VHHH 07L · 2010</b></span><span>落地重量 <b>173.6 t</b></span></div>
  <ul className="cx780-briefing">
   <li>起点已建立进近引导，二号发动机开始低于怠速。用各自的推力杆检查响应。A/THR 只能改变需求，关车会切断供油，重启无法清除机械卡滞。</li>
   <li>允许高速进近。G 放轮，F 选择襟翼，X 选择空中减速板，B 预位地面扰流板。需要时断开 AP1 手飞。空速用于构型限制，地速用于判断着陆距离。</li>
   <li>收两杆至 IDLE，接地后用 V 选择反推并用空格或踏板按钮制动，保持中线。检查实际反推状态。停稳后用 Y 固定飞机，J / N 关闭发动机。待客舱和消防就绪，按 Enter 或撤离按钮。</li>
   <li>史实校核为约 231 kt 接地地速及 70% / 17% N1。模拟压缩抵港过程，以简化的发动机、轮刹、消防和客舱模型评估实际结果。</li>
  </ul>
 </>;
}

export function Cx780Panel({state:s,onAction,onRetry}){
 const h=s.cx780;
 return <aside className="procedure-panel cx780-panel" aria-label="国泰780 · 发动机和地面系统">
  <div className="procedure-heading"><span>VHHH · 07L</span><b>GS {Math.round(s.airData.groundSpeed*KT)} kt</b></div>
  <div className="cx780-engine-bank">
   {s.engines.map((e,i)=><div key={e.id}>
    <label>ENG {i+1} LEVER
     <input type="range" min="0" max="100" value={Math.round((e.lever??s.throttle)*100)}
      onChange={event=>onAction(f=>selectCx780Lever(f,i,Number(event.target.value)/100))}/>
    </label>
    <button type="button" aria-pressed={e.master} onClick={()=>onAction(f=>selectEngineMaster(f,i))}>
     ENG {i+1} MASTER {e.master?'ON':'OFF'} <kbd>{i?'N':'J'}</kbd>
    </button>
    <output aria-label={`ENG ${i+1} N1, actual thrust and reverser`}>
     N1 {e.n1.toFixed(1)}% · {(e.thrustN/1000).toFixed(0)} kN
     {e.reverseFault?' · REV FAULT':e.reversePosition>.95?' · REV':e.reversePosition>.01?' · REV TRANSIT':''}
    </output>
   </div>)}
  </div>
  {s.airborne?<button aria-pressed={h.speedBrake} onClick={()=>onAction(toggleCx780SpeedBrake)}>SPEED BRK {Math.round(h.speedBrakePosition*100)}% <kbd>X</kbd></button>:<>
   <div className="procedure-data"><span>BRK {Math.round(h.brakeTemp)} °C</span><span>RWY {Math.floor(h.remainingM??0)} m</span></div>
   <div className="procedure-data"><span>TYRE {h.wheels.filter(w=>w.released).length}/8</span><span>EXIT {h.usableExits}/8</span></div>
   <button aria-pressed={h.parkBrake} onClick={()=>onAction(toggleCx780Park)}>PARK BRK <kbd>Y</kbd></button>
   {h.evacStarted?<progress aria-label="撤离进度" value={h.evacuation} max={1}/>:<button disabled={h.stage!=='evac-ready'} onClick={()=>onAction(requestCx780Evacuation)}>撤离 <kbd>Enter</kbd></button>}
  </>}
  <button className="stage-retry" onClick={onRetry}><ArrowCounterClockwise/>重试本阶段</button>
 </aside>;
}

export function Cx780Result({state:s,onRestart,onRetry,onMenu,onClose}){
 const touchdown=s.touchdown,h=s.cx780;
 return <section className={`flight-card result-card level-result ${s.result.success?'success':''}`} role="dialog" aria-labelledby="result-title">
  <button className="icon-button close-result" onClick={onClose} aria-label="收起结算窗口"><X/></button>
  <p className="eyebrow">{s.mission.practice?'阶段练习 · 不计整关成绩':'国泰780 · 模拟结局'}</p>
  <h1 id="result-title">{s.result.title}{s.result.success&&<span className="score">{s.result.score}<small>分</small></span>}</h1>
  <p className="card-description">{s.result.detail}</p>
  {touchdown&&<div className="result-metrics">
   <span>接地 IAS<b>{Math.round(touchdown.ias)} kt</b></span><span>接地 GS<b>{Math.round(touchdown.groundKt)} kt</b></span>
   <span>接地 N1<b>{touchdown.n1.map(n=>Math.round(n)+'%').join(' / ')}</b></span>
   <span>剩余铺面<b>{Math.floor(h.remainingM)} m</b></span>
  </div>}
  <p className="card-description">历史航班在 07L 跑道内停稳。撤离中 57 名乘客及 6 名机组乘务人员受伤，其中 1 名乘客重伤。当前结局按模拟状态计算。</p>
  <div className="card-actions">
   <button className="primary-button" onClick={onRestart}>重飞本关</button>
   <button className="text-button" onClick={onRetry}>重试本阶段</button>
   <button className="text-button" onClick={onMenu}>选择关卡</button>
  </div>
 </section>;
}
