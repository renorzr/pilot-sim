import {footprintEntry} from '../src/airports/dense-city-data.js';
// Index source footprints once per runway frame, including airports
// without streamed city contacts in Node. Match the in-game probe stations.
export function buildings(airport){
 const grid=new Map(),cell=x=>Math.floor(x/100),key=(i,j)=>i*65536+j;
 for(const f of airport.data.osm.features){
  if(!f.tags?.building||f.tags.building==='no'||f.geometry.length<3)continue;
  const points=f.geometry.map(q=>airport.project(...q)),xs=points.map(p=>p.x),zs=points.map(p=>p.z);
  const b={id:f.id,rings:[new Float32Array(points.flatMap(p=>[p.x,p.z]))],left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...zs),bottom:Math.max(...zs)};
  for(let i=cell(b.left-50);i<=cell(b.right+50);i++)for(let j=cell(b.top-50);j<=cell(b.bottom+50);j++){
   const k=key(i,j);
   if(!grid.has(k))grid.set(k,[]);
   grid.get(k).push(b);
  }
 }
 return (p,g)=>{
  const nearby=grid.get(key(cell(p.x),cell(p.z)));
  if(!nearby)return;
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  for(const b of nearby){
   if(p.x<b.left-g.margin||p.x>b.right+g.margin||p.z<b.top-g.margin||p.z>b.bottom+g.margin)continue;
   function hit(x,z,r){
    const q={x:p.x+x*c+z*s,z:p.z+x*s-z*c};
    return footprintEntry(q,q,b.rings,0,1,r)!==null;
   }
   if(hit(0,0,g.centerMargin)||g.wingStations.some(t=>hit(t,0,g.wingMargin))||g.longitudinalStations.some(t=>hit(0,t,g.longitudinalMargin)))return b.id;
  }
 };
}
