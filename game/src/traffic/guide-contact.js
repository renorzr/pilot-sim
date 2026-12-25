import {Vector3,Triangle,Line3} from 'three';
import {aircraftDefinition} from '../aircraft/registry.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {bodyTransform,interpolatePose} from '../sim/body-transform.js';
import {offset} from './routes.js';
import hulls from './guide-hulls.json' with {type:'json'};

// Local bounds from serviceVehicle('follow',5), measured from the front.
// Keep the raised sign and beacon separate from the lower cab roof.
const boxes=[
 [1.1,.32,2.53,-.02,5.02],
 [1.29,1.625,3.215,4.7,5.02],
 [.74,3.2,3.32,4.67,5.05],
 [.65,3.31,3.51,4.705,5.015],
];
const parts=new WeakMap();
function airframe(d,variant=d.visual.defaultVariant){
 if(!parts.has(d))parts.set(d,new Map());
 const cache=parts.get(d);
 if(!cache.has(variant)){
  const shapes=[];
  for(const [name,points] of Object.entries(hulls[d.id])){
   if(/sharklet/i.test(name)&&variant!=='sharklet'||/wingtip_fence/i.test(name)&&variant!=='wingtip-fence')continue;
   shapes.push(points.map(p=>new Vector3(...p)));
  }
  cache.set(variant,shapes);
 }
 return cache.get(variant);
}

// Work in aircraft coordinates so the convex sweep contains both motions.
function vehicle(plane,car,airport,bounds){
 const t=bodyTransform(plane),base=terrainHeight(car.x,car.z,airport)+.07;
 return bounds.map(([w,bottom,top,front,rear])=>{
  const corners=[];
  for(const side of [-w,w])for(const end of [front,rear]){
   const p=offset(car,side,end),x=p.x-t.x,z=p.z-t.z;
   for(const y of [base+bottom-t.y,base+top-t.y])
    corners.push(new Vector3(x*t.xx+y*t.yx+z*t.zx,x*t.xy+y*t.yy+z*t.zy,x*t.xz+y*t.yz+z*t.zz));
  }
  return corners;
 });
}

const origin=new Vector3();
function support(shape,axis){
 let best=shape[0],max=best.dot(axis);
 for(const p of shape){
  const value=p.dot(axis);
  if(value>max){max=value;best=p;}
 }
 return best;
}

// GJK distance test. A separating support plane rejects the pair. Otherwise
// reduce the simplex to its nearest face until it reaches the origin.
function intersects(a,b){
 const axis=new Vector3(0,1,0),simplex=[];
 for(let i=0;i<48;i++){
  const p=support(a,axis).clone().sub(support(b,axis.clone().negate()));
  if(p.dot(axis)<-1e-10)return false;
  simplex.push(p);
  if(simplex.length===1)axis.copy(p);
  else if(simplex.length===2)new Line3(...simplex).closestPointToPoint(origin,true,axis);
  else if(simplex.length===3)new Triangle(...simplex).closestPointToPoint(origin,axis);
  else{
   let best=Infinity,remove=-1;
   for(let j=0;j<4;j++){
    const face=new Triangle(...simplex.filter((_,k)=>k!==j));
    const n=face.getNormal(new Vector3());
    if(n.dot(face.a)*n.dot(simplex[j].clone().sub(face.a))<0)continue;
    const q=face.closestPointToPoint(origin,new Vector3());
    if(q.lengthSq()<best){best=q.lengthSq();axis.copy(q);remove=j;}
   }
   if(remove<0)return true;
   simplex.splice(remove,1);
  }
  if(axis.lengthSq()<1e-12)return true;
  axis.negate();
 }
 return false;
}

export function guideContact(previous,s,from,to){
 return vehicleContact(previous,s,from,to,boxes);
}

export function tugContact(previous,s,from,to,spec){
 const bounds=[[spec.width/2,0,spec.height,0,spec.length]];
 if(spec.bar)bounds.push([.2,.65,1,-spec.bar,0]);
 return vehicleContact(previous,s,from,to,bounds);
}

function vehicleContact(previous,s,from,to,bounds){
 const d=aircraftDefinition(s);
 const travel=Math.hypot(s.x-previous.x,s.z-previous.z)+Math.hypot(to.x-from.x,to.z-from.z);
 if(Math.hypot(s.x-to.x,s.z-to.z)>d.geometry.cityEnvelope.margin+10+travel)return false;
 const turn=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
 const steps=Math.max(1,Math.ceil((turn(from.yaw,to.yaw)+turn(previous.yaw,s.yaw))/.025));
 let start=vehicle(previous,from,s.airportId,bounds);
 for(let i=1;i<=steps;i++){
  const end=vehicle(interpolatePose(previous,s,i/steps),interpolatePose(from,to,i/steps),s.airportId,bounds);
  for(let j=0;j<bounds.length;j++){
   const sweep=start[j].concat(end[j]);
   if(airframe(d,s.aircraft?.variant).some(shape=>intersects(shape,sweep)))return true;
  }
  start=end;
 }
 return false;
}
