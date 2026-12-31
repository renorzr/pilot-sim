import {beamPoint} from './history/kai-tak/path.js';
import {radarReturns} from './history/kai-tak/radar.js';
import {taxiRange} from './missions/taxi-speed.js';
import {highLiftStatus} from './sim/configuration.js';
import {routeTarget} from './missions/route.js';
import {indicatedAirspeed,indicatedSpeedValid} from './sim/air-data-sensors.js';
import {flightLimits} from './sim/flight-envelope.js';
import{sichuanNdProjection}from'./history/sichuan/navigation.js';
import {altitudeMSLFt} from './sim/altitude.js';
import {SHUANGLIU}from'./airports/registry.js';
import {escapeRoute,msl}from'./history/sichuan/geometry.js';
import {surfaceHeight}from'./terrain/heightfield.js';
import {QF32_RUNWAY,holdingPoints,returnPoints,qf32Navigation}from'./history/qf32/geometry.js';
import {aircraftDefinition} from './aircraft/registry.js';
import {groundActive,groundRoute,departureOf,remainingTaxiDistance} from './missions/ground.js';
import {effectivePathPoints,pathSolution,legOrigin} from './missions/navigation-path.js';
import {airlineNavigationActive,airlineTarget} from './missions/airline-navigation.js';
import {terrainRadioAltitude} from './terrain/heightfield.js';
import {glideInfo} from './missions/expanded.js';
import {windReadout} from './sim/weather.js';
import { useLayoutEffect, useRef } from 'react';
import {t} from './i18n/index.js';
import {airportOf,runwayOf,runwayHeading} from './airports/registry.js';
import {useLanguage} from './i18n/hooks.js';
import {selectedHistoricalRunway} from './history/navigation.js';
import {eventProject,eventRunwayStrips} from './history/event-world.js';
import {US1549_PROFILE} from './history/us1549-profile.js';
import {clamp,KT,FT,NM,targetSpeed,minimumSelectableSpeed} from './flight.js';
const DEG=180/Math.PI;
const green='#7de862', white='#e2eaf1', muted='#9aabbc', yellow='#f6d64a';
function text(c,value,x,y,size=17,color=white,align='left',weight=500) {
  c.font=`${weight} ${size}px "SFMono-Regular",Consolas,"Liberation Mono",monospace`;
  c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.fillText(t(value),x,y);
}
function line(c,x1,y1,x2,y2,color=white,width=1) {c.beginPath();c.strokeStyle=color;c.lineWidth=width;c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
function polygon(c,points,color) {c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=color;c.fill();}
export function Canvas({className,label,width,height,state,draw,minDpr=1,zoom=false}) {
  const language=useLanguage();
  const ref=useRef();
  const paint=useRef();
  // Use the original coordinate system even when a large display exceeds
  // the authored resolution. Observe only the one enlarged canvas.
  useLayoutEffect(()=>{
    const el=ref.current;
    paint.current=()=>{
      const dpr=Math.min(Math.max(window.devicePixelRatio||1,minDpr),2);
      const scale=zoom?Math.max(1,el.clientWidth/width,el.clientHeight/height):1;
      el.width=Math.ceil(width*scale*dpr);
      el.height=Math.ceil(height*scale*dpr);
      const c=el.getContext('2d');
      c.scale(el.width/width,el.height/height);
      draw(c,state,width,height);
    };
    paint.current();
  },[state,width,height,draw,language,minDpr,zoom]);
  useLayoutEffect(()=>{
    if(!zoom)return;
    const observer=new ResizeObserver(()=>paint.current());
    observer.observe(ref.current);
    return ()=>observer.disconnect();
  },[zoom]);
  return <canvas ref={ref} className={className} role="img" aria-label={label}/>;
}
export function pfd(c,s,w,h,boeing=false) {
  c.fillStyle='#080f16';c.fillRect(0,0,w,h);
  const publishedDeparture=s.airline?.navigation?.kind==='departure'&&s.airline.navigation.procedure;
  const taxi=s.levelId==='taxi',valid=taxi||indicatedSpeedValid(s);
  const speed=Math.round(taxi?s.airData.groundSpeed*KT:indicatedAirspeed(s)*1.94384),alt=Math.round(altitudeMSLFt(s));
  const route=s.route?.active,glide=s.mission?.kind==='dual-glide'&&s.mission.triggered;
  const vs=Math.round(s.verticalSpeed*196.85/10)*10;
  text(c,s.thrustMode,10,13,12,green);text(c,s.kaiTak?.visual?'VIS':s.af447?'ALTN LAW':glide?'GLIDE':s.goAround?'SRS':s.gsCaptured?'G/S':(route&&!s.route.inFinal||airlineNavigationActive(s))?'PATH':'ALT',145,13,13,green);text(c,s.kaiTak?.visual?'MANUAL':s.af447?'MANUAL':s.lateralControl?.windFeasible===false?'UNABLE':s.goAround?'GA TRK':s.locCaptured?'LOC':route?(s.route.inFinal?'NAV':routeTarget(s).mode):airlineNavigationActive(s)?airlineTarget(s).mode:s.airline?.phase==='approach'?'NAV':'HDG',218,13,13,green);text(c,s.autoPilot?(boeing?'CMD':'AP1'):'AP OFF',w-12,13,12,s.autoPilot?green:muted,'right');
  text(c,s.af447?'SPD UNRELIABLE':'SPD '+Math.round(targetSpeed(s)),10,33,12,'#79d3f6');text(c,'V/S '+(vs>0?'+':'')+vs,166,33,12,white);text(c,(s.af447?'PROT LOST':s.flightDirector?'FD ':'')+(s.autoThrustActive?(boeing?'A/T':'A/THR'):'')+(s.guidance.limited?' LIM':''),w-12,33,12,muted,'right');
  if(s.apprArmed&&(!s.locCaptured||!s.gsCaptured))text(c,[!s.locCaptured?'LOC':null,!s.gsCaptured?'G/S':null].filter(Boolean).join(' / ')+' ARM',148,33,10,'#79d3f6','right');
  const left=81,right=w-81,top=49,bottom=h-43,cx=w/2,cy=(top+bottom)/2;
  c.save();c.beginPath();c.rect(left,top,right-left,bottom-top);c.clip();
  c.translate(cx,cy);c.rotate(-s.roll);c.translate(0,s.pitch*DEG*4.2);
  c.fillStyle='#126ec3';c.fillRect(-600,-1000,1200,1000);
  c.fillStyle='#78583a';c.fillRect(-600,0,1200,1000);
  line(c,-600,0,600,0,'#e2edf5',2);
  for(let angle=-30;angle<=30;angle+=5) {
    if(angle===0)continue;
    const y=-angle*4.2,length=angle%10===0?64:32;
    line(c,-length/2,y,length/2,y,'#f4f8fb',angle%10===0?1.5:1);
    if(angle%10===0) {text(c,Math.abs(angle),-length/2-15,y,15,white,'right');text(c,Math.abs(angle),length/2+15,y,15);}
  }
  c.restore();
  polygon(c,[[cx-5,top+1],[cx+5,top+1],[cx,top+10]],white);
  for(const a of [-60,-30,-20,-10,0,10,20,30,60]) {
    const rad=a/DEG;const r=100;
    line(c,cx+Math.sin(rad)*r,top+110-Math.cos(rad)*r,cx+Math.sin(rad)*(r+7),top+110-Math.cos(rad)*(r+7),white,1.5);
  }
  if(s.flightDirector&&!s.kaiTak?.visual&&s.airborne){const dx=clamp((s.guidance.roll-s.roll)/.25,-1,1)*65,dy=clamp((s.guidance.pitch-s.pitch)/.10,-1,1)*65;line(c,cx+dx,cy-54,cx+dx,cy+54,'#68ef79',2);line(c,cx-65,cy-dy,cx+65,cy-dy,'#68ef79',2);}
  polygon(c,[[cx,cy-9],[cx-11,cy+9],[cx+11,cy+9]],yellow);
  line(c,cx-69,cy,cx-20,cy,yellow,4);line(c,cx+20,cy,cx+69,cy,yellow,4);
  line(c,cx-20,cy,cx-20,cy+8,yellow,4);line(c,cx+20,cy,cx+20,cy+8,yellow,4);
  // The speed and altitude tapes move continuously with the simulation.
  text(c,taxi?'GS':'空速',35,53,16,white,'center');text(c,'KT',35,73,12,muted,'center');
  text(c,'海拔',w-34,53,16,white,'center');text(c,'FT',w-34,73,12,muted,'center');
  c.save();c.beginPath();c.rect(2,88,75,h-103);c.clip();
  if(valid){
    const speedStart=Math.floor((speed-50)/10)*10;
    for(let v=speedStart;v<speed+65;v+=10){if(v<0)continue;const y=cy-(v-speed)*3.1;line(c,63,y,74,y,muted);text(c,v,57,y,16,white,'right');}
    if(!taxi){
      const vls=s.af447?0:minimumSelectableSpeed(s),vmax=flightLimits(s).maxKt;
      line(c,7,cy-(vls-speed)*3.1,7,cy+140,'#e9ad52',4);
      line(c,7,cy-140,7,cy-(vmax-speed)*3.1,'#e97871',4);
      const targetY=cy-(targetSpeed(s)-speed)*3.1;
      if(!s.af447)polygon(c,[[74,targetY],[65,targetY-5],[65,targetY+5]],'#79d3f6');
    }
  }
  c.restore();
  c.save();c.beginPath();c.rect(w-77,88,75,h-103);c.clip();
  const step=alt>1000?200:100;
  for(let v=Math.floor((alt-500)/step)*step;v<=alt+600;v+=step){if(v<0)continue;const y=cy-(v-alt)*.28;line(c,w-74,y,w-64,y,muted);text(c,v.toLocaleString('en-US'),w-60,y,15);}
  c.restore();
  c.fillStyle='#0c1721';c.strokeStyle=white;c.lineWidth=1.5;
  c.beginPath();c.moveTo(12,cy-18);c.lineTo(63,cy-18);c.lineTo(76,cy);c.lineTo(63,cy+18);c.lineTo(12,cy+18);c.closePath();c.fill();c.stroke();
  text(c,valid?speed:'SPD INVALID',40,cy,valid?26:10,white,'center',600);
  c.fillStyle='#0c1721';
  c.beginPath();c.moveTo(w-12,cy-18);c.lineTo(w-63,cy-18);c.lineTo(w-76,cy);c.lineTo(w-63,cy+18);c.lineTo(w-12,cy+18);c.closePath();c.fill();c.stroke();
  text(c,alt,w-40,cy,23,white,'center',600);
  if(s.mode==='landing'&&!s.goAround&&(s.kaiTak?!s.kaiTak.visual:runwayOf(s).navigation?.igsMagneticDeg==null)&&s.systems.ils.localizer&&s.systems.ils.glideSlope&&s.mission?.kind!=='dual-glide'){for(const dx of[-60,-30,0,30,60]){c.beginPath();c.strokeStyle=muted;c.arc(cx+dx,h-24,2,0,Math.PI*2);c.stroke();}const lx=cx-clamp(s.locDeviation,-1.2,1.2)*60;polygon(c,[[lx,h-30],[lx+5,h-24],[lx,h-18],[lx-5,h-24]],'#ef91ed');for(const dy of[-60,-30,0,30,60]){c.beginPath();c.strokeStyle=muted;c.arc(right-10,cy+dy,2,0,Math.PI*2);c.stroke();}const gy=cy+clamp(s.glideDeviation,-1.2,1.2)*60;polygon(c,[[right-15,gy],[right-10,gy-5],[right-5,gy],[right-10,gy+5]],'#ef91ed');}
  text(c,'RUD '+Math.round(s.controls.rudderApplied*100)+'%',12,h-6,10,muted);
  text(c,'β '+(s.airData.beta*DEG).toFixed(1)+'°',w-12,h-6,10,Math.abs(s.airData.beta)>.08?'#ffbf78':muted,'right');
  text(c,'RA '+Math.round(terrainRadioAltitude(s)*FT)+' FT',cx,h-6,11,terrainRadioAltitude(s)*FT<100?'#f6d64a':white,'center');
  if(!boeing&&s.mission?.kind==='windshear'&&s.mission.triggered&&!s.mission.clear)text(c,'WINDSHEAR',cx,top+40,18,'#ff6b67','center',700);
  if(s.historical)text(c,'RIVER VISUAL',cx,top+39,16,'#79d3f6','center',700);
  else if(!s.af447&&!s.systems.ils.localizer)text(c,'ILS LOST',cx,top+39,16,'#ffbf78','center',700);
  if(s.systems.thrustLocked)text(c,'THR LK',cx,top+39,16,'#ffbf78','center',700);
  if(s.terrain?.level)text(c,s.terrain.level===2?'PULL UP':'TERRAIN',cx,cy+76,21,s.terrain.level===2?'#ff7368':'#ffce85','center',700);
  if(s.flightEnvelope?.conditions.length)text(c,s.flightEnvelope.conditions[0].label.split(' · ')[0],cx,top+65,18,s.flightEnvelope.conditions[0].level==='warning'?'#ff8c80':'#ffce85','center',700);
  if(s.stallWarning?.level){const active=s.stallWarning.active;c.fillStyle=active?'#741c22':'#49331a';c.fillRect(cx-69,cy+37,138,29);text(c,active?'STALL':'HIGH AOA',cx,cy+52,22,active?'#ff9a91':'#ffce85','center',700);}
  const shear=boeing&&s.alerts?.items.find(v=>v.label==='WINDSHEAR');
  if(shear){
    c.fillStyle=shear.level==='warning'?'#500910':'#432d09';c.fillRect(cx-80,top+23,160,30);
    text(c,'WINDSHEAR',cx,top+38,23,shear.level==='warning'?'#ff6960':'#ffbd40','center',700);
  }
  text(c,s.af447?'A330-203':s.levelId==='taxi'?'GS '+taxiRange:s.levelId==='handling'||s.levelId==='energy'?'IAS 200':s.mode==='takeoff'?'VR '+(s.ural178?166:aircraftDefinition(s).operations.rotationSpeedKt):'VAPP '+s.vapp,left+5,top+14,11,'#79d3f6');
}
export function heading(c,s,w,h) {
  if(s.af447){c.fillStyle='#080f16';c.fillRect(0,0,w,h);text(c,'AF447 / ATLANTIC',12,22,16);text(c,'MANUAL / ALTN LAW',12,50,14,yellow);text(c,Math.round(((s.yaw*DEG+270)%360+360)%360)+'°',w/2,h/2,30,green,'center');text(c,'NO ILS',12,h-24,14,muted);return;}
  if(s.sichuan){sichuanNavigationDisplay(c,s,w,h);return;}
  if(s.qf32){qf32NavigationDisplay(c,s,w,h);return;}
  if(s.historical){historicalNavigation(c,s,w,h);return;}
  if(groundActive(s)){groundNavigation(c,s,w,h);return;}
  c.fillStyle='#080f16';c.fillRect(0,0,w,h);
  const runway=runwayOf(s),airlineNav=airlineNavigationActive(s)?s.airline.navigation:null;
  const igs=runway.navigation?.igsMagneticDeg,k=s.kaiTak;
  const magnetic=runwayHeading(s)-(k?.path.variation??0),distance=k?.nav.distance??s.z;
  text(c,igs!=null?'IGS '+runway.id:airlineNav?'导航 · 航班航路':s.route?.active?'导航 · 训练航线':s.mission?.kind==='dual-glide'?'导航 · 滑翔':`导航 · ILS ${runway.id}`,12,22,15);text(c,String(Math.round((magnetic+s.yaw*DEG+360)%360)).padStart(3,'0')+'°',w-12,22,17,green,'right');
  const cx=w/2,py=243,range=airlineNav?20:s.route?.active?12:distance/NM>5?12:5,scale=190/range;
  function map(x,z){const dx=x-s.x,dz=s.z-z;return[cx+(dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw))/NM*scale,py-(dx*Math.sin(s.yaw)+dz*Math.cos(s.yaw))/NM*scale];}
  c.save();c.beginPath();c.rect(8,45,w-16,218);c.clip();
  if(k){
    radarReturns(s,range*NM,(x,z,v)=>{
      const [u,b]=map(x,z);
      c.fillStyle=v>.76?'#ed3a36':v>.47?'#ebbc22':'#12994d';
      c.fillRect(u-2,b-2,5,5);
    });
  }
  for(const r of [95,190]){c.beginPath();c.strokeStyle='#30414d';c.lineWidth=1;c.arc(cx,py,r,Math.PI,Math.PI*2);c.stroke();}
  for(const x of [cx-70,cx,cx+70])line(c,x,48,x,258,'#172b37');
  // The historical offset approach turns onto final by visual reference.
  // Plot the lead-in arc and omit the straight-in ILS deviations.
  if(igs!=null){
    if(k){
      const far=beamPoint(k.path,22000);
      c.setLineDash([5,4]);
      line(c,...map(far.x,far.z),...map(k.path.x,k.path.z),s.locCaptured?green:'#d785de',1.5);
      c.setLineDash([]);
    }
    const lights=airportOf(s).scenery.lights;
    let previous=map(0,0);
    for(const p of lights){
      const next=map(p.x,p.z);
      line(c,...previous,...next,'#d785de',2);
      previous=next;
    }
  }else{
    c.setLineDash([5,4]);const from=map(0,24000),to=map(0,0);line(c,...from,...to,s.locCaptured?'#84d993':'#d785de',1.5);c.setLineDash([]);
  }
  const rw0=map(0,0),rw1=map(0,-runway.length);line(c,...rw0,...rw1,white,5);text(c,'RW'+runway.id,rw0[0]+10,rw0[1],12,white);
  if(igs==null)for(const[z,label]of [[s.airline?.navigation.joinDistance??18500,'IF'],[10000,'FAP'],[3700,'2 NM']]){const p=map(0,z);polygon(c,[[p[0],p[1]-4],[p[0]+4,p[1]],[p[0],p[1]+4],[p[0]-4,p[1]]],'#cf8bdb');text(c,label,p[0]+9,p[1],10,muted);}
  if(s.route?.active){const points=[s.route.origin,...s.route.points];for(let i=0;i<points.length-1;i++){const path=points[i+1].arc?.path??[points[i],points[i+1]];
    for(let j=1;j<path.length;j++)line(c,...map(path[j-1].x,path[j-1].z),...map(path[j].x,path[j].z),'#687d91',2);
    const p=map(points[i+1].x,points[i+1].z);text(c,String(i+1),p[0]+6,p[1],11,s.route.visited?.includes(i)?'#7de862':'#79d3f6');}}
  if(airlineNav){const ps=[airlineNav.origin,...airlineNav.points];for(let i=1;i<ps.length;i++){const point=ps[i];c.setLineDash(point.simulated||point.kind==='altitude'?[5,4]:[]);const planned=point.arc?.path||[legOrigin(airlineNav,i-1),point];for(let j=1;j<planned.length;j++)line(c,...map(planned[j-1].x,planned[j-1].z),...map(planned[j].x,planned[j].z),'#687d91',2);c.setLineDash([]);const p=map(point.x,point.z);if(!['altitude','vector'].includes(point.kind))text(c,point.id||(point.kind==='handoff'?'EXIT':String(i)),p[0]+6,p[1],10,airlineNav.visited?.includes(i-1)?'#7de862':'#79d3f6');}}
  if(airlineNav||s.route?.active){const n=airlineNav||s.route,ps=effectivePathPoints(s,n),solution=pathSolution(s,n);c.setLineDash(solution.headingMode?[6,4]:[]);for(let i=1;i<ps.length;i++)line(c,...map(ps[i-1].x,ps[i-1].z),...map(ps[i].x,ps[i].z),'#79d3f6',2.5);c.setLineDash([]);}
  if(s.goAround){const p=map(s.x+Math.sin(s.goAroundHeading)*8000,s.z-Math.cos(s.goAroundHeading)*8000);c.setLineDash([5,3]);line(c,cx,py,...p,'#79d3f6',2);c.setLineDash([]);}
  polygon(c,[[cx,py-13],[cx-9,py+8],[cx,py+3],[cx+9,py+8]],yellow);
  c.restore();text(c,range+' NM',14,60,11,muted);
  text(c,'GS '+Math.round(s.airData.groundSpeed*KT)+' / TAS '+Math.round(s.airData.tas*KT),w-12,60,10,white,'right');
  if(k)text(c,'WXR · '+k.round,14,77,11,green);
  const localWind=windReadout(s.airData.wind,magnetic);
  text(c,'WIND '+Math.round(localWind.directionDeg)+'° / '+Math.round(localWind.speedKt)+' KT',w-12,77,10,s.airData.disturbanceStrength>.045?'#ffbf78':muted,'right');
  if(Math.abs(localWind.verticalFpm)>30)text(c,'W/V '+Math.round(localWind.verticalFpm)+' FT/MIN',w-12,93,10,'#ffbf78','right');
  const drift=s.airData.groundTrack-s.yaw;line(c,cx,py,cx+Math.sin(drift)*35,py-Math.cos(drift)*35,'#79d3f6',1);
  line(c,12,271,w-12,271,'#2c3b47');
  text(c,'DIST',14,289,10,muted);text(c,distance>0?(distance/NM).toFixed(1)+' NM':s.landed?'滑跑':'跑道上空',w-14,289,16,green,'right');
  if(k&&!k.visual&&!s.goAround)text(c,'IGS 088°   LOC '+s.locDeviation.toFixed(2)+'  G/S '+s.glideDeviation.toFixed(2),14,309,11,green);
  else if(s.terrain?.level)text(c,'TERR '+Math.round(s.terrain.clearanceFt)+' FT / '+(s.terrain.timeToImpact?`${s.terrain.timeToImpact} S`:'AHEAD'),14,309,12,s.terrain.level===2?'#ff7368':'#ffce85');
  else if(s.mission?.kind==='dual-glide'){const reach=glideInfo(s);text(c,'估算可达 '+(reach.range/1000).toFixed(1)+' km',14,309,11,reach.margin>=0?green:'#ffbf78');}
  else if(airlineNav){const t=airlineTarget(s);text(c,`${t.name} / ${Math.round(t.altitude+(airlineNav.elevationFt||0))} FT${airlineNav.procedure?' MSL':''}`,14,309,10,'#79d3f6');}
  else if(s.route?.active)text(c,`${s.route.points[s.route.index].name} / ${Math.round(s.route.targetAltitude)} FT`,14,309,10,'#79d3f6');
  else if(igs!=null)text(c,'IGS '+String(igs).padStart(3,'0')+'°  /  VISUAL',14,309,11,muted);
  else{ text(c,s.systems.ils.localizer?'LOC '+s.locDeviation.toFixed(2):'LOC --',14,309,10,Math.abs(s.locDeviation)<.4?green:'#ffbf78');text(c,s.systems.ils.glideSlope?'G/S '+s.glideDeviation.toFixed(2):'G/S --',w-14,309,10,Math.abs(s.glideDeviation)<.6?green:'#ffbf78','right');}
}
const sichuanTerrainMap=new Map();
function sichuanNavigationDisplay(c,s,w,h){
 const p=sichuanNdProjection(s,w,h),n=p.navigation,{map,scale,cx,cy,radius}=p;
 c.fillStyle='#080f16';c.fillRect(0,0,w,h);text(c,'ZUUU / RW02R',10,18,12);text(c,'RNG '+p.range/1000+' KM',w-10,18,11,muted,'right');
 text(c,'NEXT '+n.code+' '+(n.distance/1000).toFixed(1)+' KM',10,36,11,yellow);text(c,String(Math.round((SHUANGLIU.runway.heading+s.yaw*DEG+360)%360)).padStart(3,'0')+'°',w-10,36,12,green,'right');
 const grid=p.range/16,qx=Math.round(s.x/grid)*grid,qz=Math.round(s.z/grid)*grid,key=[w,h,p.range,qx,qz].join(':'),margin=20;
 if(!sichuanTerrainMap.has(key)){
  const layer=document.createElement('canvas');layer.width=w+margin*2;layer.height=h+margin*2;const q=layer.getContext('2d');
  // Keep the selected range fixed while caching terrain; snapping cannot change scale.
  const angle=SHUANGLIU.runway.heading/DEG,co=Math.cos(angle),si=Math.sin(angle);
  for(let y=0;y<layer.height;y+=6)for(let x=0;x<layer.width;x+=6){const east=(x-margin-cx)/scale,south=(y-margin-cy)/scale,px=qx+east*co+south*si,pz=qz-east*si+south*co,geo=SHUANGLIU.unproject(px,pz);if(geo.longitude<102.35||geo.longitude>104.65||geo.latitude<29.65||geo.latitude>31.45)continue;const m=surfaceHeight(px,pz,'shuangliu')+SHUANGLIU.elevationM;q.fillStyle=m>5000?'#595a53':m>3500?'#484a35':m>2000?'#353e2c':'#162d22';q.fillRect(x,y,6,6);}
  sichuanTerrainMap.set(key,layer);if(sichuanTerrainMap.size>4)sichuanTerrainMap.delete(sichuanTerrainMap.keys().next().value);
 }
 c.save();c.beginPath();c.arc(cx,cy,radius+2,0,Math.PI*2);c.clip();const cached=map(qx,qz);c.drawImage(sichuanTerrainMap.get(key),cached.x-cx-margin,cached.y-cy-margin);
 c.strokeStyle='#60766d';c.lineWidth=.6;for(const r of[radius/2,radius]){c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.stroke();}
 c.strokeStyle='#c58af2';c.lineWidth=1.4;c.beginPath();escapeRoute.forEach((v,i)=>{const a=map(v.x,v.z);i?c.lineTo(a.x,a.y):c.moveTo(a.x,a.y);});const runway=map(0,0);c.lineTo(runway.x,runway.y);c.stroke();
 escapeRoute.forEach((v,i)=>{const a=map(v.x,v.z),active=i===n.index;c.fillStyle=active?'#f3c98a':'#ac89d7';c.fillRect(a.x-2,a.y-2,4,4);if(active||i===escapeRoute.length-1)text(c,i===escapeRoute.length-1?'IF02R':i===2?'CZH':i===3?'APP':'EXIT',a.x+5,a.y-4,9,active?yellow:muted);});
 const far=map(0,-SHUANGLIU.runway.length);c.strokeStyle='#e2e8de';c.lineWidth=Math.max(2.5,SHUANGLIU.runway.width*scale);c.beginPath();c.moveTo(runway.x,runway.y);c.lineTo(far.x,far.y);c.stroke();c.fillStyle=green;c.fillRect(runway.x-2,runway.y-2,4,4);text(c,'ZUUU 02R',runway.x+7,runway.y+10,10,green);
 c.save();c.translate(cx,cy);c.rotate(s.yaw+SHUANGLIU.runway.heading/DEG);c.strokeStyle='#79d3f6';c.lineWidth=2;c.beginPath();c.moveTo(-5,5);c.lineTo(0,-7);c.lineTo(5,5);c.stroke();c.restore();c.restore();
 text(c,'N',cx,cy-radius-4,10,muted,'center');text(c,Math.round(msl(s))+' M MSL',10,h-10,11,green);text(c,'APT '+(n.airportDistance/1000).toFixed(1)+' KM',w-10,h-10,11,muted,'right');
}
function qf32NavigationDisplay(c,s,w,h){
 c.fillStyle='#080f16';c.fillRect(0,0,w,h);const q=s.qf32,n=qf32Navigation(s);text(c,'QF32 / CHANGI 20C',12,22,14);text(c,String(Math.round((runwayHeading(s)+s.yaw*DEG+360)%360)).padStart(3,'0')+'°',w-12,22,17,green,'right');
 const scale=190/(q.stage==='approach'?Math.max(10000,n.distance*1.3):45000),cx=w/2,py=h-42,map=p=>{const dx=p.x-s.x,dz=s.z-p.z;return[cx+(dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw))*scale,py-(dx*Math.sin(s.yaw)+dz*Math.cos(s.yaw))*scale];};
 c.save();c.beginPath();c.rect(8,42,w-16,h-70);c.clip();
 const path=['return','approach'].includes(q.stage)?returnPoints:[...holdingPoints,holdingPoints[0]];c.strokeStyle='#a46ade';c.lineWidth=2;c.beginPath();path.forEach((p,i)=>{const[x,y]=map(p);if(i)c.lineTo(x,y);else c.moveTo(x,y);});c.stroke();
 const a=map(QF32_RUNWAY.a),b=map(QF32_RUNWAY.b);line(c,...a,...b,green,5);text(c,'20C',a[0]+9,a[1],12,green);c.restore();polygon(c,[[cx,py-10],[cx-7,py+6],[cx,py+2],[cx+7,py+6]],white);text(c,'GS '+Math.round(s.airData.groundSpeed*KT)+' KT',12,h-12,11,green);text(c,s.autoPilot?'AP / CREW':'MANUAL',w-12,h-12,11,muted,'right');
}
function historicalNavigation(c,s,w,h){
 c.fillStyle='#080f16';c.fillRect(0,0,w,h);const target=selectedHistoricalRunway(s);text(c,target?target.airport+' '+target.id+' / VISUAL':s.historical.manualTarget==='free'?'FREE / GLIDE':'HUDSON / VISUAL',12,22,14);text(c,String(Math.round((runwayHeading(s)+s.yaw*DEG+360)%360)).padStart(3,'0')+'°',w-12,22,17,green,'right');
 const cx=w/2,cy=h*.75,scale=h*.6/18000,map=p=>{const dx=p.x-s.x,dz=s.z-p.z;return[cx+(dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw))*scale,cy-(dx*Math.sin(s.yaw)+dz*Math.cos(s.yaw))*scale];};
 c.save();c.beginPath();c.rect(8,40,w-16,h-68);c.clip();const river=US1549_PROFILE.riverTargets.map(p=>map(eventProject(...p)));
 for(let i=1;i<river.length;i++)line(c,...river[i-1],...river[i],'#477588',9);
 for(const r of eventRunwayStrips){const p=map(r.a),q=map(r.b);line(c,...p,...q,white,3);text(c,r.airport+' '+r.id+'/'+r.opposite,p[0]+5,p[1],11,white);}if(target){const p=map(target.a),q=map(target.b);line(c,...p,...q,green,5);}
 polygon(c,[[cx,cy-12],[cx-8,cy+8],[cx,cy+3],[cx+8,cy+8]],yellow);c.restore();
 text(c,'GS '+Math.round(s.airData.groundSpeed*KT)+' KT',12,h-10,11,green);text(c,s.water?.phase?'WATER':s.historical.controlSource==='copilot'?'COPILOT':'MANUAL',w-12,h-10,11,muted,'right');
}
function groundNavigation(c,s,w,h){
  c.fillStyle='#080f16';c.fillRect(0,0,w,h);
  const DEPARTURE=departureOf(s),rw=runwayOf(s).id,g=s.ground,entry=['lineup','takeoff-clearance'].includes(g.stage),range=entry?300:600,cx=w/2,py=242,scale=185/range;
  text(c,'TAXI / '+rw,12,22,15);text(c,String(Math.round((runwayHeading(s)+s.yaw*DEG+360)%360)).padStart(3,'0')+'°',w-12,22,17,green,'right');
  text(c,'GS '+(s.airData.groundSpeed*KT).toFixed(1)+' KT',12,53,14,green);text(c,range+' M',w-12,53,11,muted,'right');
  const map=p=>{const dx=p.x-s.x,dz=s.z-p.z;return[cx+(dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw))*scale,py-(dx*Math.sin(s.yaw)+dz*Math.cos(s.yaw))*scale];};
  c.save();c.beginPath();c.rect(8,75,w-16,187);c.clip();
  for(const r of[90,180]){c.beginPath();c.strokeStyle='#30414d';c.arc(cx,py,r,Math.PI,Math.PI*2);c.stroke();}
  line(c,...map({x:0,z:100}),...map({x:0,z:-3810}),muted,9);
  const points=groundRoute(s);for(let i=1;i<points.length;i++)line(c,...map(points[i-1]),...map(points[i]),'#e7c26b',3);
  const hold=map(g.arrival?g.stop:DEPARTURE.hold);c.strokeStyle=g.arrival||g.entryCleared?green:'#f19c7d';c.lineWidth=3;c.beginPath();c.arc(...hold,6,0,Math.PI*2);c.stroke();text(c,g.arrival?g.stand:'HOLD',hold[0]+10,hold[1],10,white);
  if(entry){const p=map(DEPARTURE.lineup);line(c,p[0]-7,p[1],p[0]+7,p[1],green,3);text(c,rw,p[0]+9,p[1],11,green);}
  polygon(c,[[cx,py-13],[cx-9,py+8],[cx,py+3],[cx+9,py+8]],yellow);c.restore();
  line(c,12,271,w-12,271,'#2c3b47');text(c,g.arrival?'TAXI TO STAND':entry?'LINE UP':'HOLD SHORT',12,289,12,g.arrival||g.entryCleared?green:'#ffbf78');
  text(c,Math.round(remainingTaxiDistance(s))+' M',w-12,289,14,green,'right');
  text(c,g.arrival?g.runwayVacated?'RUNWAY VACATED':'VACATE VIA '+g.exit:g.entryCleared?'ENTRY CLEARED':'HOLD SHORT OF '+rw,12,309,10,g.arrival||g.entryCleared?green:'#ffbf78');
}
function engine(c,s,w,h) {
  const {cockpit,propulsion}=aircraftDefinition(s),radius=cockpit.engineGaugeRadius??43,numberSize=cockpit.engineGaugeNumberSize??24,positions=cockpit.configurationLayout??{};
  c.fillStyle='#080f16';c.fillRect(0,0,w,h);text(c,'发动机 / 构型',w/2,20,16,white,'center');
  for(const [index,engine]of s.engines.entries()){
    const cx=cockpit.engineGaugeCenters?.[index]??w*(index+.5)/s.engines.length,cy=cockpit.engineGaugeRows?.[index]??110,labelY=cockpit.engineGaugeLabels?.[index]??47,name='ENG '+(index+1);
    const n1=engine.n1,engineColor=engine.status==='running'?green:'#ffbf78';
    const sleeve=propulsion.reverseTravelSeconds&&engine.reversePosition>0;
    const suffix=engine.status!=='running'?(engine.status==='failed'?' FAIL':' OFF'):sleeve?(engine.thrustN<0?' REV':' TRANS'):'';
    text(c,name+suffix,cx,labelY,11,engine.status==='running'?muted:engineColor,'center');c.lineWidth=s.engines.length>2?5:7;c.strokeStyle='#34414e';c.beginPath();c.arc(cx,cy,radius,Math.PI,2*Math.PI);c.stroke();c.strokeStyle=engineColor;c.beginPath();c.arc(cx,cy,radius,Math.PI,Math.PI+Math.PI*n1/100);c.stroke();
    text(c,n1.toFixed(1),cx,cy-9,numberSize,white,'center',600);text(c,'N1 %',cx,cy+17,10,muted,'center');
  }
  line(c,12,positions.line??145,w-12,positions.line??145,'#2c3b47');
  const gearMoving=Math.abs(s.gearPosition-(s.gear?1:0))>.02;
  text(c,'GEAR',14,positions.gear??169,13);text(c,gearMoving?'移动中':s.gearPosition>.98?'DOWN':'UP',w-14,positions.gear??169,13,gearMoving?'#ffbf78':s.gearPosition>.98?green:muted,'right');
  for(let i=0;i<aircraftDefinition(s).gear.lights;i++){c.beginPath();c.fillStyle=gearMoving?'#ffbf78':s.gearPosition>.98?green:'#35414a';c.arc(w/2-(aircraftDefinition(s).gear.lights-1)*8+i*16,positions.gearLights??188,4,0,2*Math.PI);c.fill();}
  const lift=highLiftStatus(s),status=lift.jam?' JAM':lift.relief?' RELIEF':lift.moving?' …':lift.limited?' LIM':'';
  text(c,'FLAPS '+lift.lever,14,positions.flaps??214,13);
  text(c,'CONF '+lift.conf+status,w-14,positions.flaps??214,13,lift.jam||lift.limited?'#ffbf78':green,'right');
  text(c,'SPLRS',14,positions.spoilers??245,13);text(c,s.spoilersDeployed?'DEPLOY':s.spoilersArmed?'ARM':'OFF',w-14,positions.spoilers??245,13,s.spoilersArmed?green:muted,'right');
  text(c,'A/BRK',14,positions.autobrake??274,13);text(c,s.autoBrake+(s.autoBrakeActive?' ON':''),w-14,positions.autobrake??274,13,s.autoBrake!=='OFF'?green:muted,'right');
  const reverseActive=propulsion.reverseTravelSeconds?s.engines.some(e=>e.reversePosition>.95&&e.thrustN<0):
    s.cx780?s.engines.some(e=>e.reversePosition>.95):s.reverse;
  const reverseTransit=(propulsion.reverseTravelSeconds||s.cx780)&&s.reverse&&!reverseActive;
  text(c,s.systems.emergencyPower?'EMER ELEC':reverseActive?'REV ACTIVE':reverseTransit?'REV SELECTED':s.thrustMode,
    w/2,positions.footer??302,11,reverseActive?green:reverseTransit?'#ffbf78':muted,'center');
}
export function Instruments({state,only}) {
  return <>
    {(!only||only==='pfd')&&<Canvas className="instrument pfd" label={state.levelId==='taxi'?`GS ${Math.round(state.airData.groundSpeed*KT)} kt`:`主飞行仪表：空速 ${indicatedSpeedValid(state)?Math.round(indicatedAirspeed(state)*1.94384):'SPD INVALID'} 节，海拔 ${Math.round(altitudeMSLFt(state))} 英尺`} width={514} height={316} zoom={!!only} state={state} draw={pfd}/>}
    {(!only||only==='nd')&&<Canvas className="instrument heading-display" label={`航向 ${Math.round((runwayHeading(state)+state.yaw*DEG+360)%360)} 度`} width={256} height={316} zoom={!!only} state={state} draw={heading}/>}
    {(!only||only==='engine')&&<Canvas className="instrument engine-display" label={`发动机推力 ${Math.round(state.thrust*100)}%，起落架${state.gear?'放下':'收起'}`} width={259} height={316} zoom={!!only} state={state} draw={engine}/>}
  </>;
}
