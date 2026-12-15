import {linkBuildings} from './hongkong-link.js';
import layers from './data/hongkong-neighborhoods.json' with {type:'json'};
import {airportOf,seaAt} from './registry.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {hongkongArchitecture,hongkongAirbridge,architectureObstacle} from './hongkong-architecture.js';
import {sceneryFrame} from '../regions/scenery-frame.js';
import bridgeRevisions from './data/hongkong-bridge-revisions.json' with {type:'json'};
const cache=new Map();
// Modern v3 extends v2 with the link road and port, outside the shared districts.
const sharedLayoutId=({data:{layoutId}})=>layoutId==='vhhh/modern-v3'?'vhhh/modern-v2':layoutId;
const neighborhoodLayer=airport=>layers[sharedLayoutId(airport)];
export const neighborhoodHash=airport=>neighborhoodLayer(airport)?.sha256||'legacy';
const layoutKey=a=>[a.id,a.data.manifestHash,neighborhoodHash(a)].join(':');

// Clip the foundation into the lowest ground along the perimeter. A roof
// referenced to the highest sample keeps the uphill frontage above ground.
export function foundation(airport,rings){
 let low=Infinity,high=-Infinity;
 for(const ring of rings)for(let i=1;i<ring.length;i++){
  const a=ring[i-1],b=ring[i],count=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/12);
  for(let j=0;j<count;j++){
   const x=a.x+(b.x-a.x)*j/count,z=a.z+(b.z-a.z)*j/count;
   if(seaAt(airport,x,z))return null;
   const ground=terrainHeight(x,z,airport.id);
   low=Math.min(low,ground);high=Math.max(high,ground);
  }
 }
 return {low,high};
}
function transformBuilding(object,frame,dy){
 const m=frame.elements,det=m[0]*m[10]-m[8]*m[2],plane=([nx,ny,nz,d])=>{const x=(m[10]*nx-m[2]*nz)/det,z=(-m[8]*nx+m[0]*nz)/det,length=Math.hypot(x,ny,z);return[x/length,ny/length,z/length,(d+x*m[12]+ny*dy+z*m[14])/length];};
 const points=object.points.map(frame.point),holes=object.holes.map(r=>r.map(frame.point)),parts=object.parts?.map(p=>({...p,vertices:p.vertices.map(v=>{const q=frame.point({x:v[0],z:v[2]});return[q.x,v[1]+dy,q.z];}),planes:p.planes.map(plane)}));
 const result={...object,points,holes,rings:object.rings?[points,...holes].map(r=>r.flatMap(p=>[p.x,p.z])):object.rings,parts,baseY:object.baseY+dy,topY:object.topY+dy};
 let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;const include=(x,z)=>{minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);};
 if(parts)for(const p of parts)for(const v of p.vertices)include(v[0],v[2]);else for(const p of points)include(p.x,p.z);
 Object.assign(result,{minX,maxX,minZ,maxZ,cx:(minX+maxX)/2,cz:(minZ+maxZ)/2,width:maxX-minX,depth:maxZ-minZ});
 if(parts)result.obstacles=parts.map(p=>architectureObstacle(p,result));return result;
}
// All detail levels and contact/camera rays use these same closed footprints.
export function hongkongBuildings(value){
 const airport=airportOf(value);if(airport.sceneryFamily!=='hongkong')return[];
 const key=layoutKey(airport);if(cache.has(key))return cache.get(key);
 if(airport.terrainFrameId){const source=airportOf(airport.terrainFrameId);if(source.data.manifestHash!==airport.data.manifestHash)throw Error('Hong Kong building frame/layout mismatch');const frame=sceneryFrame(source,airport),dy=source.elevationM-airport.elevationM,result=hongkongBuildings(source).map(o=>transformBuilding(o,frame,dy));cache.set(key,result);return result;}
 const revisions=bridgeRevisions[sharedLayoutId(airport)];
 const ground=p=>terrainHeight(p.x,p.z,airport.id);
 const result=linkBuildings(airport);
 const additions=neighborhoodLayer(airport)?.features||[];
 const replacements=new Set(additions.map(f=>f.id));
 for(const f of [...airport.data.osm.features.filter(f=>!replacements.has(f.id)),...additions]){
  const revision=revisions?.[f.id];
  // A tagged indoor footway through a mapped bridge is not a second structure.
  if(f.partOf||revision?.kind==='path')continue;
  const t=f.district?{building:'yes',height:f.height,name:f.name}:f.tags||{},terminal=['terminal','concourse'].includes(t.aeroway)||t.building==='terminal';
  if(t.aeroway==='jet_bridge'&&f.architecture){
   const p=airport.project(...f.geometry[0]),parent={id:f.id,name:'Airbridge '+revision.gate,kind:'building',terminal:false,baseY:terrainHeight(p.x,p.z,airport.id),heightSource:'visual-estimate',angle:0};
   const parts=hongkongAirbridge(f,airport,parent.baseY,revision,ground),objects=parts.map(p=>architectureObstacle(p,parent));
   if(objects.length){const minX=Math.min(...objects.map(o=>o.minX)),maxX=Math.max(...objects.map(o=>o.maxX)),minZ=Math.min(...objects.map(o=>o.minZ)),maxZ=Math.max(...objects.map(o=>o.maxZ));result.push({...parent,points:f.geometry.map(p=>airport.project(...p)),holes:[],parts,obstacles:objects,minX,maxX,minZ,maxZ,cx:(minX+maxX)/2,cz:(minZ+maxZ)/2,width:maxX-minX,depth:maxZ-minZ,topY:Math.max(...objects.map(o=>o.topY))});}continue;
  }
  if(!(terminal||t.building||t.aeroway==='hangar')||['construction','no'].includes(t.building)||t.building==='roof'&&!airport.data.link?.canopies.includes(Number(f.id.split('/')[1]))||f.geometry.length<4)continue;
  // Keep the historic east hall at N24 but free the satellite east apron.
  const geometry=revision?.northWing?[...revision.northWing.slice(-1),...f.geometry.slice(1,-1),...revision.northWing]:f.geometry;
  const points=geometry.map(p=>airport.project(...p));if(Math.hypot(points[0].x-points.at(-1).x,points[0].z-points.at(-1).z)>1)continue;
  const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minZ=Math.min(...points.map(p=>p.z)),maxZ=Math.max(...points.map(p=>p.z)),cx=(minX+maxX)/2,cz=(minZ+maxZ)/2;
  const baseY=terrainHeight(cx,cz,airport.id),publishedTop=Number.isFinite(f.obstacleElevationFtAMSL),topY=publishedTop?f.obstacleElevationFtAMSL*.3048-airport.elevationM:baseY+Math.min(120,parseFloat(t.height)||Number(t['building:levels'])*3.2||(terminal?30:t.aeroway==='hangar'?24:9)),height=topY-baseY;
  const holes=(f.holes||[]).map(r=>r.map(p=>airport.project(...p)));
  const object={id:f.id,name:t.name||'Airport building',kind:'building',terminal,points,holes,rings:[points,...holes].map(r=>r.flatMap(p=>[p.x,p.z])),minX,maxX,minZ,maxZ,cx,cz,width:maxX-minX,depth:maxZ-minZ,angle:0,baseY,topY,height,heightSource:publishedTop?'cad-aip-top-amsl':t.height?'tagged':t['building:levels']?'levels':'visual-estimate'};
  if(f.district){
   const ground=foundation(airport,[points,...holes]);
   if(!ground)continue;
   const baseY=ground.low-.25,topY=ground.high+f.height;
   Object.assign(object,{district:f.district,style:f.style,levels:f.levels,baseY,topY,height:topY-baseY,
    relief:ground.high-ground.low,heightSource:f.estimate?(f.levels?'estimated-storeys':'visual-estimate'):'tagged'});
  }
  object.parts=hongkongArchitecture(object,f,airport,revision,ground);
  if(object.parts){object.obstacles=object.parts.map(p=>architectureObstacle(p,object));object.baseY=Math.min(...object.obstacles.map(o=>o.baseY));object.topY=Math.max(...object.obstacles.map(o=>o.topY));object.height=object.topY-object.baseY;object.minX=Math.min(...object.obstacles.map(o=>o.minX));object.maxX=Math.max(...object.obstacles.map(o=>o.maxX));object.minZ=Math.min(...object.obstacles.map(o=>o.minZ));object.maxZ=Math.max(...object.obstacles.map(o=>o.maxZ));}
  result.push(object);
 }
 cache.set(key,result);return result;
}
const indexes=new Map(),cellSize=200;
const regions=new Map();
function spatialIndex(objects){
 const cells=new Map();
 for(const parent of objects)for(const object of parent.obstacles||[parent]){
  for(let x=Math.floor(object.minX/cellSize);x<=Math.floor(object.maxX/cellSize);x++)
   for(let z=Math.floor(object.minZ/cellSize);z<=Math.floor(object.maxZ/cellSize);z++){
    const id=x+':'+z;
    if(!cells.has(id))cells.set(id,[]);
    cells.get(id).push(object);
   }
 }
 return cells;
}
export function prepareRegionContacts(airport,objects){
 const key=layoutKey(airport),index=spatialIndex(objects);
 return {
  activate(){regions.set(key,index);},
  deactivate(){if(regions.get(key)===index)regions.delete(key);}
 };
}
export function* hongkongObstacleCandidates(value,a,b,margin=0,vertical=0){
 const airport=airportOf(value);if(airport.sceneryFamily!=='hongkong')return;
 const key=layoutKey(airport);let cells=indexes.get(key);
 if(!cells){cells=spatialIndex(hongkongBuildings(airport));indexes.set(key,cells);}
 for(const index of [cells,regions.get(key)])if(index){
 const found=new Set();for(let x=Math.floor((Math.min(a.x,b.x)-margin)/cellSize);x<=Math.floor((Math.max(a.x,b.x)+margin)/cellSize);x++)for(let z=Math.floor((Math.min(a.z,b.z)-margin)/cellSize);z<=Math.floor((Math.max(a.z,b.z)+margin)/cellSize);z++)for(const object of index.get(x+':'+z)||[])if(!found.has(object)&&Math.max(a.y,b.y)+vertical>=object.baseY&&Math.min(a.y,b.y)-vertical<=object.topY){found.add(object);yield object;}
}
}
