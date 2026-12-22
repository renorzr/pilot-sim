import {stepScrape} from '../sim/ground-scrape-heat.js';
import {beginWaterContact} from '../sim/water-contact.js';
import {aircraftDefinition} from '../aircraft/registry.js';
import {bodyPoint,bodyTransform,interpolatePose,normalJacobian} from '../sim/body-transform.js';
import {bodyProbes,wheelGeometry} from '../sim/runway-contact.js';
import {strut,wheelImpulse,strutCompression} from '../sim/suspension.js';
import {G,clamp,massOf} from '../sim/constants.js';
import {sweptCityContact,sweptObstacleContact} from '../terrain/city-obstacles.js';
import {interval,sweepStrip,surfaceAt} from './off-field-surface.js';

// Gameplay coefficients. Disturbed soil resists rolling more, while wet
// grass gives less braking and lateral tyre grip.
const materials={
 farmland:{rolling:.095,brake:.23,grip:.30,slide:.39,wear:.00035},
 grass:{rolling:.046,brake:.19,grip:.23,slide:.29,wear:.00024}
};
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const axes=['x','y','z'];
const speed=v=>Math.hypot(v.x,v.y,v.z);

function projectedPose(s,h){
 return {x:s.x+s.velocity.x*h,y:s.y+s.velocity.y*h,z:s.z+s.velocity.z*h,
  pitch:s.pitch+s.pitchRate*h,roll:s.roll+s.rollRate*h,yaw:s.yaw+s.yawRate*h};
}

function constraints(s,strip,end,spec,m,h,c){
 const rows=[],groups=[],t=bodyTransform(s),next=bodyTransform(end);
 function probe(id,a,b,j,group,anchor){
  const hit=sweepStrip(strip,a,b);
  if(!hit)return;
  // A sliding fuselage cuts the loose ditch lip. Limit the reaction
  // gradient after contact, without changing the first intersection.
  const n=strip.slideNormal&&s.offField?.bodySlide&&!group?
   strip.slideNormal(hit.normal,a):hit.normal;
  // Pitch about world yaw-right, roll about the pitched longitudinal axis.
  const x=a.x-s.x,y=a.y-s.y,z=a.z-s.z;
  const pitch=j.pitch*n.y+y*(n.z*Math.cos(s.yaw)-n.x*Math.sin(s.yaw));
  const roll=j.roll*n.y+n.x*(t.zz*y-t.yz*z)+n.z*(t.yz*x-t.xz*y);
  const eff=1/m+pitch*pitch/spec.pitchInertia+roll*roll/spec.rollInertia;
  // Yaw is driven by the steering/aerodynamic law. Include its velocity
  // at each probe while the impulse solver couples translation, pitch and roll.
  const yawSpeed=s.yawRate*(n.z*x-n.x*z);
  const normalSpeed=dot(s.velocity,n)+pitch*s.pitchRate+roll*s.rollRate+yawSpeed;
  // Probe displacement includes yaw, pitch and roll at this contact.
  const along=anchor?axes.map(k=>(b[k]-a[k])/h):null;
  const slip=anchor?Math.hypot(...along.map((v,i)=>v-normalSpeed*n[axes[i]])):0;
  rows.push({anchor,slip,gap:hit.gap,fraction:hit.fraction,n,id,group,pitch,roll,eff,normalSpeed,yawSpeed,impulse:0,
   point:{x:a.x+(b.x-a.x)*hit.fraction,y:a.y+(b.y-a.y)*hit.fraction,z:a.z+(b.z-a.z)*hit.fraction}});
 }
 if(s.gearPosition>.005){
  const pose={...s,...end};
  for(const g of spec.groups){
   const group=strut(g,spec,m,h,c.compression[g.id]||0,Math.max(.001,t.yy));
   groups.push(group);
   for(const [i,p] of g.axles.entries()){
    const a=wheelGeometry(s,g,p);
    probe(g.id+'-'+i,a,wheelGeometry(pose,g,p),a.j,group);
   }
  }
 }
 for(const p of bodyProbes(s)){
  const a=bodyPoint(s,p,t),b=bodyPoint(end,p,next);
  probe(p.id,a,b,normalJacobian(s,p),null,p);
 }
 rows.sort((a,b)=>a.fraction-b.fraction);
 return {rows,groups};
}

