// Road sections are convex solids in the canonical runway frame. Keep open
// spans separate from their columns and never extrude a tunnel centreline.
import {convexPart} from './convex-obstacle.js';
import {box,architectureObstacle} from './hongkong-architecture.js';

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
function elevation([lon,lat],profile){
 if(lon<113.934){
  if(lon<=profile[0][0])return profile[0][1];
  for(let i=1;i<profile.length;i++){
   const [x,h]=profile[i-1],[end,top]=profile[i];
   if(lon<=end)return h+(top-h)*(lon-x)/(end-x);
  }
  return profile.at(-1)[1];
 }
 // A low approach viaduct crosses the channel between the two reclamations.
 if(lat<22.317&&lon>113.9437&&lon<113.9482)
  return 6+Math.max(0,Math.min(1,(lon-113.9438)/.002,(113.94805-lon)/.0013))*7;
 return 6;
}
function roadParts(road,points){
 const parts=[],id='hzmb/'+road.id;
 if(road.tunnel){
  portal(parts,id+'/south',points[0],points[1]);
  portal(parts,id+'/north',points.at(-1),points.at(-2));
  return parts;
 }
 const elevated=road.bridge&&points.some(p=>p.lon<113.949);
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
   // Stationing along the two oppositely digitized carriageways. Keep
   // the Sha Lo Wan headland clear with one long span on each side.
   const headland=road.id==='way/572611768'?5370:road.id==='way/704635448'?3610:Infinity;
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
  let geometry=road.geometry;
  const island=geometry.some(([lon])=>lon<113.85);
  if(island){
   // PBF stops at the boundary. Approach CAD island A from the east.
   const [lon,lat]=link.islandA,north=geometry[0][0]>geometry.at(-1)[0];
   geometry=[[lon+.00045,lat+(north ? .00006 : -.00006)],...(north?geometry.slice().reverse():geometry)];
  }
  if(road.tunnel&&geometry[0][1]>geometry.at(-1)[1])geometry=geometry.slice().reverse();
  const sea=-airport.elevationM;
  const points=geometry.map(p=>({...airport.project(...p),lon:p[0],sea,y:sea+elevation(p,link.profile)+.22}));
  const parts=roadParts({...road,island},points);
  const parent={id:'hzmb/'+road.id,name:'Hong Kong Link Road',kind:road.bridge?'bridge':'building',points,holes:[],angle:0,terminal:false,heightSource:'visual-estimate'};
  const obstacles=parts.map(p=>architectureObstacle(p,parent));
  const min=k=>Math.min(...obstacles.map(o=>o[k])),max=k=>Math.max(...obstacles.map(o=>o[k]));
  const minX=min('minX'),minZ=min('minZ'),maxX=max('maxX'),maxZ=max('maxZ'),baseY=min('baseY'),topY=max('topY');
  return {...parent,parts,obstacles,minX,minZ,maxX,maxZ,baseY,topY,height:topY-baseY,width:maxX-minX,depth:maxZ-minZ,cx:(minX+maxX)/2,cz:(minZ+maxZ)/2};
 });
}
