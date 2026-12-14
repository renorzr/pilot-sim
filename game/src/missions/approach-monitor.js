import {FT,KT,RAD,wrap} from '../sim/constants.js';
import {runwayOf} from '../airports/registry.js';

const persistenceSeconds=2;
const labels={lateral:'横向航迹超差',glide:'下滑路径超差',speed:'指示空速超差'};
const axes=Object.keys(labels);
const newAxis=()=>({seconds:0,withinSeconds:0,active:false});

export function approachDeviations(s,speedRange=[s.vapp-5,s.vapp+15]){
 const ias=s.speed*KT;
 return {lateral:Math.abs(s.locDeviation)>=.4,glide:Math.abs(s.glideDeviation)>=.6,
  speed:ias<speedRange[0]||ias>speedRange[1]};
}

export function resetApproachMonitor(s){
 if(!s.approachMonitor)return;
 if(s.warning===approachDeviationWarning(s))s.warning='';
 delete s.approachMonitor;
}

export function monitorApproach(s,dt,deviations,emit){
 const monitor=s.approachMonitor??={lateral:newAxis(),glide:newAxis(),speed:newAxis(),issues:[]};
 const oldIssues=monitor.issues;
 for(const key of axes){
  const axis=monitor[key];
  if(deviations[key]){
   axis.seconds=Math.min(persistenceSeconds,axis.seconds+dt);
   axis.withinSeconds=0;
   if(axis.seconds+1e-6>=persistenceSeconds)axis.active=true;
  }else{
   axis.seconds=0;
   axis.withinSeconds=Math.min(persistenceSeconds,axis.withinSeconds+dt);
   if(axis.withinSeconds+1e-6>=persistenceSeconds)axis.active=false;
  }
 }
 monitor.issues=axes.filter(key=>monitor[key].active).map(key=>labels[key]);
 if(monitor.issues.length&&monitor.issues.join()!==oldIssues.join()){
  monitor.lastAlertAt=s.time;
  emit(s,approachDeviationWarning(s),'','warning');
 }else if(oldIssues.length&&!monitor.issues.length){
  monitor.recoveredAt=s.time;
  emit(s,'进近偏差已恢复','','info');
 }
}

export function approachDeviationWarning(s){
 const issues=s.approachMonitor?.issues;
 if(!issues?.length)return '';
 const list=issues.join(' / ');
 return s.cx780&&s.engines.every(e=>!e.master)?`进近不稳定 · ${list} · 保持滑翔，管理落点`
  :`进近不稳定 · ${list} · 修正，无法稳定则 T 复飞`;
}

export function ordinaryFinal(s){
 const height=(s.y-runwayOf(s).ground)*FT;
 return s.weather.approach&&s.airborne&&!s.landed&&!s.goAround&&s.z>0&&height>=50&&
   s.z<10500&&(s.approachMonitor||s.gsCaptured||height<=1500&&
    Math.abs(s.locDeviation)<.65&&Math.abs(s.glideDeviation)<.85&&Math.abs(wrap(s.airData.groundTrack))<30*RAD);
}
