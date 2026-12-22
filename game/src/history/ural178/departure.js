import {clamp} from '../../sim/constants.js';

// Simulated stand and centreline on the recorded v3 concrete, in runway
// coordinates. These anchors already include the A321 nose setback.
const inbound=-Math.PI/2;
const stand={ref:'3',x:300,z:-278,yaw:Math.PI};
const handoff={x:270,z:-220,yaw:inbound};
const hold={x:116,z:-220,yaw:inbound};
const lineup={x:0,z:-340,yaw:0};
const radius=36;
const bend=Array.from({length:7},(_,i)=>{
 const angle=i*Math.PI/12;
 return {x:radius*(1-Math.sin(angle)),z:-220-radius*(1-Math.cos(angle)),yaw:inbound+angle};
});
export const departure={
 stand,handoff,hold,lineup,historyLevel:'history-ural178',runwayId:'12',routeReferences:['3','APRON','HOLD'],
 taxiPoints:[handoff,{x:230,z:-220},hold],
 entryPoints:[hold,...bend,lineup],entryDistanceM:hold.x+120+radius*(Math.PI/2-2)
};

// Normal wheel forces, tyre grip and nose steering after tug release.
export function taxiInput(s){
 const v=s.airData.groundSpeed;
 const course=s.z < -275?0:Math.atan2(-s.x,Math.max(14,250+s.z));
 const steer=s.x>30?0:clamp((course-s.yaw)*3-s.yawRate*.6,-1,1);
 const stage=s.ground.stage;
 // Brake before the shared stop points and hold through each tower call.
 const stop=stage==='taxi'?s.x<=hold.x+9:stage!=='lineup'||s.z<=lineup.z+12;
 s.throttle=stop?0:clamp(.09+(7-v)*.08,0,.35);
 return {brake:stop||v>8,stick:{pitch:0,roll:steer}};
}
