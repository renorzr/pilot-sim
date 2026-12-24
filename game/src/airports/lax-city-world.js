import {replaceGriffith} from './lax-griffith.js';
import {buildGriffith} from './lax-griffith-model.js';
import {laxLightMask} from './lax-night-district-lights.js';
import {loadMappedCity}from './mapped-city-world.js';
import {cityLayout}from './city-layout.js';
import {buildUrbanBlocks}from './lax-city-buildings.js';
import {buildLaxCityLandmarks}from './lax-city-landmarks.js';
import physics from './data/lax-city-physics.json' with {type:'json'};
export {geographicUv,detailRect,batchCityGeometry}from './mapped-city-world.js';
export function buildCityBlocks(root,options={}){return buildUrbanBlocks(root,{blocks:cityLayout().buildings,...options});}
function createLandmarks(args){
 const result=buildLaxCityLandmarks({...args,landmarks:physics.landmarks});
 const records=cityLayout().landmarks.map(o=>({id:o.id,name:o.name,x:o.cx,y:o.baseY,z:o.cz,height:o.height}));
 const site=cityLayout().griffith,observatory=buildGriffith(args,site);
 const {stats}=result;
 stats.landmarks++;
 stats.materials+=observatory.materialCount;
 observatory.root.traverse(o=>{
  if(!o.isMesh)return;
  stats.meshCount++;
  stats.vertices+=o.geometry.attributes.position.count;
  stats.triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
 });
 records.push(site.record);
 return {...result,records,colliders:[...result.colliders,...site.colliders],
  exclusions:observatory.exclusions,update:observatory.update,
  setNight(enabled){result.setNight(enabled);observatory.setNight(enabled);},
 };
}
export function loadLaxCity(options){
 return loadMappedCity({...options,adaptData:replaceGriffith,staticMask:laxLightMask,createLandmarks});
}
