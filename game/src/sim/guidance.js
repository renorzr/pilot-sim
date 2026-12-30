import {configurationPosition} from '../sim/configuration.js';
import {speedLimitedDescent} from './flight-envelope.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {KT,G,FT,RAD,clamp,wrap,massOf} from './constants.js';
import {trimAlpha} from './aerodynamics.js';
import {routeTarget} from '../missions/route.js';
import {commandableThrust} from './engines.js';
import {runwayHeading} from '../airports/registry.js';
import {airlineTarget} from '../missions/airline-navigation.js';
import {lateralGuidance} from './lateral-guidance.js';
import {approachFrame,finalTrack,glideGradient} from './ils.js';

export function computeGuidance(s,approachAltitude){
 const reference=aircraftDefinition(s).airframe.referenceHeight,a=s.airData,go=s.goAround;
 const route=(s.route?.active&&!go?routeTarget(s):null)||airlineTarget(s);
 const glide=s.mission?.kind==='dual-glide'&&s.mission.triggered;
 const clearedFinal=s.route?.active?s.route.inFinal:s.airline?.phase==='approach';
 const legacyVisual=s.route?.inFinal&&s.scenario!=='full';
 const beam=approachFrame(s);
 const intercept=s.kaiTak&&s.apprArmed&&!s.locCaptured;
 const final=s.locCaptured||clearedFinal||glide||s.cx780&&s.apprArmed;
 const track=go?s.goAroundHeading:final?finalTrack(s):intercept?beam.yaw-clamp(Math.atan2(beam.cross,1800),-.32,.32):route?.track??(s.selectedHeading+(s.kaiTak?.path.variation??0)-runwayHeading(s))*RAD;
 if(route||final||go||intercept){
  const lateral=lateralGuidance(s,final||go||intercept?{track}:route),prior=s.lateralControl,dt=prior?clamp(s.time-prior.time,0,.05):.05,change=lateral.performance.rollRate*dt;
  s.guidance.roll=prior?clamp(lateral.roll,prior.roll-change,prior.roll+change):lateral.roll;
  s.lateralControl={...lateral,time:s.time,roll:s.guidance.roll};
 }else{s.guidance.roll=clamp(wrap(track-s.yaw)*2,-.25,.25);s.lateralControl=null;}
 // Reach the circuit turn height before its first fix. On the short
 // weather return, distribute descent across the entire base turn.
 const circuitClimb=s.mission?.kind==='circuit'&&!s.route?.recovery&&s.route?.index===0;
 const descentLimit=route?.enroute?-12:s.route?.compact&&s.route.index===3?-2:-5;
 let vs=go?clamp((reference+s.selectedAltitude/FT-s.y)*.15,0,8):
  s.gsCaptured||legacyVisual?-Math.max(20,a.groundSpeed*Math.cos(a.groundTrack-beam.yaw))*glideGradient(s)+(approachAltitude(beam.distance)-s.y)*.16:
  route&&!clearedFinal?clamp((reference+route.altitude/FT-s.y)*.15,descentLimit,circuitClimb?12:7):
  clamp((reference+s.selectedAltitude/FT-s.y)*.15,-6,6);
 // In the FCU exercise the selected rate limits the descent/climb until
 // altitude capture. The normal altitude law tapers it to zero at the target.
 if(s.mission?.kind==='autopilot'&&s.mission.selectedVS!=null){
  const command=s.mission.selectedVS/(60*FT);
  if(Math.sign(command)===Math.sign(vs))vs=Math.sign(vs)*Math.min(Math.abs(vs),Math.abs(command));
 }
 if(glide)vs=-a.drag*Math.max(a.tas,20)/(massOf(s)*G);
 if(s.mode==='takeoff'&&!go&&!route)vs=s.airborne?(s.airline?clamp((reference+s.selectedAltitude/FT-s.y)*.15,-3,7):7):0;
 if(s.mode==='landing'&&!go&&(s.y-reference)*FT<(glide?80:30))vs=s.cx780?-1.8:-.7;
 if(s.atc?.terrainFloorFt&&!glide)vs=Math.max(vs,clamp((reference+s.atc.terrainFloorFt/FT-s.y)*.15,0,8));
 // A speed-protection demand is still bounded by available propulsive power.
 // FD/AP can ask for attitude, never assign vertical speed or position.
 const maxClimb=(commandableThrust(s)-a.drag)*Math.max(a.tas,20)/(massOf(s)*G);
 s.guidance.limited=vs>0&&vs>maxClimb;
 if(vs>0)vs=Math.min(vs,maxClimb);
 if(!s.cx780)vs=speedLimitedDescent(s,vs);
 s.guidance.verticalSpeed=vs;
 s.guidance.pitch=clamp(trimAlpha(s)+Math.atan2(vs-a.wind.y,Math.max(a.horizontal,20))+(vs-s.verticalSpeed)*.009+(glide?(s.speed*KT-((configurationPosition(s)>=.5)?165:185))*.006:0),-.18,.28);
}
