import {setEngineStatus} from '../sim/engines.js';
import {failAutoThrust} from '../sim/systems.js';

export const eventCount=roll=>roll<.70?0:roll<.91?1:2;
export const eventNames={engine:'单发失效',thrust:'自动推力失效',gust:'突发阵风'};
const gustSeconds=16;
const hints={
 engine:'单发失效 · 保持航向和安全速度，监控剩余推力',
 thrust:'自动推力失效 · 移动油门匹配当前推力，手动控速',
 gust:'突发阵风 · 小幅修正航迹，进近不稳时复飞',
};
const healthy=(s,parked=false)=>s.engines.length>=2&&s.engines.every(e=>(e.status==='running'||parked&&e.status==='off')&&e.health>.5&&!e.irrecoverable)
 &&s.systems.autoThrustAvailable&&!s.systems.thrustLocked&&!s.systems.flapsJammed;

export function planAirlineEvents(s,{randomEvents=true,eventSeed}={}){
 if(!randomEvents)return {version:1,enabled:false,events:[],revision:0};
 const seed=(eventSeed??Math.floor(Math.random()*2**32))>>>0;
 // Mulberry32. Draw both phases before choosing equipment or windows.
 let state=seed;
 function draw(){
  let z=state=(state+0x6D2B79F5)>>>0;
  z=Math.imul(z^(z>>>15),z|1);
  z^=z+Math.imul(z^(z>>>7),z|61);
  return ((z^(z>>>14))>>>0)/2**32;
 }
 const phases=Array.from({length:eventCount(draw())},()=>draw()<.5?'takeoff':'approach');
 const events=[];
 for(const phase of phases){
  const second=events.some(e=>e.phase===phase);
  // Pair a persistent failure only with transient weather.
  const types=healthy(s,true)&&events.every(e=>e.type==='gust')?['engine','thrust','gust']:['gust'];
  const type=types[Math.floor(draw()*types.length)];
  const window=phase==='takeoff'?{minFeet:(second?1250:500)+Math.floor(draw()*150)}:
   {distanceM:(second?10500:13800)-Math.floor(draw()*500)};
  events.push({id:seed+'-'+events.length,phase,type,...window,status:'pending',
   ...(type==='engine'?{engine:Math.floor(draw()*s.engines.length)}:{})});
 }
 return {version:1,enabled:true,seed,events,revision:0};
}

export function advanceAirlineEvents(s,height){
 const a=s.airline,p=a?.eventPlan;
 if(!p?.events.length)return;
 for(const e of p.events){
  if(e.status!=='pending')continue;
  const climb=e.phase==='takeoff';
  if(s.goAround)continue;
  if(climb){
   if(a.phase==='departure')continue;
   if(a.phase==='climb'&&height<=3000){
    if(!s.ground?.takeoffCleared||!s.airborne||height<e.minFeet||s.verticalSpeed<=0)continue;
   }else {e.status='missed';p.revision++;continue;}
  }else{
   if(a.phase!=='approach'||s.mode!=='landing'||s.route?.active&&!s.route.inFinal)continue;
   if(s.landed||height<1000||s.z<6200){e.status='missed';p.revision++;continue;}
   if(!s.airborne||s.z>e.distanceM||Math.abs(s.x)>1500)continue;
  }
  if(s.terrain?.level||s.stallWarning?.active||s.systems.thrustLocked||
    s.alerts?.items.some(v=>!v.acknowledged&&(v.level==='warning'||v.eventId))||
    p.events.some(v=>v.firedAt!=null&&s.time-v.firedAt<20))continue;
  if(e.type!=='gust'&&!healthy(s)){e.status='conflict';p.revision++;continue;}
  if(e.type==='engine')setEngineStatus(s,e.engine,'failed');
  if(e.type==='thrust')failAutoThrust(s);
  if(e.type==='gust')s.weather.routeGust={start:s.time,duration:gustSeconds};
  e.firedAt=s.time;e.status='active';p.revision++;
  break;
 }
}

export function assessAirlineEvents(s){
 const p=s.airline?.eventPlan;
 if(!p?.events.length)return;
 for(const e of p.events){
  if(e.status==='pending'&&(s.result||s.landed)){e.status=s.result?'ended':'missed';p.revision++;}
  if(e.status!=='active')continue;
  if(e.type==='gust'&&s.time-e.firedAt>=gustSeconds){
   delete s.weather.routeGust;e.status='passed';p.revision++;
  }else if(e.type==='thrust'&&!s.systems.thrustLocked){
   e.status='manual';p.revision++;
  }
 }
}

export function eventInstruction(s){
 const event=s.airline?.eventPlan?.events.find(e=>e.status==='active'&&
  (e.type==='thrust'||e.acknowledgedAt==null&&s.time-e.firedAt<12));
 if(!event||s.goAround)return null;
 if(event.type==='thrust'&&event.acknowledgedAt!=null){
  const held=s.systems.heldCommands;
  return `THR LK · W / S 将推力杆匹配至约 ${Math.round(held.reduce((a,b)=>a+b,0)/held.length*100)}%`;
 }
 return hints[event.type];
}
