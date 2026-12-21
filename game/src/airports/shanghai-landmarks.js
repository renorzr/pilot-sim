import source from './data/shanghai-landmarks.json' with {type:'json'};
import {airportOf,terrainSource} from './registry.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {sceneryFrame} from '../regions/scenery-frame.js';
import {convexPart} from './convex-obstacle.js';

export const SHANGHAI_LANDMARKS=source.landmarks;
const ids=new Set(SHANGHAI_LANDMARKS.map(o=>o.id)),RAD=Math.PI/180,localModels=new Map(),worldModels=new Map();
export const isShanghaiLandmark=id=>ids.has(id.split('/').slice(0,2).join('/'));
const circle=(r,n=24,angle=0)=>Array.from({length:n},(_,i)=>[r*Math.cos(i/n*Math.PI*2+angle),r*Math.sin(i/n*Math.PI*2+angle)]);
const rect=(w,d)=>[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
function loft(name,bottom,top,material='glass'){
 const n=bottom.length,faces=[Array.from({length:n},(_,i)=>i),Array.from({length:n},(_,i)=>n+i)];
 for(let i=0;i<n;i++){const j=(i+1)%n;faces.push([i,j,j+n,i+n]);}
 return convexPart(name,[...bottom,...top],faces,material);
}
function frustum(name,shape,y0,y1,scale0=1,scale1=1,angle=0,material='glass'){
 const co=Math.cos(angle),si=Math.sin(angle),ring=(y,s)=>shape.map(([x,z])=>[(x*co+z*si)*s,y,(-x*si+z*co)*s]);
 return loft(name,ring(y0,scale0),ring(y1,scale1),material);
}
function twistedBand(name,shape,y0,y1,scale0,scale1,angle0,angle1){
 const ring=(y,s,a)=>shape.map(([x,z])=>[(x*Math.cos(a)+z*Math.sin(a))*s,y,(-x*Math.sin(a)+z*Math.cos(a))*s]),bottom=ring(y0,scale0,angle0),top=ring(y1,scale1,angle1),n=shape.length,faces=[Array.from({length:n},(_,i)=>i),Array.from({length:n},(_,i)=>n+i)],materials=['internal','internal'];
 // Convex hull of two parallel convex rings: each ring edge supports one
 // vertex on the opposite ring. Adjacent bands share their boundary exactly.
 for(const [a,b,offset,otherOffset]of[[bottom,top,0,n],[top,bottom,n,0]])for(let i=0;i<n;i++){
  const j=(i+1)%n,nx=a[j][2]-a[i][2],nz=a[i][0]-a[j][0];let best=0;
  for(let k=1;k<n;k++)if(nx*b[k][0]+nz*b[k][2]>nx*b[best][0]+nz*b[best][2])best=k;
  faces.push([i+offset,j+offset,best+otherOffset]);materials.push(i%10===4?'silver':'glass');
 }
 return convexPart(name,[...bottom,...top],faces,'glass',{faceMaterials:materials});
}
function beam(name,a,b,r,material='concrete',n=12){
 const up=b.map((x,i)=>x-a[i]),length=Math.hypot(...up),v=up.map(x=>x/length),axis=Math.abs(v[1])<.9?[0,1,0]:[1,0,0],u=[v[1]*axis[2]-v[2]*axis[1],v[2]*axis[0]-v[0]*axis[2],v[0]*axis[1]-v[1]*axis[0]],ul=Math.hypot(...u),right=u.map(x=>x/ul),back=[v[1]*right[2]-v[2]*right[1],v[2]*right[0]-v[0]*right[2],v[0]*right[1]-v[1]*right[0]],ring=p=>circle(r,n).map(([x,z])=>p.map((q,i)=>q+right[i]*x+back[i]*z));
 return loft(name,ring(a),ring(b),material);
}
function sphere(name,y,r){
 const vertices=[[0,y-r,0]],faces=[],materials=[],segments=32,rings=16;
 for(let j=1;j<rings;j++){const a=-Math.PI/2+Math.PI*j/rings;for(const[x,z]of circle(r*Math.cos(a),segments))vertices.push([x,y+r*Math.sin(a),z]);}
 const top=vertices.push([0,y+r,0])-1;
 for(let i=0;i<segments;i++){faces.push([0,1+i,1+(i+1)%segments]);materials.push('pink');}
 for(let j=0;j<rings-2;j++)for(let i=0;i<segments;i++){const a=1+j*segments+i,b=1+j*segments+(i+1)%segments;faces.push([a,b,b+segments,a+segments]);materials.push(j>=6&&j<=8?'dark':j===5||j===9?'silver':'pink');}
 for(let i=0;i<segments;i++){faces.push([top,top-segments+i,top-segments+(i+1)%segments]);materials.push('pink');}
 return convexPart(name,vertices,faces,'pink',{smooth:true,faceMaterials:materials});
}
function roundedTriangle(radius){
 const points=circle(radius,3,Math.PI/6),out=[];
 for(let i=0;i<3;i++){const a=points[(i+2)%3],b=points[i],c=points[(i+1)%3],start=b.map((x,j)=>x+(a[j]-x)*.29),end=b.map((x,j)=>x+(c[j]-x)*.29);for(let j=0;j<=9;j++){const t=j/9;out.push(b.map((x,k)=>(1-t)**2*start[k]+2*(1-t)*t*x+t*t*end[k]));}}
 return out;
}

export function shanghaiLandmarkModel(record){
 if(localModels.has(record.id))return localModels.get(record.id);
 const parts=[],add=p=>parts.push(p);
 if(record.key==='pearl'){
  add(frustum('pearl-podium',circle(28,48),-2,7,1,.92,0,'concrete'));
  for(let i=0;i<3;i++){const a=i/3*Math.PI*2;add(beam('pearl-tripod-'+i,[Math.cos(a)*39,0,Math.sin(a)*39],[Math.cos(a)*10,84,Math.sin(a)*10],5.1));add(beam('pearl-column-'+i,[Math.cos(a)*9,78,Math.sin(a)*9],[Math.cos(a)*9,272,Math.sin(a)*9],3.8));}
  add(sphere('pearl-lower-sphere',101,25));add(sphere('pearl-upper-sphere',269,22.5));
  add(frustum('pearl-upper-core',circle(5,20),278,343,1,.8,0,'silver'));add(sphere('pearl-space-capsule',350,8));
  add(frustum('pearl-antenna',circle(3.6,16),356,468,1,.055,0,'silver'));
  for(const y of[300,323,363,390,418])add(frustum('pearl-antenna-ring-'+y,circle(y<350?6:3.7,24),y,y+1.1,1,1,0,'dark'));
 }else if(record.key==='shanghai'){
  const outline=roundedTriangle(57),levels=96,body=610;
  for(let i=0;i<levels;i++){const t=i/levels,next=(i+1)/levels,scale=t=>1-.56*t**.83;add(twistedBand('shanghai-twist-'+i,outline,body*t,body*next,scale(t),scale(next),t*120*RAD,next*120*RAD));}
  const angle=120*RAD,co=Math.cos(angle),si=Math.sin(angle),bottom=outline.map(([x,z])=>[(x*co+z*si)*.44,610,(-x*si+z*co)*.44]),ring=outline.map(([x,z])=>[(x*co+z*si)*.44,0,(-x*si+z*co)*.44]),maxX=Math.max(...ring.map(p=>p[0])),top=ring.map(([x,,z])=>[x,632-(maxX-x)*.28,z]);
  add(loft('shanghai-sloped-crown',bottom,top,'silver'));
 }else if(record.key==='swfc'){
  // Two separate side piers and one sky bridge leave an actual open portal.
  for(let i=0;i<22;i++){const a=i/22,b=(i+1)/22,shape=t=>rect(60-5*t,60-50.5*t**1.55);add(loft('swfc-taper-'+i,shape(a).map(([x,z])=>[x,440*a,z]),shape(b).map(([x,z])=>[x,440*b,z]),'blue'));}
  for(const side of[-1,1]){
   const bottom=rect(14.5,9.5).map(([x,z])=>[side*20.25+x,440,z]),top=rect(8.5,6).map(([x,z])=>[side*23.25+x,478,z]);add(loft('swfc-portal-pier-'+side,bottom,top,'blue'));
  }
  add(loft('swfc-sky-bridge',rect(55,6).map(([x,z])=>[x,478,z]),rect(54,4.5).map(([x,z])=>[x,492,z]),'blue'));
 }else if(record.key==='jinmao'){
  const shape=circle(37,8,Math.PI/8),steps=16,heights=Array.from({length:steps},(_,i)=>30-i*1.34),sum=heights.reduce((a,b)=>a+b,0);let y=0;
  for(let i=0;i<steps;i++){const h=heights[i]*335/sum,scale=i<8?1-i*.012:.90-(i-8)*.063;add(frustum('jinmao-tier-'+i,shape,y,y+h-1.8,scale,scale*.985,0,'silverGlass'));add(frustum('jinmao-eave-'+i,shape,y+h-1.8,y+h,scale*1.035,scale*1.015,0,'silver'));y+=h;}
  for(let i=0;i<6;i++)add(frustum('jinmao-crown-'+i,circle(14-i*1.65,8,Math.PI/8),335+i*8,343+i*8,1,.9,0,'silver'));
  add(frustum('jinmao-spire',circle(3.7,12),383,420.5,1,.04,0,'silver'));
 }
 const model={record,parts};localModels.set(record.id,model);return model;
}

const resolve=value=>value?.project?value:airportOf(value);
export function shanghaiLandmarkPose(record,value='pudong'){
 const airport=resolve(value),sourceAirport=terrainSource(airport),p=sourceAirport.project(record.longitude,record.latitude),east=sourceAirport.project(record.longitude+.001,record.latitude),yaw=Math.atan2(-(east.z-p.z),east.x-p.x)+record.yawDeg*RAD,co=Math.cos(yaw),si=Math.sin(yaw),frame=sceneryFrame(sourceAirport,airport),baseY=terrainHeight(p.x,p.z,sourceAirport)+sourceAirport.elevationM-airport.elevationM;
 const transform=([x,y,z])=>{const q=frame.point({x:p.x+x*co+z*si,z:p.z-x*si+z*co});return[q.x,baseY+y,q.z];};
 const origin=transform([0,0,0]),right=transform([1,0,0]),back=transform([0,0,1]);
 return{origin,transform,elements:[right[0]-origin[0],0,right[2]-origin[2],0,0,1,0,0,back[0]-origin[0],0,back[2]-origin[2],0,...origin,1]};
}
export function shanghaiLandmarkParts(value='pudong'){
 const airport=resolve(value);if(!airport.scenery?.obstacleProviders?.includes('terminalLandmarks'))return[];if(worldModels.has(airport.id))return worldModels.get(airport.id);
 const out=[];
 for(const record of SHANGHAI_LANDMARKS){const pose=shanghaiLandmarkPose(record,airport);for(const part of shanghaiLandmarkModel(record).parts){
  const vertices=part.vertices.map(pose.transform),faces=[];for(let i=0;i<part.triangles.length;i+=3)faces.push(part.triangles.slice(i,i+3));const world=convexPart(part.name,vertices,faces,part.material),xs=vertices.map(v=>v[0]),ys=vertices.map(v=>v[1]),zs=vertices.map(v=>v[2]),minX=Math.min(...xs),maxX=Math.max(...xs),baseY=Math.min(...ys),topY=Math.max(...ys),minZ=Math.min(...zs),maxZ=Math.max(...zs);
  out.push({id:record.id+'/'+part.name,name:record.name,landmarkId:record.id,kind:'landmark',angle:0,cx:(minX+maxX)/2,cz:(minZ+maxZ)/2,minX,maxX,minZ,maxZ,width:maxX-minX,depth:maxZ-minZ,baseY,topY,planes:world.planes});
 }}worldModels.set(airport.id,out);return out;
}

export const isTerminal=f=>(f.tags.aeroway==='terminal'||f.tags.building==='terminal')&&f.geometry.length>3;

export function shanghaiCityData(data,airport){
 const offset=terrainSource(airport).elevationM-airport.elevationM;
 const terminals=new Set(airport.data.osm.features.filter(isTerminal).map(f=>f.id));
 const adapt=b=>{
  const baseY=b.baseY+offset;
  // Untagged apron building beside 410. Retain its footprint and replace
  // the random high-rise estimate with a low industrial facade.
  const apron=b.id==='way/633747369'&&b.heightSource===2;
  const height=terminals.has(b.id)||isShanghaiLandmark(b.id)?0:apron?14:b.height;
  return{...b,baseY,height,topY:baseY+height,kind:apron?'industrial':b.kind};
 };
 return{...data,building:(...args)=>adapt(data.building(...args)),candidates:function*(a,b,margin=0,vertical=0,rings=true){
  const all=!a||!b?Array.from({length:data.count},(_,i)=>data.building(i,rings)):data.candidates({...a,y:a.y-offset},{...b,y:b.y-offset},margin,vertical,rings);
  for(const source of all){const record=adapt(source);if(record.height>0)yield record;}
 }};
}
