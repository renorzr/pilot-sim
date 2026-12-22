import {pushPose,pushProfile} from '../../traffic/routes.js';
import {initializeRunwayContact} from '../../sim/runway-contact.js';
import {clamp} from '../../sim/constants.js';
import {centerControls} from '../../sim/controls.js';
import {refreshAirData} from '../../sim/aerodynamics.js';

// Optional crew departure on the east apron and the station 220 connector.
const route={airportId:'ural178-2019-v3',stand:{x:310,z:-152,yaw:-Math.PI},
 handoff:{x:310,z:-220,yaw:-Math.PI/2}};
export function startDeparture(s){
 Object.assign(s,route.stand);
 s.ural178.fromStand=true;
 s.ural178.stage='push';
 s.checkpointLabel='U6 178 · 机位';
 s.phase='leaving';
 refreshAirData(s);
}

function ready(s,checkpoint){
 const u=s.ural178;
 u.stage='takeoff';
 u.readyAt=s.time;
 s.phase='ready';
 s.throttle=0;
 centerControls(s);
 refreshAirData(s);
 checkpoint(s,'12 · 起飞');
}

export function departureStep(s,checkpoint){
 const u=s.ural178;
 if(u.stage==='push'){
  const end=pushProfile(route).detach;
  Object.assign(s,pushPose(route,u.skipPush?end:s.time));
  if(u.skipPush||s.time>=end){
   u.stage='taxi';
   s.phase='taxi';
   initializeRunwayContact(s);
   refreshAirData(s);
   checkpoint(s,'U6 178 · 滑行');
  }
  return true;
 }
 if(u.stage!=='taxi')return false;
 if(u.skipTaxi){
  Object.assign(s,{x:0,z:-310,yaw:0,pitch:0,roll:0,yawRate:0,velocity:{x:0,y:0,z:0}});
  initializeRunwayContact(s);
  ready(s,checkpoint);
  return true;
 }
 if(-s.z>=302&&Math.abs(s.x)<4&&Math.abs(s.yaw)<.01&&s.airData.groundSpeed<.1){
  ready(s,checkpoint);
  return true;
 }
 return false;
}

// Normal wheel forces, tyre grip and nose steering after tug release.
export function taxiInput(s){
 const v=s.airData.groundSpeed;
 const course=s.z < -275?0:Math.atan2(-s.x,Math.max(14,250+s.z));
 const steer=s.x>30?0:clamp((course-s.yaw)*3-s.yawRate*.6,-1,1);
 const stop=-s.z>=303;
 s.throttle=stop?0:clamp(.09+(7-v)*.08,0,.35);
 return {brake:stop||v>8,stick:{pitch:0,roll:steer}};
}
