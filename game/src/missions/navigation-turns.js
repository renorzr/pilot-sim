import {G,RAD,clamp,wrap} from '../sim/constants.js';
import {lateralPerformance} from '../sim/lateral-guidance.js';

// Conservative ground-path envelope includes all wind directions and the
// aircraft's roll-in/out distance. Never truncate required tangent distance.
export function navigationTurn(s,n,index=n.index){
 const b=n.points[index],a=index?n.points[index-1]:n.origin,c=n.points[index+1];
 if(!a||!b||!c)return null;
 const incoming=Math.hypot(b.x-a.x,b.z-a.z),outgoing=Math.hypot(c.x-b.x,c.z-b.z),inbound=Math.atan2(b.x-a.x,a.z-b.z),outbound=Math.atan2(c.x-b.x,b.z-c.z);
 let delta=wrap(outbound-inbound);const direction=c.turn==='left'?-1:c.turn==='right'?1:Math.sign(delta)||1;
 if(delta*direction<0)delta+=direction*2*Math.PI;
 const angle=Math.abs(delta),performance=lateralPerformance(s),wind=Math.hypot(s.airData?.wind?.x||0,s.airData?.wind?.z||0),speed=Math.max(30,s.airData?.groundSpeed||0,(s.airData?.horizontal||0)+wind),rollSeconds=performance.bank/performance.rollRate+performance.rollLag;
 const baseRadius=speed**2/(G*Math.tan(Math.max(performance.bank,.01))),radius=baseRadius+speed*rollSeconds,requiredLead=angle<Math.PI-1e-4?radius*Math.tan(angle/2):Infinity;
 const eligible=!b.flyOver&&!['altitude','vector'].includes(b.kind)&&!['altitude','vector'].includes(c.kind)&&angle>=5*RAD;
 const d=n.points[index+2];let nextLead=0;
 if(d&&!c.flyOver&&!['altitude','vector'].includes(c.kind)&&!['altitude','vector'].includes(d.kind)){
  const following=Math.hypot(d.x-c.x,d.z-c.z),heading=Math.atan2(d.x-c.x,c.z-d.z);let nextDelta=wrap(heading-outbound);const nextDirection=d.turn==='left'?-1:d.turn==='right'?1:Math.sign(nextDelta)||1;if(nextDelta*nextDirection<0)nextDelta+=nextDirection*2*Math.PI;
  const nextAngle=Math.abs(nextDelta),needed=radius*Math.tan(nextAngle/2);
  if(nextAngle>=5*RAD&&nextAngle<Math.PI-1e-4&&needed<outgoing*.8&&needed<following*.8)nextLead=needed;
 }
 const currentAlong=incoming>1?((s.x-a.x)*(b.x-a.x)+(s.z-a.z)*(b.z-a.z))/(incoming*incoming):0,availableIncoming=index===n.index?incoming*(1-clamp(currentAlong,0,1)):incoming,entryFeasible=requiredLead<=availableIncoming+Math.max(20,speed*.05),overlap=requiredLead+nextLead>=outgoing*.8;
 const feasible=incoming>1&&outgoing>1&&angle<Math.PI-1e-4&&requiredLead<incoming*.8&&!overlap&&entryFeasible&&performance.bank>5*RAD;
 const lead=eligible&&feasible?requiredLead:0,entry={x:b.x-Math.sin(inbound)*lead,z:b.z+Math.cos(inbound)*lead},exit={x:b.x+Math.sin(outbound)*lead,z:b.z-Math.cos(outbound)*lead},center={x:entry.x+direction*radius*Math.cos(inbound),z:entry.z+direction*radius*Math.sin(inbound)};
 const path=[];
 const samples=Math.max(3,Math.ceil(angle/(3*RAD)));path.length=0;for(let i=0;i<=samples;i++){const yaw=inbound+delta*i/samples;path.push({x:center.x-direction*radius*Math.cos(yaw),z:center.z-direction*radius*Math.sin(yaw)});}
 return{lead,requiredLead,feasible,eligible,reason:feasible?null:incoming<1||outgoing<1?'degenerate-leg':angle>=Math.PI?'directed-long-turn':!entryFeasible?'turn-entry-already-passed':overlap&&nextLead>0?'overlapping-transitions':'insufficient-turn-space',incoming,outgoing,availableIncoming,nextLead,inbound,outbound,direction,angle,radius,entry,exit,center,path,speed,rollSeconds,bank:performance.bank,seconds:angle*radius/speed+rollSeconds*2+20};
}
export function beginNavigationTurn(s,n){
 const plan=navigationTurn(s,n);if(!plan?.eligible||!plan.feasible)return false;
 n.transition={index:n.index,targetIndex:n.index+1,startedAt:s.time,plan,previousProgress:0,passed:false};
 n.turnTransition={index:n.index,startedAt:s.time,seconds:plan.seconds};return true;
}
export function navigationTurnGrace(s,n,fallback=0){
 return n?.transition?Math.max(0,n.transition.plan.seconds-(s.time-n.transition.startedAt)):fallback;
}
