import {ShapeUtils,Vector2} from 'three';
import {apronFrontage,serviceBay} from './hongkong-apron.js';
import {convexPart} from './convex-obstacle.js';

export const HONGKONG_ARCHITECTURE_VERSION='hk-architecture/2.6.0';
const faces=[[0,2,1],[3,4,5],[0,1,4,3],[1,2,5,4],[2,0,3,5]];
const palette={
 curtain:[.075,.19,.245],spandrel:[.038,.092,.13],metal:[.29,.34,.36],
 skylight:[.15,.34,.41],panel:[.69,.74,.76],teal:[.025,.27,.32],amber:[1,.55,.035],
 asphalt:[.19,.22,.24],lining:[.025,.035,.04],roof:[.82,.85,.84],glass:[.24,.40,.46],concrete:[.65,.69,.68],frame:[.86,.88,.86],bridge:[.54,.64,.66]};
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
// Split only the rendered top in the plane of the original roof triangle.
// The flush rooflights share every clipped edge with the adjoining panels.
function panelRoof(part,z0,cell,row){
 const metal=row%2?'roof':'panel';
 if(row%3!==0){part.renderTriangleMaterials=[metal];return;}
 let polygon=part.renderTriangles;
 part.renderTriangles=[];
 part.renderTriangleMaterials=[];
 for(const [fraction,material] of [[.38,metal],[.4,'frame'],[.6,'skylight'],[.62,'frame'],[1,metal]]){
  const cut=z0+cell*fraction,lower=[],upper=[];
  for(const [i,index] of polygon.entries()){
   const next=polygon[(i+1)%polygon.length],a=part.vertices[index],b=part.vertices[next];
   if(a[2]<=cut)lower.push(index);
   if(a[2]>=cut)upper.push(index);
   if((a[2]-cut)*(b[2]-cut)<0){
    const t=(cut-a[2])/(b[2]-a[2]);
    const k=part.vertices.push(a.map((v,j)=>v+t*(b[j]-v)))-1;
    lower.push(k);upper.push(k);
   }
  }
  for(let j=2;j<lower.length;j++){
   part.renderTriangles.push(lower[0],lower[j-1],lower[j]);
   part.renderTriangleMaterials.push(material);
  }
  polygon=upper;
 }
}
function roofParts(object,spec,airport,ground){
 const ring=object.points.slice(0,-1),holes=object.holes.map(h=>h.slice(0,-1)),all=[...ring,...holes.flat()],triangles=ShapeUtils.triangulateShape(ring.map(p=>new Vector2(p.x,p.z)),holes.map(h=>h.map(p=>new Vector2(p.x,p.z)))),parts=[];
 const frontage=apronFrontage(airport,object.id,ring);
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
   for(let i=1;i<poly.length-1;i++){
    const q=[poly[0],poly[i],poly[i+1]],area=(q[1].x-q[0].x)*(q[2].z-q[0].z)-(q[1].z-q[0].z)*(q[2].x-q[0].x);
    if(Math.abs(area)<=.005)continue;
    const part=prism(object.id+'/roof/'+parts.length,q,base,roof);
    // Only the upper triangle is exposed. Deriving the facade from surviving
    // roof slivers loses whole bays at nearly collinear bridge entrances.
    part.renderTriangles=part.triangles.slice(3,6);
    part.renderTriangleMaterials=['roof'];
    if(frontage)panelRoof(part,z*cell,cell,z);
    parts.push(part);
   }
  }
 }
 // Continuous closed curtain walls share the footprint edges with each
 // roof. Keep them resident even when the decorative mullions are culled.
 for(const [r,boundary] of [ring,...holes].entries())for(let i=0;i<boundary.length;i++){
  const a=boundary[i],b=boundary[(i+1)%boundary.length],length=Math.hypot(b.x-a.x,b.z-a.z),angle=Math.atan2(b.z-a.z,b.x-a.x);
  if(length<.01)continue;
  const x=(a.x+b.x)/2,z=(a.z+b.z)/2,key=object.id+'/facade/'+r+'/'+i;
  parts.push(box(key,x,z,length+.04,.18,base,eave,angle,frontage?'curtain':'glass'));
  parts.push(box(key+'/sill',x,z,length+.04,.4,base,base+1,angle,'concrete'));
  parts.push(box(key+'/rail',x,z,length+.04,.32,base+4,base+4.3,angle,'frame'));
  if(frontage&&!r){
   // The dark intermediate floor, transoms and corner caps wrap even
   // short segments at re-entrant corners and bridge entrances.
   parts.push(box(key+'/floor',x,z,length+.03,.28,base+8.7,base+9.9,angle,'spandrel'));
   parts.push(box(key+'/cap',a.x,a.z,.38,.38,base+1,eave,angle,'frame',true));
   if(length>1){
    for(const h of [2.9,6.5,10,12.4,13.9])
     parts.push(box(key+'/transom/'+h,x,z,length,.34,base+h,base+h+.11,angle,'bridge',true));
    const bays=Math.ceil(length/3.6);
    for(let j=1;j<bays;j++){
     const px=a.x+(b.x-a.x)*j/bays,pz=a.z+(b.z-a.z)*j/bays;
     if(frontage.doors.some(p=>Math.hypot(p.x-px,p.z-pz)<3.3))continue;
     const major=j%3===0;
     parts.push(box(key+'/fin/'+j,px,pz,major?.29:.11,major?.85:.42,base+1,eave-.5,angle,major?'frame':'bridge',true));
    }
   }
  }
  if(r||(!frontage&&length<2))continue;
  parts.push(box(object.id+'/eave/'+i,(a.x+b.x)/2,(a.z+b.z)/2,length+1.2,1.2,eave-.6,eave+.6,angle,'frame'));
  if(frontage)continue;
  for(let t=5;t<length;t+=12){const x=a.x+(b.x-a.x)*t/length,z=a.z+(b.z-a.z)*t/length;parts.push(box(object.id+'/mullion/'+i+'/'+t,x,z,.32,.65,base+1,eave-.7,angle,'frame',true));}
 }
 for(const bay of frontage?.services||[])serviceBay(parts,object.id,bay,ground,box);
 return parts;
}
export function hongkongArchitecture(object,feature,airport,revision,ground){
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
 if(['wing-wave','barrel','port-wave'].includes(spec.profile))return roofParts(object,spec,airport,ground);
 if(spec.profile==='skybridge')return skyBridge(object,spec,airport,revision,ground);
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
// Extrude the actual concave plan, including bends and short side links.
// Split vertically for the metal sill, window ribbon and roof fascia.
function glazedDeck(parts,id,ring,base,top,sky=false){
 const triangles=ShapeUtils.triangulateShape(ring.map(p=>new Vector2(p.x,p.z)),[]);
 const sill=base+(sky?1.25:.85),lintel=top-(sky?.8:.45);
 for(const [band,lo,hi,material] of [['deck',base,sill,'bridge'],['windows',sill,lintel,'glass'],['cap',lintel,top,'frame']]){
  for(const [i,tri] of triangles.entries()){
   parts.push(prism(id+'/'+band+'/'+i,tri.map(index=>ring[index]),lo,()=>hi,material));
  }
 }
 for(const [i,a] of ring.entries()){
  const b=ring[(i+1)%ring.length],dx=b.x-a.x,dz=b.z-a.z,angle=Math.atan2(dz,dx);
  const bays=Math.round(Math.hypot(dx,dz)/(sky?6:4));
  for(let j=1;j<bays;j++){
   const t=j/bays;
   parts.push(box(id+'/rib/'+i+'/'+j,a.x+t*dx,a.z+t*dz,sky?.38:.16,sky?.55:.24,sill,lintel,angle,'frame',true));
  }
 }
}

function skyBridge(object,spec,airport,revision,ground){
 const {id}=object,parts=[],ring=object.points.slice(0,-1);
 const [south,north]=revision.piers.map(p=>airport.project(...p));
 const angle=Math.atan2(north.z-south.z,north.x-south.x);
 // Project the pier axis onto the B7 centreline crossing, in the source frame.
 const taxi=airport.data.osm.features.find(f=>f.id===revision.taxiway);
 const path=taxi.geometry.map(p=>airport.project(...p));
 const side=p=>(p.z-south.z)*Math.cos(angle)-(p.x-south.x)*Math.sin(angle);
 const index=path.findIndex((p,i)=>i&&side(p)*side(path[i-1])<=0);
 const a=path[index-1],b=path[index],t=side(a)/(side(a)-side(b));
 const base=ground({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t})+spec.baseAboveGroundM;
 const top=base+spec.heightM;
 glazedDeck(parts,id,ring,base,top,true);
 for(const [i,p] of [south,north].entries()){
  const y=ground(p);
  parts.push(box(id+'/pier/'+i,p.x,p.z,6,9,y,base-2,angle,'concrete'));
  parts.push(box(id+'/bearing/'+i,p.x,p.z,8,18,base-2,base,angle,'frame'));
 }
 // Stacked entrance cores overlap both the building facade and the high deck.
 for(const [i,coord] of revision.towers.entries()){
  const p=airport.project(...coord),y=ground(p);
  parts.push(box(id+'/tower/'+i,p.x,p.z,16,15,y,top+.5,angle,'glass'));
  for(const sign of [-1,1]){
   parts.push(box(id+'/core/'+i+'/'+sign,p.x-sign*7*Math.sin(angle),p.z+sign*7*Math.cos(angle),16.4,1.6,y,top+.5,angle,'concrete'));
  }
  parts.push(box(id+'/canopy/'+i,p.x,p.z,18,17,top+.5,top+1.3,angle,'roof'));
 }
 return parts;
}

export function hongkongAirbridge(feature,airport,baseY,revision,ground){
 const {id,architecture:spec}=feature,points=feature.geometry.map(p=>airport.project(...p));
 const base=baseY+spec.baseAboveGroundM,top=base+spec.heightM,parts=[];
 if(revision.kind==='area'){
  glazedDeck(parts,id,points.slice(0,-1),base,top);
 }else{
  // Historical stubs and gate 71 have only a centreline.
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z;
   const length=Math.hypot(dx,dz),angle=Math.atan2(dz,dx);
   if(length<.1)continue;
   for(const [band,lo,hi,material] of [['deck',base,base+.85,'bridge'],['windows',base+.85,top-.45,'glass'],['cap',top-.45,top,'frame']]){
    parts.push(box(id+'/'+band+'/'+i,(a.x+b.x)/2,(a.z+b.z)/2,length,spec.widthM,lo,hi,angle,material));
   }
  }
 }
 const door=revision.door?airport.project(...revision.door):points[0];
 const posts=revision.posts.map(p=>airport.project(...p));
 const angle=Math.atan2(posts[0].z-door.z,posts[0].x-door.x);
 parts.push(box(id+'/portal',door.x,door.z,3,spec.widthM+1,base-.25,top+.25,angle,'frame'));
 for(const [i,p] of posts.entries()){
  const y=ground(p);
  parts.push(box(id+'/post/'+i,p.x,p.z,1.25,1.25,y,base-.45,angle,'concrete'));
  parts.push(box(id+'/bearing/'+i,p.x,p.z,2,2,base-.45,base,angle,'bridge'));
 }
 return parts;
}
export function architectureObstacle(part,parent){
 const xs=part.vertices.map(p=>p[0]),ys=part.vertices.map(p=>p[1]),zs=part.vertices.map(p=>p[2]),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs),baseY=Math.min(...ys),topY=Math.max(...ys);
 return{...parent,id:part.name,parentId:parent.id,part,points:part.vertices.map(p=>({x:p[0],z:p[2]})),holes:[],rings:null,planes:part.planes,minX,maxX,minZ,maxZ,cx:(minX+maxX)/2,cz:(minZ+maxZ)/2,width:maxX-minX,depth:maxZ-minZ,baseY,topY,height:topY-baseY};
}
