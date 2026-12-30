import {airportOf,runwayOf} from '../../airports/registry.js';
import {sweptCityContact} from '../../terrain/city-obstacles.js';
import {sweptSurfaceContact} from '../../sim/water-contact.js';
import {KT} from '../../sim/constants.js';

function sample(s){
 return {time:s.time,x:s.x,z:s.z,speedKt:s.airData.groundSpeed*KT,
  remaining:Math.max(0,runwayOf(s).length+s.z)};
}

// The runway ends before the seawall. Keep integrating over the dry strip
// until the wheels stop, a solid intervenes or a B-165 probe touches water.
export function observeBoundary(s,previous){
 const h=s.ci605;
 if(h.taxi||!s.landed&&(h.story.stage!=='rollout'||s.goAround))return;
 const {width,length}=runwayOf(s),a=airportOf(s);
 if(!h.excursion&&(s.z< -length||s.landed&&Math.abs(s.x)>width/2)){
  h.excursion={...sample(s),edge:s.z< -length?'end':'side'};
 }
 if(!h.excursion||s.goAround&&s.airborne)return;
 const solid=sweptCityContact(previous,s);
 const water=sweptSurfaceContact(previous,s,{waterAt:a.scenery.waterAt,
  level:-a.elevationM,surfaceAt:()=>-Infinity});
 // Earlier contact wins. A solid at the same fraction takes precedence,
 // including a fatal airframe strike already registered by the wheel solver.
 if(s.impact||solid&&(!water||solid.fraction<=water.fraction)){
  s.impact??={...solid,time:s.time};
  s.result??={success:false,title:'撞击地面障碍物',detail:'滑跑中与障碍物发生接触。'};
 }else if(water){
  s.impact={...water,time:s.time};
  if(water.point.z<=-length){
   h.entry={...sample(s),...water,spools:s.engines.map(e=>e.spool),velocity:{...s.velocity}};
   s.result={success:false,title:'跑道尽头落海',detail:'飞机越过海堤并接触水面。救援为本次模拟演出。'};
  }else s.result={success:false,title:'撞击水面',detail:'飞机偏出跑道侧面后触水。'};
 }else if(!s.result&&s.runwayContact?.supported&&
   (s.airData.groundSpeed<.6||h.excursion.edge==='side'&&s.z>=-length&&Math.abs(s.x)>width/2+5)){
  s.result={success:false,reason:'ci605-land',title:'陆上冲出',detail:'飞机在陆地上越出跑道。检查接地点、方向和减速时机。'};
 }
}

// Retain only decisions and measured counters, not copies of the aircraft.
export function observeApproach(s){
 const h=s.ci605.story,k=s.kaiTak;
 const pass=h.passes[k.round-1]??={round:k.round,start:h.since,samples:0,aligned:0,speed:0};
 if(s.goAround){pass.toga??=s.time;return;}
 if(s.landed||h.stage!=='approach'||k.nav.distance<0)return;
 if(k.visual)pass.visual??=s.time;
 if(s.alerts?.items.some(a=>a.key==='windshear'&&a.level==='warning'))pass.warning??=s.time;
 if(k.nav.distance<3200){
  pass.samples++;
  if(Math.abs(k.nav.cross)<60)pass.aligned++;
  if(Math.abs(s.speed*KT-153)<=10)pass.speed++;
  pass.prepared=s.gearPosition>.98&&Math.abs(s.flapPosition-s.landingConfig)<.05&&
   s.spoilersArmed&&s.landingChecklistConfirmed;
 }
}

export function rollMetrics(timeline){
 return timeline.filter(e=>e.action==='touchdown').map(td=>{
  const events=timeline.filter(e=>e.roll===td.roll);
  const start=events.find(e=>e.action==='lever-advance');
  const response=events.find(e=>e.action==='corrected');
  const end=response??events.find(e=>e.action==='roll-end');
  return {...td,anomaly:!start?'none':response?'corrected':'unresolved',
   secondsToAction:response&&start?response.time-start.time:null,
   abnormalDistance:start&&end?end.pathM-start.pathM:null,
   braked:events.some(e=>e.active&&['pedals','autobrake','reverse'].includes(e.action)),
   stopped:end&&events.some(e=>e.action==='roll-end'&&e.reason==='stopped')};
 });
}

export function grade({passes,rolls,outcome,damage}){
 const last=passes.at(-1),roll=rolls.findLast(r=>r.round===last?.round);
 const warnings=passes.filter(p=>p.warning!=null);
 const responded=warnings.filter(p=>p.toga!=null&&p.toga-p.warning<=5).length;
 const escaped=outcome==='ci605-fuel';
 const safe=outcome==='ci605-stand';
 const observed=last?.samples>0;
 const scores={
  preparation:last?.prepared?10:0,
  path:observed?Math.round((8*last.aligned+7*last.speed)/last.samples):0,
  weather:warnings.length?Math.round(25*responded/warnings.length):observed&&(roll||escaped)?25:0,
  decision:escaped?20:(roll?.manual&&roll.visual?10:0)+
   (roll?.braked&&(roll.anomaly==='none'||roll.secondsToAction!=null&&roll.secondsToAction<=5)?10:0),
  landing:roll?(roll.descent<=3?5:0)+(roll.offset<=10?5:0)+(roll.braked&&roll.stopped?10:0):0,
  safety:safe&&!damage?10:escaped?5:0,
 };
 const captain=scores.weather+scores.decision;
 const technique=scores.preparation+scores.path+scores.landing+scores.safety;
 return {scores,captain,technique,total:captain+technique,responded,warnings:warnings.length};
}

export function settleCi605(s){
 const r=s.result,h=s.ci605;
 if(r.report)return;
 const parked=s.phase==='parked'&&h.taxi?.stand===21&&r.physicalSuccess;
 const outcome=parked?'ci605-stand':h.entry?'ci605-sea':s.impact?'ci605-collision':
  r.reason==='ci605-fuel'||r.reason==='ci605-land'?r.reason:'ci605-incomplete';
 const report={outcome,passes:h.story.passes,rolls:rollMetrics(h.timeline),damage:s.runwayContact?.damage,
  excursion:h.excursion,entry:h.entry,impact:s.impact,end:sample(s)};
 Object.assign(report,grade(report));
 Object.assign(r,{outcome,report,score:report.total,success:!!parked,physicalSuccess:!!parked,
  levelCleared:!!(parked&&r.levelCleared&&!s.mission.practice)});
}
