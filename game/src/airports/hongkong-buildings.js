import {airportOf} from './registry.js';
import {terrainHeight} from '../terrain/heightfield.js';
const cache=new Map();
// All detail levels and contact/camera rays use these same closed footprints.
export function hongkongBuildings(value){
 const airport=airportOf(value);if(airport.sceneryFamily!=='hongkong')return[];
 const key=airport.id+':'+airport.data.manifestHash;if(cache.has(key))return cache.get(key);
 const result=[];
 for(const f of airport.data.osm.features){
  const t=f.tags||{},terminal=['terminal','concourse'].includes(t.aeroway)||t.building==='terminal';
  if(!(terminal||t.building||t.aeroway==='hangar')||['construction','roof','no'].includes(t.building)||f.geometry.length<4)continue;
  const points=f.geometry.map(p=>airport.project(...p));if(Math.hypot(points[0].x-points.at(-1).x,points[0].z-points.at(-1).z)>1)continue;
  const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minZ=Math.min(...points.map(p=>p.z)),maxZ=Math.max(...points.map(p=>p.z)),cx=(minX+maxX)/2,cz=(minZ+maxZ)/2;
  const baseY=terrainHeight(cx,cz,airport.id),publishedTop=Number.isFinite(f.obstacleElevationFtAMSL),topY=publishedTop?f.obstacleElevationFtAMSL*.3048-airport.elevationM:baseY+Math.min(120,parseFloat(t.height)||Number(t['building:levels'])*3.2||(terminal?30:t.aeroway==='hangar'?24:9)),height=topY-baseY;
  const holes=(f.holes||[]).map(r=>r.map(p=>airport.project(...p)));
  result.push({id:f.id,name:t.name||'Airport building',kind:'building',terminal,points,holes,rings:[points,...holes].map(r=>r.flatMap(p=>[p.x,p.z])),minX,maxX,minZ,maxZ,cx,cz,width:maxX-minX,depth:maxZ-minZ,angle:0,baseY,topY,height,heightSource:publishedTop?'cad-aip-top-amsl':t.height?'tagged':t['building:levels']?'levels':'visual-estimate'});
 }
 cache.set(key,result);return result;
}
const indexes=new Map(),cellSize=400;
export function* hongkongObstacleCandidates(value,a,b,margin=0,vertical=0){
 const airport=airportOf(value);if(airport.sceneryFamily!=='hongkong')return;
 const key=airport.id+':'+airport.data.manifestHash;let cells=indexes.get(key);
 if(!cells){cells=new Map();for(const object of hongkongBuildings(airport))for(let x=Math.floor(object.minX/cellSize);x<=Math.floor(object.maxX/cellSize);x++)for(let z=Math.floor(object.minZ/cellSize);z<=Math.floor(object.maxZ/cellSize);z++){const id=x+':'+z;if(!cells.has(id))cells.set(id,[]);cells.get(id).push(object);}indexes.set(key,cells);}
 const found=new Set();for(let x=Math.floor((Math.min(a.x,b.x)-margin)/cellSize);x<=Math.floor((Math.max(a.x,b.x)+margin)/cellSize);x++)for(let z=Math.floor((Math.min(a.z,b.z)-margin)/cellSize);z<=Math.floor((Math.max(a.z,b.z)+margin)/cellSize);z++)for(const object of cells.get(x+':'+z)||[])if(!found.has(object)&&Math.max(a.y,b.y)+vertical>=object.baseY&&Math.min(a.y,b.y)-vertical<=object.topY){found.add(object);yield object;}
}
