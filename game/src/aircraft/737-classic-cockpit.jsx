import {FCU,AircraftControls} from '../CockpitPanels.jsx';
import {Canvas,heading} from '../Instruments.jsx';
import {startApu,startEngine} from '../sim/restart.js';
import {setEngineStatus,KT} from '../flight.js';
import {primary,engines} from './classic-instruments.js';
import {hasMainPower,mcpDigits,segments} from './classic-scales.js';
import './classic.css';

const bars={
 a:'M2 1L3 0H11L12 1L10.5 2.5H3.5Z',
 b:'M12.6 1.5L14 3V10L12.6 11.5L11.4 10V3Z',
 c:'M12.6 12.5L14 14V21L12.6 22.5L11.4 21V14Z',
 d:'M2 23L3.5 21.5H10.5L12 23L11 24H3Z',
 e:'M1.4 12.5L2.6 14V21L1.4 22.5L0 21V14Z',
 f:'M1.4 1.5L2.6 3V10L1.4 11.5L0 10V3Z',
 g:'M1.9 12L3.4 10.75H10.6L12.1 12L10.6 13.25H3.4Z'
};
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
function Instruments({state}){
 return <>
  <Canvas className="instrument pfd classic-face" minDpr={2} label="737 ADI / IAS / ALT / V/S" width={514} height={316} state={state} draw={primary}/>
  <Canvas className="instrument heading-display" label="HSI" width={256} height={316} state={state} draw={state.taca110?leveeHeading:heading}/>
  <Canvas className="instrument engine-display classic-face" minDpr={2} label="CFM56 N1 / kN / APU" width={259} height={316} state={state} draw={engines}/>
 </>;
}
export const classicPanel={FCU:MCP,Controls:AircraftControls,Instruments};
