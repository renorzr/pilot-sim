import {useState} from 'react';
import {touchStick} from './sim/touch-stick.js';

function StickPosition({pitch,roll}){
  return <span className="stick-pad-position" style={{left:`${50+roll*42}%`,top:`${50+pitch*42}%`}}/>;
}

function StickAxes({pitch,roll,touch,ground}) {
  const axes=[
    {key:'pitch',label:'俯仰',value:pitch,positive:'抬头',negative:'低头'},
    {key:'roll',label:touch&&ground?'前轮转向':'左右',value:roll,positive:'右',negative:'左'},
  ];
  return axes.map(axis=>{
    const percent=Math.round(axis.value*100);
    const direction=percent===0?'中立':percent>0?axis.positive:axis.negative;
    const symbol=axis.key==='pitch'?'↕':'↔';
    return <div className="stick-axis" key={axis.key}>
      <div className="stick-axis-label">
        <span>{touch?symbol:axis.label}<small>{direction}</small></span>
        <output data-stick-axis={axis.key} aria-label={`${axis.label}开度`}>{touch?Math.abs(percent):percent>0?'+'+percent:percent}%</output>
      </div>
    </div>;
  });
}

export function StickReadout({pitch,roll,pointer,ground,yoke}) {
  return <section className="stick-readout" aria-label="操纵杆开度">
    <span className="stick-title">{ground?'前轮转向':yoke?'YOKE':'操纵杆'}<br/><small>开度</small></span>
    <div className="stick-pad" {...pointer} tabIndex={0} role="group" aria-label={yoke?yoke+" YOKE":"二维侧杆，前推压机头，后拉抬机头，松手自动回中"} title="向前拖动压机头 · 向后拖动抬机头 · 松手回中">
      <span className="stick-pad-horizontal"/><span className="stick-pad-vertical"/>
       {yoke?<svg className="classic-yoke" data-yoke={yoke} viewBox="0 0 100 100">
       <g transform={`translate(50 ${50+pitch*16}) rotate(${roll*78})`}>
        <path stroke="#a5a8a6" strokeWidth="16" d="M0 5V105"/>
        <path fill="none" stroke="#0d1013" strokeWidth="13" strokeLinecap="round" d="M-32 -25L-31 2Q-30 13 0 13T31 2L32 -25"/>
        <rect x="-14" y="-3" width="28" height="25" rx="6" fill="#21252b" stroke="#a2a8ac"/>
        <path stroke="#eee" strokeWidth="3" d="M-8 6H8M-8 12H8"/><circle cx="-32" cy="-24" r="4" fill="#ee4534"/>
       </g>
      </svg>:<StickPosition pitch={pitch} roll={roll}/>}
    </div>
    <StickAxes pitch={pitch} roll={roll}/>
  </section>;
}

// App clears the shared command and remounts this pad on global input reset.
// Local releases only affect the owning pointer, never the other hand's lever.
export function TouchStickReadout({pitch,roll,ground,stick,canStart,paused}){
  const [drag,setDrag]=useState(null);
  function down(e){
    if(e.button!==0||!canStart())return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pad=e.currentTarget.getBoundingClientRect();
    const x=e.clientX-pad.left,y=e.clientY-pad.top;
    stick.current={pointerId:e.pointerId,originX:e.clientX,originY:e.clientY,pitch:0,roll:0};
    setDrag({x,y,dx:0,dy:0});
  }
  function move(e){
    const owner=stick.current;
    if(owner?.pointerId!==e.pointerId)return;
    const dx=e.clientX-owner.originX,dy=e.clientY-owner.originY;
    stick.current={...owner,...touchStick(dx,dy)};
    setDrag(previous=>({...previous,dx,dy}));
  }
  function release(e){
    if(stick.current?.pointerId!==e.pointerId)return;
    stick.current=null;
    setDrag(null);
  }
  return <section className="stick-readout" aria-label="操纵杆开度">
    <div className="stick-meter">
      <div className="stick-plot" aria-hidden="true">
        <span className="stick-pad-horizontal"/><span className="stick-pad-vertical"/>
        <StickPosition pitch={pitch} roll={roll}/>
      </div>
      <StickAxes touch ground={ground} pitch={pitch} roll={roll}/>
    </div>
    <div className="stick-pad" role="group" aria-disabled={paused} aria-label="落指处为中心，前推低头，后拉抬头，松手回中"
      onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      {drag?<svg aria-hidden="true">
        <line x1={drag.x} y1={drag.y} x2={drag.x+drag.dx} y2={drag.y+drag.dy}/>
        <circle cx={drag.x} cy={drag.y} r="6"/>
      </svg>:<span>拖动操纵</span>}
    </div>
  </section>;
}
