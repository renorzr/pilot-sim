import {buildSantaMonicaPier,pierCityData} from './lax-santa-monica-pier.js';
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
 const pier=buildSantaMonicaPier(args);
 const {wheel}=pier;
 records.push({id:'santa-monica-pier',name:pier.root.name,x:wheel.cx,y:wheel.baseY,z:wheel.cz,height:wheel.height});
 const stats={...result.stats,landmarks:records.length,triangles:result.stats.triangles+pier.stats.triangles,pier:pier.stats};
 return {...result,records,stats,update:pier.update,setNight(on){result.setNight(on);pier.setNight(on);}};
}
export function loadLaxCity(options){
 return loadMappedCity({...options,adaptData:pierCityData,staticMask:laxLightMask,createLandmarks});
}
