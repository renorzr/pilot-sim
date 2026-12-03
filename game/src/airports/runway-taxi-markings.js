// Operational taxi routes are CG guidance. Their painted lead-on/lead-off
// curves sit beside the white runway centreline, never on top of it. Geometry
// is a game estimate where the source pack lacks surveyed marking positions.
export const TAXI_PAINT=Object.freeze({width:.35,whiteWidth:1.2,whiteGap:.9,parallel:80,radius:18});
export const TAXI_AXIS_OFFSET=TAXI_PAINT.whiteWidth/2+TAXI_PAINT.whiteGap+TAXI_PAINT.width/2;
const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});

function clippedPaths(points,width,length){
 const paths=[];let path=null;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];let lo=0,hi=1,valid=true;
  for(const [key,min,max] of [['x',-width/2-9,width/2+9],['z',-length-40,40]]){
   const delta=b[key]-a[key];
   if(Math.abs(delta)<1e-9){if(a[key]<min||a[key]>max)valid=false;continue;}
   let p=(min-a[key])/delta,q=(max-a[key])/delta;if(p>q)[p,q]=[q,p];lo=Math.max(lo,p);hi=Math.min(hi,q);
  }
  if(!valid||lo>hi){path=null;continue;}
  const start=lerp(a,b,lo),end=lerp(a,b,hi);if(distance(start,end)<.01)continue;
  if(!path||distance(path.at(-1),start)>.02){path=[start];paths.push(path);}path.push(end);
 }
 return paths;
}
function simplified(points){
 const out=[];
 for(const p of points){
  if(out.length&&distance(out.at(-1),p)<.01)continue;
  while(out.length>1){
   const a=out.at(-2),b=out.at(-1),u={x:b.x-a.x,z:b.z-a.z},v={x:p.x-b.x,z:p.z-b.z};
   if(Math.abs(u.x*v.z-u.z*v.x)>distance(a,b)*distance(b,p)*.001||u.x*v.x+u.z*v.z<=0)break;
   out.pop();
  }
  out.push(p);
 }
 return out;
}
function rounded(points){
 const ps=simplified(points),out=[ps[0]];
 for(let i=1;i<ps.length-1;i++){
  const a=ps[i-1],b=ps[i],c=ps[i+1],incoming=distance(a,b),outgoing=distance(b,c);
  const cosine=((b.x-a.x)*(c.x-b.x)+(b.z-a.z)*(c.z-b.z))/(incoming*outgoing);
  if(cosine>.94){out.push(b);continue;}
  const cut=Math.min(TAXI_PAINT.radius,incoming*.45,outgoing*.45),start=lerp(b,a,cut/incoming),end=lerp(b,c,cut/outgoing);
  out.push(start);
  for(let j=1;j<=8;j++){const t=j/8;out.push({x:(1-t)**2*start.x+2*t*(1-t)*b.x+t*t*end.x,z:(1-t)**2*start.z+2*t*(1-t)*b.z+t*t*end.z});}
 }
 out.push(ps.at(-1));return out;
}

export function runwayTaxiMarkings(airport,departure,arrival){
 const {width,length}=airport.runway,records=[];
 function add(raw,kind,id){
  if(!raw||raw.length<2)return;
  const pieces=clippedPaths(raw,width,length),piece=kind==='entry'?pieces.at(-1):pieces[0];if(!piece||piece.length<2)return;
  const side=Math.sign((kind==='entry'?piece[0]:piece.at(-1)).x)||1;
  const axis=side*TAXI_AXIS_OFFSET,points=piece.map(p=>({x:side*Math.max(TAXI_AXIS_OFFSET,side*p.x),z:p.z}));
  if(kind==='entry'){
   let start=points.length-1;while(start>0&&Math.abs(points[start-1].x-axis)<.01)start--;
   const end=points.at(-1),span=Math.abs(end.z-points[start].z);
   // Lead-on treatment varies at runway ends. Keep its end close to the
   // cleared lineup stop instead of inventing a new stop further down-runway.
   const extra=Math.min(20,Math.max(0,60-span));if(extra)points.push({x:axis,z:end.z-extra});
  }else{
   const first=points[0],next=points.find(p=>distance(first,p)>5)||points[1],direction=Math.sign(next.z-first.z)||-1;
   points.unshift({x:axis,z:first.z-direction*(TAXI_PAINT.parallel+20)},{x:axis,z:first.z-direction*20});
  }
  // Clip again after extending the line near a runway end. A marking must
  // remain on the runway/shoulder; it cannot create a strip of new pavement.
  const paths=clippedPaths(rounded(points),width,length);
  for(const points of paths)records.push({kind,id,side,points});
 }
 add(departure?.entryPoints,'entry',departure?.runwayId);
 for(const exit of arrival?.exits||[])add(exit.points,'exit',exit.ref||exit.name||String(exit.z));
 return records;
}
