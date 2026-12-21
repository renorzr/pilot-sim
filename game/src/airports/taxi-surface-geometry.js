import libtess from 'libtess';
import {clipGroundTriangle,insideFootprint} from './ground-footprints.js';

// Work in the horizontal plane. Only identical source vertices share a join:
// a short separation can be intentional (parallel lanes or a stop line).
function strokeContours(paths){
 const contours=[],nodes=new Map();
 function edge(p,q,left,right,radius){
  const key=p.x+','+p.z;
  if(!nodes.has(key))nodes.set(key,[]);
  nodes.get(key).push({p,left,right,radius,angle:Math.atan2(q.z-p.z,q.x-p.x)});
 }
 for(const {points,width} of paths){
  let a=points[0];
  for(let i=1;i<points.length;i++){
   const b=points[i],dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
   if(length<.01)continue;
   const radius=width/2,nx=-dz*radius/length,nz=dx*radius/length;
   const side=(p,s)=>({x:p.x+s*nx,z:p.z+s*nz});
   const al=side(a,1),ar=side(a,-1),bl=side(b,1),br=side(b,-1);
   contours.push([ar,br,bl,al]);
   edge(a,b,al,ar,radius);
   edge(b,a,br,bl,radius);
   a=b;
  }
 }
 for(const edges of nodes.values()){
  if(edges.length<2)continue;
  edges.sort((a,b)=>a.angle-b.angle);
  // Each incident strip covers a half-plane at its end. Round only the
  // uncovered sector, bounding even hairpins by the incident half-widths.
  for(let i=0;i<edges.length;i++){
   const a=edges[i],b=edges[(i+1)%edges.length],p=a.p;
   const sweep=b.angle-a.angle+(i===edges.length-1?2*Math.PI:0)-Math.PI;
   if(sweep<=1e-10||sweep>=Math.PI-1e-10)continue;
   const arc=[p,a.left],count=Math.ceil(sweep/(Math.PI/12));
   for(let j=1;j<count;j++){
    const t=j/count,angle=a.angle+Math.PI/2+sweep*t,r=a.radius+(b.radius-a.radius)*t;
    arc.push({x:p.x+r*Math.cos(angle),z:p.z+r*Math.sin(angle)});
   }
   arc.push(b.right);
   contours.push(arc);
  }
 }
 return contours;
}

// Nonzero winding unions the identically oriented strips and turns, including
// inner bends, short segments and crossing branches. Keep holes in closed loops.
function tessellate(contours){
 const tess=new libtess.GluTesselator(),e=libtess.gluEnum,vertices=[];
 tess.gluTessNormal(0,0,1);
 tess.gluTessProperty(e.GLU_TESS_WINDING_RULE,libtess.windingRule.GLU_TESS_WINDING_NONZERO);
 tess.gluTessCallback(e.GLU_TESS_VERTEX,p=>vertices.push(p));
 tess.gluTessCallback(e.GLU_TESS_COMBINE,([x,z])=>({x,z}));
 tess.gluTessCallback(e.GLU_TESS_ERROR,code=>{throw Error('Taxi surface tessellation '+code);});
 tess.gluTessBeginPolygon();
 for(const contour of contours){
  tess.gluTessBeginContour();
  for(const p of contour)tess.gluTessVertex([p.x,p.z,0],p);
  tess.gluTessEndContour();
 }
 tess.gluTessEndPolygon();
 return vertices;
}

// The DEM has one diagonal per cell. In lattice coordinates its three
// families of triangle edges are integer planes of u, v and u+v.
function splitTerrain(poly,axis,emit){
 if(axis===3){emit(poly);return;}
 const value=p=>axis===0?p.u:axis===1?p.v:p.u+p.v;
 let lo=Infinity,hi=-Infinity;
 for(const p of poly){lo=Math.min(lo,value(p));hi=Math.max(hi,value(p));}
 const cut=Math.round((lo+hi)/2);
 if(cut<=lo+1e-9||cut>=hi-1e-9){splitTerrain(poly,axis+1,emit);return;}
 const left=[],right=[];
 let a=poly.at(-1);
 for(const b of poly){
  const s=value(a)-cut,t=value(b)-cut;
  if(s*t<0){
   const f=s/(s-t),lerp=k=>a[k]+(b[k]-a[k])*f;
   const q={x:lerp('x'),z:lerp('z'),u:lerp('u'),v:lerp('v')};
   left.push(q);right.push(q);
  }
  if(t<=0)left.push(b);
  if(t>=0)right.push(b);
  a=b;
 }
 splitTerrain(left,axis,emit);
 splitTerrain(right,axis,emit);
}

