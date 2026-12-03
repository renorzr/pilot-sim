import{clamp}from'../../sim/constants.js';
import{msl}from'./geometry.js';
// Game estimates, not medical timing. The physiological rate is freshly sampled.
export const HYPOXIA_LIMIT=1;
export const MASK_HOLDS={release:.8,seal:1.8,oxygen:1.4};
export const MASK_STEPS=['release','draw','seal','oxygen','fitting'];
const advanceTask=(s,t)=>{t.step=MASK_STEPS[MASK_STEPS.indexOf(t.step)+1];t.progress=0;t.held=t.inside=false;t.point=null;delete t.heldAt;t.lastAction=s.time;if(t.step==='fitting')s.sichuan.maskAt=s.time;};
export function beginMask(s){const q=s.sichuan;if(!q||s.result||!q.cracked||q.maskFitted||q.maskTask||q.incapacitation)return false;q.maskTask={step:'release',progress:0,held:false,inside:false,started:s.time,lastAction:s.time,attempt:0};return true;}
export function failMask(s){const q=s.sichuan,t=q?.maskTask;if(!t)return false;q.maskTask={step:'release',progress:0,held:false,inside:false,started:s.time,lastAction:s.time,attempt:t.attempt+1,failedAt:s.time};q.maskFailures=(q.maskFailures||0)+1;return false;}
export function maskLayout(s){const q=s.sichuan,c=q?.coldStress||0,w=q?.broken?1:0;
 const x=w*(Math.sin(s.time*2.1)*1.2+Math.sin(s.time*5.3)*.55)+c*Math.sin(s.time*7)*1.8,y=w*Math.sin(s.time*2.7)+c*Math.sin(s.time*8.3)*1.2,p=(a,b)=>({x:a+x,y:b+y});
 return{release:p(18,64),draw:p(18,64),seal:p(58,63),oxygen:p(58,73),path:[p(18,64),p(27,70),p(34,59),p(45,67),p(58,63)]};
}
export function maskPath(s,step=s.sichuan?.maskTask?.step){return step==='draw'?maskLayout(s).path:null;}
export function maskHandle(s){const t=s.sichuan?.maskTask;return t&&maskPath(s)&&t.point?t.point:maskLayout(s)[t?.step];}

