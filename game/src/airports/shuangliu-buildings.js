import{SHUANGLIU}from'./registry.js';
import{createPolygonMask}from'./polygon-mask.js';
const layouts=new WeakMap();
// Original OSM outlines and explicitly estimated heights are shared by visual,
// obstacle, radio-altitude and replay camera queries.
export function shuangliuBuildings(A=SHUANGLIU){
 if(layouts.has(A))return layouts.get(A);
 const boundary=createPolygonMask(A.data.osm.features.filter(f=>f.tags.aeroway==='aerodrome').map(f=>({outer:f.geometry.map(p=>A.project(...p))})));
 const cached=[];
 for(const f of A.data.osm.features){
  const tags=f.tags,terminal=tags.aeroway==='terminal',tower=tags.aeroway==='tower'||tags['tower:type']==='aircraft_control',hangar=tags.aeroway==='hangar';
  if(!(terminal||tower||hangar||tags.building)||['roof','pavilion'].includes(tags.building)||f.geometry.length<4)continue;
  const points=f.geometry.map(p=>A.project(...p));if(Math.hypot(points[0].x-points.at(-1).x,points[0].z-points.at(-1).z)>1)continue;
  const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minZ=Math.min(...points.map(p=>p.z)),maxZ=Math.max(...points.map(p=>p.z)),cx=(minX+maxX)/2,cz=(minZ+maxZ)/2;
  if(!terminal&&!tower&&!hangar&&!boundary(cx,cz))continue;
  const height=Math.min(100,parseFloat(tags.height)||Number(tags['building:levels'])*3.2||(tower?68:terminal?(tags.name==='二号航站楼'?25:18):hangar?22:9));
  cached.push({id:f.id,name:tags.name||(terminal?'双流航站楼':tower?'双流塔台':hangar?'机库':'机场建筑'),kind:'building',terminal,tower,hangar,points,rings:[points.flatMap(p=>[p.x,p.z])],minX,maxX,minZ,maxZ,cx,cz,width:maxX-minX,depth:maxZ-minZ,angle:0,baseY:0,topY:height,height,heightSource:tags.height?'tagged':tags['building:levels']?'levels':'visual-estimate'});
 }
 layouts.set(A,cached);
 return cached;
}