export function taxiSurfaceGeometry(paths,reservations,grid,height,offset,footprint){
 // Tessellate the union directly, retaining the interior constraints so
 // neighbouring turns share short edges even on a wide, flat apron.
 const vertices=tessellate(strokeContours(paths)),positions=[];
 // Avoid splitting a distant strip at the extension of a runway edge.
 const bounds=reservations.map(ring=>{
  const xs=ring.map(p=>p.x),zs=ring.map(p=>p.z);
  return {ring,minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
 });
 function emit(poly){
  // Test winding at the precision actually uploaded to the GPU.
  poly=poly.map(p=>({x:Math.fround(p.x),z:Math.fround(p.z)}));
  for(let i=2;i<poly.length;i++){
   const a=poly[0],b=poly[i-1],c=poly[i];
   if((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)<=1e-10)continue;
   for(const p of [a,c,b])positions.push(p.x,height(p.x,p.z)+offset,p.z);
  }
 }
 for(let i=0;i<vertices.length;i+=3){
  const triangle=vertices.slice(i,i+3).map(p=>({...p,y:0}));
  const cuts=[];
  for(const b of bounds){
   if(triangle.every(p=>p.x<b.minX)||triangle.every(p=>p.x>b.maxX)||
      triangle.every(p=>p.z<b.minZ)||triangle.every(p=>p.z>b.maxZ))continue;
   cuts.push(b.ring);
  }
  const parts=footprint?[insideFootprint(triangle,footprint)]:clipGroundTriangle(triangle,cuts);
  for(const part of parts){
   if(part.length<3)continue;
   splitTerrain(part.map(p=>({...p,...grid(p)})),0,emit);
  }
 }
 return positions;
}

// A paved way can stop at a holding point just short of the apron. Continue
// only along a taxilane sharing that exact node, up to its first apron edge.
// The remainder of the lane is paint only.
export function apronJoins(ways,lanes,aprons){
 const key=p=>p.x+','+p.z,ends=new Map(),joins=[];
 for(const {points,width} of ways){
  for(const p of [points[0],points.at(-1)]){
   if(p)ends.set(key(p),Math.max(ends.get(key(p))||0,width));
  }
 }
 function connect(p,q){
  const width=ends.get(key(p));
  if(!width)return;
  const length=Math.hypot(q.x-p.x,q.z-p.z);
  if(length<.01)return;
  const dx=(q.x-p.x)/length,dz=(q.z-p.z)/length;
  let limit=Math.min(length,width/2),reach=0;
  for(const ring of aprons){
   for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],ex=b.x-a.x,ez=b.z-a.z,det=dx*ez-dz*ex;
    if(Math.abs(det)<1e-9)continue;
    const t=((a.x-p.x)*ez-(a.z-p.z)*ex)/det,u=((a.x-p.x)*dz-(a.z-p.z)*dx)/det;
    if(t<=0||t>limit||u<0||u>1)continue;
    // Include both pavement corners at an oblique boundary.
    limit=t;
    reach=Math.min(length,width/2,t+width/2*Math.abs((dx*ex+dz*ez)/det)+.02);
   }
  }
  if(reach)joins.push({width,points:[p,{x:p.x+reach*dx,z:p.z+reach*dz}]});
 }
 for(const points of lanes){
  if(points.length<2)continue;
  connect(points[0],points[1]);
  connect(points.at(-1),points.at(-2));
 }
 return joins;
}
