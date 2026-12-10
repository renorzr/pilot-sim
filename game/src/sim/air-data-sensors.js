import {KT,clamp} from './constants.js';
// Measurement-only layer. Never writes velocity, speed, airData or aircraft pose.
export function createAirDataSensors(age=0){return{age,phase:'unreliable',sources:[],selected:0};}
export function updateAirDataSensors(s,dt=0){
 const d=s.airDataSensors;if(!d)return;
 d.age+=dt;const t=d.age,kt=s.airData.ias*KT;
 const recovered=[t>=28,t>=44,t>=52];
 d.phase=s.af447?'unreliable':recovered.every(Boolean)?'recovered':recovered.some(Boolean)?'recovering':'unreliable';
 // AF447's persistent obstruction is a gameplay adaptation. Availability can
 // return while accuracy does not. High incidence independently loses pressure.
 const incidence=clamp((Math.abs(s.airData.alpha)-.35)/.25,0,1);
 d.sources=recovered.map((ok,i)=>{
  const obstruction=s.af447?105+23*Math.sin(t*.18+i*1.7)+8*Math.sin(t*.65+i):ok?kt:Math.max(20,55+12*Math.sin(t*.65+i*1.7));
  const measured=obstruction*(1-incidence*.92),sound=Math.sqrt(1.4*287.05*(288.15-.0065*Math.min(11000,s.y)));
  return{ias:measured/KT,mach:measured/KT/Math.sqrt(s.airData.density/1.225)/sound,valid:measured>=30,aoaValid:measured>=60,consistent:!s.af447&&ok&&incidence<.05};
 });
 d.disagree=d.sources.some(x=>!x.consistent)||Math.max(...d.sources.map(x=>x.ias))-Math.min(...d.sources.map(x=>x.ias))>20/KT;
 return d;
}
const selected=s=>s.airDataSensors?.sources?.[s.airDataSensors.selected??0];
export const indicatedAirspeed=s=>s.af447?(Number.isFinite(selected(s)?.ias)?selected(s).ias:NaN):selected(s)?.ias??s.speed;
export const indicatedSpeedValid=s=>s.af447?selected(s)?.valid===true&&Number.isFinite(selected(s)?.ias):selected(s)?.valid??true;
