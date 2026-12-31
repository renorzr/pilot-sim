import {ThrustLever} from '../ThrustLever.jsx';
import {FCU,FlapControl} from '../CockpitPanels.jsx';
import {Canvas,heading,pfd} from '../Instruments.jsx';
import {cycleAutoBrake,KT,setDetent,setEngineLever,toggleGear,toggleReverse} from '../flight.js';
import {groundActive,groundFrozen} from '../missions/ground.js';
import {holdConfiguration} from '../missions/runtime.js';
import {aircraftDefinition} from './registry.js';
import {autoBrakeIndication,leverPosition,linkLevers} from './b747-controls.js';
import {flapIndication} from './flaps.js';
import './b747.css';

function MCP(props){
 return <FCU {...props} jumbo readout={(id,value)=>String(value).padStart(id==='alt'?5:3,'0')}/>;
}

const white='#f5f7ff',green='#66f490',amber='#ffb44a',cyan='#74dbff';
function engineMode(e){
 if(e.status!=='running')return e.status==='failed'?'FAIL':'OFF';
 if(e.reversePosition>0)return e.reversePosition===1&&e.thrustN<0?'REV':'TRANS';
 return 'RUN';
}
function eicas(c,s,w,h){
 const {engineGaugeCenters,engineGaugeRows,engineGaugeRadius:r,engineGaugeNumberSize}=aircraftDefinition(s).cockpit;
 const text=(value,x,y,size=15,color=white,align='center')=>{
  c.fillStyle=color;c.font='bold '+size+'px monospace';c.textBaseline='middle';c.textAlign=align;c.fillText(value,x,y);
 };
 const rule=y=>{c.fillStyle='#344952';c.fillRect(12,y,w-24,1);};
 c.fillStyle='#080e13';c.fillRect(0,0,w,h);
 text('N1 %',12,15,15,cyan,'left');
 text(s.autoThrustActive?'A/T SPD':s.autoThrust?'A/T ARM':'MANUAL',w/2,15,15,green);
 text('PW4056',w-12,15,13,cyan,'right');
 for(const e of s.engines){
  const x=engineGaugeCenters[e.id],y=engineGaugeRows[e.id],mode=engineMode(e);
  const color=mode==='RUN'?white:mode==='REV'?green:amber;
  const angle=Math.PI*(1+Math.min(1.1,e.n1/100));
  c.beginPath();c.moveTo(x,y);c.arc(x,y,r,Math.PI,angle);c.fillStyle='#455261';c.fill();
  c.beginPath();c.arc(x,y,r,Math.PI,2*Math.PI);c.lineWidth=2;c.strokeStyle=white;c.stroke();
  c.fillStyle='#ff6854';c.fillRect(x+r-5,y-2,10,4);
  c.beginPath();c.moveTo(x,y);c.lineTo(x+r*Math.cos(angle),y+r*Math.sin(angle));c.strokeStyle=color;c.lineWidth=3;c.stroke();
  text(e.id+1,x,37,17,cyan);
  text(e.n1.toFixed(1),x,100,engineGaugeNumberSize,color);
  text(mode,x,125,16,color);
  text(Math.round(e.thrustN/1000)+' kN',x,147,14,white);
 }
 rule(164);
 const flap=flapIndication(s),moving=Math.abs(s.gearPosition-Number(s.gear))>.02;
 const row=(label,value,y,color=green)=>{
  text(label,14,y,15,white,'left');text(value,w-14,y,16,color,'right');
 };
 row('GEAR',moving?'TRANS '+Math.round(s.gearPosition*100)+'%':s.gear?'DOWN':'UP',183,moving?amber:green);
 row('FLAPS  '+flap.selected,flap.actual+' '+flap.status,209,flap.status?amber:green);
 row('SPEEDBRAKE',s.spoilersDeployed?'UP':s.spoilersArmed?'ARM':'DOWN',235);
 const brake=autoBrakeIndication(s);
 row('AUTOBRAKE',(s.autoBrake==='OFF'?'':s.autoBrake+' ')+brake,261,['INOP','DISARM'].includes(brake)?amber:green);
 rule(278);
 row('GS  '+Math.round(s.airData.groundSpeed*KT)+' KT',(s.brake?'PEDAL':'BRAKE')+'  '+Math.round((s.wheelBrakeN??0)/1000)+' kN',297,cyan);
}
const primary=(c,s,w,h)=>pfd(c,s,w,h,true);
function Instruments({state:s,only}){
 const engines=s.engines.map(e=>[e.id+1,e.n1.toFixed(1),engineMode(e)].join(' '));
 return <>
  {!only&&<div className="b744-touch-thrust" aria-hidden="true">
   {s.engines.map(e=><span key={e.id}>{e.id+1}<i style={{bottom:leverPosition(s,e)*80+'%'}}/></span>)}
  </div>}
  {(!only||only==='pfd')&&<Canvas className="instrument pfd b744-pfd" label="747 PFD" width={410} height={316} zoom={!!only} state={s} draw={primary}/>}
  {(!only||only==='nd')&&<Canvas className="instrument heading-display b744-nd" label="747 ND" width={256} height={316} zoom={!!only} state={s} draw={heading}/>}
  {(!only||only==='engine')&&<Canvas className="instrument engine-display b744-eicas" label={'EICAS N1 % · '+engines.join(' · ')+' · AUTOBRAKE '+autoBrakeIndication(s)} width={360} height={316} zoom={!!only} state={s} draw={eicas}/>}
 </>;
}

