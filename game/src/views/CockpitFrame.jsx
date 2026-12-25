import {cockpitFrameAsset} from './fcu-layout.js';

export function CockpitFrame({state,frameRef}){
 const src=cockpitFrameAsset(state);
 return <div className="cockpit-trim" aria-hidden="true" ref={frameRef}>
  <img className="cockpit-frame" src={src} alt="" draggable="false"/>
  <div className="cockpit-sun" style={{maskImage:`url("${src}")`}}/>
 </div>;
}
