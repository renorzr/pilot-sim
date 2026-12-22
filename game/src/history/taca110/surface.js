import * as legacy from './legacy-surface.js';

// Local tangent metres. See docs/HISTORICAL-TACA110.md for map controls.
// z, south bank, north bank, left/right shoulders, crown elevation, toe.
// Interior crown shape is inferred. Breaks at the ends open into side canals.
export const frame='michoud-1988-v2',endZ=-1000,startZ=880;
const stations=[
 [-100000,-980,-430],[-12000,-590,-240],[-5900,-530,-150],[-3300,-291,65],
 [-2260,-360,-37],[-1530,-395,-63],[-1380,-410,-65],[-1330,-402,-40],
 [-1080,-373,-40],[-1050,-357,-40],
 [-1000,-347,-48,-14,12,4.27,43],[-880,-342,-56,-15,14,4.30,46],
 [-680,-319,-61,-16,15,4.33,48],[-562,-292,-63,-14,15,4.31,44],
 [-525,-338,-62,-14,15,4.32,44],[-442,-309,-57,-13,16,4.36,42],
 [-274,-296,-55,-15,17,4.41,43],[-130,-312,-51,-16,16,4.39,46],
 [0,-294,-40,-16,16,4.43,44],[160,-289,-45,-15,15,4.47,43],
 [310,-271,-56,-14,16,4.46,40],[452,-265,-67,-13,15,4.50,42],
 [517,-273,-58,-14,14,4.53,40],[689,-297,-47,-15,14,4.54,45],
 [806,-325,-41,-13,14,4.55,45],[880,-334,-40,-12,13,4.57,43],
 [952,-337,-40],[1205,-284,-40],[1250,-265,-42],[1786,-223,48],
 [2160,-128,112],[2960,57,349],[4400,185,406],[5780,38,312],
 [8200,-314,-21],[12000,-178,97],[100000,-465,-90]
];
export function section(z){
 const i=stations.findIndex(p=>p[0]>=z);
 if(i<=0)return stations[i===0?0:stations.length-1];
 const a=stations[i-1],b=stations[i];
 if(b[0]===z)return b;
 return b.map((v,k)=>a[k]+(v-a[k])*(z-a[0])/(b[0]-a[0]));
}
export function deviation(x,z){
 const [,,,l,r]=section(Math.max(endZ,Math.min(startZ,z)));
 return (2*x-l-r)/(r-l);
}

