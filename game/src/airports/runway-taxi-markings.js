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
  for(const points of paths)records.push({kind,id,side,points,sourceIds:new Set(raw.map(p=>p.sourceId).filter(Boolean))});
 }
 add(departure?.entryPoints,'entry',departure?.runwayId);
 for(const exit of arrival?.exits||[])add(exit.points,'exit',exit.ref||exit.name||String(exit.z));
 return records;
}

// Match only ways referenced by this operational route. Its synthetic lineup
// arc can diverge from the surveyed centreline before entering the shoulder.
export function runwayPaintPaths(markings,ways,footprint){
 const byId=new Map(ways.filter(w=>w.id).map(w=>[w.id,w.points]));
 return markings.map(({kind,points,sourceIds})=>{
  const path=kind==='entry'?points:points.slice().reverse(),end=path[0];
  let match;
  for(const id of sourceIds){
   const line=byId.get(id);
   if(!line||!footprint)continue;
   for(let j=0;j<4;j+=2){
    const a=footprint[j],b=footprint[j+1],side=p=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
    for(let i=1;i<line.length;i++){
     const p=line[i-1],q=line[i],s=side(p),t=side(q);
     if(s*t>0||s===t)continue;
     const hit=lerp(p,q,s/(s-t)),gap=distance(hit,end);
     if(gap<Math.abs(end.x)&&(!match||gap<match.gap))match={hit,gap,outside:s<0?p:q};
    }
   }
  }
  if(!match||Math.abs(end.x)<=TAXI_AXIS_OFFSET)return {points:path,width:TAXI_PAINT.width};
  // Continue through the cut before clipping the stroke, so the angled end
  // meets the full width of the exterior stripe. Fade to the unchanged axis.
  const {hit,outside}=match,span=Math.abs(end.x)-TAXI_AXIS_OFFSET;
  const approach=lerp(hit,outside,Math.min(1,2/distance(hit,outside)));
  // A large lineup displacement can reverse the first few segments of
  // the arc. Rejoin the axis tangentially instead of shearing that arc.
  if(kind==='entry'&&match.gap>TAXI_PAINT.radius){
   const stop=path.at(-1),reach=Math.min(span,hit.z-stop.z);
   if(reach>0){
    const axis={x:stop.x,z:Math.max(stop.z,Math.min(hit.z-span,stop.z+TAXI_PAINT.parallel))};
    const lead=lerp(hit,outside,-reach*.5/distance(hit,outside));
    const tail={x:axis.x,z:axis.z+reach*.5};
    const curve=[approach,hit];
    for(let i=1;i<16;i++){
     const t=i/16,middle=lerp(lead,tail,t);
     const left=lerp(lerp(hit,lead,t),middle,t),right=lerp(middle,lerp(tail,axis,t),t);
     curve.push(lerp(left,right,t));
    }
    curve.push(axis,stop);
    return {points:curve,width:TAXI_PAINT.width};
   }
  }
  const adjusted=path.map(p=>{
   const t=Math.min(1,Math.max(0,(Math.abs(p.x)-TAXI_AXIS_OFFSET)/span));
   return {x:p.x+(hit.x-end.x)*t,z:p.z+(hit.z-end.z)*t};
  });
  adjusted.unshift(approach);
  return {points:adjusted,width:TAXI_PAINT.width};
 });
}
