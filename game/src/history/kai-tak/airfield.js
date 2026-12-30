import * as T from 'three';
import {GROUND_LAYERS,surfaceDepth} from '../../airports/ground-layers.js';

// Apply the same thin overlays as the other paved fields. Log-depth bias
// alone is unreliable for nearly coplanar triangles of very different spans.
const offsets=[0,.01,GROUND_LAYERS.apron,GROUND_LAYERS.taxi,GROUND_LAYERS.shoulder,
 GROUND_LAYERS.runway,GROUND_LAYERS.paint];
const ivory=0xf9f8e9,yellow=0xffbe25;
function layer(scene,name,order,options={}){
 const positions=[],colors=[],uv=[],indices=[],color=new T.Color();
 function face(points,tint){
  color.set(tint);
  const i=positions.length/3;
  for(const [x,z,y=0] of points){
   positions.push(x,y,z);colors.push(color.r,color.g,color.b);uv.push(x/24,-z/24);
  }
  for(let j=2;j<points.length;j++)indices.push(i,i+j-1,i+j);
 }
 function rect(x,z,w,d,c,angle=0){
  const u=Math.cos(angle)*w/2,v=Math.sin(angle)*w/2,a=-Math.sin(angle)*d/2,b=Math.cos(angle)*d/2;
  face([[x-u-a,z-v-b],[x-u+a,z-v+b],[x+u+a,z+v+b],[x+u-a,z+v-b]],c);
 }
 function line(x,z,u,v,width,c){
  const n=Math.max(1,Math.ceil(Math.hypot(u-x,v-z)/80));
  for(let i=0;i<n;i++)rect(x+(u-x)*(i+.5)/n,z+(v-z)*(i+.5)/n,Math.hypot(u-x,v-z)/n,width,c,Math.atan2(v-z,u-x));
 }
 function finish(){
  const g=new T.BufferGeometry();
  for(const [key,array,n] of [['position',positions,3],['color',colors,3],['uv',uv,2]])
   g.setAttribute(key,new T.Float32BufferAttribute(array,n));
  g.setIndex(indices);g.computeVertexNormals();
  const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.94,...surfaceDepth(order*2),...options});
  const mesh=new T.Mesh(g,m);mesh.position.y=offsets[order];mesh.name=name;mesh.receiveShadow=true;mesh.renderOrder=order;scene.add(mesh);
  return mesh;
 }
 return {face,rect,line,finish};
}

// Limit triangle span so tangent-frame curvature cannot bury small quays.
function fill(ground,a,b,c){
 const mid=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];
 const long=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])>440;
 if(long(a,b)||long(a,c)||long(b,c)){
  const d=mid(a,b),e=mid(b,c),f=mid(c,a);
  fill(ground,a,d,f);fill(ground,d,b,e);fill(ground,f,e,c);fill(ground,d,e,f);
 }else ground.face([a,b,c],0x89905e);
}
function coast(scene,{data,scenery,elevationM}){
 const sea=-elevationM,ground=layer(scene,'shared-DEM-terrain',0),wall=layer(scene,'quays',1);
 const v=ring=>ring.map(p=>new T.Vector2(...p));
 for(const [i,ring] of data.coast.entries()){
  const holes=i?[]:[v(data.lagoon)],all=ring.concat(i?[]:data.lagoon);
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(v(ring),holes))fill(ground,all[a],all[b],all[c]);
 }
 for(const ring of [...data.coast,data.lagoon])ring.forEach(([x,z],i)=>{
  const [u,w]=ring[(i+1)%ring.length],n=Math.ceil(Math.hypot(u-x,w-z)/28);
  const at=(k,h)=>[x+(u-x)*k/n,z+(w-z)*k/n,h];
  for(let j=0;j<n;j++){
   wall.face([at(j,0),at(j+1,0),at(j+1,-3.3),at(j,-3.3)],j%2?0x716f61:0x797970);
   wall.face([at(j,-3.3),at(j+1,-3.3),at(j+1,sea-.2),at(j,sea-.2)],0x464841);
  }
 });
 const hills=layer(scene,'Kowloon and island ridges',1);
 for(const {vertices,indices} of scenery.hills){
  for(let i=0;i<indices.length;i+=3){
   const points=indices.slice(i,i+3).map(k=>[vertices[k*3],vertices[k*3+2],vertices[k*3+1]]);
   const [x,z,h]=points[0];
   hills.face(points,h>300?0x556749:Math.sin(x/37)+Math.sin(z/27)>.4?0x526d41:0x49643d);
  }
 }
 hills.finish();wall.finish();
 const waves=new Uint8Array(256*256);
 for(let i=0;i<waves.length;i++){
  const x=i%256,z=Math.floor(i/256),a=Math.PI/128;
  waves[i]=128+35*Math.sin(a*(x+13*z)+2*Math.sin(7*a*x))+31*Math.cos(a*(5*x-33*z))+26*Math.sin(a*(8*x+57*z));
 }
 const ripple=new T.DataTexture(waves,256,256,T.RedFormat);
 ripple.wrapS=ripple.wrapT=T.RepeatWrapping;ripple.repeat.set(450,450);
 ripple.generateMipmaps=true;ripple.minFilter=T.LinearMipmapLinearFilter;ripple.needsUpdate=true;
 const water=new T.Mesh(new T.PlaneGeometry(42000,42000,168,168),
  new T.MeshStandardMaterial({color:0x347985,roughness:.31,metalness:.28,bumpMap:ripple,bumpScale:.36}));
 water.rotation.x=-Math.PI/2;water.position.y=sea;water.name='Victoria Harbour';scene.add(water);
 return ground.finish();
}

