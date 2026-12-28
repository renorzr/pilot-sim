import {Vector3,Triangle,Line3} from 'three';
import {aircraftDefinition} from '../aircraft/registry.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {bodyTransform,interpolatePose} from '../sim/body-transform.js';
import {offset} from './routes.js';
import {guideGround,guideSUV} from './guide-suv.js';
import hulls from './guide-hulls.json' with {type:'json'};

// Half width, bottom, top, front and back. The upper corners of the
// greenhouse follow the raked glass rather than filling the air over the hood.
const {halfWidth,sill,belt,hatch,windshield,roof,roofHalf,roofStart,roofEnd,
 front,rear,track,radius,tireWidth,panel,bar,tailLamp}=guideSUV;
const boxes=[
 [halfWidth,sill,belt,0,hatch],
 [halfWidth,belt,roof,windshield,hatch,0,[roofHalf,roofStart,roofEnd]],
 ...[panel,bar].map(p=>[p.width/2,p.bottom,p.top,p.front,p.rear]),
];
for(const side of [-1,1]){
 for(const axle of [front,rear])boxes.push([tireWidth/2,0,sill,axle-radius,axle+radius,side*track/2]);
 const {x,y,z,w,h,d}=tailLamp;
 boxes.push([w/2,y-h/2,y+h/2,z,z+d/2,side*x]);
}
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
 const t=bodyTransform(plane);
 const ground=bounds===boxes?guideGround(car,airport):{y:terrainHeight(car.x,car.z,airport)+.07,dx:0,dz:0};
 return bounds.map(([w,bottom,top,front,rear,center=0,cap])=>{
  const corners=[];
  for(const height of [bottom,top]){
   const [half,start,end]=height===top&&cap?cap:[w,front,rear];
   for(const side of [center-half,center+half])for(const along of [start,end]){
    const p=offset(car,side,along),x=p.x-t.x,z=p.z-t.z;
    const y=ground.y+ground.dx*side+ground.dz*along+height-t.y;
    corners.push(new Vector3(x*t.xx+y*t.yx+z*t.zx,x*t.xy+y*t.yy+z*t.zy,x*t.xz+y*t.yz+z*t.zz));
   }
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
