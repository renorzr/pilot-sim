import {flapIndication} from './aircraft/flaps.js';
import {highLiftStatus} from './sim/configuration.js';
import {aircraftDefinition} from './aircraft/registry.js';
import {indicatedAirspeed,indicatedSpeedValid} from './sim/air-data-sensors.js';
import {altitudeMSLFt} from './sim/altitude.js';
import {FCU,AircraftControls,Instruments}from './aircraft/cockpits.jsx';
import {apInhibit,KT,FT}from './flight.js';
import {runwayHeading}from './airports/registry.js';
import {terrainRadioAltitude}from './terrain/heightfield.js';
export function ViewSelector({mode,onSelect,expanded,onToggle,exteriorLocked=false}){
 return <nav className="view-selector" aria-label="观察视角">{[['cockpit','1','驾驶舱'],['exterior','2','机外']].map(([id,key,label])=><button key={id} data-view-mode={id} disabled={id==='exterior'&&exteriorLocked} aria-pressed={mode===id} onClick={()=>onSelect(id)}><kbd>{key}</kbd>{label}</button>)}{mode!=='cockpit'&&<button className="external-instruments-toggle" aria-pressed={expanded} onClick={onToggle}>仪表</button>}</nav>;
}
export function AutopilotStatus({state:s,open,onToggle}){
 const unavailable=apInhibit(s);
 const boeing=s.aircraft.model==='b747-400'||!!s.systems.power;
 const mode=s.autoPilot?'ON':unavailable?'INOP':'OFF';
 const thrust=!s.systems.autoThrustAvailable||s.systems.power&&s.systems.power.source!=='GEN'?'INOP':
  s.autoThrustActive?'ON':s.autoThrust?'ARM':'OFF';
 const Tag=onToggle?'button':'div';
 return <Tag className={onToggle?'autopilot-status autopilot-toggle':'autopilot-status'}
  aria-expanded={onToggle?open:undefined} onClick={onToggle}
  title={unavailable?.message} aria-label={onToggle?'自动驾驶面板':'自动驾驶状态'}>
  <b data-mode={mode}>{boeing?'CMD':'AP1'} {mode}</b>
  <small data-mode={thrust}>{boeing?'A/T':'A/THR'} {thrust}</small>
 </Tag>;
}

export function ExternalView({touch,inputReset,state:s,onAction,brakePointer,stick,expanded,instrumentActive}){
 const lift=aircraftDefinition(s).flaps.confOne?highLiftStatus(s):null;
 const flap=lift?null:flapIndication(s);
 const configuration=lift
  ?`FLAPS ${lift.lever} · CONF ${lift.conf}${lift.jam?' JAM':lift.relief?' RELIEF':lift.moving?' …':lift.limited?' LIM':''}`
  :`CONF ${flap.actual} ${flap.status}`;
 const heading=(runwayHeading(s)+s.yaw*180/Math.PI+360)%360,vs=Math.round(s.verticalSpeed*196.85),metrics=[['IAS',indicatedSpeedValid(s)?Math.round(indicatedAirspeed(s)*KT):'SPD INVALID','kt'],['ALT',Math.round(altitudeMSLFt(s)),'ft MSL'],['RA',Math.round(terrainRadioAltitude(s)*FT),'ft'],['V/S',(vs>0?'+':'')+vs,'ft/min'],['HDG',String(Math.round(heading)%360).padStart(3,'0'),'°'],['GS',Math.round(s.airData.groundSpeed*KT),'kt'],['俯仰',(s.pitch*180/Math.PI).toFixed(1),'°'],['坡度',(s.roll*180/Math.PI).toFixed(1),'°']];
 return <>
  {(touch||!expanded)&&<section className="external-flight-data" aria-label={touch?"飞行数据":"机外飞行数据"}><div className="external-metrics">{(touch?metrics.slice(0,4):metrics).map(([label,value,unit])=><div key={label}><small>{label}</small><output data-external-metric={label}>{value}</output><span>{unit}</span></div>)}</div>{!touch&&<><div className="external-status"><span>{s.autoPilot?'AP1':'手动'} · {s.thrustMode}</span>{s.engines.map((e,i)=><span key={i} className={e.status==='running'?'':'fault'}>ENG {i+1} {e.status==='failed'?'FAIL':e.status==='off'?'OFF':e.n1.toFixed(0)+'%'}</span>)}<span>{configuration}</span></div><p className="external-camera-hint">拖动环绕 · 滚轮 / 双指缩放 · 双击回到机尾 · 松键回杆</p></>}</section>}
  {stick&&<section className="external-control-deck" aria-label="机外操纵面板">{stick}<AircraftControls key={inputReset} state={s} onAction={onAction} brakePointer={brakePointer}/></section>}
  {expanded&&<section className="external-instruments" aria-label="机外展开仪表">{!touch&&<FCU state={s} onAction={onAction}/>}<div className="external-canvases"><Instruments state={s} onAction={instrumentActive?onAction:null}/></div></section>}
 </>;
}
