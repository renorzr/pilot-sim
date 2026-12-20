import {aircraftPose,offset} from '../../game/src/traffic/routes.js';

// Resample only at-grade lanes. Index obstacles once, then search the connected
// component ahead of each tug release for two independent runway accesses.
export function taxiNetwork({lanes,links,stands,runways,structures,routes,used,nearest,distance,paved}){
 const cells=new Map(),key=(x,z)=>Math.floor(x/50)*65536+Math.floor(z/50);
 function index(p,r){
  for(let x=p.x-r;x<p.x+r+50;x+=50)for(let z=p.z-r;z<p.z+r+50;z+=50){
   const k=key(x,z);
   if(!cells.has(k))cells.set(k,[]);
   cells.get(k).push({...p,r});
  }
 }
 function fence(line,r){
  for(let i=1;i<line.length;i++){
   const a=line[i-1],b=line[i],n=Math.max(1,Math.ceil(distance(a,b)/7));
   for(let j=0;j<=n;j++)index({x:a.x+(b.x-a.x)*j/n,z:a.z+(b.z-a.z)*j/n},r);
  }
 }
 for(const line of structures)fence(line,27);
 for(const s of stands)index(s,s.radius+26);
 for(const {points} of used)fence(points,28);
 for(const {stand,link} of links)for(let d=-link.half-10;d<=link.half+10;d+=4)index(offset(stand,d,link.cross),28);
 const clear=p=>!(cells.get(key(p.x,p.z))??[]).some(q=>distance(p,q)<q.r)&&nearest(p,runways,120)>=110;
 const grid=new Map();
 for(const {line,id} of lanes){
  for(let i=1;i<line.length;i++){
   const a=line[i-1],b=line[i],n=Math.ceil(distance(a,b)/6);
   for(let j=0;j<=n;j++){
    const p={x:a.x+(b.x-a.x)*j/n,z:a.z+(b.z-a.z)*j/n,id};
    if(!clear(p)||!paved(p))continue;
    const k=key(p.x,p.z);
    if(!grid.has(k))grid.set(k,[]);
    grid.get(k).push(p);
   }
  }
 }
 function* neighbours(p){
  const k=key(p.x,p.z);
  for(const x of [-65536,0,65536])for(const z of [-1,0,1])
   for(const q of grid.get(k+x+z)??[])yield q;
 }
 const heading=(p,q)=>Math.atan2(q.x-p.x,p.z-q.z);
 let best;
 for(const {stand,link} of links){
  const start=aircraftPose(stand,link,link.length-link.taxi);
  const queue=[start],seen=new Set(),ends=[];
  for(let i=0;i<queue.length;i++){
   const p=queue[i];
   if(i&&nearest(p,runways,180)<147&&nearest(p,routes,80)>73&&nearest(offset(p,0,-26),runways,180)<nearest(p,runways,180)-8){
    if(!ends.some(q=>distance(q,p)<65))ends.push(p);
    if(ends.length===2)break;
   }
   for(const v of neighbours(p)){
    if(seen.has(v))continue;
    const d=distance(p,v);
    if(d<8||d>20)continue;
    const yaw=heading(p,v);
    if(Math.cos(yaw-p.yaw)<(i?.45:.74))continue;
    const mid=offset({...p,yaw},0,-d/2);
    if(!clear(mid)||!paved(mid))continue;
    seen.add(v);
    queue.push({...v,yaw,prev:p,depth:(p.depth??0)+1});
   }
  }
  if(ends.length===2){
   best={stand,ends,size:queue.length};
   break;
  }
 }
 if(!best)throw Error('No separated arrival and departure lanes');
 console.log('taxi',best.stand.id,best.size,best.ends.map(p=>[p.id,p.depth]));
 function path(p){
  const points=[];
  for(;p.prev;p=p.prev)points.unshift([+p.x.toFixed(2),+p.z.toFixed(2)]);
  return points;
 }
 return {stand:best.stand.id,paths:best.ends.map(path)};
}
