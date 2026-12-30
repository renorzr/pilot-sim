import {airlineNavigationActive} from '../missions/airline-navigation.js';
import {selectedAltitudeMSLFt} from '../sim/altitude.js';
import {FT} from '../sim/constants.js';

// All three families use the same photographic opening. Keep the step keys
// and power switch fixed in size while distributing the four window widths.
export const fcuFamily={
 a319:'a320',a320:'a320','a321-211':'a320',
 'a330-203':'a330','a330-342':'a330',a380:'a380','b747-400':'a380',
};

function unsigned(value,width){
 const n=Math.round(value);
 return Number.isFinite(value)&&n>=0&&n<10**width?String(n).padStart(width,'0'):'-'.repeat(width);
}

function verticalCommand(mps){
 if(!Number.isFinite(mps))return '----';
 const fpm=Math.round(Math.abs(mps)*FT*60);
 if(fpm>9999)return '----';
 return (mps<0&&fpm!==0?'-':'+')+unsigned(fpm,4);
}

// Only the FCU feed is switched here. The classic engine/APU bus is separate.
export function toggleFcuPower(s){
 s.systems.fcuPowered=s.systems.fcuPowered===false;
}

export function stepVerticalSpeed(s,direction){
 if(s.mission?.kind!=='autopilot'||s.systems.fcuPowered===false||s.result)return;
 s.mission.selectedVS=Math.max(-1000,Math.min(1000,(s.mission.selectedVS??0)+direction*200));
}

export function airbusFcu(s){
 const powered=s.systems.fcuPowered!==false&&!s.systems.emergencyPower;
 const q=s.qf32;
 const guided=s.airborne&&!s.landed&&(s.flightDirector||s.autoPilot);
 const route=s.route?.active||airlineNavigationActive(s);
 const final=s.route?.active?s.route.inFinal:s.airline?.phase==='approach';
 const path=guided&&!s.goAround;
 const lateral=path&&(q?q.headingOverride==null:
  s.sichuan||route||final||s.locCaptured||(s.cx780&&s.apprArmed));
 const vertical=path&&(q?q.altitudeOverride==null:
  s.sichuan||s.gsCaptured||(route&&!final)||(s.route?.inFinal&&s.scenario!=='full'));
 const managedSpeed=!s.af447&&s.speedMode==='managed'&&q?.speedOverride==null;
 const heading=q?.headingOverride??s.selectedHeading;
 // The simulator commands m/s through FD/AP. Never substitute actual climb
 // rate. A managed profile owns the vertical axis until it releases it.
 const selected=s.mission?.selectedVS;
 const vs=selected!=null?selected/(60*FT):guided&&!vertical&&!s.af447?s.guidance?.verticalSpeed:null;
 const window=(digits,dot=false)=>({digits:powered?digits:'',dot:powered&&!!dot});
 return {
  powered,
  spd:window(s.af447||managedSpeed?'---':unsigned(q?.speedOverride??s.selectedSpeed,3),managedSpeed),
  hdg:window(lateral?'---':unsigned(((Math.round(heading)%360)+360)%360,3),lateral),
  alt:window(unsigned(q?.altitudeOverride??selectedAltitudeMSLFt(s),5),vertical),
  vs:window(verticalCommand(vs)),
 };
}