function solve(s,rows,groups,spec,m,h,c,material){
 const v=s.velocity;
 for(let i=0;i<24;i++)for(const r of rows){
  const vn=dot(v,r.n)+r.pitch*s.pitchRate+r.roll*s.rollRate+r.yawSpeed;
  const impulse=r.group?wheelImpulse(r,r.group,vn,h):
   Math.max(0,r.impulse-(vn+Math.max(-.002,r.gap)/h)/r.eff);
  const delta=impulse-r.impulse;
  if(r.group)r.group.impulse+=delta;
  r.impulse=impulse;
  for(const k of axes)v[k]+=r.n[k]*delta/m;
  s.pitchRate+=r.pitch*delta/spec.pitchInertia;
  s.rollRate+=r.roll*delta/spec.rollInertia;
 }
 c.loads={};c.supportN=c.bodySupportN=0;s.noseWheelDown=false;
 for(const group of groups)c.compression[group.g.id]=strutCompression(group,h);
 for(const r of rows){
  if(!r.impulse)continue;
  const dv=r.impulse/m;
  let mu=material.slide;
  if(r.group){
   c.loads[r.id]=r.impulse/h;c.supportN+=r.impulse/h;
   if(r.group.g.kind==='nose')s.noseWheelDown=true;
   mu=material.rolling+(s.brake||s.autoBrakeActive?material.brake*(s.systems.brakeEffectiveness??1):0);
   const right={x:Math.cos(s.yaw),z:Math.sin(s.yaw)};
   right.y=-(right.x*r.n.x+right.z*r.n.z)/r.n.y;
   const len=speed(right),side=clamp(dot(v,right)/len,-dv*material.grip,dv*material.grip);
   for(const k of axes)v[k]-=right[k]*side/len;
  }else c.bodySupportN+=r.impulse/h;
  const vn=dot(v,r.n),tangent=axes.map(k=>v[k]-vn*r.n[k]);
  const drag=Math.min(1,mu*dv/Math.max(1e-9,Math.hypot(...tangent)));
  axes.forEach((k,i)=>v[k]-=drag*tangent[i]);
 }
 c.supported=c.supportN>m*G*.005;c.bodySupported=c.bodySupportN>m*G*.005;
}

function hazard(s,end,layout,contact){
 const {strip,obstacles}=layout;
 const projected={...s,...end};
 let hit=sweptCityContact(s,projected);
 const obstacle=layout.sweepObstacles?layout.sweepObstacles(s,projected):
  obstacles?.length&&sweptObstacleContact(s,projected,obstacles);
 if(obstacle&&(!hit||obstacle.fraction<hit.fraction))hit=obstacle;
 if(hit)hit={...hit,outcome:'obstacle'};
 if(layout.sweepWater){
  const water=layout.sweepWater(s,projected);
  if(water&&(!hit||water.fraction<hit.fraction))hit={...water,outcome:'water'};
 }
 if(contact){
  const span=interval(strip,s,end),exit=span?.exit??0;
  if(layout.river?.(s.x,s.z))return {fraction:0,outcome:"excursion",hazard:"river"};
  const bank=layout.riverCrossing?.(s,end);
  if(bank<=1&&(!hit||bank<hit.fraction))hit={fraction:bank,outcome:'excursion',hazard:'river'};
  for(const zone of layout.hazards??[]){
   const crossing=interval(zone,s,end);
   if(crossing&&(!hit||crossing.enter<hit.fraction))
    hit={fraction:crossing.enter,outcome:'excursion',hazard:zone.type};
  }
  if(exit<1&&(!hit||exit<hit.fraction))hit={fraction:exit,outcome:'excursion',hazard:'edge'};
 }
 return hit;
}

