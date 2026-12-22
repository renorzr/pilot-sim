import {FCU,AircraftControls} from '../CockpitPanels.jsx';
import {Canvas,heading} from '../Instruments.jsx';
import {startApu,startEngine} from '../sim/restart.js';
import {setEngineStatus,KT,radioAltitude} from '../flight.js';
import {altitudeMSLFt} from '../sim/altitude.js';
import {indicatedAirspeed} from '../sim/air-data-sensors.js';
import './classic.css';

function MCP(props){
 const {state:s,onAction}=props,p=s.systems.power;
 return <FCU {...props} classic>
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
function dial(c,x,y,r,name,value,range){
 c.save();c.translate(x,y);
 c.fillStyle='#10151a';c.strokeStyle='#687682';c.lineWidth=4;
 c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();c.stroke();
 c.strokeStyle='#f9f5e4';c.lineWidth=2;
 for(let i=0;i<=30;i++){
  c.save();c.rotate((i-15)*.15);c.beginPath();c.moveTo(0,-r+5);c.lineTo(0,-r+(i%5?9:15));c.stroke();c.restore();
 }
 c.save();c.rotate(Math.min(1,Math.max(0,value/range))*4.5-2.25);
 c.fillStyle='#f4c47e';c.fillRect(-2,-r+9,4,r-6);c.restore();
 label(c,0,14,Math.round(value),r*.36);
 label(c,0,r*.69,name,r*.24,'#b5d1df');c.restore();
}
function primary(c,s){
 c.fillStyle='#384754';c.fillRect(0,0,514,316);
 dial(c,83,87,76,'IAS KT',indicatedAirspeed(s)*KT,400);
 dial(c,432,87,76,'ALT FT',altitudeMSLFt(s),10000);
 dial(c,83,238,68,'RA FT',radioAltitude(s),2500);
 dial(c,432,238,68,'V/S',s.verticalSpeed*196.85,3000);
 c.save();c.translate(257,124);c.beginPath();c.arc(0,0,93,0,Math.PI*2);c.clip();
 c.save();c.rotate(-s.roll);c.translate(0,s.pitch*220);
 c.fillStyle='#3177ae';c.fillRect(-200,-300,400,300);c.fillStyle='#986448';c.fillRect(-200,0,400,300);
 for(let j=-4;j<=4;j++){const w=j===0?100:j%2?16:32;c.fillStyle='white';c.fillRect(-w,j*19,w*2,2);}
 c.restore();
 if(s.flightDirector&&s.guidance){
  c.fillStyle='#ff8cf3';c.fillRect(-52,(s.pitch-s.guidance.pitch)*220,104,4);c.fillRect((s.guidance.roll-s.roll)*140,-50,4,100);
 }
 c.fillStyle='#ffd064';for(const x of [-54,-4,21])c.fillRect(x,-2,x===-4?8:33,5);
 c.restore();
 label(c,257,246,s.autoPilot?'CMD A':'MANUAL',19,'#aaf8ad');
 label(c,257,270,[s.locCaptured?'LOC':'',s.gsCaptured?'G/S':s.apprArmed?'APP':'',s.flightDirector?'FD':''].join(' '));
 label(c,257,298,s.autoThrustActive?'A/T SPD':s.autoThrust?'A/T ARM':'A/T OFF',16);
}
function engines(c,s){
 c.fillStyle='#384754';c.fillRect(0,0,259,316);
 s.engines.forEach((e,i)=>{
  const x=66+i*127;
  dial(c,x,63,57,'N1 %',e.n1,105);
  dial(c,x,185,57,'kN',e.thrustN/1000,95);
  label(c,x,264,e.start.toUpperCase(),17,e.status==='running'?'#aaf8ad':'#ffc374');
 });
 label(c,129,298,'BUS '+s.systems.power.source+' · '+s.systems.power.apu.toUpperCase());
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
  <Canvas className="instrument pfd" label="737 ADI / IAS / ALT / V/S" width={514} height={316} state={state} draw={primary}/>
  <Canvas className="instrument heading-display" label="HSI" width={256} height={316} state={state} draw={state.taca110?leveeHeading:heading}/>
  <Canvas className="instrument engine-display" label="CFM56 N1 / kN / APU" width={259} height={316} state={state} draw={engines}/>
 </>;
}
export const classicPanel={FCU:MCP,Controls:AircraftControls,Instruments};
