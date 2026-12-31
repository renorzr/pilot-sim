import {useRef} from 'react';

// A native range drag can belong to the primary touch only. Use pointer
// capture on the touch deck, even when the other hand already owns the stick.
// App remounts the deck on input reset, invalidating any outstanding drag.
export function ThrustLever({touch,onSet,...props}){
 const owner=useRef(null);
 if(!touch)return <input type="range" {...props} onChange={e=>onSet(Number(e.target.value)/100)}/>;
 function move(e){
  if(owner.current!==e.pointerId||e.currentTarget.matches(':disabled'))return;
  const {bottom,height}=e.currentTarget.getBoundingClientRect();
  const grip=Math.min(20,height/2);
  if(height>0)onSet(Math.round(props.max*Math.max(0,Math.min(1,(bottom-e.clientY-grip/2)/(height-grip))))/100);
 }
 function down(e){
  e.preventDefault();
  if(e.button!==0||owner.current!==null||e.currentTarget.matches(':disabled'))return;
  e.currentTarget.setPointerCapture(e.pointerId);
  owner.current=e.pointerId;
  move(e);
 }
 function release(e){
  if(owner.current===e.pointerId)owner.current=null;
 }
 return <input type="range" {...props} onPointerDown={down} onPointerMove={move}
  onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
  onChange={e=>{if(owner.current===null)onSet(Number(e.target.value)/100);}}/>;
}
