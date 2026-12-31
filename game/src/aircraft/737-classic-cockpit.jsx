import {useLayoutEffect,useState} from 'react';
import {useLanguage} from '../i18n/hooks.js';
import {stepDecisionHeight,decisionHeight} from './classic-radio-altimeter.js';
import {FCU,AircraftControls} from '../CockpitPanels.jsx';
import {Canvas,heading} from '../Instruments.jsx';
import {startApu,startEngine} from '../sim/restart.js';
import {setEngineStatus,KT} from '../flight.js';
import {primary,engines} from './classic-instruments.js';
import {hasMainPower,mcpDigits,segments} from './classic-scales.js';
import {bars} from './seven-segment.js';
import './classic.css';

function Digits({digits}){
 return <svg className="classic-digits" role="img" aria-label={digits.trim()||'OFF'} viewBox={`0 0 ${digits.length*18} 28`}>
  {[...digits].map((digit,i)=><g key={i} transform={`translate(${2+18*i} 2)`}>
   {Object.entries(bars).map(([id,d])=><path key={id} d={d} fill={segments[digit]?.includes(id)?'currentColor':'#2b2520'}/>)}
  </g>)}
 </svg>;
}

function MCP(props){
 const {state:s,onAction}=props,p=s.systems.power;
 const powered=hasMainPower(p.source);
 return <FCU {...props} classic readout={(id,value)=><Digits digits={mcpDigits(id,value,powered)}/>}>
  <div className="classic-power">
   <button disabled={!!s.taca110||p.apu!=='off'} onClick={()=>onAction(startApu)}>APU {p.apu==='starting'?Math.floor(p.progress*100)+'%':p.apu==='ready'?'ON':'START'}</button>
   {s.engines.map((e,i)=><button key={i} disabled={!!s.taca110||!s.airborne||s.landed||e.start==='cranking'||e.status==='failed'}
    onClick={()=>onAction(f=>e.status==='running'?setEngineStatus(f,i,'off'):startEngine(f,i))}>
    ENG {i+1} {e.status==='running'?'CUT':e.status==='failed'?'FAIL':s.taca110&&e.start!=='cranking'?e.start.toUpperCase():e.start==='cranking'?Math.floor(e.startProgress*100)+'%':'START'}
   </button>)}
  </div>
 </FCU>;
}

