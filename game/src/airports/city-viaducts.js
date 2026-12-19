// Road sections are convex solids in the canonical runway frame. Keep open
// spans separate from their columns and never extrude a tunnel centreline.
import {convexPart} from './convex-obstacle.js';
import {box,architectureObstacle} from './airport-architecture.js';

const faces=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
const length=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
export function slab(id,a,b,width,depth,offset=0,lift=0,material='asphalt'){
 const d=length(a,b),dx=(b.x-a.x)/d,dz=(b.z-a.z)/d;
 // Extend both ends slightly through the joints at bends.
 const lap=Math.min(.55,d*.1);
 const vertices=[];
 for(const dy of [-depth,0])for(const [p,side] of [[a,-1],[a,1],[b,1],[b,-1]]){
  const cross=offset+side*width/2;
  const end=p===a?-lap:lap;
  vertices.push([p.x-dz*cross+end*dx,p.y+lift+dy+end*(b.y-a.y)/d,p.z+dx*cross+end*dz]);
 }
 return convexPart(id,vertices,faces,'concrete',{faceMaterials:['concrete',material,'concrete','concrete','concrete','concrete']});
}
function portal(parts,id,p,q){
 const angle=Math.atan2(q.z-p.z,q.x-p.x),dx=Math.cos(angle),dz=Math.sin(angle);
 for(const side of [-1,1])parts.push(box(id+'/wall/'+side,p.x-side*7*dz,p.z+side*7*dx,14,1.4,p.y-2,p.y+6,angle,'concrete'));
 parts.push(box(id+'/lintel',p.x,p.z,14,15.4,p.y+6,p.y+7.5,angle,'frame'));
 // Recessed end of the modelled entrance, behind the open portal.
 parts.push(box(id+'/lining',p.x+6*dx,p.z+6*dz,1,13,p.y-.5,p.y+6,angle,'lining'));
}
function roadParts(road,points){
 const parts=[],id=road.key;
 if(road.tunnel){
  portal(parts,id+'/south',points[0],points[1]);
  portal(parts,id+'/north',points.at(-1),points.at(-2));
  return parts;
 }
 const elevated=road.elevated;
 let station=0,nextPier=38;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],d=length(a,b);
  if(d<.01)continue;
  const key=id+'/'+i;
  parts.push(slab(key+'/deck',a,b,road.interchange?6:13.4,elevated?2.6:.45));
  if(!elevated)continue;
  for(const side of [-1,1])parts.push(slab(key+'/edge/'+side,a,b,.52,1.1,side*6.44,1,'frame'));
  const angle=Math.atan2(b.z-a.z,b.x-a.x);
  while(nextPier<station+d){
   const t=(nextPier-station)/d,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,top=a.y+(b.y-a.y)*t-2.5;
   parts.push(box(id+'/pier/'+nextPier,x,z,4,5,a.sea-1,top-1,angle,'concrete'),
              box(id+'/cap/'+nextPier,x,z,5,10,top-1.2,top,angle,'frame'));
   const headland=road.headland??Infinity;
   if(nextPier===headland)nextPier+=180;
   else nextPier=nextPier<headland&&headland-nextPier<105?headland:nextPier+75;
  }
  station+=d;
 }
 if(road.island)portal(parts,id+'/subsea',points[0],{x:2*points[0].x-points[1].x,z:2*points[0].z-points[1].z});
 return parts;
}
export function linkBuildings(airport){
 const link=airport.data.link;
 if(!link)return [];
 return link.roads.map(road=>{
  const sea=-airport.elevationM,key=link.prefix+road.id;
  const points=road.geometry.map(([lon,lat,h])=>({...airport.project(lon,lat),sea,y:sea+h}));
  const parts=roadParts({...road,key},points);
  const parent={id:key,name:link.name,kind:road.bridge?'bridge':'building',points,holes:[],angle:0,terminal:false,heightSource:'visual-estimate'};
  const obstacles=parts.map(p=>architectureObstacle(p,parent));
  const min=k=>Math.min(...obstacles.map(o=>o[k])),max=k=>Math.max(...obstacles.map(o=>o[k]));
  const minX=min('minX'),minZ=min('minZ'),maxX=max('maxX'),maxZ=max('maxZ'),baseY=min('baseY'),topY=max('topY');
  return {...parent,parts,obstacles,minX,minZ,maxX,maxZ,baseY,topY,height:topY-baseY,width:maxX-minX,depth:maxZ-minZ,cx:(minX+maxX)/2,cz:(minZ+maxZ)/2};
 });
}
