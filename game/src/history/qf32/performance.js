import {aircraftDefinition}from'../../aircraft/registry.js';
import {KT,G,SEA_LEVEL_DENSITY,clamp}from'../../sim/constants.js';
import {qf32Navigation,QF32_RUNWAY}from'./geometry.js';
export function applyQf32Damage(s){
 const d=aircraftDefinition(s),p=s.qf32.damage,b=d.aerodynamics;
 // Separate leading-edge loss from the still-working trailing-edge flaps.
 s.aerodynamics={liftSlope:b.liftSlope,liftZero:Array.from({length:5},(_,i)=>b.liftZeroBase+b.liftZeroPerFlap*i-(1-p.slats)*.045*i),liftMax:Array.from({length:5},(_,i)=>b.liftMaxBase+b.liftMaxPerFlap*i-(1-p.slats)*.085*i),cleanDrag:b.cleanDrag+.004,flapDrag:Array.from({length:5},(_,i)=>b.flapDragPerNotch*i),inducedDrag:b.inducedDrag};
 Object.assign(s.systems,{autoThrustAvailable:false,apAvailable:true,brakeEffectiveness:p.brakes,spoilerEffectiveness:p.spoilers,rollEffectiveness:p.rollAuthority});s.autoThrust=s.autoThrustActive=false;
}
const performanceCache=new WeakMap();
export function qf32Performance(s){
 const nav=qf32Navigation(s),remaining=s.landed?Math.max(0,QF32_RUNWAY.length-nav.along):QF32_RUNWAY.length,key=[Math.round(s.weight*10),s.weather.runwayFriction,s.engines[2].status,!!s.aerodynamics].join(':');
 const cached=performanceCache.get(s);if(cached?.key===key)return{...cached.value,marginM:Math.round(remaining-cached.value.requiredM),remainingM:Math.round(remaining)};
 const p=s.qf32.damage,d=aircraftDefinition(s),config=Math.min(3,p.flapMax),max=s.aerodynamics?.liftMax?.[config]??d.aerodynamics.liftMaxBase+d.aerodynamics.liftMaxPerFlap*config-(1-p.slats)*.085*config,stall=Math.sqrt(2*s.weight*1000*G/(SEA_LEVEL_DENSITY*d.airframe.wingArea*max)),target=Math.ceil(stall*1.23*KT+4);
 let v=target/KT,distance=0,t=0;const mass=s.weight*1000,residual=.12+.65*(1-p.spoilers),cl=s.aerodynamics?.liftZero?.[config]??d.aerodynamics.liftZeroBase+d.aerodynamics.liftZeroPerFlap*config,cd=(s.aerodynamics?.cleanDrag??d.aerodynamics.cleanDrag+.004)+(s.aerodynamics?.flapDrag?.[config]??d.aerodynamics.flapDragPerNotch*config)+d.aerodynamics.gearDrag+d.aerodynamics.inducedDrag*cl*cl;
 while(v>.3&&t<160){const q=.5*SEA_LEVEL_DENSITY*v*v,normal=Math.max(.15*mass*G,mass*G-q*d.airframe.wingArea*cl*residual),friction=Math.min((6*p.brakes+.25+v*.006)*mass,s.weather.runwayFriction*normal),reverse=s.engines[2].status==='running'?d.engines[2].maxThrustN*.5*.65:0,decel=(q*d.airframe.wingArea*cd+friction+reverse)/mass;distance+=v*.1;v=Math.max(0,v-decel*.1);t+=.1;}
 const air=target/KT*8,required=Math.ceil((distance+air)*1.12);
 const value={targetSpeedKt:target,configuration:config,stallKt:Math.ceil(stall*KT),requiredM:required,runwayM:Math.round(QF32_RUNWAY.length),estimated:true};performanceCache.set(s,{key,value});return{...value,marginM:Math.round(remaining-required),remainingM:Math.round(remaining)};
}
export function updateQf32Fuel(s,dt){
 const q=s.qf32,p=q.damage,burn=s.engines.reduce((n,e)=>n+(e.status==='running'?.25+e.spool*1.25:0),0)*dt/1000,leak=Math.min(q.leftFuel,p.leakKgS*dt/1000);
 q.leftFuel=Math.max(0,q.leftFuel-leak-burn*.33);q.rightFuel=Math.max(0,q.rightFuel-burn*.67);q.fuelLost+=leak;q.fuelBurned+=burn;s.weight=q.dryMass+q.leftFuel+q.rightFuel;
 s.systems.rollBias=clamp((q.rightFuel-q.leftFuel-q.initialImbalance)*.00012,-.003,.003);
 if(q.leftFuel+q.rightFuel<=.001)for(const e of s.engines){e.status='off';e.command=0;}
}
