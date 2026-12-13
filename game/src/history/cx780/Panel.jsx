import {useLanguage} from '../../i18n/hooks.js';
import {cx780Speaker} from './media.js';
import {ArrowCounterClockwise,X} from '@phosphor-icons/react';
import {KT} from '../../sim/constants.js';
import {selectEngineMaster} from './propulsion.js';
import {selectCx780Lever,toggleCx780Park,toggleCx780SpeedBrake} from './runtime.js';

export function Cx780Briefing(){
 return <>
  <div className="briefing-data"><span>飞机 <b>A330-342 / B-HLL</b></span><span>跑道 <b>VHHH 07L · 2010</b></span><span>落地重量 <b>173.6 t</b></span></div>
  <ul className="cx780-briefing">
   <li>从 07L 海侧切入，AP1 和 APPR 均未接通。用侧杆转入，参照 ND 的地面航迹保持中线，接地前用 Q / E 把机头带回跑道方向。</li>
   <li>在空速达到放轮限制前按 G 放轮。F 选择襟翼，X 选择空中减速板，B 预位地面扰流板。用独立推力杆和 MASTER 检查发动机，重新供油后计量阀仍会卡滞。</li>
   <li>收两杆至 IDLE，接地后用 V 选择反推并用空格或踏板制动，保持中线。跑道内停稳即结算，随后由机组和消防通话交代关车与撤离。持续空中双发断油后滑翔停稳计为替代处置。</li>
   <li>史实接地地速约 231 kt，发动机 N1 约 70% / 17%。模拟按停稳时最热单轮的温度判定轮刹过热及起火伤亡。</li>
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
   <div className="procedure-data"><span>TYRE {h.wheels.filter(w=>w.released).length}/8</span></div>
   <button aria-pressed={h.parkBrake} onClick={()=>onAction(toggleCx780Park)}>PARK BRK <kbd>Y</kbd></button>

  </>}
  <button className="stage-retry" onClick={onRetry}><ArrowCounterClockwise/>重试本阶段</button>
 </aside>;
}

export function Cx780Result({state:s,onRestart,onRetry,onMenu,onClose,caption}){
 const language=useLanguage(),{touchdown,result}=s,h=s.cx780;
 return <section className={`flight-card result-card level-result ${s.result.success?'success':''}`} role="dialog" aria-labelledby="result-title">
  <button className="icon-button close-result" onClick={onClose} aria-label="收起结算窗口"><X/></button>
  <p className="eyebrow">{result.disposition==='glide'?'替代处置 · 滑翔着陆':s.mission.practice?'阶段练习 · 不计整关成绩':'国泰780 · 模拟结局'}</p>
  <h1 id="result-title">{s.result.title}{Number.isFinite(result.score)&&<span className="score">{s.result.score}<small>分</small></span>}</h1>
  <p className="card-description">{s.result.detail}</p>
  {touchdown&&<div className="result-metrics">
   <span>接地 IAS<b>{Math.round(touchdown.ias)} kt</b></span><span>接地 GS<b>{Math.round(touchdown.groundKt)} kt</b></span>
   <span>接地 N1<b>{touchdown.n1.map(n=>Math.round(n)+'%').join(' / ')}</b></span>
   <span>剩余铺面<b>{Math.floor(result.remainingM??h.remainingM)} m</b></span>
   {result.physicalSuccess&&<><span>停稳轮刹温度<b>{Math.round(result.brakeTemp)} °C</b></span>
    <span>滚跑轮刹峰值<b>{Math.round(result.peakBrakeTemp)} °C</b></span></>}
  </div>}
  <p className="card-description">历史航班在 07L 跑道内停稳。撤离中 57 名乘客及 6 名机组乘务人员受伤，其中 1 名乘客重伤。当前结局按模拟状态计算。</p>
  {caption&&<p className="card-description cx780-stop-caption" role="status"><strong>{cx780Speaker(caption.voice,language)}</strong> {caption.text}</p>}
  <div className="card-actions">
   <button className="primary-button" onClick={onRestart}>重飞本关</button>
   <button className="text-button" onClick={onRetry}>重试本阶段</button>
   <button className="text-button" onClick={onMenu}>选择关卡</button>
  </div>
 </section>;
}
