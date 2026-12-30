import {curve,flapSurfaces} from './flaps.js';
import {gearSteering} from './contact-anchors.js';
// Shared visual actuator runner. A model supplies node bindings and coefficients;
// no manufacturer/model names or physics state writes belong in this module.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
// Before the split channel, all five-detent Airbus recordings used this
// radian schedule and full slat travel from notch one.
const legacyAngles=[0,.12,.28,.43,.61];
export const rigNodeNames=d=>[...new Set([...d.visual.rig.transforms.map(t=>t.node),...d.visual.rig.fans.map(t=>t.node),...d.visual.rig.wheels.map(t=>t.node),...d.visual.rig.lamps.map(t=>t.node),...d.visual.detailGroups])];
export function createAircraftRig(get,d){
 const settings=d.visual.rig,targets=new Map(),visibility=[];
 for(const t of settings.transforms){
  const object=get(t.node);if(!object)continue;
  const key=t.node+':'+t.property+':'+t.axis;
  if(!targets.has(key))targets.set(key,{object,property:t.property,axis:t.axis,rest:t.property==='position'?object.position[t.axis]:0,terms:[]});
  targets.get(key).terms.push(t);
  if(t.visible)visibility.push({object,...t.visible});
 }
 const actuators=[...targets.values()],fans=settings.fans.map(f=>({...f,object:get(f.node),angle:0})),wheels=settings.wheels.flatMap(w=>(w.spinAxles?w.spinAxles.map((_,i)=>({...w,object:get(w.node+'-spin-'+i)})):[{...w,object:get(w.node)}])),lamps=settings.lamps.map(l=>({...l,object:get(l.node)}));
 const suspension=(d.geometry.runwayContact?.groups??[]).map(g=>({id:g.id,object:get(g.node),rest:get(g.node)?.position.y??0}));
 const steering=get(settings.transforms.find(t=>t.signal==='steer')?.node);
 const strut=get('NoseGear'),rest=strut?.position?.y;
 const origin=steering?.position?.clone?.();
 const arm=origin?d.geometry.contacts.nose[0].z-steering.getWorldPosition(origin.clone()).z:0;
 const noseWheels=new Set(wheels.filter(w=>w.object&&w.object.parent===steering));
 let previousTime=null,wheelPhase=0;
 return{update(s,dt=0){
  const time=Number.isFinite(s.time)?s.time:0,elapsed=dt<=0||previousTime===null||time<previousTime||time-previousTime>1?0:clamp(time-previousTime,0,.25);previousTime=time;
  const gear=clamp(s.gearPosition??(s.gear?1:0)),flaps=clamp(s.flapPosition??s.flaps??0,0,d.flaps.labels.length-1),pitch=clamp(s.autoPilot?(s.controls?.pitchCommand??0)/d.controls.pitchCommandRate:(s.stickPitch??0),-1,1),roll=clamp(s.autoPilot?(s.controls?.rollCommand??0)/d.controls.rollCommandRate:(s.stickRoll??0),-1,1),rudder=clamp(s.controls?.rudderApplied??s.controls?.rudder??0,-1,1),steer=gearSteering(s),spoiler=clamp(Math.max(Number(s.spoilersDeployed)||0,(s.cx780?.speedBrakePosition??0)*.6));
  const rule=d.flaps.confOne,legacy=rule&&s.slatAngle==null;
  const surfaces=flapSurfaces(d.flaps,flaps);
  if(legacy)surfaces.flapAngle=curve(legacyAngles,flaps);
  if(rule&&!legacy)surfaces.slatFraction=clamp(s.slatAngle/rule.slatDegrees.at(-1));
  const slatAngle=rule&&!legacy?s.slatAngle*Math.PI/180:.14*surfaces.slatFraction;
  const signals={gearPosition:gear,retractedGear:1-gear,gearDoor:Math.sin(Math.PI*gear),flapPosition:flaps,...surfaces,slatAngle,pitch,roll,rudder,steer,spoiler};
  for(const engine of d.engines){const e=s.engines?.[engine.id];signals['reverse'+engine.id]=e?.reversePosition??(engine.reverseAvailable!==false&&s.reverse&&s.landed&&s.throttle<d.thrust.idleThreshold&&e?.status==='running'&&e.thrustN<0?clamp((e.spool||0)/d.propulsion.reverseCommand):0);}
  for(const t of actuators){let value=t.rest;for(const term of t.terms)value+=signals[term.signal]*term.scale+(term.offset??0);t.object[t.property][t.axis]=value;}
  for(const g of suspension)if(g.object)g.object.position.y=g.rest+(s.runwayContact?.compression?.[g.id]||0);
  const motion=s.ground?.coupling;
  if(origin&&strut){
   strut.position.y=rest+(s.runwayContact?.compression?.NoseGear||0)+(motion?.lift??0);
   steering.position.copy(origin);
   if(motion){
    // Several assets put the steering pivot aft of the tyre centre.
    steering.rotation.y=-motion.angle;
    steering.position.x+=arm*Math.sin(motion.angle);
    steering.position.z+=arm*(1-Math.cos(motion.angle));
   }
  }
  for(const v of visibility)v.object.visible=signals[v.signal]>v.above;
  const fanAngles={};
  for(const f of fans){const e=s.engines?.[f.engine],spool=clamp(e?.spool??0),n1=clamp(e?.n1??(e?.status==='running'?d.propulsion.idleN1+spool*d.propulsion.n1Range:0),0,100),rate=n1/100*settings.fanRate;f.angle=(f.angle+elapsed*rate)%(Math.PI*2);if(f.object)f.object.rotation[f.axis]=f.angle;fanAngles[f.key]=f.angle;}
  const gs=s.airData?.groundSpeed??Math.hypot(s.velocity?.x??0,s.velocity?.z??0);wheelPhase=(wheelPhase+elapsed*Math.max(0,gs)/settings.wheelRadius)%(Math.PI*2);
  for(const w of wheels)if(w.object){
   const phase=w.contact?(s.wheelRotation?.[w.contact]??0):wheelPhase;
   w.object.rotation.x=motion&&noseWheels.has(w)?motion.spin:phase*w.scale;
  }
  for(const l of lamps){if(!l.object)continue;if(l.kind==='beacon')l.object.visible=time%1.1<.13;else if(l.kind==='strobe'){const p=time%1.25;l.object.visible=p<.045||p>.11&&p<.155;}else l.object.visible=gear>.1||(!s.airborne&&(s.throttle??0)>.15);}
  return{gearPosition:gear,flapPosition:flaps,slatFraction:surfaces.slatFraction,slatAngle,flapAngle:signals.flapAngle,spoilersDeployed:spoiler,noseSteering:steer,engines:(s.engines||[]).map(e=>({status:e.status,spool:e.spool,n1:e.n1})),fanAngles,time,surfaces:{pitch,roll,rudder,...surfaces}};
 }};
}
