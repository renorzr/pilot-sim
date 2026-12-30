import {FT,KT,RAD,wrap,clamp} from '../../sim/constants.js';
import {aircraftDefinition} from '../../aircraft/registry.js';
import {airportOf} from '../../airports/registry.js';
import {resetIls} from '../../sim/ils.js';
import {procedure,beamPoint,relativePath} from './path.js';
import {makeGlass,updateGlass} from './glass.js';
import {stormFor,localRain} from './weather.js';

const interceptAltitude=1650;
export function initializeKaiTak(s,round=1){
 const path=procedure(airportOf(s));
 s.kaiTak={path,round,visual:false,handoff:null,leg:null,...makeGlass()};
 Object.assign(s,beamPoint(path,11500,-180),{
  y:aircraftDefinition(s).airframe.referenceHeight+interceptAltitude/FT,
  yaw:path.yaw+5*RAD,speed:153/KT,verticalSpeed:0,previousRA:interceptAltitude,
  phase:'intercept',gates:[],selectedAltitude:interceptAltitude,selectedHeading:path.course+5,
  selectedSpeed:153,speedMode:'selected',autoPilot:true,checkpointLabel:'IGS 13 · 088°'
 });
 resetIls(s);s.apprArmed=true;
 s.weather.storm=stormFor(s.operationsSeed,round,s.time);
 s.weather.wetness=1;
 updateKaiTakWeather(s,0);
}

export function updateKaiTakWeather(s,dt){
 const k=s.kaiTak,w=s.weather;
 Object.assign(w,localRain(w.storm,s,s.time));
 updateGlass(k,w.rain,dt);
}

export function toggleWiper(s){
 if(s.kaiTak)s.kaiTak.wiper=!s.kaiTak.wiper;
}

export function updateKaiTakPath(s,emit){
 const k=s.kaiTak,p=k.path;
 const nav=relativePath(p,s,k.visual);
 k.nav=nav;
 if(!s.goAround&&!k.visual&&s.airborne&&nav.distance<=p.turn+390){
  k.visual=true;k.handoff=s.time;
  k.nav=relativePath(p,s,true);
  const cmd=s.autoPilot;
  s.autoPilot=s.flightDirector=false;
  resetIls(s);
  s.message=kaiTakInstruction(s);s.messageUntil=s.time+6;
  emit(s,s.message,cmd?'Autopilot off':'','action');
 }
}

// A continuous right-hand circuit in beam coordinates. Fly the four legs
// with normal track guidance, retaining actual attitude and configuration.
export function startKaiTakReturn(s){
 const k=s.kaiTak;
 k.leg='climb';k.visual=false;
 s.weather.storm.escape=s.time;
 s.goAroundHeading=k.path.yaw+90*RAD;
 s.selectedAltitude=Math.max(interceptAltitude,Math.ceil((s.goAroundStartAltitude+650)/100)*100);
 s.selectedSpeed=165;s.speedMode='selected';
}

export function updateKaiTakReturn(s,checkpoint){
 const k=s.kaiTak,p=k.path,{distance,cross}=k.nav;
 const turnRadius=clamp(s.airData.groundSpeed**2/4.2,1250,2550);
 if(k.leg==='climb'&&cross>6100-turnRadius&&s.positiveClimbCalled)k.leg='downwind';
 if(k.leg==='downwind'&&distance>13200-turnRadius)k.leg='base';
 if(k.leg==='base'&&cross<turnRadius)k.leg='intercept';
 const heading={climb:90,downwind:180,base:270,intercept:360}[k.leg];
 s.goAroundHeading=wrap(p.yaw+heading*RAD);
 if(k.leg!=='intercept')return;
 s.goAroundHeading=p.yaw-clamp(Math.atan2(cross,2000),-.32,.32);
 if(Math.abs(wrap(s.airData.groundTrack-p.yaw))>20*RAD||Math.abs(cross)>520||distance<9500)return;
 k.leg=null;k.round++;k.handoff=null;
 s.weather.storm=stormFor(s.operationsSeed,k.round,s.time);
 s.mission.goAroundCount=k.round-1;
 s.goAround=false;s.phase='intercept';s.apprArmed=true;
 s.selectedHeading=p.course;s.selectedSpeed=153;
 s.positiveClimbCalled=false;s.gates=[];s.unstableSeconds=0;s.spokenHeights=[];
 s.previousRA=(s.y-aircraftDefinition(s).airframe.referenceHeight)*FT;
 if(s.touchAndGo)s.touchAndGo.active=false;
 updateKaiTakWeather(s,0);
 checkpoint(s,'IGS 13 · 088°');
}

export function kaiTakInstruction(s){
 const k=s.kaiTak;
 if(s.goAround)return !s.autoPilot||!s.autoThrust?'复飞 · 正爬升后 A 接通 CMD，U 接通自动油门':'沿 FD 右转返场 · 保持襟翼 30 和起落架放下';
 if(s.alerts?.items.some(a=>a.key==='windshear'&&a.level==='warning'))return 'WINDSHEAR · TOGA 复飞';
 if(!k.visual)return 'IGS 088° · 棋盘山前 CMD 断开，准备手飞右转';
 if(!s.systems.visualReferences||Math.abs(k.nav.cross)>240)return '目视参考不足或偏离航迹 · TOGA 复飞';
 return k.nav.distance>k.path.tangent?'手飞 · 沿弧形灯右转约 47° 对正 13':'手飞 · 对正 13，30 ft 拉平收油';
}
