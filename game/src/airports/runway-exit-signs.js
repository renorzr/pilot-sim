import{airportOf,airportBaseId,runwayOptions,airportRunwayId}from'./registry.js';
import{sceneryFrame}from'../regions/scenery-frame.js';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function segmentDistance(p,a,b){const dx=b.x-a.x,dz=b.z-a.z,length=dx*dx+dz*dz,t=length?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/length)):0;return Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t);}
function labelOf(exit){const value=String(exit.ref||'').trim();return /^(EXIT|TAXI|JUNCTION|APRON)$/i.test(value)||!value?'EXIT':value.split(/[;,]/)[0].trim().slice(0,12);}
export function signsForRunway(airport,arrival){
 if(!arrival?.exits)return[];const half=airport.runway.width/2,result=[],paths=arrival.exits.map(e=>e.points),taxiSegments=[];
 for(const way of airport.data?.osm?.features||[]){if(!['taxiway','taxilane'].includes(way.tags?.aeroway))continue;const points=way.geometry.map(p=>airport.project(...p)),margin=(Number(way.tags.width)||23)/2+4;for(let i=1;i<points.length;i++)taxiSegments.push({a:points[i-1],b:points[i],margin});}
 const onPavement=p=>taxiSegments.some(s=>segmentDistance(p,s.a,s.b)<s.margin)||(airport.data?.sceneRunways||airport.data?.runways||[]).some(r=>{const a=airport.project(r.ends[0].longitude,r.ends[0].latitude),b=airport.project(r.ends[1].longitude,r.ends[1].latitude),dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz,t=((p.x-a.x)*dx+(p.z-a.z)*dz)/l2;return t>=0&&t<=1&&segmentDistance(p,a,b)<r.widthM/2+7;});
 for(const exit of arrival.exits){const ps=exit.points;if(!ps?.length)continue;const index=ps.findIndex(p=>Math.abs(p.x)>half+8);if(index<1)continue;let from=ps[index-1],to=ps[index],j=index-1;while(j>0&&Math.abs(from.x)>half){to=from;from=ps[--j];}
  const side=Math.sign(to.x)||1,dx=to.x-from.x,dz=to.z-from.z;if(side*dx<=0)continue;const turn=Math.atan2(Math.abs(dx),-dz)*180/Math.PI;if(turn>125)continue;
  const t=dx?Math.max(0,Math.min(1,(side*half-from.x)/dx)):0,intersectionZ=from.z+(to.z-from.z)*t;if(intersectionZ> -80||intersectionZ< -airport.runway.length+40)continue;
  let p={x:side*(half+12),z:intersectionZ+45};
  // Put the frangible board ahead of the exit, clear of its painted path.
  const blocked=()=>onPavement(p)||paths.some(path=>path.slice(1).some((b,i)=>segmentDistance(p,path[i],b)<16));
  for(let step=0;step<20&&blocked();step++)p.z+=8;if(blocked())continue;
  const label=labelOf(exit),sign={...p,label,side,turn,arrow:turn<70?'ahead':turn>110?'back':'side',intersectionZ,runwayId:airport.runway.id,airportId:airport.id,sourceId:exit.sourceId,placement:'estimated-from-source-exit',width:Math.max(3.6,Math.min(7,label.length*.65+1.5)),height:1.15};
  const duplicate=result.findIndex(s=>s.side===side&&Math.abs(s.intersectionZ-intersectionZ)<90);
  if(duplicate>=0){if(result[duplicate].label==='EXIT'&&label!=='EXIT')result[duplicate]=sign;continue;}result.push(sign);
 }
 return result;
}
function sourceExitBranches(airport){
 const exits=[],half=airport.runway.width/2;
 for(const way of airport.data.osm.features){if(way.tags?.aeroway!=='taxiway'||way.geometry.length<2)continue;const points=way.geometry.map(p=>airport.project(...p));let best=-1;
  for(let i=0;i<points.length;i++){const p=points[i];if(p.z> -80||p.z< -airport.runway.length+40||Math.abs(p.x)>half-2)continue;if(best<0||Math.abs(p.x)<Math.abs(points[best].x))best=i;}
  if(best<0)continue;for(const side of[-1,1]){if(way.tags.oneway==='yes'&&side<0||way.tags.oneway==='-1'&&side>0)continue;const ps=side>0?points.slice(best):points.slice(0,best+1).reverse();if(ps.some(p=>Math.abs(p.x)>half+8))exits.push({ref:way.tags.ref||'EXIT',sourceId:way.id,z:ps[0].z,points:ps});}
 }return{exits};
}
export function runwayExitSigns(airport,arrivals){
 const result=[],base=airportOf(airportBaseId(airport)),ids=base.regionAirports||[base.id];
 for(const id of ids)for(const option of runwayOptions(id)){const frameId=airportRunwayId(id,option.id),source=airportOf(frameId),frame=sceneryFrame(source,airport),front=frame.vector({x:0,z:1});for(const sign of signsForRunway(source,arrivals[frameId]||sourceExitBranches(source))){const local=frame.point(sign);result.push({...sign,x:local.x,z:local.z,rotation:Math.atan2(front.x,front.z)});}}
 return result;
}