const titles={stopped:'场外迫降停稳',hard:'场外着陆损伤过重',excursion:'冲出迫降区域',obstacle:'撞击障碍物'};
function finish(s,state,outcome,time,hit){
 state.outcome=outcome;state.endTime=time;state.obstacleId=hit?.obstacleId;state.hazard=hit?.hazard;
 state.speed=speed(s.velocity);
 const success=outcome==='stopped';
 if(!success){
  s.impact={type:outcome,time,x:s.x,y:s.y,z:s.z,obstacleId:state.obstacleId,hazard:state.hazard};
  state.impact={...s.impact};
 }
 if(s.taca110)return; // Scenario owns the single final assessment.
 s.result={success,physicalSuccess:success,levelCleared:success,title:titles[outcome],
  detail:(state.surface==='grass'?'草堤':'农田')+' · '+(state.part??'—')+' · '+state.speed.toFixed(1)+' m/s',
  score:success?Math.round(100*(1-state.damage)):0,outcome};
}

// Called by an opted-in historical runtime with its accepted layout. Time
// has already advanced by dt. Never store geometry/functions in checkpoints.
export function integrateOffField(s,force,dt,layout){
 const {strip}=layout,material=strip.coefficients??materials[strip.material];
 const spec=aircraftDefinition(s).geometry.runwayContact,m=massOf(s);
 if(s.result||!(dt>0&&Number.isFinite(dt)))return;
 const count=Math.ceil(dt*240),h=dt/count;
 const c=s.runwayContact??={version:1,flightEstablished:s.airborne,clearSeconds:0,compression:{},loads:{},events:[],damage:0};
 function terminal(hit,time){
  if(hit.outcome==='water'&&!s.offField.touchdown&&(!s.ural178||s.airborne&&!s.landed&&!s.runwayContact?.touchdown)){
   s.offField.surface='water';
   beginWaterContact(s,{...hit,time},{level:hit.surface??0});
  }else finish(s,s.offField,hit.outcome==='water'?'excursion':hit.outcome,time,hit);
 }
 for(let i=0;i<count&&!s.result&&!s.offField?.outcome;i++){
  const time=s.time-dt+i*h;
  for(const k of axes)s.velocity[k]+=force[k]*h/m;
  s.pitchRate+=(s.controls.pitchAcceleration||0)*h;
  s.rollRate+=(s.controls.rollAcceleration||0)*h;
  const free=projectedPose(s,h),incoming=speed(s.velocity);
  const {rows,groups}=constraints(s,strip,free,spec,m,h,c);
  const state=s.offField??={layoutId:layout.id,surface:strip.material,strip:strip.id,damage:c.damage,stable:0};
  // Check the free path only up to first contact. After reaction impulses
  // the remaining path can miss an obstacle or cross a different boundary.
  const hit=rows[0]?.fraction===0&&!layout.onLoad?null:hazard(s,free,layout,state.touchdown);
  if(hit&&(!rows.length||hit.fraction<=rows[0].fraction)){
   Object.assign(s,interpolatePose(s,free,hit.fraction));
   terminal(hit,time+h*hit.fraction);
   break;
  }
  const ground=rows.length&&strip.sample?.(rows[0].point.x,rows[0].point.z);
  if(ground&&!state.touchdown){state.surface=ground.material;state.strip=ground.id;}
  const soil=ground?.material===strip.material?material:materials[ground?.material]??material;
  // A grazing, unloaded strut cannot mask a later water probe in this step.
  const before=hit&&layout.onLoad?{velocity:{...s.velocity},pitchRate:s.pitchRate,rollRate:s.rollRate,
   noseWheelDown:s.noseWheelDown,runwayContact:{...c,compression:{...c.compression}}}:null;
  solve(s,rows,groups,spec,m,h,c,soil);
  const loaded=rows.filter(r=>r.impulse>m*G*h*.001);
  if(layout.scrape)stepScrape(s,h,time+h,loaded,layout,m*G);
  const first=loaded[0],supported=c.supported||c.bodySupported;
  if(before&&(!first||hit.fraction<first.fraction)){
   Object.assign(s,before,interpolatePose(s,free,hit.fraction));
   terminal(hit,time+h*hit.fraction);
   break;
  }
  state.supported=supported;
  if(first){
   const {id,point,normalSpeed,fraction,n}=first;
   if(layout.recordContact){
    // The first loaded probe need not be the only scraping part.
    // Keep the strongest load on each nacelle and on the body.
    const contacts={};
    for(const row of loaded){
     const key=row.id.startsWith('engine-')?(row.point.x<s.x?'left':'right'):'body';
     if(!contacts[key]||contacts[key].impulse<row.impulse)contacts[key]=row;
    }
    state.contacts=Object.entries(contacts).map(([key,{point:{x,z}}])=>({key,x,z}));
   }
   state.part=id;state.normalSpeed=normalSpeed;
   state.touchdown??={time:time+h*fraction,part:id,point,normal:n,normalSpeed,speed:incoming,pitch:s.pitch,roll:s.roll};
   if(layout.zone){
    state.zone??=layout.zone(point);
    const outside=loaded.find(row=>layout.zone(row.point)!=='crest');
    if(outside){
     Object.assign(s,interpolatePose(s,free,outside.fraction));
     finish(s,state,'excursion',time+h*outside.fraction,{hazard:layout.zone(outside.point)});
     break;
    }
   }
   layout.onLoad?.(s,loaded,time,h,incoming);
   s.landed=true;s.airborne=false;
   const impact=Math.max(...loaded.map(r=>Math.max(0,-r.normalSpeed-(r.group?2:1.4))));
   if(strip.slideNormal&&c.bodySupported)state.bodySlide=true;
   const bank=Math.max(0,Math.abs(s.roll)-.09),pitch=Math.max(0,Math.abs(s.pitch-.05)-.12);
   if(!state.inContact&&!(strip.slideNormal&&state.charged))state.damage+=bank*3+pitch*3+Math.max(0,incoming-76)*.025;
   if(strip.slideNormal)state.charged=true;
   // A strut can take several ticks to arrest one impact. Charge only
   // the increase in peak energy until that contact unloads.
   const energy=(impact/4)**2,previous=state.peakEnergy||0;
   state.peakEnergy=Math.max(previous,energy);
   state.damage=clamp(state.damage+Math.max(0,energy-previous)+
    soil.wear*h*incoming*Math.min(1,(c.bodySupportN+.12*c.supportN)/(m*G)),0,1);
   c.damage=state.damage;
   if(state.damage>=1){
    Object.assign(s,interpolatePose(s,free,fraction));
    finish(s,state,'hard',time+h*fraction);break;
   }
  }
  if(!first)state.peakEnergy=0;
  state.inContact=!!first;
  s.airborne=!supported;
  const end=projectedPose(s,h);
  const actual=rows.length?hazard(s,end,layout,state.touchdown):null;
  if(actual){
   Object.assign(s,interpolatePose(s,end,actual.fraction));
   terminal(actual,time+h*actual.fraction);break;
  }
  Object.assign(s,end);
  state.speed=speed(s.velocity);
  const stable=state.touchdown&&supported&&state.damage<1&&state.speed<.25&&
   Math.hypot(s.pitchRate,s.rollRate,s.yawRate)<.03&&surfaceAt(strip,s.x,s.z);
  state.stable=stable?state.stable+h:0;
  if(state.stable>=1.5)finish(s,state,'stopped',time+h);
 }
}