function Quadrant({state:s,onAction,touch}){
 const max=groundActive(s)?aircraftDefinition(s).thrust.taxiLeverMax*100:100;
 const disabled=!!s.result||groundFrozen(s);
 return <div className="b744-quadrant">
  <button disabled={disabled} aria-label="LINK / SPLIT" aria-pressed={!!s.splitThrust}
   onClick={()=>onAction(f=>{if(f.splitThrust)linkLevers(f);else f.splitThrust=true;})}>
   {s.splitThrust?'SPLIT':'LINK'} ⇄
  </button>
  <div className="b744-levers">
   {s.engines.map(e=>{
    const percent=Math.round(leverPosition(s,e)*100);
    return <label key={e.id} data-override={e.lever!=null&&!(e.id===0&&s.ci605?.roll?.fromLink)}>
     {e.id+1}
     <ThrustLever touch={touch} min="0" max={max} value={percent} disabled={disabled}
      aria-label={'THR '+(e.id+1)} aria-valuetext={percent+'%'}
      onSet={v=>onAction(f=>setEngineLever(f,e.id,v))}/>
     <output>{percent}</output>
    </label>;
   })}
  </div>
  <div className="b744-detents">
   {['CL','IDLE'].map(id=><button key={id} disabled={disabled||id==='CL'&&groundActive(s)} onClick={()=>onAction(f=>setDetent(f,id))}>{id}</button>)}
  </div>
 </div>;
}

function Controls({state:s,onAction,brakePointer,touch}){
 const d=aircraftDefinition(s),moving=Math.abs(s.gearPosition-Number(s.gear))>.02;
 const brake=autoBrakeIndication(s),reversing=s.engines.filter(e=>engineMode(e)==='REV').length;
 const reverse=s.engines.some(e=>e.reversePosition>0)?(reversing?'REV '+reversing:'TRANS'):s.reverse?'SEL':'OFF';
 return <section className={'controls '+d.cockpit.controlsClass} aria-label="飞机构型与推力">
  <Quadrant touch={touch} state={s} onAction={onAction}/>
  <div className="switches">
   <button className="cockpit-switch" aria-label="起落架 G" aria-pressed={s.gear} disabled={groundActive(s)||holdConfiguration(s)} onClick={()=>onAction(toggleGear)}>
    <span>GEAR <kbd>G</kbd> {s.gear?'DN':'UP'}</span>
    <span className="gear-lights">{Array.from({length:d.gear.lights},(_,i)=><i key={i} className={moving?'transit':s.gear?'on':''}/>)}</span>
   </button>
   <FlapControl state={s} onAction={onAction}/>
   <div className="systems-pair">
    <button className="cockpit-switch" aria-label="扰流板预位 B" aria-pressed={s.spoilersArmed} onClick={()=>onAction(f=>{f.spoilersArmed=!f.spoilersArmed;})}>
     <span>SPLR</span><small>{s.spoilersDeployed?'UP':s.spoilersArmed?'ARM':'OFF'}</small>
    </button>
    <button className="cockpit-switch" aria-label="自动刹车 M" data-brake={brake} onClick={()=>onAction(cycleAutoBrake)}>
     <span>A/B {s.autoBrake}</span><small>{brake}</small>
    </button>
   </div>
   <div className="systems-pair">
    <button className="cockpit-switch" aria-label="反推 V" aria-pressed={s.reverse} onClick={()=>onAction(toggleReverse)}>
     <span>REV</span><small>{reverse}</small>
    </button>
    {brakePointer&&<button {...brakePointer} className="cockpit-switch brake-switch" aria-label="按住刹车" aria-pressed={s.brake}>
     <span>刹车</span><small>{s.brake?'ON':'空格'}</small>
    </button>}
   </div>
  </div>
 </section>;
}

export const b747Panel={FCU:MCP,Controls,Instruments};
