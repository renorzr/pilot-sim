// Shared implicit strut model. All axles in a gear group load the same spring.
import {G,clamp} from './constants.js';

export function strut(g,spec,m,h,old,axisNormal){
 const k=m*G/(spec.groups.length*spec.staticCompression);
 const damp=2*Math.sqrt(k*m/spec.groups.length)*.85;
 const soft=axisNormal*axisNormal/(h*(h*k+damp));
 return {g,k,damp,soft,axisNormal,impulse:0,old};
}

export function wheelImpulse(row,group,v,h){
 const {axisNormal,old,damp,k,soft,impulse,g}=group;
 const bias=(Math.max(row.gap,-g.travel*axisNormal)+old*axisNormal*damp/(h*k+damp))/h;
 const spring=-(v+bias+soft*impulse)/(row.eff+soft);
 // At full travel the strut becomes a rigid unilateral constraint.
 const hard=-(v+Math.max(0,row.gap+g.travel*axisNormal)/h)/row.eff;
 return Math.max(0,row.impulse+Math.max(spring,hard));
}

export function strutCompression(g,h){
 return clamp((g.impulse*g.axisNormal/h+g.damp*g.old/h)/(g.k+g.damp/h),0,g.g.travel);
}
