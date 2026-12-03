import{trimAlpha}from'../../src/sim/aerodynamics.js';
// Explicit numerical input driver, never a runtime or browser completion API.
import{maskHold,maskMove,maskLayout,maskPath,maskHandle,releaseMask,stabilizeHold}from'../../src/history/sichuan/oxygen.js';
export function workMask(s,{stabilize=false}={}){const q=s.sichuan,t=q?.maskTask;if(!t||t.step==='fitting')return;
 if(stabilize&&!t.held&&(Math.abs(s.roll)>.07||Math.abs(s.pitch-trimAlpha(s))>.07||Math.abs(s.rollRate)>.025||Math.abs(s.pitchRate)>.025)){stabilizeHold(s,true,2);return;}
 if(q.stabilizing)stabilizeHold(s,false,q.gripPointer);
 const l=maskLayout(s),path=maskPath(s);if(!t.held)maskHold(s,true,true,1);
 if(path){const u=Math.min(1,t.progress+.01),count=path.length-1,index=Math.min(count-1,Math.floor(u*count)),f=u*count-index,a=path[index],b=path[index+1];maskMove(s,{x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f},1);if(t.progress>=.999&&s.time-t.heldAt>=1.2)releaseMask(s);}

 else maskMove(s,l[t.step],1);
}
