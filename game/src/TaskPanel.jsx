import {clearanceFor} from './comms/atc.js';
import {airlineTarget} from './missions/airline-navigation.js';
import {airportOf,runwayOf} from './airports/registry.js';

function Crossing({leg}){
 const {minMSL:min,maxMSL:max}=leg;
 if(leg.kind==='altitude')return <span>转段高度 {Math.round(leg.altitudeMSL)} ft MSL</span>;
 if(min==null&&max==null)return null;
 const range=min==null?'≤ '+Math.round(max):max==null?'≥ '+Math.round(min):
  min===max?Math.round(min):Math.round(min)+'–'+Math.round(max);
 return <span>过点高度 {range} ft MSL</span>;
}

export function Clearance({state:s,standalone=false,target=airlineTarget(s)}){
 // The arrival preview can hand control back one tick before ATC updates.
 const issued=s.atc?.clearance;
 const c=target&&issued?.kind!=='airline-route'?clearanceFor(s):issued;
 if(!c)return null;
 const n=s.airline?.navigation;
 const leg=target&&n.points[n.index],enroute=n?.kind==='enroute';
 const showLabel=standalone||c.kind!=='approach';
 const magnetic=target?.headingMode&&leg.headingMag!=null;
 const speed=c.speedLimit??target?.speedLimit;
 const crossingSpeed=!n?.endPassed&&leg?.speedLimit;
 const course=target&&!target.headingMode?Math.round(runwayOf(s).heading+target.tangent*180/Math.PI+360)%360:null;
 // A turn or intercept can end before the mandatory fix. Its guidance
 // distance is not the distance to that fix. Altitude legs have no fix.
 const distance=leg&&(enroute||target.headingMode?target.distance:Math.hypot(s.x-leg.x,s.z-leg.z));
 return <div className={`atc-clearance ${standalone?'':'inline-clearance'} ${s.atc.terrainPriority?'danger':''}`} role="group" aria-label={showLabel?'空管当前许可':c.label}>
  <div className="clearance-row clearance-values">
   <b>ATC</b>
   {showLabel&&(target?<strong>{target.mode}{n.transition?' · 转弯过渡':''}</strong>:<strong>{c.label}</strong>)}
   {c.altitude!=null?<span>许可高度 {Math.round(c.altitude+(c.elevationFt??0))} ft MSL</span>:c.verticalMode==='visual'?<span>目视进近 · 按下滑路径飞行</span>:<span>按进近 / 滑翔路径飞行</span>}
   {speed!=null&&speed!==crossingSpeed&&<span>许可限速 {speed} kt</span>}
   {c.heading!=null&&<span>管制航向 {Math.round(magnetic?leg.headingMag:c.heading)}{magnetic?'°M':'°T'}</span>}
  </div>
  {leg&&<div className="clearance-row next-fix">
   {!n.endPassed&&<span className="fix-name">{enroute?<>{airportOf(s.airline.destination).iata} 到港入口</>:leg.name}{leg.kind!=='altitude'&&<> · {(distance/1000).toFixed(1)} km</>}</span>}
   {course!=null&&<span>计划航迹 {course}°T</span>}
   {!n.endPassed&&<Crossing leg={leg}/>}
   {!!crossingSpeed&&<span>过点限速 {crossingSpeed} kt</span>}
  </div>}
 </div>;
}

export function TaskGoals({items,children}){
 const pending=items.filter(c=>!c.ok),done=items.filter(c=>c.ok);
 const list=rows=>rows.length>0&&<ul>{rows.map(c=><li key={c.key??c.label} className={c.ok?'checked':''}><span>{c.ok?'✓':'○'}</span><span>{c.label}</span></li>)}</ul>;
 return <>
  {list(pending.slice(0,1))}
  {(items.length>1||done.length>0||!!children)&&<details className="task-details">
   <summary>任务详情{items.length>0&&<> · 已完成 {done.length}/{items.length}</>}</summary>
   {list([...pending.slice(1),...done])}
   {children}
  </details>}
 </>;
}
