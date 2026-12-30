import {stepScrape} from './ground-scrape-heat.js';
import {integrateOffField} from '../history/off-field-landing.js';
import {integrateWheelBrakes,updateLandingDevices,mainWheelResistance,updateWheelRotation} from './ground-brakes.js';
import {geometryGroundContact,wheelSupportHeight,wheelSupportVelocity} from '../aircraft/ground-contact.js';
import {integrateRunwayMotion,usesGroundAttitude} from './runway-contact.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {G,RUNWAY,clamp,smooth,massOf} from './constants.js';
import {refreshAirData} from './aerodynamics.js';

export function stepDynamics(s,dt,field){
 const geometric=geometryGroundContact(s),d=aircraftDefinition(s),a=refreshAirData(s),m=massOf(s),cp=Math.cos(s.pitch),sp=Math.sin(s.pitch);
 const heading={x:Math.sin(s.yaw),z:-Math.cos(s.yaw)},right={x:Math.cos(s.yaw),z:Math.sin(s.yaw)};
 const thrust=s.totalThrustN;
 const cg=Math.cos(a.gamma),sg=Math.sin(a.gamma),ct=Math.cos(a.track),st=Math.sin(a.track);
 const up={x:-sg*st,y:cg,z:sg*ct},airRight={x:ct,y:0,z:st};
 const airUnit={x:cg*st,y:sg,z:-cg*ct};
 const rudderGain=a.q*d.airframe.wingArea*(d.airframe.rudderMomentFactor??2.1);
 const engineMoment=s.propulsion.asymmetricMoment;
 const assist=s.controls.rudderAssist&&Math.abs(s.controls.rudder)<.02?clamp(-engineMoment/Math.max(rudderGain,1)-a.beta*2,-.8,.8):0;
 const rudder=clamp(s.controls.rudder+assist,-1,1);
 s.controls.rudderApplied=rudder;
 if(d.operations.mainWheelBraking)updateLandingDevices(s,d);
 const lift=s.airborne?a.lift*(1-.14*(s.cx780?.speedBrakePosition??0)):!s.spoilersDeployed?a.lift:a.lift*(.12+.65*(1-(s.systems.spoilerEffectiveness??1)));
 const side=a.q*d.airframe.wingArea*(.8*a.beta-.04*rudder);
 const force={x:thrust*cp*heading.x-a.drag*airUnit.x,y:thrust*sp-a.drag*airUnit.y-m*G,z:thrust*cp*heading.z-a.drag*airUnit.z};
 for(const axis of ['x','y','z'])force[axis]+=lift*(up[axis]*Math.cos(s.roll)+airRight[axis]*Math.sin(s.roll))+side*airRight[axis];
 const turnRate=lift*Math.sin(s.roll)/(m*Math.max(a.horizontal,15));
 const yawAccel=(engineMoment+rudder*rudderGain)/d.airframe.yawInertia;
 if(s.airborne){
  s.yawRate+=((turnRate-s.yawRate)*2-a.beta*1.4+yawAccel)*dt;
  if(!field)s.yaw+=s.yawRate*dt;
  if(geometric&&!field)for(const axis of ['x','y','z'])s.velocity[axis]+=force[axis]/m*dt;
 }else{
  const mu=s.weather.runwayFriction;
  const steer=clamp(s.stickRoll+s.controls.rudder,-1,1),ground=a.groundSpeed;
  const taxi=!!s.ground&&!s.ground.takeoffCleared;
  let desired=taxi?clamp(ground/12*Math.tan(steer*.65),-.35,.35):steer*.13*clamp(ground/35,0,1);
  if(d.operations.steeringWheelbaseM){
   const nose=d.geometry.runwayContact.groups.find(g=>g.kind==='nose');
   // Tiller authority only on a taxi clearance. Keep the recording in
   // units of the original pedal travel for runway and historical frames.
   const travel=taxi&&d.operations.taxiSteeringRad?d.operations.taxiSteeringRad/Math.abs(nose.steeringAngle):1;
   const limit=taxi?.35:.18;
   s.controls.noseSteering=s.noseWheelDown?steer*travel*clamp(10/Math.max(ground,1),.08,1):0;
   desired=clamp(ground*Math.tan(-nose.steeringAngle*s.controls.noseSteering)/d.operations.steeringWheelbaseM,-limit,limit);
  }
  if(taxi&&s.ground)s.ground.steering=steer;
  s.yawRate+=(desired-s.yawRate)*smooth(dt,.15)+(s.cx780?yawAccel*clamp(ground/30,0,1)*.34:yawAccel)*dt;
  if(!field)s.yaw+=s.yawRate*dt;
  if(!d.operations.mainWheelBraking){
   s.spoilersDeployed=s.landed&&!s.goAround&&s.spoilersArmed&&(s.cx780?s.engines.every(e=>(e.lever??s.throttle)<.025)||s.reverse:s.throttle<.025||s.reverse);
   s.autoBrakeActive=!s.systems.autoBrakeUnavailable&&s.landed&&s.spoilersDeployed&&s.autoBrake!=='OFF'&&!s.brake;
  }
  if(s.cx780){
   integrateWheelBrakes(s,dt,{force,lift,heading,right,mu});
   s.velocity.x+=force.x/m*dt;s.velocity.z+=force.z/m*dt;s.velocity.y=0;
   if(s.goAround&&s.pitch>.05&&force.y>m*G*.01){s.airborne=true;s.landed=false;s.noseWheelDown=false;s.velocity.y=wheelSupportVelocity(s)+force.y/m*dt;}
  }else if(!field){
  const rates=d.operations.brakingMps2;
  const brake=(s.ground?.stage==='tow-stop'?1.6:s.brake?(rates?.manual??6):s.autoBrakeActive?(rates?.[s.autoBrake]??(s.autoBrake==='MED'?3:1.8)):0)*(s.systems.brakeEffectiveness??1)*(1-(s.flightEnvelope?.damage.gear??0)*.65);
  const normal=geometric?Math.max(.15*m*G,m*G-Math.max(0,lift)):s.runwayContact?.supportN??Math.max(0,m*G-Math.max(0,lift));
  const resistance=d.operations.mainWheelBraking?mainWheelResistance(s,brake,mu,m,ground,dt):Math.min((brake+.25+ground*.006)*m,mu*normal,geometric?Infinity:ground*m/dt);
  if(ground>.01){force.x-=resistance*s.velocity.x/ground;force.z-=resistance*s.velocity.z/ground;}
  const sideways=s.velocity.x*right.x+s.velocity.z*right.z;
  const grip=clamp(-sideways*m*2,-mu*normal*.8,mu*normal*.8);
  force.x+=grip*right.x;force.z+=grip*right.z;

  // Keep the definition-owned geometry-v1 force integration intact. Other
  // definitions use the coupled suspension/attitude solver below.
  if(geometric){
   s.velocity.x+=force.x/m*dt;s.velocity.z+=force.z/m*dt;s.velocity.y=0;
   const forward=s.velocity.x*heading.x+s.velocity.z*heading.z;
   if((ground<.15&&thrust<resistance+16000)||(forward<0&&thrust<=resistance))s.velocity.x=s.velocity.z=0;
   if((!s.ground||s.ground.takeoffCleared)&&(!s.landed||s.goAround)&&s.pitch>.05&&force.y>m*G*.01){
    s.airborne=true;s.landed=false;s.noseWheelDown=false;s.y=wheelSupportHeight(s);s.velocity.y=wheelSupportVelocity(s)+Math.max(0,force.y/m*dt);
    if(s.touchAndGo&&s.touchAndGo.liftOffAt===null){s.touchAndGo.liftOffAt=s.time;s.touchdown=null;s.cabin.noseAt=null;}
   }
  }else{
   const forward=s.velocity.x*heading.x+s.velocity.z*heading.z;
   if((ground<.15&&thrust<resistance+16000)||(forward<0&&thrust<=resistance)){s.velocity.x=s.velocity.z=0;force.x=force.z=0;}
  }
  }
 }
 if(!field&&s.offField?.heat)stepScrape(s,dt,s.time);
 // Measure only the integrated displacement. En-route geography advances by
 // this same horizontal step, before any airport rebase or explicit cut.
 const startX=s.x,startZ=s.z,inFlight=s.airborne&&!s.landed;
 if(field)integrateOffField(s,force,dt,field);
 else if(geometric){
  if(!s.airborne)s.y=wheelSupportHeight(s);
  s.x+=s.velocity.x*dt;s.y+=s.velocity.y*dt;s.z+=s.velocity.z*dt;
 }else if(usesGroundAttitude(s))integrateRunwayMotion(s,force,dt,{attitude:true});
 else{for(const axis of ['x','y','z']){s.velocity[axis]+=force[axis]/m*dt;s[axis]+=s.velocity[axis]*dt;}if(s.runwayContact){s.runwayContact.supported=false;s.runwayContact.supportN=0;s.runwayContact.compression={};s.runwayContact.loads={};s.runwayContact.touchdown=null;}}
 if(d.operations.mainWheelBraking)updateWheelRotation(s,d,dt);
 if(inFlight&&s.airborneSeconds!=null&&!s.presentationKind&&dt>0){
  const meters=Math.hypot(s.x-startX,s.z-startZ);
  if(Number.isFinite(meters)){
   s.airborneSeconds+=dt;
   s.airborneMeters+=meters;
  }
 }
 s.forces={x:force.x,y:force.y,z:force.z,liftN:lift,dragN:a.drag,thrustN:thrust,weightN:m*G};
 refreshAirData(s);
}
