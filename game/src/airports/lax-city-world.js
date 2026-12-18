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
 return {...result,records};
}
export function loadLaxCity(options){
 return loadMappedCity({...options,staticMask:laxLightMask,createLandmarks});
}
