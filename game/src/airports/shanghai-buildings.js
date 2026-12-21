import {airportOf} from './registry.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {createPolygonMask} from './polygon-mask.js';
import {isTerminal,shanghaiLandmarkParts} from './shanghai-landmarks.js';

const cached=new Map();
// Shared by the terminal renderer and physical obstacle queries. City footprints
// exclude the airfields, so their original terminal meshes need their own index.
export function shanghaiTerminals(value){
 const airport=airportOf(value);if(!airport.scenery?.obstacleProviders?.includes('terminalLandmarks'))return[];
 if(cached.has(airport.id))return cached.get(airport.id);
 const records=airport.data.osm.features.filter(isTerminal).map(f=>{
  const outer=f.geometry.map(p=>airport.project(...p)),holes=(f.holes||[]).map(r=>r.map(p=>airport.project(...p))),xs=outer.map(p=>p.x),zs=outer.map(p=>p.z),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs),cx=(minX+maxX)/2,cz=(minZ+maxZ)/2;
  const height=Math.min(38,Math.max(12,parseFloat(f.tags.height)||parseFloat(f.tags['building:levels'])*4||19)),baseY=terrainHeight(cx,cz,airport.id),contains=createPolygonMask([{outer,holes}]),roofLights=[];
  for(let x=minX+15;x<maxX-10;x+=42)for(let z=minZ+15;z<maxZ-10;z+=42)if([[-4,-7.5],[-4,7.5],[4,-7.5],[4,7.5]].every(([dx,dz])=>contains(x+dx,z+dz)))roofLights.push({x,z});
  return{id:f.id,kind:'airport-terminal',cx,cz,minX,maxX,minZ,maxZ,width:maxX-minX,depth:maxZ-minZ,angle:0,baseY,topY:baseY+height+.25,height,rings:[outer,...holes].map(r=>Float32Array.from(r.flatMap(p=>[p.x,p.z]))),roofLights,bridges:[]};
 });
 const byId=new Map(records.map(r=>[r.id,r]));
 for(const f of airport.data.osm.features){
  if(f.tags.aeroway!=='jet_bridge'||!f.sources)continue;
  const terminal=byId.get(f.sources[0]);
  if(!terminal)continue;
  const [a,b]=f.geometry.map(p=>airport.project(...p));
  const angle=Math.atan2(b.z-a.z,b.x-a.x),length=Math.hypot(b.x-a.x,b.z-a.z);
  const part=(key,along,width,depth,lo,hi)=>({
   id:f.id+'/'+key,kind:'jet_bridge',key,angle,width,depth,
   cx:a.x+along*Math.cos(angle),cz:a.z+along*Math.sin(angle),
   baseY:terminal.baseY+lo,topY:terminal.baseY+hi,
  });
  // Recess the rotunda into the wall. Keep clear air below the tunnel.
  terminal.bridges.push(
   part('tunnel',length/2,length+.6,3.4,4,7.5),
   part('rotunda',1,4,4.4,0,8),
   part('cab',length,4,4,3.8,7.8),
   part('post',length-2.6,1,1,0,4),
  );
 }
 cached.set(airport.id,records);return records;
}
export function* shanghaiObstacleCandidates(airport,a,b,margin=0,vertical=0){
 if(!a||!b)return;
 const minX=Math.min(a.x,b.x)-margin,maxX=Math.max(a.x,b.x)+margin,minZ=Math.min(a.z,b.z)-margin,maxZ=Math.max(a.z,b.z)+margin,low=Math.min(a.y,b.y)-vertical,high=Math.max(a.y,b.y)+vertical;
 for(const part of shanghaiLandmarkParts(airport))if(part.maxX>=minX&&part.minX<=maxX&&part.maxZ>=minZ&&part.minZ<=maxZ&&part.topY>=low&&part.baseY<=high)yield part;
 for(const record of shanghaiTerminals(airport)){
  for(const part of record.bridges){
   const r=(part.width+part.depth)/2;
   if(part.cx+r>=minX&&part.cx-r<=maxX&&part.cz+r>=minZ&&part.cz-r<=maxZ&&part.topY>=low&&part.baseY<=high)yield part;
  }
  if(record.maxX<minX||record.minX>maxX||record.maxZ<minZ||record.minZ>maxZ||record.topY+.6<low||record.baseY>high)continue;
  yield record;
  for(const [i,p]of record.roofLights.entries())if(p.x+4>=minX&&p.x-4<=maxX&&p.z+7.5>=minZ&&p.z-7.5<=maxZ)yield{id:record.id+'/rooflight/'+i,kind:'airport-rooflight',cx:p.x,cz:p.z,width:8,depth:15,angle:0,baseY:record.baseY+record.height+.15,topY:record.baseY+record.height+.85};
 }
}
