import {createFlight,setMotion,advanceFlight,setDetent,saveCheckpoint} from '../../flight.js';
import {trimAlpha} from '../../sim/aerodynamics.js';
import {FlightRecording} from '../../replay/flight-recording.js';
import {airportOf} from '../../airports/registry.js';
import {approachPoint} from './scene.js';

// Scenery tour only. Fly once with stick inputs, then let both camera views
// scrub the same recording. No assessment, records or player controls here.
export async function approachTour(frame,onProgress){
 const a=airportOf(frame),path=a.data.approach,glide=Math.tan(a.runway.navigation.glideSlopeDeg*Math.PI/180);
 const s=createFlight('landing',{airportId:frame.airportId,operationsSeed:1993,weather:{wind:{speedKt:0},visibility:17500}});
 const start=4180,p=approachPoint(path,start),altitude=d=>15.8+glide*d;
 Object.assign(s,p,{levelId:frame.levelId,y:altitude(start),apprArmed:false,locCaptured:false,gsCaptured:false});
 setMotion(s,{yaw:p.yaw,verticalSpeed:-glide*s.speed});
 saveCheckpoint(s,'IGS 13');
 const recording=new FlightRecording();
 recording.observe(s);
 let remaining=start;
 let next=1;
 while(!s.result&&s.time<80&&s.z>-500){
  const {radius,tangent,turnDeg}=path,end=tangent+radius*turnDeg*Math.PI/180;
  const speed=s.airData.groundSpeed;
  const q=approachPoint(path,remaining),cross=(s.x-q.x)*Math.cos(q.yaw)+(s.z-q.z)*Math.sin(q.yaw);
  const track=q.yaw-Math.atan2(cross,330);
  const turn=remaining-speed*.63;
  const bank=turn>tangent&&turn<end?Math.atan(speed*speed/(9.81*radius)):0;
  const roll=Math.max(-.42,Math.min(.42,bank+2.6*(track-s.airData.groundTrack)));
  const vs=-glide*speed+(altitude(remaining)-s.y)*.19;
  const pitch=s.y<11?.095:trimAlpha(s)+Math.atan2(vs,speed)+(vs-s.verticalSpeed)*.009;
  if(s.y<9)setDetent(s,'IDLE');
  const input=s.landed?{brake:true}:{stick:{pitch:10*(pitch-s.pitch)-3*s.pitchRate,roll:8*(roll-s.roll)-3*s.rollRate}};
  advanceFlight(s,input,.01);
  remaining-=speed*.01;
  recording.observe(s,input);
  if(onProgress&&s.time>=next){await onProgress(next++);}
 }
 return {recording,end:s};
}
