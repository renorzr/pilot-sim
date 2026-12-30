import {useLayoutEffect,useRef} from 'react';
import {drawGlass} from '../history/kai-tak/glass.js';
import {cockpitFrameAsset} from './fcu-layout.js';

export function CockpitFrame({state,frameRef}){
 const glass=useRef(null);
 useLayoutEffect(()=>{
  if(glass.current)drawGlass(glass.current.getContext('2d'),state.kaiTak,state.time);
 },[state]);
 const src=cockpitFrameAsset(state);
 return <div className="cockpit-trim" aria-hidden="true" ref={frameRef}>
  {state.kaiTak&&<canvas className="kt-glass" width="1585" height="460" ref={glass}/>}
  <img className="cockpit-frame" src={src} alt="" draggable="false"/>
  <div className="cockpit-sun" style={{maskImage:`url("${src}")`}}/>
 </div>;
}
