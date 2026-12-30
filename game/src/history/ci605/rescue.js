import {clamp} from '../../sim/constants.js';
import {siteUrl} from '../../urls.js';
import mixes from './rescue.json' with {type:'json'};

export function rescueMix(language){
 const asset=mixes[language];
 return {asset,language,duration:asset.duration,src:siteUrl(asset.path),key:'ci605-'+language};
}

// Presentation on a private copy. No buoyancy or survival rating is inferred
// from another aircraft's ditching profile.
export function floatAircraft(v,t){
 const p=v.ci605.entry;
 const decay=Math.exp(-1.7*t),wave=Math.sin(1.8*t);
 const glide=(1-Math.exp(-.87*t))/.87;
 v.rescueTime=t;
 v.x=p.x+p.velocity.x*glide+.12*t;
 v.z=p.z+p.velocity.z*glide;
 v.y=p.surface+1.27+(p.y-p.surface-1.27)*decay+.21*wave;
 v.yaw=p.yaw+.035*(1-decay);
 v.pitch=p.pitch*decay-.021*wave*Math.exp(-.24*t)+.008*wave;
 v.roll=p.roll*decay+.028*Math.sin(.91*t);
 v.time=p.time+t;
 v.engines.forEach((e,i)=>e.spool=p.spools[i]*decay);
}

export function rescueCamera(s,t){
 const wide=t>=24;
 const radius=wide?114+(t-24)*3:t<9?89:74;
 const bearing=(wide?2.41+.037*(t-24):t<9?1.17+.078*t:2.65-.042*(t-9))-s.yaw;
 const height=wide?37+2*(t-24):t<9?9+t:6+Math.sin(t*.25)*2;
 const focus=t>=9&&!wide?16:0;
 return {position:[s.x+radius*Math.sin(bearing),s.y+height,s.z+radius*Math.cos(bearing)],
  target:[s.x+focus*.45,s.y+1,s.z-focus],fov:wide?43:47};
}

export const ramp=(t,at,length)=>clamp((t-at)/length,0,1);
