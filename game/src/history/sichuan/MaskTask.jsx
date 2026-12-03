import{useEffect,useLayoutEffect,useRef,useState}from'react';
import{maskHold,maskMove,maskLayout,maskPath,maskHandle,releaseMask,pauseMask,stabilizeHold}from'./oxygen.js';
const MaskIcon=()=> <svg viewBox="0 0 100 100" aria-hidden="true"><path d="M30 22 Q50 10 70 22 L83 59 Q76 82 50 87 Q24 82 17 59Z" fill="#495553" stroke="#c2cfbe" strokeWidth="3"/><path d="M34 28 L66 28 L73 52 Q50 67 27 52Z" fill="#263b38"/><circle cx="50" cy="64" r="12" fill="#101b19" stroke="#8ca798" strokeWidth="3"/><path d="M50 76 L50 98" stroke="#708575" strokeWidth="8"/></svg>;
function MaskGestureHint({point,path}){
 const[elapsed,setElapsed]=useState(0),moving=!!path;
 useEffect(()=>{
  if(!moving)return;
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');let frame,last=0,start=performance.now();
  const tick=now=>{if(now-last>=40){setElapsed(now-start);last=now;}frame=requestAnimationFrame(tick);};
  const change=()=>{cancelAnimationFrame(frame);setElapsed(0);start=performance.now();if(!media.matches)frame=requestAnimationFrame(tick);};
  change();media.addEventListener('change',change);return()=>{cancelAnimationFrame(frame);media.removeEventListener('change',change);};
 },[moving]);
 const cycle=elapsed%2800,raw=Math.max(0,Math.min(1,(cycle-300)/1200)),u=raw*raw*(3-2*raw);let target=point;
 if(path){const along=u*(path.length-1),i=Math.min(path.length-2,Math.floor(along)),f=along-i;target={x:path[i].x+(path[i+1].x-path[i].x)*f,y:path[i].y+(path[i+1].y-path[i].y)*f};}
 return <div className={`mask-gesture-hint ${moving?'drag':'hold'}`} data-mask-gesture={moving?'drag':'hold'} style={{left:`${target.x}%`,top:`${target.y}%`,opacity:cycle<2200?1:Math.max(0,1-(cycle-2200)/400)}} aria-hidden="true">
  <i/><svg viewBox="0 0 40 48"><path d="M12 2C10 2 9 4 9 6V23L7 20C4 16 0 19 2 23L8 36Q10 42 17 42H26Q32 42 33 35L35 24C36 19 31 17 28 21C29 16 23 14 21 19C22 14 16 13 15 18V6C15 3 14 2 12 2Z" fill="#f4efd9" stroke="#173035" strokeWidth="1.8" strokeLinejoin="round"/></svg><small>{moving?'拖动':'按住'}</small>
 </div>;
}
const labels={release:['1 · 释放面罩','按住释放扣，完整压下后松手'],draw:['2 · 拉到面前','沿窄虚线绕过障碍，缓慢拖至圆环后松手'],seal:['3 · 贴合并固定','按住贴合口鼻，束带自动固定'],oxygen:['4 · 供氧并检查','按住打开供氧，自动完成密合检查']};
export function SichuanMaskTask({state:s,onAction,active}){const q=s.sichuan,t=q?.maskTask,root=useRef(null),owner=useRef(null),grip=useRef(null),gesture=useRef(null);
 useEffect(()=>{if(!active){owner.current=grip.current=null;pauseMask(s);}return()=>{owner.current=grip.current=null;pauseMask(s);};},[active]);
 useLayoutEffect(()=>{owner.current=grip.current=gesture.current=null;},[t?.step,t?.attempt]);
 if(!active||!t||q.maskFitted||q.incapacitation||t.step==='fitting')return null;
 const layout=maskLayout(s),step=t.step,path=maskPath(s),point=maskHandle(s),copy=labels[step],position=e=>{const r=root.current.getBoundingClientRect();return{x:(e.clientX-r.x)/r.width*100,y:(e.clientY-r.y)/r.height*100};};
 const release=(e,cancel=false)=>{if(owner.current!==e.pointerId)return;const token=gesture.current;owner.current=gesture.current=null;onAction(f=>{const current=f.sichuan.maskTask;if(token===current?.step+'-'+current?.attempt)releaseMask(f,{cancel});});};
 return <div className="sichuan-mask-task mask-task-complex" ref={root} aria-label="氧气面罩分步操作" data-mask-step={step}>
 <div className="mask-task-copy"><strong>{copy[0]}</strong><span>{copy[1]}</span><small>松开操纵区后飞机会逐渐偏离；可返回稳住飞机。失误需重新取面罩。</small>{t.failedAt!=null&&s.time-t.failedAt<2&&<em role="status">面罩脱手，重新开始</em>}</div>
 <button className={`mask-control-grip ${q.stabilizing?'held':''}`} data-mask-grip aria-label="按住保持飞机" onPointerDown={e=>{e.preventDefault();e.stopPropagation();if(owner.current!=null)return;grip.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);onAction(f=>stabilizeHold(f,true,e.pointerId));}} onPointerUp={e=>{if(grip.current===e.pointerId){grip.current=null;onAction(f=>stabilizeHold(f,false,e.pointerId));}}} onPointerCancel={e=>{grip.current=null;onAction(f=>stabilizeHold(f,false,e.pointerId));}} onLostPointerCapture={e=>{grip.current=null;onAction(f=>stabilizeHold(f,false,e.pointerId));}}>按住操纵<br/><small>稳住后再伸手</small></button>
 <button className="mask-put-away" onClick={()=>onAction(f=>{pauseMask(f);f.sichuan.maskTask=null;})}>放下面罩，专心操纵 · O</button>
 {path&&<><svg className="mask-drag-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={path.map(p=>`${p.x},${p.y}`).join(' ')} fill="none" stroke="#d6eac0aa" strokeWidth=".3" strokeDasharray=".7 .7"/></svg><div className="mask-face-target" data-mask-face style={{left:`${path.at(-1).x}%`,top:`${path.at(-1).y}%`}}>◎</div></>}

 <button key={step+'-'+t.attempt} className="mask-task-target mask-work-target" data-mask-target={step} style={{left:`${point.x}%`,top:`${point.y}%`,'--mask-progress':`${t.progress*360}deg`}} aria-label={copy[0]} onPointerDown={e=>{e.preventDefault();e.stopPropagation();if(grip.current!=null||owner.current!=null)return;owner.current=e.pointerId;gesture.current=step+'-'+t.attempt;e.currentTarget.setPointerCapture(e.pointerId);const p=position(e);onAction(f=>{if(maskHold(f,true,true,e.pointerId))maskMove(f,p,e.pointerId);});}} onPointerMove={e=>{if(owner.current===e.pointerId){const p=position(e);onAction(f=>maskMove(f,p,e.pointerId));}}} onPointerUp={e=>release(e)} onPointerCancel={e=>release(e,true)} onLostPointerCapture={e=>release(e,true)}><MaskIcon/><b>{path?'↗':Math.round(t.progress*100)+'%'}</b></button>
 {!path&&<svg className="mask-drag-path mask-precision-ring" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><ellipse cx={point.x} cy={point.y} rx="2.5" ry="2.5" fill="none" stroke="#f3e8af" strokeWidth=".22" strokeDasharray=".4 .4"/></svg>}
 {!t.held&&!q.stabilizing&&<MaskGestureHint key={'hint-'+step+'-'+t.attempt} point={point} path={path}/>}
 </div>;
}
