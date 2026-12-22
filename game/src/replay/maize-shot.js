import {airportOf} from '../airports/registry.js';
import {smooth} from './shot-geometry.js';

const mix=(a,b,t)=>a+(b-a)*t;
export const pullbackSeconds=4;

// Store the focus relative to the aircraft, not the last patch of ground.
// This keeps following the airframe across gaps without bridging the ruts.
export function maizeShot(seg,end){
 const td=end?.offField?.touchdown,stop=end?.ural178?.stopAt;
 if(end?.water||!td?.part||
    ![td.time,td.point?.x,td.point?.z].every(Number.isFinite)||
    td.time<seg.start||td.time>seg.end)return null;
 const trail=seg.trail.filter(p=>p.time>=td.time&&p.time<=seg.end&&p.hits?.length);
 if(!trail.length)return null;
 // The scoring surface is fixed at touchdown. A later loaded part can
 // reach a crop even when the first contact was on a verge or road.
 if(end.offField.strip!=='corn'){
  const fields=airportOf(end).scenery?.fields;
  if(!fields||!trail.some(p=>p.hits.some(h=>fields.at(h.x,h.z).crop)))return null;
 }
 const first=trail[0],yaw=first.yaw;
 if(!Number.isFinite(yaw))return null;
 const lateral=(td.point.x-first.x)*Math.cos(yaw)+(td.point.z-first.z)*Math.sin(yaw);
 const side=Math.abs(lateral)>.5?Math.sign(lateral):1;
 let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 const focus=[];
 for(const p of trail){
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  const offset=h=>({right:(h.x-p.x)*c+(h.z-p.z)*s,back:(h.z-p.z)*c-(h.x-p.x)*s});
  // Prefer the visible nacelle or main gear over the far side and nose.
  let best=-Infinity,hit;
  for(const h of p.hits){
   minX=Math.min(minX,h.x);maxX=Math.max(maxX,h.x);
   minZ=Math.min(minZ,h.z);maxZ=Math.max(maxZ,h.z);
   const v=offset(h),score=side*v.right-.25*Math.abs(v.back);
   if(score>best){best=score;hit=v;}
  }
  const prev=focus.at(-1);
  if(!prev)focus.push({time:td.time,...offset(td.point)});
  else{
   const t=1-Math.exp(-(p.time-prev.time)/.34);
   focus.push({time:p.time,right:mix(prev.right,hit.right,t),back:mix(prev.back,hit.back,t)});
  }
 }
 const center={x:(minX+maxX)/2,z:(minZ+maxZ)/2};
 const radius=Math.hypot(maxX-minX,maxZ-minZ)/2+30;
 return {template:'maize-slide',kind:'air',side,focus,center,radius,
  contact:td,stop:Number.isFinite(stop)&&stop<=seg.end?stop:null};
}

export function maizePose(s,shot,{heightAt,aspect}){
 const {side,focus,center,radius,contact,stop}=shot;
 const time=s.time,age=time-contact.time;
 const i=Math.max(0,focus.findLastIndex(p=>p.time<=time));
 const a=focus[i],b=focus[i+1]??a,t=b===a?0:(time-a.time)/(b.time-a.time);
 const right=mix(a.right,b.right,t),back=mix(a.back,b.back,t);
 const c=Math.cos(s.yaw),sn=Math.sin(s.yaw);
 const x=s.x+c*right-sn*back,z=s.z+sn*right+c*back;
 const ground=heightAt(x,z,s);
 // Look down the fresh rut from behind the swept wing. Ease the focus
 // aft only after contact so the first load stays centred on the cut.
 const follow=smooth(age/.9),wake=4*follow;
 const reveal=stop==null?0:smooth((time+(shot.hold??0)-stop)/pullbackSeconds);
 const target=[mix(x-sn*wake,center.x,reveal),mix(ground+1.6+Math.max(0,-age)*1.5,heightAt(center.x,center.z,s),reveal),mix(z+c*wake,center.z,reveal)];
 // Rotate out of the rear quarter towards a broadside, elevated overview.
 // Fit the track including the aircraft, leaving room for the result card.
 // Bound the eye relative to the wing even on a tail-first impact.
 // Otherwise the wing crosses into the distant flat canopy.
 const offset=mix(13,10,follow)-side*right;
 const behind=Math.max(5,19-back-wake);
 const angle=s.yaw+side*Math.atan2(behind,offset)*(1-reveal);
 const range=radius/(Math.sin(Math.PI/8)*Math.min(1,aspect*(shot.panel ? .59 : .84)));
 const across=mix(Math.hypot(offset,behind),range*.6,reveal);
 const px=target[0]+side*Math.cos(angle)*across,pz=target[2]+side*Math.sin(angle)*across;
 const py=Math.max(heightAt(px,pz,s)+4,target[1]+mix(4.8+2*follow,range*.8,reveal));
 return {position:[px,py,pz],target,subject:target,subjectRadius:mix(5,radius,reveal),
  part:contact.part,phase:reveal?'maize-overview':'maize-contact',tracking:true,
  fov:mix(43,45,reveal),near:.25,cameraClearance:1,minSeparation:20};
}
