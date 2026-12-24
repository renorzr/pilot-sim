import {replaceGriffith} from './lax-griffith.js';
import {buildGriffith} from './lax-griffith-model.js';
import {buildSantaMonicaPier,pierCityData} from './lax-santa-monica-pier.js';
import {laxLightMask} from './lax-night-district-lights.js';
import {loadMappedCity}from './mapped-city-world.js';
import {cityLayout}from './city-layout.js';
import {buildUrbanBlocks}from './lax-city-buildings.js';
import {buildLaxCityLandmarks}from './lax-city-landmarks.js';
import {buildHollywoodSign} from './lax-hollywood-sign.js';
import physics from './data/lax-city-physics.json' with {type:'json'};
export {geographicUv,detailRect,batchCityGeometry}from './mapped-city-world.js';
export function buildCityBlocks(root,options={}){return buildUrbanBlocks(root,{blocks:cityLayout().buildings,...options});}
function createLandmarks(args){
 const result=buildLaxCityLandmarks({...args,landmarks:physics.landmarks});
 const {landmarks,griffith:site,sign}=cityLayout();
 const records=landmarks.map(o=>({id:o.id,name:o.name,x:o.cx,y:o.baseY,z:o.cz,height:o.height}));
 const observatory=buildGriffith(args,site);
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
 const {root,lod,triangles,vertices}=buildHollywoodSign(args.group,sign);
 stats.triangles+=triangles;
 stats.vertices+=vertices;
 stats.meshCount+=3;
 stats.materials+=3;
 stats.landmarks++;
 const {x,y,z}=root.position;
 records.push({id:'hollywood',name:root.name,x,y,z,height:sign[4].topY-sign[4].bottom});
 stats.hollywood={letters:sign.length,triangles,get detail(){return lod.getCurrentLevel()===0;}};
 const pier=buildSantaMonicaPier(args);
 const {wheel}=pier;
 records.push({id:'santa-monica-pier',name:pier.root.name,x:wheel.cx,y:wheel.baseY,z:wheel.cz,height:wheel.height});
 stats.landmarks++;
 stats.triangles+=pier.stats.triangles;
 stats.pier=pier.stats;
 return {...result,records,colliders:[...result.colliders,...site.colliders],
  exclusions:observatory.exclusions,
  update(camera){observatory.update(camera);pier.update(camera);},
  setNight(enabled){result.setNight(enabled);observatory.setNight(enabled);pier.setNight(enabled);},
 };
}
// Local NAIP chip outside the pack's airport and downtown detail footprints.
// Use the existing checksum cache and texture slots for this optional tile.
export const mountLee={
 id:'mount-lee',path:'assets/terrain/lax-mount-lee.webp',
 bounds:[34.12905,-118.32765,34.13905,-118.31565],width:1536,height:1536,
 bytes:779604,sha256:'f0ab4143bb2e5b4086755e815800cb5df8c83ad874f0e2fd7ee8a0cee00c3cf0',
};
export function loadLaxCity(options){
 const adaptData=data=>pierCityData(replaceGriffith(data));
 return loadMappedCity({...options,adaptData,staticMask:laxLightMask,extraDetailTiles:[mountLee],createLandmarks});
}
