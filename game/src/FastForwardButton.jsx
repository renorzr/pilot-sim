import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {FastForward} from '@phosphor-icons/react';
import {FAST_FORWARD_STOPS,fastForwardRate} from './sim/fast-forward-drag.js';
const maxDistance=FAST_FORWARD_STOPS.at(-1).distance;

export function FastForwardButton({scale=1,onChange,disabled=false,cancelKey=0}){
 const held=useRef(null),button=useRef(null),change=useRef(onChange);change.current=onChange;
 const[dragView,setDragView]=useState(null);
 const finish=useCallback(event=>{
  const drag=held.current;if(!drag||event?.pointerId!==undefined&&event.pointerId!==drag.id)return;
  held.current=null;setDragView(null);
  try{if(button.current?.hasPointerCapture(drag.id))button.current.releasePointerCapture(drag.id);}catch{}
  change.current(1);
 },[]);
 useLayoutEffect(()=>{finish();},[disabled,cancelKey,finish]);
 useEffect(()=>{
  const blur=()=>finish(),hidden=()=>{if(document.hidden)finish();};
  window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);window.addEventListener('blur',blur);document.addEventListener('visibilitychange',hidden);
  return()=>{window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',finish);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',hidden);finish();};
 },[finish]);
 function begin(event){
  if(disabled||event.button!==0||held.current)return;
  event.preventDefault();
  // 8× deliberately needs a much longer drag than 4×. Keep its threshold
  // absolute: a short viewport must never make the fastest rate easy to hit.
  held.current={id:event.pointerId,x:event.clientX,y:event.clientY,scale:2};
  setDragView({...held.current,distance:0});
  event.currentTarget.setPointerCapture(event.pointerId);change.current(2);
 }
 function move(event){
  const drag=held.current;if(disabled||!drag||drag.id!==event.pointerId)return;
  const distance=drag.y-event.clientY,next=fastForwardRate(distance);
  if(next!==drag.scale){drag.scale=next;change.current(next);}
  setDragView({...drag,distance});
 }
 return <><button ref={button} className={`icon-button fast-forward-button ${scale>1?'active':''}`} data-speed={scale} disabled={disabled} aria-pressed={scale>1} aria-label={scale>1?`快进 ${scale} 倍，松开恢复正常速度`:'按住快进，上拖四倍速，长距离上拖八倍速'} title="按住 2× · 上拖 4× · 长拖 8× · 松开恢复" onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
  {scale>1?<output className="fast-forward-value" aria-hidden="true">{scale}×</output>:<FastForward weight="fill" aria-hidden="true"/>}
 </button>{dragView&&createPortal(<div className="fast-forward-stops" aria-hidden="true" style={{left:Math.max(8,Math.min(window.innerWidth-90,dragView.x-90)),top:dragView.y-maxDistance,height:maxDistance}}>
  <i className="fast-forward-rail"/>
  {FAST_FORWARD_STOPS.map(stop=><span key={stop.rate} data-rate={stop.rate} className={dragView.scale===stop.rate?'active':''} style={{top:maxDistance-stop.distance}}>{stop.rate}×<i/></span>)}
  <b className="fast-forward-cursor" style={{top:maxDistance-Math.max(0,Math.min(maxDistance+10,dragView.distance))}}/>
 </div>,document.body)}</>;
}