// Index by approach distance. Clipping all three affine half-planes also
// catches a short crossing when both probe endpoints are outside the face.
const bins=new Map(),bin=z=>Math.floor(z/100);
export const faces=[];
function triangle(kind,a,b,c){
 const u=b.x-a.x,v=b.z-a.z,w=c.x-a.x,t=c.z-a.z,det=u*t-v*w;
 if(det===0)return;
 if(det>0)return triangle(kind,a,c,b);
 const dx=((b.y-a.y)*t-(c.y-a.y)*v)/det,dz=((c.y-a.y)*u-(b.y-a.y)*w)/det;
 const len=Math.hypot(dx,dz,1),normal={x:-dx/len,y:1/len,z:-dz/len};
 const corners=[a,b,c],minZ=Math.min(a.z,b.z,c.z),maxZ=Math.max(a.z,b.z,c.z);
 const edges=corners.map((p,i)=>{
  const q=corners[(i+1)%3];
  return (x,z)=>(q.z-p.z)*(x-p.x)-(q.x-p.x)*(z-p.z);
 });
 const f={kind,corners,normal,edges,minZ,maxZ,minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),
  height:(x,z)=>a.y+(x-a.x)*dx+(z-a.z)*dz};
 faces.push(f);
 for(let i=bin(minZ);i<=bin(maxZ);i++){
  if(!bins.has(i))bins.set(i,[]);
  bins.get(i).push(f);
 }
}
function band(a,b,kinds){
 for(let i=0;i<kinds.length;i++){
  triangle(kinds[i],a[i],b[i],b[i+1]);
  triangle(kinds[i],a[i],b[i+1],a[i+1]);
 }
}
// Keep the active reach exactly linear between survey controls. At the
// mouths the two north-going canals skew east with distance inland.
function profile(z,water){
 const [,south,north,l=-12,r=14,h=0,toe=44]=section(z);
 const shift=x=>Math.max(0,x-50)*Math.max(0,Math.min(.23,(z-650)/1000,(2200-z)/2000));
 const p=(x,y)=>({x,y,z:z+shift(Math.min(x,1750))});
 const inside=z>=endZ&&z<=startZ,land=water?0:1;
 const crest=inside?h:land;
 // The diagonal outlet and smaller marsh cuts opposite the industrial site.
 const cut=-592+130*Math.sin(z*.0019)+61*Math.cos(z*.004);
 const bank=Math.min(south-120,cut);
 const width=27+15*Math.cos(z*.007)+Math.max(0,173-Math.abs(z+680)*.35);
 const pool=z>=-2050&&z<=1280||z>=1980&&z<=4220;
 return [p(-100000,.7),p(-6500,.7),p(-1700,.7),
  p(bank-width-21,.65),p(bank-width,pool?0:.55),p(bank,pool?0:.55),p(bank+20,.48),p(south-82,.7),p(south-12,.42),p(south,0),
  p(north,0),p(inside?l:north+21,inside?h-.10:land),p(inside?0:north+36,crest),
  p(inside?r:north+51,inside?h-.08:land),p(inside?toe:north+77,land),
  ...[180,350,540,765,990,1210,1450,1750,2200,3500,6500,100000].map(x=>p(x+Math.max(0,north-90),land))];
}
const zs=stations.map(p=>p[0]);
for(let z=-12000;z<=12000;z+=120)if(!zs.includes(z))zs.push(z);
zs.sort((a,b)=>a-b);
function row(z){
 const channel=z>=952&&z<=1205||z>=-1330&&z<=-1080;
 const points=profile(z,channel);
 // Close the western slip and the Michoud Canal at their inland limits.
 if(channel)for(const p of points)if(p.x>=(z<0?540:2200))p.y=1;
 return points;
}
for(let i=1;i<zs.length;i++){
 const a=row(zs[i-1]),b=row(zs[i]),mid=(zs[i]+zs[i-1])/2;
 const kinds=a.slice(1).map((_,j)=>{
  if([a[j],a[j+1],b[j],b[j+1]].every(p=>p.y===0))return 'water';
  j-=4;
  if(j<5)return j===4?'reeds':'marsh';
  if(j===6||j===9)return 'slope';
  if(j===7||j===8)return mid>=endZ&&mid<=startZ?'crest':'slope';
  return 'rough';
 });
 band(a,b,kinds);
}
function locate(x,z){
 let wet;
 for(const f of bins.get(bin(z))??[]){
  if(x<f.minX||x>f.maxX||z<f.minZ||z>f.maxZ||!f.edges.every(edge=>edge(x,z)>=-1e-8))continue;
  if(f.kind==='water')wet??=f;
  else if(f.kind==='crest')return f;
  else if(!wet||wet.kind==='water')wet=f;
 }
 return wet;
}
export const waterAt=(x,z)=>locate(x,z)?.kind==='water';
export const height=(x,z)=>locate(x,z)?.height(x,z)??0;
export function zone({x,z}){
 const k=locate(x,z)?.kind;
 return k==='water'||k==='crest'?k:k==='slope'&&z>=endZ&&z<=startZ?'slope':'rough';
}
function sweep(a,b){
 let first=null;
 const low=Math.min(a.z,b.z),high=Math.max(a.z,b.z);
 for(let i=bin(low);i<=bin(high);i++)for(const f of bins.get(i)??[]){
  if(f.kind==='water'||high<f.minZ||low>f.maxZ||Math.min(a.x,b.x)>f.maxX||Math.max(a.x,b.x)<f.minX)continue;
  const gap=(a.y-f.height(a.x,a.z))*f.normal.y,end=(b.y-f.height(b.x,b.z))*f.normal.y;
  if(gap>0&&end>0)continue;
  let enter=gap>0?gap/(gap-end):0,exit=end>0?gap/(gap-end):1;
  for(const edge of f.edges){
   const p=edge(a.x,a.z),q=edge(b.x,b.z);
   if(p<0&&q<0){enter=2;break;}
   if(p<0)enter=Math.max(enter,p/(p-q));
   if(q<0)exit=Math.min(exit,p/(p-q));
  }
  if(enter<=exit&&(!first||enter<first.fraction))first={fraction:enter,gap,normal:f.normal};
 }
 return first;
}
export const strip={id:'levee',material:'grass',ceiling:4.57,minX:-1e5,maxX:1e5,minZ:-1e5,maxZ:1e5,sweep,
 sample(x,z){
  const f=locate(x,z);
  return f&&f.kind!=='water'?{id:f.kind,material:'grass',normal:f.normal,height:f.height(x,z)}:null;
 }};
const current={height,waterAt,zone};
export const surfaceFor=id=>id===legacy.frame?legacy:current;
