// One deterministic stream per vehicle. Adjacent salts of the string hash
// alone would correlate speed, spacing and braking ability.
export function driver(seed){
 let state=seed;
 function random(){
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  return state/4294967296;
 }
 return {speedFactor:.77+.23*random(),clearance:1.8+2*random(),headway:1+random(),
  acceleration:1.4+1.4*random(),deceleration:3+1.8*random(),reaction:.4+.9*random(),
  wait:0,brake:0};
}

// Net room excludes both half lengths and the follower's parking clearance.
// The hard cap uses the leader's known position, even for coarse updates.
export function drive(v,dt,limit,room,leaderSpeed,stop){
 const before=v.speed;
 let target=limit*v.speedFactor;
 if(room<Infinity){
  const correction=leaderSpeed-before+(room-before*v.headway)*.55;
  const following=before+correction*Math.min(1,dt*1.5);
  target=Math.min(target,Math.max(0,following),Math.sqrt(leaderSpeed**2+2*v.deceleration*Math.max(0,room)));
 }
 if(stop<Infinity)target=Math.min(target,Math.sqrt(2*v.deceleration*Math.max(0,stop)));
 if(before<.05){
  if(target<.05){v.wait=v.reaction;target=0;}
  else if(v.wait>0){v.wait=Math.max(0,v.wait-dt);target=0;}
 }
 const speed=before+Math.min(dt*v.acceleration,Math.max(-dt*v.deceleration,target-before));
 const move=Math.max(0,Math.min(speed*dt,room,stop));
 v.speed=move/dt;
 const braking=v.speed<before-.35*dt||v.speed<.1;
 v.brake+=(Number(braking)-v.brake)*Math.min(1,dt*(braking?7:3));
 return move;
}
