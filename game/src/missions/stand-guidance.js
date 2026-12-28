import {clamp,KT,RAD,wrap} from '../sim/constants.js';
import {aircraftContacts} from '../aircraft/contact-anchors.js';

// Route progress remains monotone past the last vertex. The stop line has
// its own reference frame, even when the inbound route ends in a bend.
export function standProgress(s){
 const {points,stop,routeIndex:i}=s.ground;
 const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z;
 const u=clamp(((s.x-a.x)*dx+(s.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
 let route=(1-u)*Math.hypot(dx,dz);
 for(let j=i+1;j<points.length;j++)route+=Math.hypot(points[j].x-points[j-1].x,points[j].z-points[j-1].z);
 const x=s.x-stop.x,z=s.z-stop.z,c=Math.cos(stop.yaw),t=Math.sin(stop.yaw);
 const depth=z*c-x*t,side=x*c+z*t;
 const heading=wrap(s.yaw-stop.yaw),final=i===points.length-1;
 const cross=((s.z-a.z)*dx-(s.x-a.x)*dz)/(Math.hypot(dx,dz)||1);
 const near=s.ground.runwayVacated&&Math.min(route,Math.hypot(x,z))<=100+1e-6;
 const passed=near&&depth<-.01&&(final||route<20);
 return {route,depth,side,heading,final,near,passed,cross,
  chordError:Math.hypot(s.x-a.x-u*dx,s.z-a.z-u*dz),
  trackError:wrap(Math.atan2(dx,-dz)-s.yaw),
  distance:near&&(final||passed||s.ground.stage?.startsWith('tow-'))?Math.abs(depth):route};
}

// Keep the handoff inside the assigned lead. On the last chord the
// stand frame also covers a stopped overrun beyond the route endpoint.
export function atTowEntry(s,p){
 const g=s.ground,v=s.airData.groundSpeed;
 if(!g?.arrival||!g.runwayVacated||g.stage!=='taxi-in'||s.result||s.airborne||s.goAround||v*KT>12)return false;
 if(g.stand!==g.stop.ref||Math.hypot(g.points.at(-1).x-g.stop.x,g.points.at(-1).z-g.stop.z)>.01)return false;
 p??=standProgress(s);
 const {depth,side,heading,route,final}=p;
 if(route>50||Math.hypot(depth,side)>46||depth< -16||Math.abs(heading)>60*RAD)return false;
 if(v>.001&&depth<1+v*v/2.4)return false;
 if(final)return Math.abs(side)<=12&&Math.abs(p.cross)<=12;
 // A curved entrance can be close to another taxiway. Require both
 // progress along the current chord and a turn into the stand lead.
 const transfer=g.stand==='86B'&&aircraftContacts(s).nose[0].z< -18;
 const bearing=Math.atan2(g.stop.x-s.x,s.z-g.stop.z);
 return p.chordError<=8&&Math.abs(p.trackError)<28*RAD&&
  Math.abs(wrap(bearing-s.yaw))<(transfer?48:35)*RAD&&Math.abs(wrap(bearing-g.stop.yaw))<14*RAD;
}

export function standInstruction(s,p=standProgress(s)){
 const g=s.ground;
 if(g.towIssue)return g.towIssue;
 if(g.stage==='tow-stop')return s.airData.groundSpeed>.001?'自动接管 · 正在刹停':
  s.traffic?.guide?'已停稳 · 等待引导车让行':'已停稳 · 正在规划对接路线';
 if(g.stage==='tow-dock')return '牵引车靠近并对接前轮 · 无需操纵';
 if(g.stage==='tow-in')return g.tow.reverse?'牵引车推回调整 · 无需操纵':'自动牵引入位 · 无需操纵';
 if(g.stage==='tow-release')return '已入位 · 牵引车脱离';
 if(!p.near||g.stage!=='taxi-in')return null;
 if(atTowEntry(s,p))return '进入机位交接区 · 即将自动接管';
 if(p.depth< -16&&p.passed)return '滑过过远 · 刹停后重试本阶段';
 if(p.passed)return '已滑过机位 · 刹停后检查推回路径';
 if(p.final&&p.depth<1+s.airData.groundSpeed**2/2.4)return '接近停机线 · 立即刹停';
 return '沿引导路线减速 · 12 kt 以下自动接管';
}
