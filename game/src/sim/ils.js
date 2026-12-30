import {FT,G,KT,RAD,RUNWAY,clamp,wrap} from './constants.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {runwayOf} from '../airports/registry.js';
import {lateralPerformance} from './lateral-guidance.js';
import {speedLimitedDescent} from './flight-envelope.js';

export const glideGradient=s=>Math.tan((runwayOf(s).navigation?.glideSlopeDeg??3)*RAD);
// z is distance along the runway centreline to the threshold, in metres.
export const approachAltitude=(z,reference=RUNWAY.ground,airport)=>
 reference+(runwayOf(airport).navigation?.thresholdCrossingM??15.24)+glideGradient(airport)*z;
export const approachFrame=s=>s.kaiTak?.nav??{cross:s.x,distance:s.z,yaw:0};
export function finalTrack(s){
 const {cross,distance,yaw}=approachFrame(s);
 return yaw+clamp(-Math.atan2(cross,Math.max(distance*.35,600)),-25*RAD,25*RAD);
}

export function resetIls(s){
 s.apprArmed=s.locCaptured=s.gsCaptured=s.gsCaptureEligible=false;
 s.ilsCapture=null;
}

export function observeIls(s,dt,emit){
 if(!s.airborne||s.landed||!s.apprArmed)return;
 const a=s.airData,signals=s.systems.ils,c=s.ilsCapture??={loc:0,gs:0,locLoss:0,gsLoss:0,reason:''};
 const {cross,distance,yaw}=approachFrame(s);
 const track=wrap(a.groundTrack-yaw),angle=Math.abs(track),forward=a.groundSpeed*Math.cos(track);
 const gradient=glideGradient(s),vs=-forward*gradient,closure=s.verticalSpeed-vs;
 const roll=lateralPerformance(s),bank=Math.min(18*RAD,roll.bank*.8);
 const radius=a.groundSpeed**2/(G*Math.tan(Math.max(bank,.001)));
 const settle=roll.rollLag+(bank+Math.abs(s.roll))/roll.rollRate;
 const turnDistance=radius*Math.sin(angle)+a.groundSpeed*settle;
 const turnOffset=Math.sign(track)*(radius*(1-Math.cos(angle))+Math.abs(a.groundSpeed*Math.sin(track))*settle);
 const beam=Math.max(90,(distance-turnDistance+runwayOf(s).length)*.026);
 const height=(s.y-aircraftDefinition(s).airframe.referenceHeight)*FT;
 const signal=signals.localizer&&distance>0&&distance<34000&&Math.abs(s.locDeviation)<2;
 const slopeSignal=signals.glideSlope&&distance>0&&distance<26000;
 const windOk=Math.abs(a.wind.x*Math.cos(yaw)+a.wind.z*Math.sin(yaw))<a.horizontal*.9;
 const speedOk=s.speed*KT<=Math.min(245,aircraftDefinition(s).operations.arrivalSpeedKt+25);
 const usableTurn=bank>=5*RAD&&windOk&&distance>turnDistance+1400;
 const converging=Math.abs(cross)<beam*.65||cross*Math.sin(track)<0;
 const fitsBeam=Math.abs(cross+turnOffset)<=beam;
 const locReady=signal&&Math.abs(s.locDeviation)<.75&&forward>20&&angle<25*RAD&&converging&&fitsBeam&&usableTurn&&speedOk;
 const gsReady=slopeSignal&&s.locCaptured&&Math.abs(s.locDeviation)<.60&&angle<12*RAD&&s.gsCaptureEligible&&
  s.glideDeviation>=-.22&&s.glideDeviation<=.14&&closure>.15&&speedOk&&distance>4100&&vs>=-6.5&&speedLimitedDescent(s,vs)<=vs+.35;

 if(s.locCaptured){
  const outside=Math.abs(s.locDeviation)>1.15||angle>42*RAD||!windOk;
  c.locLoss=outside?c.locLoss+dt:0;
  if(!signals.localizer||c.locLoss>=3){
   s.locCaptured=s.gsCaptured=s.gsCaptureEligible=false;
   c.loc=c.gs=c.locLoss=c.gsLoss=0;c.reason='LOC 跟踪丢失 · 重新切入或复飞';
   emit(s,c.reason,'','warning');return;
  }
 }else{
  c.loc=locReady?c.loc+dt:0;
  if(c.loc>=1){s.locCaptured=true;emit(s,'LOC 截获 · 航向道已建立');}
 }
 if(s.glideDeviation<-.06)s.gsCaptureEligible=true;
 if(s.glideDeviation>.16)s.gsCaptureEligible=false;
 if(s.gsCaptured){
  const outside=height>150&&(Math.abs(s.glideDeviation)>1.25||s.glideDeviation>.5&&speedLimitedDescent(s,vs)>vs+1.4);
  c.gsLoss=outside?c.gsLoss+dt:0;
  if(!signals.glideSlope||c.gsLoss>=3){
   s.gsCaptured=s.gsCaptureEligible=false;c.gs=c.gsLoss=0;
   c.reason='G/S 跟踪丢失 · 重新切入或复飞';emit(s,c.reason,'','warning');return;
  }
 }else{
  c.gs=gsReady?c.gs+dt:0;
  if(c.gs>=.8){s.gsCaptured=true;emit(s,'G/S 截获 · 跟随下滑道');}
 }
 c.reason=!signals.localizer||!signals.glideSlope?'ILS 信号失效':
  s.gsCaptured?'':!speedOk?'进近速度过高 · 提前减速':
  !s.locCaptured?(distance<=turnDistance+1400?'LOC 截获距离不足 · 延长航迹或复飞':
    !signal?'等待进入 LOC 信号范围':
    !usableTurn||!converging||!fitsBeam||angle>=25*RAD?'LOC 切入角度或偏差过大 · 修正航迹':'等待 LOC 截获'):
  s.glideDeviation>.14?'高于下滑道 · 延长航迹或复飞':
  distance<=4100||vs< -6.5||speedLimitedDescent(s,vs)>vs+.35?'G/S 截获余量不足 · 延长航迹或复飞':'保持许可高度，从下方截获下滑道';
}
