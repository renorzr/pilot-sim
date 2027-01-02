import {guideStations} from '../traffic/follow-me.js';
import {id,number,metres} from './fields.js';
import {createTrigger} from './trigger.js';
import {createDispatchTrace} from './dispatch.js';
import {download} from './download.js';

const WINDOW=60000;
const resources=new Set(['IMG','VIDEO','AUDIO','LINK','SCRIPT','SOURCE','world','radio','airport']);
const errors=new Set(['TypeError','ReferenceError','RangeError','SyntaxError','NetworkError','AbortError','SecurityError']);
const build=globalThis.document?.documentElement?.dataset?.build??'dev';

function environment(){
 const {userAgent='',maxTouchPoints=0}=globalThis.navigator??{};
 const browser=/Edg\//.test(userAgent)?'Edge':/Firefox\//.test(userAgent)?'Firefox':
  /Chrome\/|CriOS\//.test(userAgent)?'Chromium':/Safari\//.test(userAgent)?'Safari':'other';
 return {browser,touch:maxTouchPoints>0,width:number(globalThis.innerWidth),height:number(globalThis.innerHeight),
  pixelRatio:number(globalThis.devicePixelRatio),language:globalThis.document?.documentElement.lang==='en'?'en':'zh'};
}

export function groundData(s){
 const g=s.ground;
 if(!g)return null;
 const car=s.traffic?.guide,along=guideStations(s);
 return {stage:id(g.stage),arrival:!!g.arrival,stand:id(g.stand),exit:id(g.exit),routeIndex:number(g.routeIndex),
  aircraftXZ:[metres(s.x),metres(s.z)],guide:car?{xz:[metres(car.x),metres(car.z)],state:id(car.state),speed:metres(car.speed)}:null,
  distance:car?metres(Math.hypot(s.x-car.x,s.z-car.z)):null,comparable:!!along,
  routeLength:metres(along?.length),aircraftStation:metres(along?.aircraft),guideStation:metres(along?.guide),
  gap:along?metres(along.guide-along.aircraft):null};
}

function flight(s,seed){
 return {level:id(s.levelId),mode:id(s.mode),aircraft:id(s.aircraft?.model),airport:id(s.airportId),runway:id(s.runwayId),
  number:id((s.airline?.flight??s.trainingFlight)?.number),origin:id(s.airline?.origin),destination:id(s.airline?.destination),
  timeOfDay:id(s.timeOfDay),operationsSeed:number(s.operationsSeed),eventSeed:number(s.airline?.eventPlan?.seed),
  weatherSeed:number(s.weather?.gust?.seed),damageSeed:number(s.qf32?.seed??s.sichuan?.seed),recordingSeed:number(seed)};
}

function sample(t,context,performance){
 const {s,screen,rate,replay}=context;
 return {t,screen,level:id(s.levelId),airport:id(s.airportId),operationsSeed:number(s.operationsSeed),
  time:metres(s.time),phase:id(s.airline?.phase??s.phase),speed:metres(s.speed),altitude:metres(s.y),rate:number(rate),
  controls:{pitch:metres(s.stickPitch),roll:metres(s.stickRoll),rudder:metres(s.controls?.rudderApplied),
   throttle:metres(s.throttle),brake:!!s.brake,gear:!!s.gear,flaps:number(s.flaps),autopilot:!!s.autoPilot},
  ground:groundData(s),performance,
  replay:screen==='replay'?{paused:!!replay.paused,loading:!!replay.loading,index:number(replay.index),elapsed:number(replay.elapsed)}:null};
}

const units={
 t:'monotonic ms since page start; simulation and clip times in seconds',
 position:'metres, airport/runway frame; speed in m/s',
 distance:'XZ aircraft reference to FOLLOW ME front bumper',
 gap:'guide centre station minus aircraft reference station, positive ahead; null off shared route',
 frame:'drawing buffer pixels, world xyz, quaternion xyzw, column-major WebGL projection; inFrame tests local silhouette box against frustum, independent of model visibility and occlusion',
};

