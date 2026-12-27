import {FT,KT,RAD,RUNWAY,wrap} from '../sim/constants.js';
import {altitudeMSLFt} from '../sim/altitude.js';
import {runwayHeading} from '../airports/registry.js';

const start={x:-5000,z:24000};
// Inbound unit normal and clear opening in world metres. The aircraft
// reference point crosses this plane, independently of the camera or mesh.
const course=[
 [-5300,20700,3000],[-6400,17400,3000],
 [-6500,14100,3350],[-5500,10800,3600],
 [-4900,7500,3250],[-4900,4200,3000],
];
export const trainingGates=course.map(([x,z,feet],i)=>{
 const [px,pz]=course[i-1]??[start.x,start.z];
 const length=Math.hypot(x-px,z-pz);
 return {x,y:RUNWAY.ground+feet/FT,z,feet,nx:(x-px)/length,nz:(z-pz)/length,halfWidth:180,halfHeight:62};
});
export const airExercise=s=>s.mission?.kind==='handling'||s.mission?.kind==='energy';
export const activeGate=s=>s.levelId==='handling'&&s.mission?.kind==='handling'&&!s.result?trainingGates[s.mission.gateIndex]:null;
export function initializeAirExercise(s){
 const turns=s.mission.kind==='handling',alt=turns?3000:2600;
 Object.assign(s,start,{y:RUNWAY.ground+alt/FT,airborne:true,noseWheelDown:false,phase:'enroute',
  gear:false,gearPosition:0,speed:(turns?200:180)/KT,previousRA:alt,selectedAltitude:3000,
  selectedSpeed:200,speedMode:'selected',autoThrust:turns,throttle:turns?.78:0,
  checkpointLabel:'关卡起点'});
 s.systems.apAvailable=false;
 if(!turns)s.systems.autoThrustAvailable=false;
 Object.assign(s.mission,{gateIndex:0,error:0,excursion:0,resets:0});
}
export function aimAtGate(s){
 const gate=activeGate(s);
 if(!gate)return;
 const dx=gate.x-s.x,dz=s.z-gate.z;
 if(Math.hypot(dx,dz)>150)s.selectedHeading=(runwayHeading(s)+Math.atan2(dx,dz)/RAD+360)%360;
 s.selectedAltitude=gate.feet;
}
const side=(p,g)=>(p.x-g.x)*g.nx+(p.z-g.z)*g.nz;
export function gateCrossing(a,b,g){
 const from=side(a,g),to=side(b,g);
 if(from>=0||to<0)return null;
 const t=-from/(to-from);
 const dx=a.x+(b.x-a.x)*t-g.x,dz=a.z+(b.z-a.z)*t-g.z;
 const lateral=(dx*g.nz-dz*g.nx)/g.halfWidth,vertical=(a.y+(b.y-a.y)*t-g.y)/g.halfHeight;
 return Math.max(Math.abs(lateral),Math.abs(vertical));
}
function targets(s){
 const speed=s.speed*KT-200,alt=altitudeMSLFt(s)-3000;
 return {speed,alt,error:Math.max(Math.abs(speed)/10,Math.abs(alt)/120)};
}
const fail=(s,title,detail)=>{s.result={success:false,title,detail};};
export function assessAirExercise(s,previous,dt,finish,checkpoint){
 const m=s.mission,g=activeGate(s);
 if(!s.airborne||s.landed)return fail(s,'空中训练中断','保持安全离地高度后再尝试。');
 if(g){
  const offset=gateCrossing(previous,s,g);
  if(side(previous,g)>0||offset!==null&&offset>=1-1e-9)
   return fail(s,'错过引导门','跟随 FD，从正面穿过当前蓝门开口。');
  if(offset!==null){
   m.error+=offset;
   m.gateIndex++;
   if(m.gateIndex===trainingGates.length)return finish(s,'空中操纵完成','已依次穿过全部蓝门，越接近中心得分越高。',100-50*m.error/trainingGates.length);
   aimAtGate(s);
   checkpoint?.(s,'穿越蓝色引导门');
  }else if(s.time>360)return fail(s,'未能到达引导门','跟随 FD，从正面穿过当前蓝门开口。');
  return;
 }
 const {error,speed,alt}=targets(s);
 const inside=error<=1+1e-9&&!s.airData.stalled&&!s.autoPilot&&!s.autoThrustActive;
 m.excursion=Math.abs(speed)>40||Math.abs(alt)>600?m.excursion+dt:0;
 if(m.excursion>=15||s.time>=360)return fail(s,'未能稳定速度与高度','用推力调速，小幅修正俯仰，提前改平。');
 if(!inside){
  if(m.stableSeconds>0)m.resets++;
  m.stableSeconds=0;m.error=0;
  return;
 }
 m.error+=error*dt;m.stableSeconds+=dt;
 if(m.stableSeconds+1e-6>=160)finish(s,'速度与高度管理完成','已连续保持 160 秒。偏差越小、计时重置越少，得分越高。',100-30*m.error/m.stableSeconds-3*m.resets);
}
export function airChecks(s){
 const m=s.mission;
 if(m.kind==='handling')return ['左转穿过前两道门','右转并爬升至 3,600 ft','下降穿过最后两道门'].map((label,i)=>({label,ok:m.gateIndex>=2*i+2}));
 const {speed,alt}=targets(s);
 return [{label:'空速 200 ±10 kt',ok:Math.abs(speed)<=10+1e-9},{label:'海拔 3,000 ±120 ft',ok:Math.abs(alt)<=120+1e-9},
  {label:`连续保持 ${Math.floor(m.stableSeconds)} / 160 秒`,ok:m.stableSeconds+1e-6>=160}];
}
export function airInstruction(s){
 const g=activeGate(s);
 if(g){
  const turn=wrap(Math.atan2(g.x-s.x,s.z-g.z)-s.yaw);
  const direction=Math.abs(turn)<2*RAD?'机翼改平':turn<0?'向左转弯':'向右转弯';
  const delta=g.feet-altitudeMSLFt(s);
  const vertical=Math.abs(delta)<60?'保持高度':delta>0?'轻拉爬升':'轻推下降';
  return `蓝门 ${s.mission.gateIndex+1}/6 · ${direction} · ${vertical} · ${g.feet} ft`;
 }
 const {speed,alt}=targets(s);
 if(s.mission.excursion>0)return '严重偏差 · 15 秒内恢复空速和高度';
 if(Math.abs(speed)>10)return speed<0?'W 增加推力至 200 kt · 小幅调整俯仰':'S 收小推力至 200 kt · 小幅调整俯仰';
 if(Math.abs(alt)>120)return alt<0?'轻拉爬升至海拔 3,000 ft · 注意补推力':'轻推下降至海拔 3,000 ft · 注意收推力';
 return `保持 200 kt 和海拔 3,000 ft · ${Math.floor(s.mission.stableSeconds)} / 160 秒`;
}
