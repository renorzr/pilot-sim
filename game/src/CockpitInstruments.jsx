import {useState} from 'react';
import {FCU,Instruments} from './aircraft/cockpits.jsx';
import {cockpitLayoutFor} from './views/fcu-layout.js';

function panelNames(yoke){
 return {
  fcu:yoke?'MCP':'FCU',
  pfd:yoke==='737'?'ADI':'PFD',
  nd:yoke==='737'?'HSI':'ND',
  engine:yoke==='737'?'ENG':yoke?'EICAS':'ECAM',
 };
}

// Keep the hit areas on the moving rig. The window is a sibling so that it
// stays steady and is never scaled or clipped by the cockpit transform.
export function CockpitInstruments({state,yoke,rig,children,touch,interactive,onAction,inputReset}){
 const [activePanel,setPanel]=useState(null);
 const [radioTest,setRadioTest]=useState(false);
 const names=panelNames(yoke);
 const panel=touch&&interactive&&activePanel;
 const jumbo=yoke==='747';
 return <>
  <div className="cockpit-rig" ref={rig}>
   {children}
   <div className="cockpit-faces" inert={touch}>
    <Instruments state={state} radioTest={radioTest} onAction={!touch&&interactive?onAction:null}/>
    <FCU state={state} onAction={onAction} physical/>
   </div>
   {/* Activate on the completed click only. A down/up pair must belong to
       the same button, as checked by the flight-controls fieldset. */}
   {touch&&interactive&&<>
    <button className="panel-hit fcu-hit" style={cockpitLayoutFor(state).styles.panel}
     aria-label={names.fcu} data-open-panel="fcu" onClick={()=>setPanel('fcu')}/>
    <button className={'panel-hit instrument pfd'+(jumbo?' b744-pfd':'')}
     aria-label={names.pfd} data-open-panel="pfd" onClick={()=>setPanel('pfd')}/>
    <button className={'panel-hit instrument heading-display'+(jumbo?' b744-nd':'')}
     aria-label={names.nd} data-open-panel="nd" onClick={()=>setPanel('nd')}/>
    <button className={'panel-hit instrument engine-display'+(jumbo?' b744-eicas':'')}
     aria-label={names.engine} data-open-panel="engine" onClick={()=>setPanel('engine')}/>
   </>}
  </div>
  {panel&&<section className="instrument-zoom" data-panel={panel} aria-label={names[panel]}>
   <header>
    {Object.entries(names).map(([id,name])=><button key={id} data-select-panel={id}
     aria-pressed={panel===id} onClick={()=>setPanel(id)}>{name}</button>)}
    <button className="zoom-close" aria-label="关闭放大仪表" onClick={()=>setPanel(null)}>×</button>
   </header>
   {panel==='fcu'?<div className="touch-autopilot"><FCU touch state={state} onAction={onAction}/></div>:
    <Instruments key={panel+inputReset} only={panel} state={state} onAction={onAction} onRadioTest={setRadioTest}/>}
  </section>}
 </>;
}
