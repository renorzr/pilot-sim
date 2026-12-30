import {useEffect,useRef} from 'react';
import {ArrowLeft,ArrowRight,ArrowCounterClockwise,ListChecks,Pause,Play,ChartBar} from '@phosphor-icons/react';

const clock=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');

export function ReplayControls({flight,kaiTak,practice,status,panel,onSeek,onPanel,onPause,onStep,onMenu,onRestart,prelude,onSkipPrelude,onPausePrelude}){
 const retryLabel=practice?'重新练习':'重试整关';
 const intro=!!prelude?.active,accident=prelude&&prelude.kind!=='procedural';
 const playback=intro?prelude:status;
 const {elapsed=0,duration=0,paused}=playback??{};
 const progress=duration?Math.min(100,100*elapsed/duration):0;
 const toggleLabel=panel?'收起结算':'打开结算';
 const panelToggle=useRef(null);
 useEffect(()=>{
  if(!panel)panelToggle.current?.focus({preventScroll:true});
 },[panel]);
 return <footer className="replay-footer" aria-label="回放操作">
  <div className="replay-caption">
   <span className="replay-dot"/>{flight&&<b>{flight.number}</b>}
   <span>{intro?accident?'事故声音演出':'训练结束':prelude?accident?'事故复盘':'任务复盘':'精彩回放'}</span>
   {!intro&&<small>{String((status?.index??0)+1).padStart(2,'0')} / {String(status?.count||1).padStart(2,'0')}</small>}
   <strong>{intro?paused?'声音已暂停':'无线电通话':status?.label||'飞行片段'}</strong>
   {status?.loading&&(!intro||prelude.waiting)&&<em role="status">{status.error?'回放场景载入失败，正在重试…':'正在准备回放场景…'}</em>}
  </div>
  <nav className="replay-actions" aria-label="结算操作">
   {!(intro&&prelude.family==='taca110')&&<button data-menu-focus ref={panelToggle} className="replay-panel-toggle"
    onClick={onPanel} aria-expanded={panel} aria-label={toggleLabel}><ChartBar/><kbd>Tab</kbd><span>{toggleLabel}</span></button>}
   {intro?<button className="failure-skip" onClick={onSkipPrelude} aria-label="进入回放"><Play weight="fill"/><kbd>空格</kbd><span>进入回放</span></button>:<>
    <button className="replay-previous" onClick={()=>onStep(-1)} aria-label="上一个片段" disabled={!status?.count}><ArrowLeft/><kbd>←</kbd><span>上一段</span></button>
    <button className="replay-next" onClick={()=>onStep(1)} aria-label="下一个片段" disabled={!status?.count}><ArrowRight/><kbd>→</kbd><span>下一段</span></button>
   </>}
   <button className="replay-menu" onClick={onMenu} aria-label="关卡选择"><ListChecks/><kbd>Esc</kbd><span>关卡选择</span></button>
   <button className="replay-restart" onClick={onRestart} aria-label={retryLabel}><ArrowCounterClockwise/><span>{retryLabel}</span></button>
  </nav>
  <div className="replay-timeline">
   <button className={intro?'failure-pause':'replay-pause'} disabled={!intro&&!status?.count}
    onClick={intro?onPausePrelude:onPause}
    aria-label={intro?paused?'继续声音':'暂停声音':paused?'继续回放':'暂停回放'}>
    {paused?<Play weight="fill"/>:<Pause weight="fill"/>}
   </button>
   {onSeek&&!intro?<input type="range" aria-label={kaiTak?"CAL 605 · 回放":"TACA 110 · 回放"} min={0} max={duration} step={.05}
    value={elapsed} disabled={status?.loading} onChange={e=>onSeek(e.target.valueAsNumber)}/>:
    <div className="replay-progress" role="progressbar" aria-label={intro?'声音序章进度':'当前片段进度'}
     aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><i style={{width:progress+'%'}}/></div>}
   <span>{clock(elapsed)} / {clock(duration)}</span>
  </div>
 </footer>;
}
