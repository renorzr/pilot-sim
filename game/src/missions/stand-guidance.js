import {clamp,RAD,wrap} from '../sim/constants.js';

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
  distance:near&&(final||passed||s.ground.stage?.startsWith('tow-'))?Math.abs(depth):route};
}

export function standInstruction(s,p=standProgress(s)){
 const g=s.ground;
 if(g.towIssue)return g.towIssue;
 if(g.stage==='tow-stop')return s.airData.groundSpeed>.001?'自动刹停 · 保持对正':'已停稳 · 等待引导车让行';
 if(g.stage?.startsWith('tow-'))return g.stage==='tow-in'&&g.tow?.reverse?'牵引车推回机位 · 无需操纵':'自动牵引入位 · 无需操纵';
 if(!p.near)return null;
 if(p.depth< -16&&p.passed)return '滑过过远 · 刹停后重试本阶段';
 if(Math.abs(p.final?p.side:p.cross)>=4)return '横向偏离 · 减速对正或重试本阶段';
 if(p.final&&Math.abs(p.heading)>20*RAD)return '航向偏差 · 减速对正或重试本阶段';
 if(p.passed)return '已滑过机位 · 刹停后检查推回路径';
 if(p.final&&p.depth<12+s.airData.groundSpeed**2/2.4)return '接近停机线 · 立即刹停，保持对正';
 return '减速对正机位 · 12 kt 以下准备接管';
}