export function stabilizeHold(s,held,pointerId=0){const q=s.sichuan;if(!q||s.result||q.incapacitation)return false;if(held&&(q.maskTask?.held||q.stabilizing&&q.gripPointer!==pointerId))return false;if(!held&&q.gripPointer!==pointerId)return false;q.stabilizing=!!held;q.gripPointer=held?pointerId:null;return true;}
export function maskHold(s,held,inside=held,pointerId=0){const q=s.sichuan,t=q?.maskTask;if(!t||q.maskFitted||s.result||q.incapacitation||t.step==='fitting')return false;if(!held)return releaseMask(s);if(q.stabilizing||t.held&&t.pointerId!==pointerId)return false;if(!inside)return failMask(s);t.held=true;t.inside=true;t.pointerId=pointerId;t.lastAction=s.time;t.heldAt??=s.time;return true;}
export function maskMove(s,point,pointerId=0){const t=s.sichuan?.maskTask;if(!t?.held||t.pointerId!==pointerId)return false;t.point={...point};const layout=maskLayout(s);
 const path=maskPath(s);if(!path){const p=layout[t.step];if(Math.hypot(point.x-p.x,point.y-p.y)>2.5)return failMask(s);return true;}
 let best=Infinity,along=0;for(let i=0;i<path.length-1;i++){const a=path[i],b=path[i+1],dx=b.x-a.x,dy=b.y-a.y,u=clamp(((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy),0,1),distance=Math.hypot(point.x-a.x-u*dx,point.y-a.y-u*dy);if(distance<best){best=distance;along=(i+u)/(path.length-1);}}
 if(best>2.8||along>t.progress+.19||along<t.progress-.1)return failMask(s);t.progress=Math.max(t.progress,along);t.lastAction=s.time;return true;
}
export function releaseMask(s,{cancel=false}={}){const q=s.sichuan,t=q?.maskTask;if(!t)return;q.stabilizing=false;q.gripPointer=null;if(!t.held)return;t.held=false;t.inside=false;if(cancel)return failMask(s);if(maskPath(s)&&t.progress>=.97&&s.time-(t.heldAt??s.time)>=1.1){advanceTask(s,t);return true;}return failMask(s);}
export function maskAction(){return false;}
export function pauseMask(s){const q=s.sichuan,t=q?.maskTask;if(!q)return;q.stabilizing=false;q.gripPointer=null;if(t?.held){t.held=false;t.inside=false;t.progress=0;t.point=null;delete t.heldAt;t.lastAction=s.time;}}
export function maskOpacity(s){const q=s.sichuan,t=q?.maskTask;if(!t||t.step!=='fitting')return 0;const u=clamp((s.time-q.maskAt)/.6,0,1);return Math.min(1,u/.15,(1-u)/.15);}
export function oxygenEffective(s){const q=s.sichuan;return !!q?.maskFitted&&q.oxygenSeconds>0&&!q.oxygenFault;}
export function exteriorAllowed(s,{replay=false}={}){if(replay||s.result)return true;const q=s.sichuan;return !q||!q.incapacitation&&!q.maskTask&&(!q.broken||oxygenEffective(s)||q.cabinAltitude<3000&&s.time-q.brokenAt>10);}
export function updateOxygen(s,dt,random=Math.random){const q=s.sichuan,t=q.maskTask,altitude=msl(s);
 if(t?.held&&t.point)maskMove(s,t.point,t.pointerId);
 if(q.maskTask!==t)return updateOxygen(s,dt,random);
 if(t&&t.step!=='fitting'){
  if(!t.held&&s.time-t.lastAction>6&&t.step!=='release')failMask(s);
  else if(t.held&&t.inside&&MASK_HOLDS[t.step]){t.progress=Math.min(1,t.progress+dt/(MASK_HOLDS[t.step]*(1+(q.coldStress||0)*.8)));if(t.progress>=1)advanceTask(s,t);}
 }
 if(t?.step==='fitting'&&s.time-q.maskAt>=.6){q.maskFitted=true;q.maskAt=null;q.maskTask=null;q.stabilizing=false;q.justMasked=true;}
 q.cabinAltitude+=((q.broken?altitude:1900)-q.cabinAltitude)*(1-Math.exp(-dt/(q.broken?1.4:20)));
 q.maskEffective=oxygenEffective(s);if(q.maskEffective&&q.broken)q.oxygenSeconds=Math.max(0,q.oxygenSeconds-dt);
 if(q.hypoxiaRateAt==null||s.time>=q.hypoxiaRateAt){q.hypoxiaTarget=.6+random()*1.0;q.hypoxiaRateAt=s.time+1.2+random()*3.2;}
 q.hypoxiaRate=(q.hypoxiaRate??1)+(q.hypoxiaTarget-(q.hypoxiaRate??1))*(1-Math.exp(-dt/1.1));
 const demand=clamp((q.cabinAltitude-3000)/6500,0,1.3);
 q.hypoxia=clamp(q.hypoxia+(q.broken&&!q.maskEffective&&demand>0?demand*demand*q.hypoxiaRate/12:-.065)*dt,0,HYPOXIA_LIMIT);
 const age=s.time-q.brokenAt;if(q.broken&&!q.maskEffective&&age>=0&&age<8)q.hypoxia=Math.max(q.hypoxia,.085*clamp(age/4,0,1)*clamp(demand,0,1));
 q.maxHypoxia=Math.max(q.maxHypoxia,q.hypoxia);
 if(q.broken&&q.cabinAltitude>3000){q.highExposure+=dt;q.passengerOxygen=Math.max(0,q.passengerOxygen-dt);if(q.passengerOxygen===0)q.passengerRisk+=demand*dt/180;}
 return q.hypoxia>=HYPOXIA_LIMIT?'hypoxia':q.passengerRisk>=1?'passengers':null;
}
