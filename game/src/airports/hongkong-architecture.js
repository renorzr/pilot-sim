import {ShapeUtils,Vector2} from 'three';
import {convexPart} from './convex-obstacle.js';

export const HONGKONG_ARCHITECTURE_VERSION='hk-architecture/2.4.0';
const faces=[[0,2,1],[3,4,5],[0,1,4,3],[1,2,5,4],[2,0,3,5]];
const palette={asphalt:[.19,.22,.24],lining:[.025,.035,.04],roof:[.82,.85,.84],glass:[.24,.40,.46],concrete:[.65,.69,.68],frame:[.86,.88,.86],bridge:[.54,.64,.66]};
export const hongkongMaterialColor=name=>palette[name]||palette.concrete;
function prism(name,ring,baseY,roofY,material='glass',extra={}){
 const v=[...ring.map(p=>[p.x,baseY,p.z]),...ring.map(p=>[p.x,roofY(p),p.z])];
 return convexPart(name,v,faces,material,{faceMaterials:['concrete','roof',material,material,material],...extra});
}
export function box(name,cx,cz,width,depth,base,top,angle=0,material='frame',detail=false){
 const co=Math.cos(angle),si=Math.sin(angle),p=(x,z,y)=>[cx+x*co-z*si,y,cz+x*si+z*co],v=[];
 for(const y of [base,top])for(const[x,z]of [[-width/2,-depth/2],[width/2,-depth/2],[width/2,depth/2],[-width/2,depth/2]])v.push(p(x,z,y));
 return convexPart(name,v,[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]],material,{detail});
}
const clip=(poly,axis,value,greater)=>{
 const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],inside=p=>greater?p[axis]>=value-1e-7:p[axis]<=value+1e-7,ai=inside(a),bi=inside(b);if(ai)out.push(a);if(ai!==bi){const t=(value-a[axis])/(b[axis]-a[axis]);out.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});}}return out;
};
function roofParts(object,spec){
 const ring=object.points.slice(0,-1),holes=object.holes.map(h=>h.slice(0,-1)),all=[...ring,...holes.flat()],triangles=ShapeUtils.triangulateShape(ring.map(p=>new Vector2(p.x,p.z)),holes.map(h=>h.map(p=>new Vector2(p.x,p.z)))),parts=[];
 const bay=spec.bayM||36,cell=bay/3,base=object.baseY,eave=base+spec.eaveM,rise=spec.riseM;
 // Grid intersections are identical on both sides of every source triangle.
 // All roof parts are convex solids with an actual sloped top, not max-height
 // columns. Camera rays, aircraft probes and rendering consume these parts.
 const roof=p=>{
  const u=(p.z-object.minZ)/(object.depth||1);
  const fall=spec.profile==='wing-wave'?.72+.28*(1-u):1;
  let distance=Infinity;for(const r of [ring,...holes])for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length],dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));distance=Math.min(distance,Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t));}
  if(spec.profile==='port-wave')return eave+rise*(.5+.5*Math.cos((p.z-object.minZ)/bay*2*Math.PI));
  const arch=Math.sin(Math.PI/2*Math.min(1,distance/18)),wave=.8+.2*Math.cos((p.z-object.minZ)/bay*Math.PI*2);
  return eave+rise*fall*arch*wave;
 };
 for(const tri of triangles){const p=tri.map(i=>all[i]),minX=Math.floor(Math.min(...p.map(q=>q.x))/cell),maxX=Math.floor(Math.max(...p.map(q=>q.x))/cell),minZ=Math.floor(Math.min(...p.map(q=>q.z))/cell),maxZ=Math.floor(Math.max(...p.map(q=>q.z))/cell);
  for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
   let poly=p;for(const[axis,v,greater]of [['x',x*cell,true],['x',(x+1)*cell,false],['z',z*cell,true],['z',(z+1)*cell,false]])poly=clip(poly,axis,v,greater);
   for(let i=1;i<poly.length-1;i++){const q=[poly[0],poly[i],poly[i+1]],area=(q[1].x-q[0].x)*(q[2].z-q[0].z)-(q[1].z-q[0].z)*(q[2].x-q[0].x);if(Math.abs(area)>.005){const part=prism(object.id+'/roof/'+parts.length,q,base,roof);part.renderTriangles=[];part.renderTriangleMaterials=[];const boundaries=[ring,...holes],onBoundary=(a,b)=>boundaries.some(r=>r.some((u,i)=>{const v=r[(i+1)%r.length],dx=v.x-u.x,dz=v.z-u.z,length=Math.hypot(dx,dz);if(length<.01)return false;return[a,b].every(p=>Math.abs((p[0]-u.x)*dz-(p[2]-u.z)*dx)/length<.001&&(p[0]-u.x)*dx+(p[2]-u.z)*dz>=-.001&&(p[0]-v.x)*dx+(p[2]-v.z)*dz<=.001);}));for(let k=0;k<part.triangles.length;k+=3){const ids=part.triangles.slice(k,k+3),vs=ids.map(i=>part.vertices[i]),top=ids.every(i=>i>=3),bottom=ids.every(i=>i<3),unique=vs.filter((v,i)=>!vs.slice(0,i).some(p=>Math.hypot(v[0]-p[0],v[2]-p[2])<1e-5));if(top||!bottom&&unique.length===2&&onBoundary(...unique)){part.renderTriangles.push(...ids);part.renderTriangleMaterials.push(part.triangleMaterials[k/3]);}}parts.push(part);}}
  }
 }
 // Repeated facade frames are batched with the roof and hidden only at long
 // distance. They remain fixed collision solids at every render detail level.
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],length=Math.hypot(b.x-a.x,b.z-a.z),angle=Math.atan2(b.z-a.z,b.x-a.x);
  if(length<2)continue;
  parts.push(box(object.id+'/eave/'+i,(a.x+b.x)/2,(a.z+b.z)/2,length+1.2,1.2,eave-.6,eave+.6,angle,'frame'));
  for(let t=5;t<length;t+=12){const x=a.x+(b.x-a.x)*t/length,z=a.z+(b.z-a.z)*t/length;parts.push(box(object.id+'/mullion/'+i+'/'+t,x,z,.32,.65,base+1,eave-.7,angle,'frame',true));}
 }
 return parts;
}
export function hongkongArchitecture(object,feature,airport){
 if(feature.tags?.building==='roof'&&airport.data.link?.canopies.includes(Number(feature.id.split('/')[1]))){
  const ring=object.points.slice(0,-1),base=object.baseY;
  const triangles=ShapeUtils.triangulateShape(ring.map(p=>new Vector2(p.x,p.z)),[]);
  const parts=triangles.map((t,i)=>prism(object.id+'/canopy/'+i,t.map(k=>ring[k]),base+7,()=>base+8,'frame'));
  for(const [i,a] of ring.entries()){
   const b=ring[(i+1)%ring.length],n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/22);
   for(let j=0;j<n;j++)parts.push(box(object.id+'/support/'+i+'/'+j,a.x+(b.x-a.x)*j/n,a.z+(b.z-a.z)*j/n,1,1,base,base+7));
  }
  // Four adjoining OSM roof strips have the same short first edge.
  // Extend the inspection lanes perpendicular to the long roof axis.
  if(ring.length===6){
   const [a,b,,,c]=ring,angle=Math.atan2(b.z-a.z,b.x-a.x);
   const x=(a.x+ring[3].x)/2,z=(a.z+ring[3].z)/2,w=Math.hypot(c.x-a.x,c.z-a.z);
   parts.push(box(object.id+'/plaza',x,z,114,w,base-.3,base+.12,angle,'asphalt'));
   for(let i=-6;i<=6;i++){
    const t=i*w/14,px=x-t*Math.sin(angle),pz=z+t*Math.cos(angle);
    parts.push(box(object.id+'/island/'+i,px,pz,38,1.2,base,base+.48,angle,'concrete'));
    parts.push(box(object.id+'/booth/'+i,px,pz,4,1.8,base+.45,base+3.5,angle,'glass'));
   }
  }
  return parts;
 }
 const spec=feature.architecture;if(!spec)return null;
 if(!['hk-roof-v2','hk-tower-v2','hk-bridge-v2'].includes(spec.generator))throw Error('Unsupported Hong Kong building generator');
 if(['wing-wave','barrel','port-wave'].includes(spec.profile))return roofParts(object,spec);
 if(spec.profile==='skybridge'){
  const ring=object.points.slice(0,-1),tri=ShapeUtils.triangulateShape(ring.map(p=>new Vector2(p.x,p.z)),[]),base=object.baseY+spec.baseAboveGroundM;
  return tri.map((t,i)=>prism(object.id+'/deck/'+i,t.map(i=>ring[i]),base,()=>base+spec.heightM,'bridge'));
 }
 if(spec.profile==='tiered-tower'){
  const p=feature.obstaclePosition?airport.project(...feature.obstaclePosition):{x:object.cx,z:object.cz},top=object.topY,base=object.baseY,radius=Math.min(13,Math.max(8,Math.min(object.width,object.depth)*.35)),parts=[];
  parts.push(box(object.id+'/podium',object.cx,object.cz,object.width,object.depth,base,base+8,0,'concrete'));
  parts.push(box(object.id+'/shaft',p.x,p.z,radius*.7,radius*.7,base+8,top-10,0,'concrete'));
  parts.push(box(object.id+'/cab',p.x,p.z,radius*2,radius*2,top-10,top-3,Math.PI/4,'glass'));
  parts.push(box(object.id+'/cap',p.x,p.z,radius*2.2,radius*2.2,top-3,top,Math.PI/4,'roof'));
  return parts;
 }
 throw Error('Unsupported Hong Kong architectural profile '+spec.profile);
}
export function hongkongAirbridge(feature,airport,baseY){
 const ps=feature.geometry.map(p=>airport.project(...p)),spec=feature.architecture,base=baseY+(spec.baseAboveGroundM||4.8),top=base+(spec.heightM||3.2),parts=[];
 for(let i=1;i<ps.length;i++){
  const a=ps[i-1],b=ps[i],length=Math.hypot(b.x-a.x,b.z-a.z);if(length<.1)continue;
  parts.push(box(feature.id+'/'+i,(a.x+b.x)/2,(a.z+b.z)/2,length,spec.widthM||3.4,base,top,Math.atan2(b.z-a.z,b.x-a.x),'bridge'));
 }
 return parts;
}
export function architectureObstacle(part,parent){
 const xs=part.vertices.map(p=>p[0]),ys=part.vertices.map(p=>p[1]),zs=part.vertices.map(p=>p[2]),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs),baseY=Math.min(...ys),topY=Math.max(...ys);
 return{...parent,id:part.name,parentId:parent.id,part,points:part.vertices.map(p=>({x:p[0],z:p[2]})),holes:[],rings:null,planes:part.planes,minX,maxX,minZ,maxZ,cx:(minX+maxX)/2,cz:(minZ+maxZ)/2,width:maxX-minX,depth:maxZ-minZ,baseY,topY,height:topY-baseY};
}