const segments=['abcdef','bc','abged','abgcd','fgbc','afgcd','afgecd','abc','abcdefg','abcdfg'];
function number(layer,text,x,z,size,dir,tint){
 const w=size*.48,t=size*.109;
 [...text].forEach((digit,i)=>{
  const cx=x+dir*(i-(text.length-1)/2)*(w+t*2);
  for(const s of segments[digit]){
   const horizontal='adg'.includes(s);
   const u=horizontal?0:('bc'.includes(s)?1:-1)*w/2;
   const v=({a:-2,b:-1,c:1,d:2,e:1,f:-1,g:0})[s]*size/4;
   layer.rect(cx+dir*u,z+dir*v,horizontal?w+t:t,horizontal?t:size/2,tint);
  }
 });
}

export function airfield(scene,airport,asphalt){
 const terrain=coast(scene,airport),{data,scenery,runway}=airport;
 const streets=layer(scene,'city streets',1),apron=layer(scene,'apron slabs',2),taxi=layer(scene,'taxiways',3);
 for(const {x,z,dx,dz,angle} of scenery.blocks){
  streets.rect(x,z,dx,dz,0x585951,angle);
  apron.rect(x,z,dx-13,dz-13,0x989282,angle);
 }
 for(const [a,b,l,r] of data.aprons){
  for(let x=l;x<r;x+=22)for(let s=a;s<b;s+=22){
   const w=Math.min(22,r-x),d=Math.min(22,b-s);
   apron.rect(x+w/2,-s-d/2,w,d,Math.sin(x+2*s)>.1?0xa09c91:0x99968e);
  }
 }
 for(const [x,z] of scenery.avenue){
  taxi.rect(x,z,15,39,0x555550);
 }
 const paint=layer(scene,'taxi paint and numbered stands',4);
 for(const [x,z] of scenery.avenue){
  paint.rect(x,z,.5,39,0xd9c895);
  for(const side of [-1,1])for(let i=-12;i<=12;i+=12)paint.rect(x+side*3.7,z+i,.21,6,ivory);
 }
 for(const {x,z,u,v,width} of scenery.taxi){
  taxi.line(x,z,u,v,width,0x666965);
  for(const [a,b] of [[x,z],[u,v]])taxi.face(Array.from({length:20},(_,i)=>[a+width/2*Math.cos(i*Math.PI/10),b+width/2*Math.sin(i*Math.PI/10)]),0x666965);
  paint.line(x,z,u,v,.58,yellow);
 }
 for(const {x,z,leadX,leadZ,id} of scenery.stands){
  paint.line(leadX,leadZ,x,z,.55,yellow);
  const side=x===leadX?Math.sign(z-leadZ):0;
  paint.rect(x,z,side?12:1,side?1:12,yellow);
  number(paint,String(id),x+(side?0:-7),z+7*side,6,-side||1,0xffcd32);
  for(const sign of [-1,1])paint.rect(x+sign*(side?31:0),z+sign*(side?0:31),side?.44:48,side?49:.44,0xb94738);
 }
 streets.finish();apron.finish();taxi.finish();paint.finish();
 const {width,displacedThresholdM:start,length}=runway;
 if(asphalt)asphalt.repeat.set(1,1);
 const strip=layer(scene,'13/31',5,{bumpMap:asphalt??null,bumpScale:.15});
 for(let s=-start;s<length;){
  const end=Math.min(length,s+12,s<150-start?150-start:s<length-91?length-91:length);
  strip.rect(0,-(s+end)/2,width,end-s,s<150-start||s>=length-91?0xffffff:0xb0b4b4);
  s=end;
 }
 const m=layer(scene,'runway markings',6);
 for(const side of [-1,1]){
  m.line(side*29.8,start,side*29.8,-length,.95,ivory);
  for(let x=4;x<=27;x+=3.3)for(const z of [-20,-2614])m.rect(side*x,z,1.9,32,ivory);
  for(const s of [150,300,450,600,750,900]){
   for(const z of [-s,s-2634])m.rect(side*16,z,s===300?6:2.4,s===300?44:24,ivory);
  }
  for(let z=42;z<start;z+=72){
   m.line(0,z,side*4,z+14,1.15,ivory);m.rect(0,z+31,.9,38,ivory);
  }
  m.line(0,-2675,side*4,-2689,1.15,ivory);
 }
 for(let z=-96;z>-2555;z-=60)m.rect(0,z,1,30,ivory);
 for(const z of [0,-2634])m.rect(0,z,width,2,ivory);
 number(m,'13',0,-58,26,1,ivory);number(m,'31',0,-2576,26,-1,ivory);
 const lip=-Math.min(...data.coast[0].filter(([x])=>Math.abs(x)<runway.width*2).map(([,z])=>z));
 for(let x=-130;x<78;x+=4)for(let j=0;j<3;j++)m.rect(x+2,-lip+2+4*j,4,4,(j+x/4+.5)%2?0xedbd39:0x383939);
 m.finish();
 return {terrain,runwayMat:strip.finish().material};
}
