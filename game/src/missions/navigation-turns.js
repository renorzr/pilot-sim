import {G,RAD,clamp,wrap} from '../sim/constants.js';

// Guidance and monitors use the same bounded turn time. This is geometry,
// never a change to the aircraft's position, velocity or observed captures.
export function navigationTurn(s,n,index=n.index){
 const b=n.points[index],a=index?n.points[index-1]:n.origin,c=n.points[index+1];
 if(!a||!b||!c)return null;
 const incoming=Math.hypot(b.x-a.x,b.z-a.z),outgoing=Math.hypot(c.x-b.x,c.z-b.z);
 if(incoming<1||outgoing<1)return null;
 const angle=Math.abs(wrap(Math.atan2(c.x-b.x,b.z-c.z)-Math.atan2(b.x-a.x,a.z-b.z))),speed=Math.max(30,s.airData.groundSpeed),radius=speed**2/(G*Math.tan(24*RAD));
 return{lead:b.flyOver||b.kind==='altitude'||angle<5*RAD?0:Math.min(4000,incoming*.35,outgoing*.35,radius*Math.tan(Math.min(angle,140*RAD)/2)+speed*3),seconds:clamp(angle*speed/(G*Math.tan(24*RAD))+12,40,120)};
}
export function beginNavigationTurn(s,n){
 const turn=navigationTurn(s,n);
 if(turn)n.turnTransition={index:n.index+1,startedAt:s.time,seconds:turn.seconds};
}
export function navigationTurnGrace(s,n,fallback=40){
 const turn=n?.turnTransition;
 return turn?.index===n.index?Math.max(fallback,turn.seconds):fallback;
}