export function createRecorder(read,clock=()=>performance.now(),save=download){
 const trace=createDispatchTrace();
 const trigger=createTrigger(),samples=[],events=[],sizes=new WeakMap();
 let eventBytes=0;
 let lastSample=-Infinity,lastFrame=-Infinity,lastTick=null,peak=0,total=0,frames=0,stats=null;
 let previous=null,displayed=null,droppedEvents=0,droppedSamples=0,busy=false;
 const now=()=>Math.floor(clock());
 function expire(t){
  while(samples[0]?.t<t-WINDOW)samples.shift();
  while(events[0]?.t<t-WINDOW){
   const event=events.shift();
   eventBytes-=sizes.get(event);
   if(event.last>=t-WINDOW)droppedEvents+=event.count;
  }
 }
 function append(record){
  // 2 Hz state + 4 Hz replay, with room for cuts and visibility changes.
  if(samples.length===420){samples.shift();droppedSamples++;}
  samples.push(record);
 }
 function event(record){
  // Every event field is a fixed label, number, boolean or <=48 ASCII chars.
  // Bound by both count and serialized bytes, independent of exception size.
  const bytes=JSON.stringify(record).length+64;
  while(events.length>=128||eventBytes+bytes>32768){
   const old=events.shift();eventBytes-=sizes.get(old);droppedEvents+=old.count??1;
  }
  sizes.set(record,bytes);eventBytes+=bytes;events.push(record);
 }
 function issue(type,reason,code){
  const t=now();
  const kind=type==='resource'?'resource':type==='rejection'?'rejection':'exception';
  const category=kind==='resource'?resources.has(reason)?reason:'other':errors.has(reason)?reason:'Error';
  const status=Number.isInteger(code)&&code>=1&&code<=599?code:null;
  // Short buckets keep a continuous storm from pinning the first error forever.
  const same=events.findLast(e=>e.type===kind&&e.reason===category&&e.code===status&&t-e.t<1000);
  if(same){same.last=t;same.count++;return;}
  if(read().screen==='briefing')trace.mark(kind,read().s.airportId,{code:status});
  expire(t);event({t,last:t,count:1,type:kind,reason:category,code:status});
 }
 function tick(frame){
  const t=now(),context=read(),{screen,s,replay}=context;
  if(lastTick!==null){const dt=t-lastTick;peak=Math.max(peak,dt);total+=dt;frames++;}
  lastTick=t;
  const phase=s.ground?.stage??s.airline?.phase??s.phase;
  const key=[screen,s.operationsSeed,s.airportId,phase,s.traffic?.guide?.state,s.result?.success,replay?.paused,replay?.index].join('/');
  if(previous!==key){
   previous=key;
   event({t,type:'state',screen,phase:id(phase),guide:id(s.traffic?.guide?.state),success:s.result?!!s.result.success:null,
    paused:!!replay?.paused,clip:number(replay?.index),flight:flight(s,context.seed)});
  }
  if(t-lastSample>=500){
   expire(t);
   stats={meanFrameMs:frames?metres(total/frames):null,maxFrameMs:peak,frames};
   peak=total=frames=0;lastSample=t;
   append(sample(t,context,stats));
  }
  if(screen!=='replay'){displayed=null;return;}
  if(frame&&displayed?.frame!==frame){
   const old=displayed?.frame;
   displayed={t,index:number(replay.index),cycle:number(replay.cycles),frame};
   if(t-lastFrame>=250||old?.clip!==frame.clip||old?.template!==frame.template||
      old?.aircraft.inFrame!==frame.aircraft.inFrame||old?.aircraft.visible!==frame.aircraft.visible){
    lastFrame=t;append(displayed);
   }
  }
 }
 function snapshot(){
  const t=now(),context=read();
  expire(t);
  const summary={version:1,build,windowMs:WINDOW,environment:environment(),flight:flight(context.s,context.seed),
   trigger:sample(t,context,stats),displayed:context.screen==='replay'?displayed:null,
   droppedEvents,droppedSamples,units};
  const dispatch=trace.snapshot();
  if(dispatch.length)summary.dispatch=dispatch;
  // Samples are immutable. Only the small error buckets can still change.
  return {summary,timeline:{version:1,samples:samples.slice(),events:events.map(e=>({...e}))}};
 }
 function exportNow(){
  trigger.reset();
  if(busy)return;
  busy=true;
  try{save(snapshot());}finally{queueMicrotask(()=>{busy=false;});}
 }
 function listen(target){
  const reason=value=>{
   try{return value?.name;}catch{return null;}
  };
  const error=e=>{
   if(e.target!==target)issue('resource',e.target?.tagName,e.target?.error?.code);
   else issue('exception',reason(e.error));
  };
  const rejection=e=>issue('rejection',reason(e.reason));
  const page=e=>trace.mark(e.type==='visibilitychange'?target.document.visibilityState:e.type);
  trace.mark('boot');
  trace.mark(target.document?.wasDiscarded?'discarded':target.performance?.getEntriesByType?.('navigation')[0]?.type);
  target.document?.addEventListener('visibilitychange',page);
  target.addEventListener('pagehide',page);
  target.addEventListener('pageshow',page);
  target.addEventListener('error',error,true);
  target.addEventListener('unhandledrejection',rejection);
  return ()=>{
   target.document?.removeEventListener('visibilitychange',page);
   target.removeEventListener('pagehide',page);
   target.removeEventListener('pageshow',page);
   target.removeEventListener('error',error,true);
   target.removeEventListener('unhandledrejection',rejection);
  };
 }
 return {mark:trace.mark,tick,snapshot,issue,listen,exportNow,reset:trigger.reset,key:e=>{if(trigger.press(e,clock()))exportNow();}};
}
