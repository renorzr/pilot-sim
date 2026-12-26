import {useLayoutEffect,useRef,useState} from 'react';
import {MenuButton} from '../MenuComponents.jsx';
import {createFleetPreview} from './fleet-preview.js';

const stop=e=>e.stopPropagation();

export function FleetPreview({appearance,paint,stepModel,nextPaint}){
 const host=useRef(null),view=useRef(null),pointer=useRef(null),tap=useRef(null);
 const [status,setStatus]=useState('loading');
 useLayoutEffect(()=>{
  try{view.current=createFleetPreview(host.current,setStatus);}
  catch(error){console.error('Aircraft preview',error);setStatus('error');}
  return ()=>{view.current?.dispose();view.current=null;};
 },[]);
 useLayoutEffect(()=>{
  pointer.current=tap.current=null;
  view.current?.select(appearance);
 },[appearance]);

 function down(e){
  if(status!=='ready'||e.button!==0||!e.isPrimary||pointer.current)return;
  e.currentTarget.setPointerCapture(e.pointerId);
  view.current.hold(true);
  pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
 }
 function move(e){
  const p=pointer.current;
  if(!p||p.id!==e.pointerId)return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  if(!p.moved&&Math.hypot(dx,dy)<5)return;
  p.moved=true;
  tap.current=null;
  view.current.rotate(dx,dy);
  p.x=e.clientX;
  p.y=e.clientY;
 }
 function release(e){
  const p=pointer.current;
  if(!p||p.id!==e.pointerId)return;
  const up=e.type==='pointerup';
  if(up)move(e);
  pointer.current=null;
  view.current.hold(false);
  const previous=tap.current;
  tap.current=null;
  if(!up||p.moved||!view.current.hit(e.clientX,e.clientY))return;
  if(previous&&e.timeStamp-previous.time<450&&previous.type===e.pointerType&&
     Math.hypot(e.clientX-previous.x,e.clientY-previous.y)<12)nextPaint();
  else tap.current={x:e.clientX,y:e.clientY,time:e.timeStamp,type:e.pointerType};
 }
 return <div className="fleet-preview" data-model={appearance.model} data-livery={appearance.livery} data-status={status}
  onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onPointerCancel={stop} onClick={stop} onDoubleClick={stop} onWheel={stop}>
  <div className="fleet-stage">
   <MenuButton className="fleet-prev" aria-label="上一款机型" onClick={()=>stepModel(-1)}/>
   <MenuButton className="fleet-model" aria-label="切换涂装" aria-busy={status==='loading'}
    onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
    onClick={e=>{if(!e.detail)nextPaint();}}>
    <span ref={host}/>
    {status!=='ready'&&<small role="status">{status==='loading'?'正在加载飞机…':'飞机预览加载失败'}</small>}
   </MenuButton>
   <MenuButton className="fleet-next" aria-label="下一款机型" onClick={()=>stepModel(1)}/>
  </div>
  <div className="fleet-caption" aria-live="polite" aria-atomic="true">
   <strong>{appearance.model.toUpperCase()}</strong>
   <span>{paint.name==='云际'?'云际航空 CLOUDLINE AIR':paint.name}</span>
  </div>
  <small>拖动旋转 · 双击换装</small>
 </div>;
}