function label(c,x,y,text,size=17,color='#f7f2df'){
 c.fillStyle=color;c.font='bold '+size+'px monospace';c.textAlign='center';c.fillText(text,x,y);
}
function leveeHeading(c,s,w,h){
 c.fillStyle='#0b161d';c.fillRect(0,0,w,h);
 label(c,128,26,'HDG '+Math.round((360+(s.taca110.heading??270)+s.yaw*180/Math.PI)%360)+'°',19);
 c.save();c.translate(128,152);c.rotate(-s.yaw+(270-(s.taca110.heading??270))*Math.PI/180);
 for(let i=0;i<36;i++){
  c.fillStyle='#d5d7cc';c.fillRect(-1,-100,2,i%3?5:10);
  if(i%3===0)label(c,0,-73,String((27+i)%36),13);
  c.rotate(Math.PI/18);
 }
 c.restore();
 c.fillStyle='#eeb852';c.fillRect(126,122,4,60);c.fillRect(98,149,60,4);c.fillRect(115,170,26,3);
 label(c,128,274,s.taca110.hail?'WX · HAIL':s.taca110.stage.toUpperCase(),16,'#ffc374');
 label(c,128,300,'GS '+Math.round(s.airData.groundSpeed*KT)+' KT',15);
}
function ClassicPrimary({state,onAction,zoom,radioTest,onRadioTest}){
 const zh=useLanguage()==='zh';
 const {systems}=state,powered=hasMainPower(systems.power.source);
 // A hold belongs to this mounted view and this flight only. A checkpoint
 // restores a new systems object, including the selected DH but no held input.
 const [hold,setHold]=useState(null);
 const active=onAction&&hold?.systems===systems?hold:null;
 const testing=powered&&(radioTest||active?.control==='test');
 // The test signal is local to this cockpit. Mirror it to the inert gauge
 // without registering a second keyboard listener or modifying flight data.
 useLayoutEffect(()=>{
  if(!onRadioTest||!testing)return;
  onRadioTest(true);
  return ()=>onRadioTest(false);
 },[onRadioTest,testing]);
 useLayoutEffect(()=>{
  setHold(null);
  if(!onAction)return;
  const heldKeys=new Set();
  function down(e){
   if(e.altKey||e.metaKey||e.ctrlKey||e.defaultPrevented)return;
   if(e.code==='BracketLeft'||e.code==='BracketRight'){
    if(e.repeat&&!heldKeys.has(e.code))return;
    heldKeys.add(e.code);
    onAction(s=>stepDecisionHeight(s,e.code==='BracketLeft'?-1:1));
   }
   else if(e.code==='KeyT'&&powered&&!e.repeat)setHold({systems,control:'test',id:'T'});
  }
  function up(e){
   heldKeys.delete(e.code);
   if(e.code==='KeyT')setHold(h=>h?.id==='T'?null:h);
  }
  const cancel=()=>{heldKeys.clear();setHold(null);};
  window.addEventListener('keydown',down);
  window.addEventListener('keyup',up);
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',cancel);
  return ()=>{
   window.removeEventListener('keydown',down);
   window.removeEventListener('keyup',up);
   window.removeEventListener('blur',cancel);
   document.removeEventListener('visibilitychange',cancel);
  };
 },[onAction,systems,powered]);
 useLayoutEffect(()=>{
  if(!active||active.control==='test')return;
  let timer;
  const repeat=()=>{
   onAction(s=>stepDecisionHeight(s,active.control));
   timer=setTimeout(repeat,85);
  };
  timer=setTimeout(repeat,400);
  return ()=>clearTimeout(timer);
 },[active,onAction]);
 function button(control,caption,title){
  const end=e=>{
   const id=e.pointerId;
   setHold(h=>h?.id===id?null:h);
  };
  return <button title={title} aria-label={title} disabled={!onAction||control==='test'&&!powered}
   aria-pressed={control==='test'?testing:undefined}
   onPointerDown={e=>{
    if(e.button!==0)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setHold({systems,control,id:e.pointerId});
    if(control!=='test')onAction(s=>stepDecisionHeight(s,control));
   }} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
   <span>{caption}</span>
  </button>;
 }
 const dh='DH '+decisionHeight(state)+' ft';
 return <div className="instrument pfd classic-primary">
  <Canvas zoom={zoom} className="classic-face" minDpr={2} label="737 ADI / IAS / ALT / RA / V/S" width={514} height={316} state={state} draw={(c,s)=>primary(c,s,testing)}/>
  <div className="classic-ra-controls" role="group" aria-label={dh}>
   {button(-1,'−',(zh?'降低决断高':'Decrease DH')+' [ · '+dh)}
   {button('test','TEST',zh?'按住自检 (T)':'Hold to test (T)')}
   {button(1,'+',(zh?'提高决断高':'Increase DH')+' ] · '+dh)}
  </div>
 </div>;
}
function Instruments({state,onAction,only,radioTest,onRadioTest}){
 return <>
  {(!only||only==='pfd')&&<ClassicPrimary radioTest={radioTest} onRadioTest={onRadioTest} zoom={!!only} state={state} onAction={onAction}/>}
  {(!only||only==='nd')&&<Canvas className="instrument heading-display" label="HSI" width={256} height={316} zoom={!!only} state={state} draw={state.taca110?leveeHeading:heading}/>}
  {(!only||only==='engine')&&<Canvas className="instrument engine-display classic-face" minDpr={2} label="CFM56 N1 / kN / APU" width={259} height={316} zoom={!!only} state={state} draw={engines}/>}
 </>;
}
export const classicPanel={FCU:MCP,Controls:AircraftControls,Instruments};
