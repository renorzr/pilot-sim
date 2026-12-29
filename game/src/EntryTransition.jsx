import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {GameIcon} from './BrandMark.jsx';
import {MenuButton} from './MenuComponents.jsx';

export function entryOrigin(event){
 if(event.detail>0)return {x:event.clientX,y:event.clientY};
 const rect=event.currentTarget.getBoundingClientRect();
 return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
}

// The native modal keeps the menu and the incoming cockpit inert, including
// the area outside the expanding circle. Only the inner layer is clipped.
export function EntryTransition({origin:{x,y},brand,ready,onCovered,onCancel,onFinish}){
 const ref=useRef(null);
 const [loaded,setLoaded]=useState(false);
 const [canCancel,setCanCancel]=useState(false);
 useLayoutEffect(()=>{
  const dialog=ref.current;
  function resize(){
   const dx=Math.max(x,innerWidth-x),dy=Math.max(y,innerHeight-y);
   dialog.style.setProperty('--radius',Math.ceil(Math.hypot(dx,dy))+1+'px');
  }
  resize();
  window.addEventListener('resize',resize);
  dialog.showModal();
  return ()=>{window.removeEventListener('resize',resize);dialog.close();};
 },[x,y]);
 useEffect(()=>{
  const timer=setTimeout(()=>setCanCancel(true),1100);
  return ()=>clearTimeout(timer);
 },[]);
 // Start the fade on the first painted briefing frame. A long model
 // compilation must not consume the whole transition between two frames.
 useLayoutEffect(()=>{
  if(!ready)return;
  let frame,previous,elapsed=0;
  function fade(now){
   elapsed+=Math.min(50,now-(previous??now));
   previous=now;
   const remaining=Math.max(0,1-elapsed/280);
   ref.current.style.opacity=remaining*remaining;
   if(remaining>0)frame=requestAnimationFrame(fade);
   else onFinish();
  }
  frame=requestAnimationFrame(fade);
  return ()=>cancelAnimationFrame(frame);
 },[ready,onFinish]);
 return <dialog ref={ref} className="entry-transition" data-ready={ready}
  style={{'--x':x+'px','--y':y+'px'}} aria-label={brand?.name??'云际航空'} translate="no"
  onKeyDown={event=>event.stopPropagation()}
  onCancel={event=>{event.preventDefault();onCancel();}}
  onAnimationEnd={event=>{
   // Paint at least one fully covered frame before synchronous world setup.
   if(event.animationName==='entry-cover')requestAnimationFrame(()=>requestAnimationFrame(onCovered));
  }}>
  <div className="entry-cover">
   {brand?<div className="entry-brand entry-carrier" style={{'--brand-width':brand.width+'px'}} aria-hidden="true" translate="no">
    <img src={brand.src} alt="" onLoad={()=>setLoaded(true)} hidden={!loaded}/>
    {!loaded&&brand.name}
   </div>:<div className="entry-brand" translate="no"><GameIcon/>云际航空</div>}
   {canCancel&&!ready&&<MenuButton onClick={onCancel}>取消</MenuButton>}
  </div>
 </dialog>;
}
