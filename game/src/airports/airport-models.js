import {cityStructures} from './city-structures.js';
import {towerLighting,towerTier} from './tower-lighting.js';
// Keep synchronous model builders and terrain dependencies out of the registry.
export {buildShanghaiScenery as shanghai} from './shanghai-scene.js';
export {buildShuangliuScenery as shuangliu} from './shuangliu-scene.js';
export {buildKansaiScenery as kansai} from './kansai-scene.js';
export {buildJfkScenery as jfk} from './jfk-scene.js';
export {buildLaxScenery as lax} from './lax-scene.js';
export {buildXiaoshanScenery as xiaoshan} from './xiaoshan-scene.js';
export {buildChangiScenery as changi} from './changi-scene.js';
export {buildDaxingScenery as daxing} from './daxing-scene.js';
export function structures({THREE,group,airport,features}){
 const lighting=towerLighting(THREE);
 const excludeFeatureIds=features.filter(f=>f.tags.building||['terminal','concourse','hangar'].includes(f.tags.aeroway)).map(f=>f.id);
 for(const object of cityStructures(airport).filter(o=>o.litTower)){
  const tiers={};
  for(const part of object.obstacles){
   const role=part.id.split('/').at(-1);
   const material=new THREE.MeshStandardMaterial(role==='cab'
    ?{color:'#416670',metalness:.4,roughness:.28}
    :{color:role==='cap'?'#dde1df':'#bfc5c3'});
   tiers[role]=towerTier(THREE,group,part.points.slice(0,4),part.cx,part.cz,part.baseY,part.topY,material);
  }
  const rim=object.obstacles.find(part=>part.id.endsWith('/cap')).points.slice(0,4);
  lighting.add(airport.baseAirportId||airport.id,object.id,tiers.shaft,[tiers.cab],object.topY,rim);
 }
 return {excludeFeatureIds,setNight:lighting.setNight};
}
