import {FT,KT,RAD,wrap} from '../sim/constants.js';
import {altitudeMSLFt} from '../sim/altitude.js';

const tasks=['AP1 接通并稳定','HDG 250°','ALT 4000 ft','SPD 210 kt','V/S −600 ft/min','ALT 3000 ft','手飞稳定 15 秒'];
export function initializeAutopilot(s){
 Object.assign(s,{x:-5000,z:32000,y:s.y+3000/FT,previousRA:3000,phase:'enroute',
  selectedAltitude:3000,selectedSpeed:200,speed:200/KT,gear:false,gearPosition:0,
  autoThrust:true,autoThrustActive:true,throttle:.78,airborne:true,noseWheelDown:false,checkpointLabel:tasks[0]});
 Object.assign(s.mission,{step:0,selectedVS:null,manualDeviation:0});
}
export const autopilotChecks=s=>tasks.map((label,i)=>({label,ok:s.mission.step>i}));
const headingError=s=>Math.abs(wrap(s.yaw+20*RAD))/RAD;
const onHeading=s=>s.selectedHeading===250&&headingError(s)<3&&Math.abs(s.roll)<4*RAD;
const atAltitude=(s,feet)=>s.selectedAltitude===feet&&Math.abs(altitudeMSLFt(s)-feet)<65&&Math.abs(s.verticalSpeed)<.8;
const atSpeed=s=>s.autoThrustActive&&s.speedMode==='selected'&&s.selectedSpeed===210&&Math.abs(s.speed*KT-210)<4;
export function autopilotInstruction(s){
 const m=s.mission;
 if(s.systems.fcuPowered===false)return '打开 FCU 面板电源';
 if(m.step===6){
  if(s.autoPilot)return '按 A 断开 AP1，平稳接管侧杆';
  return m.stableSeconds?'手飞保持 250°、3000 ft、210 kt 共 15 秒':'跟随 FD 稳住航向、高度和速度，计时将重新开始';
 }
 if(!s.autoPilot)return '按 A 接通 AP1，确认面板指示灯亮起';
 if(!s.autoThrustActive)return '选择 L CL，按 U 接通自动推力';
 if(!m.step&&s.selectedAltitude!==3000)return '选择 ALT 3000 ft，恢复平飞';
 if(!m.step)return '保持 AP1 接通，观察平飞姿态';
 if(!onHeading(s))return s.selectedHeading===250?'观察转弯，等待机翼改平':'点 HDG − 调至 250°，观察航向变化';
 if(m.step===1)return '航向已建立，保持 250°';
 if(m.step<=3&&!atAltitude(s,4000))return s.selectedAltitude===4000?'观察实际爬升，等待 4000 ft 改平':'点 ALT + 选择 4000 ft';
 if(m.step===2)return '保持 4000 ft，检查高度稳定';
 if(!atSpeed(s))return s.speedMode==='selected'&&s.selectedSpeed===210?'观察自动推力，等待空速稳定':'点 SPD + 选择 210 kt，确认选择模式';
 if(m.step===3)return '保持 210 kt，监控自动推力';
 if(m.step===4&&altitudeMSLFt(s)<3080)return '未建立指定下降率 · 先回到 4000 ft 再练习';
 if(m.selectedVS!==-600)return '点 V/S − 选择 −600 ft/min';
 if(s.selectedAltitude!==3000)return '点 ALT − 选择 3000 ft，开始下降';
 return m.step===4?'核对实际下降率 −600 ft/min':'保持下降，等待 3000 ft 自动改平';
}
export function updateAutopilot(s,dt,checkpoint){
 if(s.result)return;
 const m=s.mission,h=altitudeMSLFt(s);
 if(!s.airborne||s.landed||h<1800||h>5500||s.airData.stalled||Math.abs(s.roll)>45*RAD){
  s.result={success:false,levelCleared:false,title:'飞出训练范围',detail:'保持 1800–5500 ft，避免失速和大坡度。'};
  return;
 }
 const manual=m.step===6;
 let ok=s.systems.fcuPowered!==false&&(manual?!s.autoPilot:s.autoPilot&&s.systems.apAvailable)&&s.autoThrustActive;
 if(m.step>=1)ok&&=onHeading(s);
 if(m.step>=3)ok&&=atSpeed(s);
 switch(m.step){
  case 0:ok&&=atAltitude(s,3000)&&Math.abs(s.roll)<4*RAD;break;
  case 2:case 3:ok&&=atAltitude(s,4000);break;
  case 4:
   ok&&=s.selectedAltitude===3000&&m.selectedVS===-600&&Math.abs(s.guidance.verticalSpeed*FT*60+600)<20&&Math.abs(s.verticalSpeed*FT*60+600)<100;
   break;
  case 5:ok&&=m.selectedVS===-600&&atAltitude(s,3000);break;
  case 6:ok&&=atAltitude(s,3000);break;
 }
 if(manual&&!s.autoPilot&&!ok)m.manualDeviation+=dt;
 m.stableSeconds=ok?m.stableSeconds+dt:0;
 if(m.stableSeconds<(manual?15:4))return;
 m.events.push({type:'fcu',step:m.step,time:s.time});
 m.stableSeconds=0;m.step++;
 if(m.step===6)m.selectedVS=null;
 if(!manual){checkpoint(s,tasks[m.step]);return;}
 s.result={success:true,title:'自动驾驶训练完成',detail:'已核对飞行响应并手动保持稳定 15 秒。',score:Math.max(25,100-Math.round(m.manualDeviation)),levelCleared:!m.practice};
}
