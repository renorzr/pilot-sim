import {aircraftDefinition} from '../aircraft/registry.js';
import {clamp,G,massOf,smooth} from './constants.js';
import {probePosition} from './water-contact.js';

export const createWheelBrakes=()=>Array.from({length:8},(_,i)=>({
 pressure:1,loadN:0,wheelSpeed:0,forceN:0,energyJ:0,temperature:25,plugTemperature:25,
 fuseTemperature:[255,258,260,500,257,505,262,510][i],released:false,
}));

// Equivalent temperatures and thermal capacities are game estimates. Neither
// an elapsed-time trigger nor a target stop distance enters the calculation.
export function stepBrakeHeat(wheels,dt,groundSpeed,{water=false}={}){
 for(const wheel of wheels){
  const work=wheel.forceN*Math.abs(wheel.wheelSpeed)*dt;
  wheel.energyJ+=work;
  wheel.temperature+=work/112000-(wheel.temperature-25)*dt*(.0015+groundSpeed*.000045+(water ? .011 : 0));
  wheel.plugTemperature+=(wheel.temperature-wheel.plugTemperature)*smooth(dt,112)-(wheel.plugTemperature-25)*dt*.0012;
  if(wheel.plugTemperature>=wheel.fuseTemperature)wheel.released=true;
  if(wheel.released)wheel.pressure=Math.max(.08,wheel.pressure-dt*.06);
 }
}

// Geometry-v1 gives tyre probe locations, without a suspension load solver.
// Estimate the supported weight from lift and distribute it across the probes
// by bank/contact height and the nosewheel state.
export function integrateWheelBrakes(s,dt,{force,lift,heading,right,mu}){
 const {wheels,parkBrake}=s.cx780,m=massOf(s),ground=s.airData.groundSpeed;
 const normal=Math.max(0,m*G-Math.max(0,lift));
 const points=aircraftDefinition(s).geometry.contacts.main;
 const heights=points.map(p=>probePosition(s,p).y);
 const lowest=Math.min(...heights);
 const weights=heights.map(height=>clamp(1-(height-lowest)/.33,0,1));
 const sum=weights.reduce((a,b)=>a+b,0);
 const demand=s.brake?1:parkBrake ? .75 : s.autoBrakeActive ? (s.autoBrake==='MED' ? .64 : .4) : 0;
 const gearHealth=1-(s.flightEnvelope?.damage.gear??0)*.65;
 let resistance=0,authority=0,grip=0,yawMoment=0;
 wheels.forEach((wheel,i)=>{
  const load=wheel.loadN=normal*(s.noseWheelDown ? .9 : 1)*weights[i]/sum;
  const lateral=points[i].x;
  const tyreGrip=mu*load*(.24+.76*wheel.pressure);
  const fade=1-.56*clamp((wheel.temperature-420)/650,0,1);
  const brakeLimit=Math.min(tyreGrip*.88,load*demand*.30*fade*gearHealth);
  const rolling=load*(.013+.12*(1-wheel.pressure));
  const wheelForward=s.velocity.x*heading.x+s.velocity.z*heading.z-s.yawRate*lateral;
  const forwardForce=force.x*heading.x+force.z*heading.z;
  const need=Math.max(0,Math.abs(wheelForward)*m/dt+Math.sign(wheelForward)*forwardForce)*weights[i]/sum;
  wheel.wheelSpeed=wheelForward;
  wheel.forceN=Math.min(brakeLimit,Math.max(0,need-rolling));
  const contactForce=Math.min(need,rolling+wheel.forceN);
  resistance+=contactForce;
  authority+=rolling+brakeLimit;
  grip+=Math.sqrt(Math.max(0,tyreGrip**2-contactForce**2));
  yawMoment+=Math.sign(wheelForward)*contactForce*lateral;
 });
 if(ground>.00001){force.x-=resistance*s.velocity.x/ground;force.z-=resistance*s.velocity.z/ground;}
 const sideways=s.velocity.x*right.x+s.velocity.z*right.z;
 const lateral=clamp(-sideways*m*3,-grip,grip);
 force.x+=right.x*lateral;
 force.z+=right.z*lateral;
 s.yawRate+=yawMoment/aircraftDefinition(s).airframe.yawInertia*dt;

 // Solve the remaining impulse against the friction available in this tick.
 // This also handles a stationary aircraft loaded by thrust or crosswind.
 const predicted={x:s.velocity.x+force.x/m*dt,z:s.velocity.z+force.z/m*dt};
 const speed=Math.hypot(predicted.x,predicted.z);
 const remaining=ground<.4?Math.max(0,authority-resistance):0;
 const prevent=Math.min(remaining,speed*m/dt);
 if(speed>0){force.x-=predicted.x/speed*prevent;force.z-=predicted.z/speed*prevent;}
 stepBrakeHeat(wheels,dt,ground,{water:s.cx780.cooling});
}

// Main-gear braking profile for aircraft with individual tyre reactions.
// Do not transfer weight carried by the nose or the belly to braked axles.
export function mainWheelResistance(s,brake,mu,mass,speed,dt){
 const wheels=s.runwayContact?.wheels??[];
 const mainLoad=wheels.reduce((sum,w)=>sum+(w.kind==='main'?w.normalN:0),0);
 const rolling=Math.min(mass*(.16+speed*.004),mu*(s.runwayContact?.supportN??0));
 const available=Math.min(brake*mass,.62*mu*mainLoad);
 const applied=Math.min(available,Math.max(0,speed*mass/dt-rolling));
 s.wheelBrakeForces={};
 for(const w of wheels)s.wheelBrakeForces[w.id]=w.kind==='main'&&mainLoad>0?applied*w.normalN/mainLoad:0;
 s.wheelBrakeN=applied;
 return Math.min(rolling+applied,speed*mass/dt);
}

export function disarmAutoBrake(s){
 s.autoBrake='OFF';
 s.autoBrakeDisarmed=true;
 s.autoBrakeActive=false;
}

export const mainWheelsLoaded=s=>s.landed&&!s.airborne&&!s.goAround&&s.runwayContact?.supported&&
  s.runwayContact.wheels.some(w=>w.kind==='main'&&w.normalN>0);

export function updateLandingDevices(s,d){
 const contact=mainWheelsLoaded(s);
 const idle=s.throttle<d.thrust.idleThreshold&&s.engines.every(e=>
  (e.lever??s.throttle)<d.thrust.idleThreshold&&e.thrustN<=e.maxThrustN*d.propulsion.reverseIdleSpool);
 s.spoilersDeployed=!!(contact&&idle&&s.spoilersArmed);
 if(contact&&s.brake&&s.autoBrake!=='OFF')disarmAutoBrake(s);
 s.autoBrakeActive=s.spoilersDeployed&&!s.systems.autoBrakeUnavailable&&s.autoBrake!=='OFF';
 if(!contact){s.wheelBrakeForces={};s.wheelBrakeN=0;s.controls.noseSteering=0;}
}

// Keep unwrapped phases for interpolation and reverse seeks. A wheel
// begins rolling only when its own contact carries a load.
export function updateWheelRotation(s,d,dt){
 const angles=s.wheelRotation??={};
 if(!s.runwayContact?.supported)return;
 const forward=s.velocity.x*Math.sin(s.yaw)-s.velocity.z*Math.cos(s.yaw);
 for(const group of d.geometry.runwayContact.groups){
  group.axles.forEach((axle,i)=>{
   const key=group.id+'-'+i;
   if(s.runwayContact.loads[key]>0)
    angles[key]=(angles[key]??0)+(forward-s.yawRate*axle.x)*dt/group.radius;
  });
 }
}
